use serde::Serialize;
use std::path::PathBuf;

use crate::process::command;
use crate::settings::home_dir;

struct EditorDef {
    id: &'static str,
    name: &'static str,
    /// macOS app bundle names, without `.app`.
    mac_apps: &'static [&'static str],
    /// Command-line launchers, used on Windows and Linux, and on macOS when no bundle is found.
    cli: &'static [&'static str],
    /// How the editor's launcher takes a line number.
    goto: Goto,
    /// The launcher inside the macOS bundle, for when it isn't on the PATH.
    mac_cli: Option<&'static str>,
}

#[derive(Clone, Copy, PartialEq)]
enum Goto {
    /// `code -g file:line:column`
    VsCode,
    /// `zed file:line:column`, `subl file:line:column`
    Suffix,
    /// `phpstorm --line N --column C file`
    JetBrains,
    /// No way to pass a line: the file opens at the top.
    None,
}

const EDITORS: &[EditorDef] = &[
    EditorDef { id: "vscode", name: "VS Code", mac_apps: &["Visual Studio Code"], cli: &["code"], goto: Goto::VsCode, mac_cli: Some("Contents/Resources/app/bin/code") },
    EditorDef { id: "cursor", name: "Cursor", mac_apps: &["Cursor"], cli: &["cursor"], goto: Goto::VsCode, mac_cli: Some("Contents/Resources/app/bin/cursor") },
    EditorDef { id: "windsurf", name: "Windsurf", mac_apps: &["Windsurf"], cli: &["windsurf"], goto: Goto::VsCode, mac_cli: Some("Contents/Resources/app/bin/windsurf") },
    EditorDef { id: "zed", name: "Zed", mac_apps: &["Zed"], cli: &["zed"], goto: Goto::Suffix, mac_cli: Some("Contents/MacOS/cli") },
    EditorDef { id: "phpstorm", name: "PhpStorm", mac_apps: &["PhpStorm"], cli: &["phpstorm", "phpstorm64"], goto: Goto::JetBrains, mac_cli: None },
    EditorDef { id: "webstorm", name: "WebStorm", mac_apps: &["WebStorm"], cli: &["webstorm", "webstorm64"], goto: Goto::JetBrains, mac_cli: None },
    EditorDef {
        id: "intellij",
        name: "IntelliJ IDEA",
        mac_apps: &["IntelliJ IDEA", "IntelliJ IDEA Ultimate", "IntelliJ IDEA CE"],
        cli: &["idea", "idea64"],
        goto: Goto::JetBrains,
        mac_cli: None,
    },
    EditorDef { id: "pycharm", name: "PyCharm", mac_apps: &["PyCharm", "PyCharm Professional Edition", "PyCharm CE"], cli: &["pycharm", "pycharm64"], goto: Goto::JetBrains, mac_cli: None },
    EditorDef { id: "goland", name: "GoLand", mac_apps: &["GoLand"], cli: &["goland", "goland64"], goto: Goto::JetBrains, mac_cli: None },
    EditorDef { id: "rustrover", name: "RustRover", mac_apps: &["RustRover"], cli: &["rustrover", "rustrover64"], goto: Goto::JetBrains, mac_cli: None },
    EditorDef { id: "rubymine", name: "RubyMine", mac_apps: &["RubyMine"], cli: &["rubymine", "rubymine64"], goto: Goto::JetBrains, mac_cli: None },
    EditorDef { id: "rider", name: "Rider", mac_apps: &["Rider"], cli: &["rider", "rider64"], goto: Goto::JetBrains, mac_cli: None },
    EditorDef { id: "clion", name: "CLion", mac_apps: &["CLion"], cli: &["clion", "clion64"], goto: Goto::JetBrains, mac_cli: None },
    EditorDef { id: "sublime", name: "Sublime Text", mac_apps: &["Sublime Text"], cli: &["subl"], goto: Goto::Suffix, mac_cli: Some("Contents/SharedSupport/bin/subl") },
    EditorDef { id: "nova", name: "Nova", mac_apps: &["Nova"], cli: &[], goto: Goto::None, mac_cli: None },
];

/// AI coding CLIs the agent button can start, as (command, display name).
const AGENTS: &[(&str, &str)] = &[
    ("claude", "Claude"),
    ("codex", "Codex"),
    ("gemini", "Gemini"),
    ("opencode", "OpenCode"),
    ("amp", "Amp"),
    ("cursor-agent", "Cursor Agent"),
    ("copilot", "Copilot"),
    ("aider", "Aider"),
];

#[derive(Serialize)]
pub struct Tool {
    id: String,
    name: String,
}

