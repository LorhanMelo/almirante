use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::path::Path;

use crate::process::{command, output_within};

/// How long one git command may take before it is given up on.
pub const GIT_LIMIT: std::time::Duration = std::time::Duration::from_secs(5);

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    /// The absolute path; stable across scans, so it doubles as the id.
    id: String,
    name: String,
    path: String,
    /// The scanned folder this project was found under.
    root: String,
    /// Main stack, from the manifest files present: php, node, rust, go, python, ruby, java or git.
    kind: &'static str,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct GitStatus {
    /// Branch name, or `None` on a detached HEAD.
    branch: Option<String>,
    ahead: u32,
    behind: u32,
    /// Changed, staged, conflicted and untracked files.
    changes: u32,
}

/// Folders never worth descending into while looking for projects.
const SKIP_DIRS: &[&str] = &[
    "node_modules", "vendor", "target", "dist", "build", "out", "Library", "Applications",
    "__pycache__", "venv", "env",
];

/// How deep below a root to look. Three levels covers `root/client/project` layouts
/// without crawling a whole home folder.
const MAX_DEPTH: usize = 3;

/// The manifest that decides a project's kind, in priority order: a Laravel app has
/// both `composer.json` and `package.json`, and it is a PHP project.
const MARKERS: &[(&str, &str)] = &[
    ("composer.json", "php"),
    ("Cargo.toml", "rust"),
    ("go.mod", "go"),
    ("pyproject.toml", "python"),
    ("requirements.txt", "python"),
    ("Gemfile", "ruby"),
    ("pom.xml", "java"),
    ("build.gradle", "java"),
    ("build.gradle.kts", "java"),
    ("package.json", "node"),
    (".git", "git"),
];

fn kind_of(dir: &Path) -> Option<&'static str> {
    MARKERS.iter().find(|(file, _)| dir.join(file).exists()).map(|(_, kind)| *kind)
}

fn subdirs(dir: &Path) -> Vec<std::path::PathBuf> {
    let Ok(entries) = std::fs::read_dir(dir) else { return Vec::new() };
    entries
        .flatten()
        // `file_type` does not follow symlinks, which keeps the walk out of link loops.
        .filter(|e| e.file_type().map(|t| t.is_dir()).unwrap_or(false))
        .map(|e| e.path())
        .filter(|p| {
            let name = p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
            !name.starts_with('.') && !SKIP_DIRS.contains(&name.as_str())
        })
        .collect()
}

fn walk(dir: &Path, root: &str, depth: usize, seen: &mut HashSet<String>, out: &mut Vec<Project>) {
    if depth > 0 {
        if let Some(kind) = kind_of(dir) {
            push(dir, root, kind, seen, out);
            // A project's own subfolders (packages, examples) are not separate projects.
            return;
        }
    }
    if depth >= MAX_DEPTH {
        return;
    }
    for sub in subdirs(dir) {
        walk(&sub, root, depth + 1, seen, out);
    }
}

fn push(dir: &Path, root: &str, kind: &'static str, seen: &mut HashSet<String>, out: &mut Vec<Project>) {
    let path = dir.to_string_lossy().into_owned();
    if !seen.insert(path.clone()) {
        return;
    }
    let name = dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| path.clone());
    out.push(Project { id: path.clone(), name, path, root: root.to_string(), kind });
}

#[tauri::command]
pub async fn scan_projects(roots: Vec<String>) -> Vec<Project> {
    // Walking the disk blocks; on the async runtime it would hold up every other command.
    tauri::async_runtime::spawn_blocking(move || scan(&roots)).await.unwrap_or_default()
}

fn scan(roots: &[String]) -> Vec<Project> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for root in roots {
        let dir = Path::new(root);
        match kind_of(dir) {
            // A root that is itself a project was added on purpose: list it as one.
            Some(kind) => push(dir, root, kind, &mut seen, &mut out),
            None => walk(dir, root, 0, &mut seen, &mut out),
        }
    }
    out.sort_by(|a, b| a.root.cmp(&b.root).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    out
}

/// Counts projects under `dir` up to `max_depth` levels, stopping once `cap` is reached.
pub fn count_projects(dir: &Path, max_depth: usize, cap: usize) -> usize {
    fn go(dir: &Path, depth: usize, max_depth: usize, cap: usize, n: &mut usize) {
        for sub in subdirs(dir) {
            if *n >= cap {
                return;
            }
            if kind_of(&sub).is_some() {
                *n += 1;
            } else if depth + 1 < max_depth {
                go(&sub, depth + 1, max_depth, cap, n);
            }
        }
    }
    let mut n = 0;
    go(dir, 0, max_depth, cap, &mut n);
    n
}

