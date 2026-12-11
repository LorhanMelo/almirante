mod changes;
mod menu;
mod process;
mod projects;
mod pty;
mod settings;
mod shell_env;
mod tasks;
mod tools;
mod tray;

use tauri::{Manager, RunEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    shell_env::adopt_login_path();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        // The window only ever shows the app's own pages. Without this, a URL dropped on
        // the window, or any other way of navigating, would replace the app with that
        // page (it would get no access to the app's commands, but could pose as it).
        .plugin(
            tauri::plugin::Builder::<tauri::Wry, ()>::new("navigation-guard")
                .on_navigation(|_, url| {
                    url.scheme() == "tauri"
                        || url.host_str() == Some("tauri.localhost")
                        || (cfg!(debug_assertions) && url.host_str() == Some("localhost"))
                })
                .build(),
        )
        .manage(pty::PtyState::default())
        .manage(tray::TrayState::default())
        .setup(|app| {
            menu::install(app)?;
            // Linux trays need an AppIndicator library the system may not have, and the
            // tray library panics without it, so Linux goes without.
            #[cfg(not(target_os = "linux"))]
            if let Err(err) = tray::install(app.handle()) {
                eprintln!("No menu-bar icon: {err}");
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the window only hides it while the app stays reachable: from the
            // Dock on macOS, from the tray icon elsewhere. Terminals keep running, and
            // quitting ends everything. Without either, closing the window quits.
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let reachable = cfg!(target_os = "macos") || window.state::<tray::TrayState>().0.load(std::sync::atomic::Ordering::Relaxed);
                if reachable {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            settings::get_settings,
            settings::save_settings,
            settings::suggested_roots,
            projects::scan_projects,
            projects::git_statuses,
            changes::git_worktrees,
            changes::git_changes,
            changes::git_diff,
            changes::git_discard,
            changes::git_commit_all,
            tools::detect_editors,
            tools::detect_agents,
            tools::open_in_editor,
            tools::open_file_in_editor,
            tools::resolve_file,
            tasks::project_tasks,
            shell_env::shell_name,
            pty::pty_spawn,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_busy,
            pty::pty_kill,
            tray::update_tray,
        ])
        .build(tauri::generate_context!())
        .expect("error while building the app");

    app.run(|_app, event| match event {
        #[cfg(target_os = "macos")]
        RunEvent::Reopen { .. } => menu::show_main_window(_app),
        RunEvent::Exit => _app.state::<pty::PtyState>().kill_all(),
        _ => {}
    });
}