fn mac_bundle(name: &str) -> Option<PathBuf> {
    if !cfg!(target_os = "macos") {
        return None;
    }
    let file = format!("{name}.app");
    let mut dirs = vec![PathBuf::from("/Applications")];
    if let Some(home) = home_dir() {
        dirs.push(home.join("Applications"));
        // Older JetBrains Toolbox installs.
        dirs.push(home.join("Applications/JetBrains Toolbox"));
    }
    dirs.into_iter().map(|d| d.join(&file)).find(|p| p.exists())
}

fn find_cli(names: &[&str]) -> Option<PathBuf> {
    names.iter().find_map(|n| which::which(n).ok())
}

#[tauri::command]
pub async fn detect_editors() -> Vec<Tool> {
    EDITORS
        .iter()
        .filter(|e| e.mac_apps.iter().any(|a| mac_bundle(a).is_some()) || find_cli(e.cli).is_some())
        .map(|e| Tool { id: e.id.into(), name: e.name.into() })
        .collect()
}

#[tauri::command]
pub async fn detect_agents() -> Vec<Tool> {
    AGENTS
        .iter()
        .filter(|(cmd, _)| which::which(cmd).is_ok())
        .map(|(cmd, name)| Tool { id: (*cmd).into(), name: (*name).into() })
        .collect()
}

/// Opens `path` in an editor. `editor` is an id from `detect_editors`, or
/// `custom:<command>` where `{path}` in the command stands for the project path
/// (appended at the end when absent).
#[tauri::command]
pub fn open_in_editor(editor: String, path: String) -> Result<(), String> {
    if let Some(template) = editor.strip_prefix("custom:") {
        let mut parts: Vec<String> = template.split_whitespace().map(String::from).collect();
        if parts.is_empty() {
            return Err("The custom editor command is empty.".into());
        }
        if parts.iter().any(|p| p.contains("{path}")) {
            parts.iter_mut().for_each(|p| *p = p.replace("{path}", &path));
        } else {
            parts.push(path);
        }
        return spawn(command(program(&parts[0])).args(&parts[1..]));
    }

    let def = EDITORS.iter().find(|e| e.id == editor).ok_or_else(|| format!("Unknown editor: {editor}"))?;
    if let Some(bundle) = def.mac_apps.iter().find_map(|a| mac_bundle(a)) {
        return spawn(command("open").arg("-a").arg(bundle).arg(&path));
    }
    let cli = find_cli(def.cli).ok_or_else(|| format!("{} isn't installed.", def.name))?;
    spawn(command(cli).arg(&path))
}

/// Opens one file in an editor, at a line and column when the editor can take them.
/// `editor` is as in `open_in_editor`; a custom command may use `{file}`, `{line}`
/// and `{column}`, and gets the file appended when it names none of them.
/// Replaces each placeholder in one pass, so a file path that itself contains
/// `{line}` keeps it rather than having it replaced too.
fn fill(template: &str, values: &[(&str, &str)]) -> String {
    let mut out = String::new();
    let mut rest = template;
    'scan: while !rest.is_empty() {
        for (key, value) in values {
            if let Some(after) = rest.strip_prefix(key) {
                out.push_str(value);
                rest = after;
                continue 'scan;
            }
        }
        let mut chars = rest.chars();
        out.extend(chars.next());
        rest = chars.as_str();
    }
    out
}

#[tauri::command]
pub fn open_file_in_editor(editor: String, file: String, line: Option<u32>, column: Option<u32>) -> Result<(), String> {
    let line_s = line.unwrap_or(1).to_string();
    let col_s = column.unwrap_or(1).to_string();

    if let Some(template) = editor.strip_prefix("custom:") {
        let mut parts: Vec<String> = template.split_whitespace().map(String::from).collect();
        if parts.is_empty() {
            return Err("The custom editor command is empty.".into());
        }
        let names_file = parts.iter().any(|p| p.contains("{file}") || p.contains("{path}"));
        for p in parts.iter_mut() {
            *p = fill(p, &[("{file}", &file), ("{path}", &file), ("{line}", &line_s), ("{column}", &col_s)]);
        }
        if !names_file {
            parts.push(file);
        }
        return spawn(command(program(&parts[0])).args(&parts[1..]));
    }

    let def = EDITORS.iter().find(|e| e.id == editor).ok_or_else(|| format!("Unknown editor: {editor}"))?;
    let bundle = def.mac_apps.iter().find_map(|a| mac_bundle(a));
    let goto = if line.is_some() { def.goto } else { Goto::None };

    // Without its CLI, a JetBrains IDE on macOS only gets a line number as a launch
    // argument. `open -n` starts a new process with those arguments, and the IDE
    // passes them on to the instance already running.
    if goto == Goto::JetBrains && find_cli(def.cli).is_none() {
        if let Some(bundle) = &bundle {
            return spawn(command("open").args(["-na"]).arg(bundle).args(["--args", "--line", &line_s, "--column", &col_s, &file]));
        }
    }

    let cli = find_cli(def.cli).or_else(|| {
        let inner = bundle.as_ref()?.join(def.mac_cli?);
        inner.exists().then_some(inner)
    });
    match (goto, cli) {
        (Goto::VsCode, Some(cli)) => spawn(command(cli).args(["-g", &format!("{file}:{line_s}:{col_s}")])),
        (Goto::Suffix, Some(cli)) => spawn(command(cli).arg(format!("{file}:{line_s}:{col_s}"))),
        (Goto::JetBrains, Some(cli)) => spawn(command(cli).args(["--line", &line_s, "--column", &col_s, &file])),
        (_, Some(cli)) => spawn(command(cli).arg(&file)),
        (_, None) => match bundle {
            Some(bundle) => spawn(command("open").arg("-a").arg(bundle).arg(&file)),
            None => Err(format!("{} isn't installed.", def.name)),
        },
    }
}