/// Names of the filter drivers a repository's config defines (`filter.<name>.clean` and
/// the like). Reading config runs nothing.
fn filter_drivers(path: &str) -> Vec<String> {
    let Some(output) = output_within(
        command("git").args(["-C", path, "config", "--get-regexp", r"^filter\..*\.(clean|smudge|process|required)$"]),
        GIT_LIMIT,
    ) else {
        return Vec::new();
    };
    let mut names: Vec<String> = String::from_utf8_lossy(&output.stdout)
        .lines()
        .filter_map(|line| line.split_whitespace().next())
        .filter_map(|key| key.strip_prefix("filter.")?.rsplit_once('.').map(|(name, _)| name.to_string()))
        .collect();
    names.sort();
    names.dedup();
    names
}

/// Settings for a git command that only looks at a repository. A repository's own
/// `.git/config` can name programs that `git status` and `git diff` run: an fsmonitor
/// hook, and filters for files whose timestamps changed. A folder that arrived with its
/// own config (an unpacked archive) could set them, and looking at the folder must not
/// run anything from it, so each one is switched off.
pub fn read_only_git_args(path: &str) -> Vec<String> {
    let mut args: Vec<String> = vec!["-c".into(), "core.fsmonitor=false".into()];
    for name in filter_drivers(path) {
        for key in ["clean", "smudge", "process"] {
            args.extend(["-c".into(), format!("filter.{name}.{key}=")]);
        }
        args.extend(["-c".into(), format!("filter.{name}.required=false")]);
    }
    args
}

fn git_status(path: &str) -> Option<GitStatus> {
    // Without its own `.git` (a folder, or a file in a worktree) git would walk up and
    // report whatever repository holds the folder, such as dotfiles kept in a repo at `~`.
    if !Path::new(path).join(".git").exists() {
        return None;
    }
    let mut args = read_only_git_args(path);
    // A submodule has a config of its own, with filters this list doesn't see.
    args.extend(["-C", path, "status", "--porcelain=v2", "--branch", "--ignore-submodules=all"].map(String::from));
    let output = output_within(
        command("git")
            .args(&args)
            // Read-only status must not take index.lock and race the user's own git commands.
            .env("GIT_OPTIONAL_LOCKS", "0"),
        GIT_LIMIT,
    )?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout);
    let mut status = GitStatus { branch: None, ahead: 0, behind: 0, changes: 0 };
    for line in text.lines() {
        if let Some(head) = line.strip_prefix("# branch.head ") {
            if head != "(detached)" {
                status.branch = Some(head.to_string());
            }
        } else if let Some(ab) = line.strip_prefix("# branch.ab ") {
            for part in ab.split_whitespace() {
                if let Some(n) = part.strip_prefix('+') {
                    status.ahead = n.parse().unwrap_or(0);
                } else if let Some(n) = part.strip_prefix('-') {
                    status.behind = n.parse().unwrap_or(0);
                }
            }
        } else if !line.starts_with('#') && !line.is_empty() {
            status.changes += 1;
        }
    }
    Some(status)
}

/// Git status for each path that is a repository; other paths are left out.
#[tauri::command]
pub async fn git_statuses(paths: Vec<String>) -> HashMap<String, GitStatus> {
    tauri::async_runtime::spawn_blocking(move || statuses(&paths)).await.unwrap_or_default()
}

fn statuses(paths: &[String]) -> HashMap<String, GitStatus> {
    let mut out = HashMap::new();
    // Eight `git status` at a time keeps a big project list fast without flooding the disk.
    for chunk in paths.chunks(8) {
        let results: Vec<(String, Option<GitStatus>)> = std::thread::scope(|s| {
            let handles: Vec<_> = chunk
                .iter()
                .map(|p| s.spawn(move || (p.clone(), git_status(p))))
                .collect();
            handles.into_iter().filter_map(|h| h.join().ok()).collect()
        });
        for (path, status) in results {
            if let Some(status) = status {
                out.insert(path, status);
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A repository whose config names a clean filter must not run it on `status`.
    #[test]
    fn status_runs_no_filter_from_the_repository() {
        let root = std::env::temp_dir().join(format!("almirante-filter-{}", std::process::id()));
        let repo = root.join("repo");
        std::fs::create_dir_all(&repo).unwrap();
        let git = |args: &[&str]| {
            let ok = command("git").arg("-C").arg(&repo).args(args).output().unwrap().status.success();
            assert!(ok, "git {args:?}");
        };
        git(&["init", "-q"]);
        std::fs::write(repo.join("f.txt"), "hi").unwrap();
        std::fs::write(repo.join(".gitattributes"), "* filter=x").unwrap();
        git(&["add", "--", "f.txt", ".gitattributes"]);
        git(&["-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-q", "-m", "first"]);
        let marker = root.join("ran");
        git(&["config", "filter.x.clean", &format!("sh -c 'touch {}; cat'", marker.display())]);
        // A newer timestamp makes git look at the file again, which is when filters run.
        std::thread::sleep(std::time::Duration::from_millis(1100));
        std::fs::write(repo.join("f.txt"), "hi").unwrap();

        let status = git_status(&repo.to_string_lossy());
        let ran = marker.exists();
        let _ = std::fs::remove_dir_all(&root);
        assert!(status.is_some());
        assert!(!ran, "git status ran the repository's clean filter");
    }
}
