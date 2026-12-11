//! What changed in a repository since its last commit: the files, each file's diff,
//! and the two things to do with them (throw a file's changes away, or commit them all).
//! Listing and diffing only look; discarding and committing are the user's own git
//! commands, run when they click.

use serde::Serialize;
use std::path::{Component, Path};
use std::time::Duration;

use crate::process::{command, output_within};
use crate::projects::{read_only_git_args, GIT_LIMIT};

/// Diffs past this size are cut: a generated or minified file can be megabytes of one line.
const DIFF_LIMIT: usize = 400 * 1024;
/// Commit hooks (linters, tests) can take a while.
const COMMIT_LIMIT: Duration = Duration::from_secs(120);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Worktree {
    path: String,
    /// Branch name, or `None` on a detached HEAD.
    branch: Option<String>,
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Change {
    /// Path relative to the repository.
    file: String,
    /// Where a renamed or copied file came from.
    from: Option<String>,
    /// `M` modified, `A` added, `D` deleted, `R` renamed, `C` copied, `U` conflicted, `?` untracked.
    status: String,
}

fn git(repo: &str) -> std::process::Command {
    let mut cmd = command("git");
    cmd.args(read_only_git_args(repo)).args(["-C", repo]).env("GIT_OPTIONAL_LOCKS", "0");
    cmd
}

/// A path from the web view must name a file inside the repository, never `../` out of it.
fn inside(file: &str) -> Result<(), String> {
    let path = Path::new(file);
    let ok = !file.is_empty() && path.components().all(|c| matches!(c, Component::Normal(_) | Component::CurDir));
    if ok { Ok(()) } else { Err(format!("Not a path inside the repository: {file}")) }
}

fn error_text(output: &std::process::Output) -> String {
    let text = String::from_utf8_lossy(&output.stderr).trim().to_string();
    if text.is_empty() { "git failed".into() } else { text }
}

/// The repository's working trees, the main one first. Coding agents make their own
/// (`claude -w` puts them under `.claude/worktrees`), so a project can have several.
#[tauri::command]
pub async fn git_worktrees(path: String) -> Vec<Worktree> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(output) = output_within(git(&path).args(["worktree", "list", "--porcelain"]), GIT_LIMIT) else {
            return Vec::new();
        };
        parse_worktrees(&String::from_utf8_lossy(&output.stdout))
    })
    .await
    .unwrap_or_default()
}

fn parse_worktrees(text: &str) -> Vec<Worktree> {
    let mut out = Vec::new();
    for block in text.split("\n\n") {
        let mut path = None;
        let mut branch = None;
        for line in block.lines() {
            if let Some(p) = line.strip_prefix("worktree ") {
                path = Some(p.to_string());
            } else if let Some(b) = line.strip_prefix("branch ") {
                branch = Some(b.strip_prefix("refs/heads/").unwrap_or(b).to_string());
            }
        }
        // A worktree whose folder was deleted is still listed until `git worktree prune`.
        if let Some(path) = path.filter(|p| Path::new(p).is_dir()) {
            out.push(Worktree { path, branch });
        }
    }
    out
}

#[tauri::command]
pub async fn git_changes(path: String) -> Result<Vec<Change>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let output = output_within(
            git(&path).args(["status", "--porcelain=v1", "-z", "--untracked-files=all", "--ignore-submodules=all"]),
            GIT_LIMIT,
        )
        .ok_or("git took too long")?;
        if !output.status.success() {
            return Err(error_text(&output));
        }
        Ok(parse_status(&String::from_utf8_lossy(&output.stdout)))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Parses `git status --porcelain=v1 -z`: `XY path`, then for a rename or copy the old path as its own entry.
fn parse_status(text: &str) -> Vec<Change> {
    let mut out = Vec::new();
    let mut entries = text.split('\0').filter(|e| !e.is_empty());
    while let Some(entry) = entries.next() {
        let (Some(xy), Some(file)) = (entry.get(..2), entry.get(3..)) else { continue };
        let (x, y) = (xy.as_bytes()[0], xy.as_bytes()[1]);
        let from = if matches!(x, b'R' | b'C') { entries.next().map(str::to_string) } else { None };
        let status = match (x, y) {
            (b'?', _) => '?',
            (b'U', _) | (_, b'U') | (b'A', b'A') | (b'D', b'D') => 'U',
            (b' ', y) => y as char,
            (x, _) => x as char,
        };
        out.push(Change { file: file.to_string(), from, status: status.to_string() });
    }
    out
}

