mod menu;
mod process;
mod projects;
mod pty;
mod settings;
mod shell_env;
mod tasks;
mod tools;

use tauri::{Manager, RunEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    shell_env::adopt_login_path();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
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
        .setup(|app| {
            menu::install(app)?;
            Ok(())
        })
        .on_window_event(|_window, _event| {
            // On macOS, closing the window only hides it: terminals keep running and
            // clicking the Dock icon brings it back. Quitting ends everything.
            #[cfg(target_os = "macos")]
            if let tauri::WindowEvent::CloseRequested { api, .. } = _event {
                api.prevent_close();
                let _ = _window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            settings::get_settings,
            settings::save_settings,
            settings::suggested_roots,
            projects::scan_projects,
            projects::git_statuses,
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
