//! The menu-bar icon (the notification area on Windows). Its menu lists the terminals
//! that are waiting for the user or working, so they can be reached from any app, and
//! it keeps the app reachable after its window is closed.

use serde::Deserialize;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::{AppHandle, Emitter, Manager};

const TRAY_ID: &str = "main";
/// Menu item ids from the tray start with this, so the app menu's handler can leave them alone.
pub const ID_PREFIX: &str = "tray-";
const TERMINAL_PREFIX: &str = "tray-terminal:";

/// Whether the icon is up. On Windows, without it, closing the window would leave no
/// way back to the running terminals, so there the window only hides when this is set.
#[derive(Default)]
pub struct TrayState(pub AtomicBool);

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrayEntry {
    project_id: String,
    tab_id: String,
    /// What the menu shows, such as `almirante: Claude`.
    label: String,
    /// True for a terminal waiting for the user, false for one working.
    waiting: bool,
}

// Linux has no tray icon (see `lib.rs`).
#[cfg_attr(target_os = "linux", allow(dead_code))]
pub fn install(app: &AppHandle) -> tauri::Result<()> {
    use tauri::tray::TrayIconBuilder;

    // macOS draws a template image in the menu bar's own colour, light or dark. Windows
    // doesn't, and a black glyph vanishes on a dark taskbar, so it gets the app icon.
    #[cfg(target_os = "macos")]
    let builder = TrayIconBuilder::with_id(TRAY_ID).icon_templated(tauri::image::Image::from_bytes(include_bytes!("../icons/tray.png"))?);
    #[cfg(not(target_os = "macos"))]
    let builder = TrayIconBuilder::with_id(TRAY_ID).icon(tauri::image::Image::from_bytes(include_bytes!("../icons/32x32.png"))?);

    builder
        .tooltip(app.package_info().name.clone())
        .menu(&menu(app, &[])?)
        // On Windows a left click opens the window, as notification-area icons do; the menu is on the right button.
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_menu_event(|app, event| {
            let id = event.id().0.as_str();
            if let Some(rest) = id.strip_prefix(TERMINAL_PREFIX) {
                if let Some((project_id, tab_id)) = rest.rsplit_once('\n') {
                    crate::menu::show_main_window(app);
                    let _ = app.emit("tray-open", (project_id, tab_id));
                }
            } else if id == "tray-show" {
                crate::menu::show_main_window(app);
            } else if id == "tray-quit" {
                app.exit(0);
            }
        })
        .on_tray_icon_event(|tray, event| {
            #[cfg(not(target_os = "macos"))]
            if let tauri::tray::TrayIconEvent::Click {
                button: tauri::tray::MouseButton::Left,
                button_state: tauri::tray::MouseButtonState::Up,
                ..
            } = event
            {
                crate::menu::show_main_window(tray.app_handle());
            }
            let _ = (tray, event);
        })
        .build(app)?;
    app.state::<TrayState>().0.store(true, Ordering::Relaxed);
    Ok(())
}

fn menu(app: &AppHandle, entries: &[TrayEntry]) -> tauri::Result<Menu<tauri::Wry>> {
    let menu = Menu::new(app)?;
    let waiting: Vec<_> = entries.iter().filter(|e| e.waiting).collect();
    let working: Vec<_> = entries.iter().filter(|e| !e.waiting).collect();
    for (title, group) in [("Waiting for you", &waiting), ("Working", &working)] {
        if group.is_empty() {
            continue;
        }
        menu.append(&MenuItem::with_id(app, format!("{ID_PREFIX}heading-{title}"), title, false, None::<&str>)?)?;
        for entry in group.iter() {
            let id = format!("{TERMINAL_PREFIX}{}\n{}", entry.project_id, entry.tab_id);
            menu.append(&MenuItem::with_id(app, id, &entry.label, true, None::<&str>)?)?;
        }
        menu.append(&PredefinedMenuItem::separator(app)?)?;
    }
    if entries.is_empty() {
        menu.append(&MenuItem::with_id(app, "tray-idle", "No agents working", false, None::<&str>)?)?;
        menu.append(&PredefinedMenuItem::separator(app)?)?;
    }
    let name = app.package_info().name.clone();
    menu.append(&MenuItem::with_id(app, "tray-show", format!("Show {name}"), true, None::<&str>)?)?;
    menu.append(&MenuItem::with_id(app, "tray-quit", format!("Quit {name}"), true, None::<&str>)?)?;
    Ok(menu)
}

/// Rebuilds the menu from the terminals the web view reports, and shows next to the
/// icon how many are waiting.
#[tauri::command]
pub fn update_tray(app: AppHandle, entries: Vec<TrayEntry>) -> Result<(), String> {
    let Some(tray) = app.tray_by_id(TRAY_ID) else {
        return Ok(());
    };
    tray.set_menu(Some(menu(&app, &entries).map_err(|e| e.to_string())?)).map_err(|e| e.to_string())?;
    let waiting = entries.iter().filter(|e| e.waiting).count();
    // The text next to the icon exists only in the macOS menu bar.
    #[cfg(target_os = "macos")]
    tray.set_title(if waiting > 0 { Some(waiting.to_string()) } else { None }).map_err(|e| e.to_string())?;
    let name = app.package_info().name.clone();
    let tooltip = if waiting > 0 { format!("{name}: {waiting} waiting for you") } else { name };
    tray.set_tooltip(Some(tooltip)).map_err(|e| e.to_string())?;
    Ok(())
}