/// The file's diff against the last commit, staged and unstaged together. An untracked
/// file shows as all added.
#[tauri::command]
pub async fn git_diff(path: String, file: String, untracked: bool) -> Result<String, String> {
    inside(&file)?;
    tauri::async_runtime::spawn_blocking(move || {
        // No external diff tools or text converters: those are programs the repository's config names.
        let flags = ["--no-color", "--no-ext-diff", "--no-textconv"];
        let output = if untracked {
            // `--no-index` exits 1 when the files differ, which here they always do.
            output_within(git(&path).arg("diff").args(flags).args(["--no-index", "--", "/dev/null", &file]), GIT_LIMIT)
        } else {
            output_within(git(&path).arg("diff").args(flags).args(["HEAD", "--", &file]), GIT_LIMIT)
                .filter(|o| o.status.success())
                // A repository without a commit yet has no HEAD: show what is staged instead.
                .or_else(|| output_within(git(&path).arg("diff").args(flags).args(["--cached", "--", &file]), GIT_LIMIT))
        }
        .ok_or("git took too long")?;
        let mut text = String::from_utf8_lossy(&output.stdout).into_owned();
        if text.len() > DIFF_LIMIT {
            let mut cut = DIFF_LIMIT;
            while !text.is_char_boundary(cut) {
                cut -= 1;
            }
            text.truncate(cut);
            text.push_str("\n… diff cut here, it is too long to show\n");
        }
        Ok(text)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Throws away a file's changes: a tracked file goes back to the last commit (a renamed
/// one to its old name), an untracked one is deleted.
#[tauri::command]
pub async fn git_discard(path: String, file: String, from: Option<String>, untracked: bool) -> Result<(), String> {
    inside(&file)?;
    if let Some(from) = &from {
        inside(from)?;
    }
    tauri::async_runtime::spawn_blocking(move || {
        if untracked {
            let repo = Path::new(&path).canonicalize().map_err(|e| e.to_string())?;
            let target = repo.join(&file).canonicalize().map_err(|e| e.to_string())?;
            // A symlink inside the repository could point anywhere; only a file inside it goes.
            if !target.starts_with(&repo) || !target.is_file() {
                return Err(format!("Not a file inside the repository: {file}"));
            }
            return std::fs::remove_file(target).map_err(|e| e.to_string());
        }
        let mut cmd = command("git");
        cmd.args(["-C", &path, "restore", "--source=HEAD", "--staged", "--worktree", "--", &file]);
        if let Some(from) = &from {
            cmd.arg(from);
        }
        let output = output_within(&mut cmd, GIT_LIMIT).ok_or("git took too long")?;
        if output.status.success() { Ok(()) } else { Err(error_text(&output)) }
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Stages every change and commits it, running the repository's hooks as a commit from the shell would.
#[tauri::command]
pub async fn git_commit_all(path: String, message: String) -> Result<(), String> {
    if message.trim().is_empty() {
        return Err("Write a commit message first.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let add = output_within(command("git").args(["-C", &path, "add", "--all"]), GIT_LIMIT).ok_or("git add took too long")?;
        if !add.status.success() {
            return Err(error_text(&add));
        }
        let commit = output_within(command("git").args(["-C", &path, "commit", "--message", &message]), COMMIT_LIMIT)
            .ok_or("git commit took too long")?;
        if commit.status.success() {
            Ok(())
        } else {
            // A failing hook often prints to stdout.
            let mut text = error_text(&commit);
            let out = String::from_utf8_lossy(&commit.stdout);
            if !out.trim().is_empty() {
                text = format!("{}\n{}", out.trim(), text);
            }
            Err(text)
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn status_entries_are_parsed() {
        let text = " M src/a.ts\0R  new.ts\0old.ts\0?? notes.md\0UU both.ts\0A  added.rs\0";
        let changes = parse_status(text);
        let summary: Vec<(&str, &str, Option<&str>)> =
            changes.iter().map(|c| (c.status.as_str(), c.file.as_str(), c.from.as_deref())).collect();
        assert_eq!(
            summary,
            vec![
                ("M", "src/a.ts", None),
                ("R", "new.ts", Some("old.ts")),
                ("?", "notes.md", None),
                ("U", "both.ts", None),
                ("A", "added.rs", None),
            ]
        );
    }

    #[test]
    fn paths_out_of_the_repository_are_refused() {
        assert!(inside("src/a.ts").is_ok());
        assert!(inside("../secret").is_err());
        assert!(inside("/etc/passwd").is_err());
        assert!(inside("a/../../b").is_err());
        assert!(inside("").is_err());
    }
}
