use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

use crate::projects;
use crate::tasks::Task;

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// Folders scanned for projects.
    pub roots: Vec<String>,
    /// Editor id from `detect_editors`, or `custom:<command>`. `None` picks the first one detected.
    pub editor: Option<String>,
    /// Command the agent button runs. `None` picks the first agent detected; an empty string hides the button.
    pub agent: Option<String>,
    /// Per-project editor, keyed by project path.
    pub editor_by_project: HashMap<String, String>,
    /// What the Run button starts, keyed by project path. A project missing here
    /// runs the tasks suggested from its files.
    pub run_by_project: HashMap<String, Vec<Task>>,
    /// Sidebar folders the user made, in sidebar order.
    pub folders: Vec<Folder>,
    /// Paths of the projects the user took out of the main sidebar list.
    pub hidden: Vec<String>,
    /// Font the terminals use first, falling back to the built-in list. `None`: the built-in list.
    pub terminal_font: Option<String>,
    /// Terminal text size in points. `None`: the default size.
    pub terminal_font_size: Option<f32>,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Folder {
    pub id: String,
    pub name: String,
    /// Paths of the projects in it, in display order.
    pub projects: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadedSettings {
    settings: Settings,
    /// True when no settings file exists yet, so the app shows onboarding.
    first_run: bool,
}

fn settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    Ok(dir.join("settings.json"))
}

#[tauri::command]
pub fn get_settings(app: AppHandle) -> Result<LoadedSettings, String> {
    let path = settings_path(&app)?;
    match std::fs::read_to_string(&path) {
        Ok(text) => {
            let settings = serde_json::from_str(&text).unwrap_or_else(|_| {
                // The next save would overwrite a file that doesn't parse (a typo from a
                // hand edit), losing everything in it. Keep a copy to recover from.
                let _ = std::fs::copy(&path, path.with_extension("json.bak"));
                Settings::default()
            });
            Ok(LoadedSettings { settings, first_run: false })
        }
        Err(_) => Ok(LoadedSettings { settings: Settings::default(), first_run: true }),
    }
}

#[tauri::command]
pub fn save_settings(app: AppHandle, settings: Settings) -> Result<(), String> {
    let path = settings_path(&app)?;
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let text = serde_json::to_string_pretty(&settings).map_err(|e| e.to_string())?;
    // Write a sibling and rename it over the old file, so a crash mid-write can't leave half a file.
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, text).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &path).map_err(|e| e.to_string())
}

/// Folders worth offering on first run: any top-level folder in the home
/// directory that holds at least two projects, plus the default clone folders of
/// GitHub Desktop and Visual Studio when they exist.
#[tauri::command]
pub async fn suggested_roots() -> Vec<String> {
    let Some(home) = home_dir() else { return Vec::new() };
    let mut out: Vec<String> = Vec::new();

    const SKIP: &[&str] = &[
        "Library", "Applications", "Desktop", "Downloads", "Movies", "Music", "Pictures",
        "Public", "AppData", "OneDrive", "Dropbox", "Google Drive",
    ];
    if let Ok(entries) = std::fs::read_dir(&home) {
        let mut dirs: Vec<PathBuf> = entries
            .flatten()
            .filter(|e| e.file_type().map(|t| t.is_dir()).unwrap_or(false))
            .map(|e| e.path())
            .filter(|p| {
                let name = p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                !name.starts_with('.') && !SKIP.contains(&name.as_str())
            })
            .collect();
        dirs.sort();
        for dir in dirs {
            if projects::count_projects(&dir, 2, 2) >= 2 {
                out.push(dir.to_string_lossy().into_owned());
            }
        }
    }

    for extra in ["Documents/GitHub", "source/repos"] {
        let dir = home.join(extra);
        if dir.is_dir() && !out.iter().any(|o| Path::new(o) == dir) {
            out.push(dir.to_string_lossy().into_owned());
        }
    }
    out
}

pub fn home_dir() -> Option<PathBuf> {
    std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(PathBuf::from)
}