/// Starts a launcher and collects its exit on another thread, so finished launchers
/// don't pile up as zombie processes.
fn spawn(cmd: &mut std::process::Command) -> Result<(), String> {
    let mut child = cmd.spawn().map_err(|e| e.to_string())?;
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

/// The program a custom command names. On Windows editor CLIs are `.cmd` scripts,
/// which `Command::new` doesn't find by bare name; `which` searches PATHEXT for them.
fn program(name: &str) -> PathBuf {
    which::which(name).unwrap_or_else(|_| PathBuf::from(name))
}

/// Turns a path printed in a terminal into a file on disk, or `None` when there is
/// none. Relative paths are read from the project folder. Paths printed inside a
/// container or VM (`/var/www/html/app/User.php`) rarely exist on the host, so
/// when an absolute path is missing, its tail is tried against the project folder,
/// longest first.
#[tauri::command]
pub async fn resolve_file(project: String, candidate: String) -> Option<String> {
    resolve(project, candidate)
}

fn resolve(project: String, candidate: String) -> Option<String> {
    let project = std::path::Path::new(&project);
    let mut text = candidate.trim().trim_start_matches("file://").to_string();
    if let Some(rest) = text.strip_prefix("~/") {
        text = home_dir()?.join(rest).to_string_lossy().into_owned();
    }
    let path = std::path::Path::new(&text);
    let is_file = |p: &std::path::Path| p.is_file().then(|| p.to_string_lossy().into_owned());

    if path.is_absolute() {
        if let Some(found) = is_file(path) {
            return Some(found);
        }
        let parts: Vec<_> = path.components().filter(|c| matches!(c, std::path::Component::Normal(_))).collect();
        // Keep at least two segments, so a bare `index.php` doesn't match some other one.
        return (0..parts.len().saturating_sub(1)).find_map(|skip| {
            let tail: PathBuf = parts[skip..].iter().collect();
            is_file(&project.join(tail))
        });
    }

    is_file(&project.join(path)).or_else(|| {
        // `git diff` prints paths as `a/src/x.ts` and `b/src/x.ts`.
        let stripped = text.strip_prefix("a/").or_else(|| text.strip_prefix("b/"))?;
        is_file(&project.join(stripped))
    })
}

#[cfg(test)]
mod tests {
    use super::{fill, resolve};

    #[test]
    fn placeholders_in_the_file_path_are_left_alone() {
        let values = [("{file}", "/p/{line}.ts"), ("{line}", "7")];
        assert_eq!(fill("--goto={file}:{line}", &values), "--goto=/p/{line}.ts:7");
    }

    #[test]
    fn resolves_relative_container_and_diff_paths() {
        let root = std::env::temp_dir().join(format!("almirante-resolve-{}", std::process::id()));
        std::fs::create_dir_all(root.join("app/Models")).unwrap();
        std::fs::write(root.join("app/Models/User.php"), "").unwrap();
        let project = root.to_string_lossy().into_owned();
        let expect = Some(root.join("app/Models/User.php").to_string_lossy().into_owned());

        assert_eq!(resolve(project.clone(), "app/Models/User.php".into()), expect);
        assert_eq!(resolve(project.clone(), "b/app/Models/User.php".into()), expect);
        assert_eq!(resolve(project.clone(), "/var/www/html/app/Models/User.php".into()), expect);
        assert_eq!(resolve(project.clone(), "/elsewhere/User.php".into()), None);
        assert_eq!(resolve(project, "missing.php".into()), None);
        std::fs::remove_dir_all(root).unwrap();
    }
}
