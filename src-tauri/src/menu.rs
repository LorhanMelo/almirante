use tauri::{App, AppHandle, Manager};

/// On macOS, app shortcuts live in the menu bar, the way native apps define them.
/// Each custom item is forwarded to the web view as a `menu` event carrying its id.
/// Other platforms get no menu bar; the web view handles their shortcuts.
#[cfg(target_os = "macos")]
pub fn install(app: &App) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem as P, Submenu};
    use tauri::Emitter;

    let h = app.handle();
    let item = |id: &str, label: &str, accel: &str| MenuItem::with_id(h, id, label, true, Some(accel));
    let name = app.package_info().name.clone();

    let app_menu = Submenu::with_items(
        h,
        &name,
        true,
        &[
            &P::about(h, None, None)?,
            &P::separator(h)?,
            &item("settings", "Settings…", "Cmd+,")?,
            &P::separator(h)?,
            &P::services(h, None)?,
            &P::separator(h)?,
            &P::hide(h, None)?,
            &P::hide_others(h, None)?,
            &P::show_all(h, None)?,
            &P::separator(h)?,
            &P::quit(h, None)?,
        ],
    )?;
    let shell = Submenu::with_items(
        h,
        "Shell",
        true,
        &[
            &item("new-tab", "New Terminal", "Cmd+T")?,
            &item("new-agent", "New Agent Terminal", "Cmd+Shift+A")?,
            &item("split", "Split Pane", "Cmd+D")?,
            &P::separator(h)?,
            &item("run", "Run Project", "Cmd+R")?,
            &item("stop", "Stop Project", "Cmd+.")?,
            &P::separator(h)?,
            &item("close", "Close Terminal", "Cmd+W")?,
        ],
    )?;
    let edit = Submenu::with_items(
        h,
        "Edit",
        true,
        &[
            &P::undo(h, None)?,
            &P::redo(h, None)?,
            &P::separator(h)?,
            &P::cut(h, None)?,
            &P::copy(h, None)?,
            &P::paste(h, None)?,
            &P::select_all(h, None)?,
            &P::separator(h)?,
            &item("find", "Find…", "Cmd+F")?,
        ],
    )?;
    let view = Submenu::with_items(
        h,
        "View",
        true,
        &[
            &item("quick-open", "Go to Project…", "Cmd+K")?,
            &item("open-editor", "Open in Editor", "Cmd+O")?,
            &item("changes", "Show Changes", "Cmd+Shift+G")?,
            &P::separator(h)?,
            &item("next-tab", "Show Next Terminal", "Cmd+Shift+]")?,
            &item("prev-tab", "Show Previous Terminal", "Cmd+Shift+[")?,
            &P::separator(h)?,
            &item("refresh", "Refresh Projects", "Cmd+Shift+R")?,
            &P::separator(h)?,
            &item("zoom-in", "Bigger Text", "Cmd+=")?,
            &item("zoom-out", "Smaller Text", "Cmd+-")?,
            &item("zoom-reset", "Actual Size", "Cmd+0")?,
            &P::separator(h)?,
            &P::fullscreen(h, None)?,
        ],
    )?;
    let window = Submenu::with_items(
        h,
        "Window",
        true,
        &[
            &P::minimize(h, None)?,
            &P::maximize(h, None)?,
            &P::separator(h)?,
            // The stock Close Window item takes Cmd+W, which here closes a terminal.
            &item("close-window", "Close Window", "Cmd+Shift+W")?,
        ],
    )?;

    app.set_menu(Menu::with_items(h, &[&app_menu, &shell, &edit, &view, &window])?)?;
    app.on_menu_event(|app, event| {
        let id = event.id().0.as_str();
        if id.starts_with(crate::tray::ID_PREFIX) {
            // The tray icon's own handler takes these.
        } else if id == "close-window" {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.hide();
            }
        } else {
            let _ = app.emit("menu", id);
        }
    });
    Ok(())
}

#[cfg(not(target_os = "macos"))]
pub fn install(_app: &App) -> tauri::Result<()> {
    Ok(())
}

pub fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
    }
}
