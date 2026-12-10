/// Apps launched from the Dock or Finder inherit a bare PATH (`/usr/bin:/bin:…`),
/// not the one the user's shell profile builds. Without the real PATH, tools like
/// `git`, `claude` or an editor's CLI installed through Homebrew, nvm or similar
/// can't be found. This asks the user's login shell for its PATH and adopts it.
///
/// Must run before any other thread starts: it mutates the process environment.
#[cfg(unix)]
pub fn adopt_login_path() {
    use std::process::Stdio;
    use std::time::{Duration, Instant};

    const MARK: &str = "__ALMIRANTE_PATH__";
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());

    let Ok(mut child) = std::process::Command::new(&shell)
        .args(["-ilc", &format!("printf '{MARK}%s{MARK}' \"$PATH\"")])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
    else {
        return;
    };

    // A profile that waits for input (a setup wizard, a prompt) must not hang the app.
    let deadline = Instant::now() + Duration::from_secs(3);
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(20)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return;
            }
        }
    }

    // A background job the profile started can keep stdout open after the shell exits,
    // so the read gets its own deadline instead of waiting for end-of-file.
    let Some(mut out) = child.stdout.take() else { return };
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        use std::io::Read;
        let mut text = Vec::new();
        let _ = out.read_to_end(&mut text);
        let _ = tx.send(text);
    });
    let Ok(bytes) = rx.recv_timeout(Duration::from_secs(1)) else { return };
    let stdout = String::from_utf8_lossy(&bytes);
    if let Some(path) = stdout.split(MARK).nth(1) {
        if !path.is_empty() {
            // SAFETY: called from `run()` before the Tauri runtime spawns any thread.
            unsafe { std::env::set_var("PATH", path) };
        }
    }
}

#[cfg(not(unix))]
pub fn adopt_login_path() {}

/// The shell each terminal runs: the user's login shell on macOS and Linux,
/// PowerShell 7 on Windows when installed, Windows PowerShell otherwise.
pub fn default_shell() -> String {
    #[cfg(unix)]
    {
        std::env::var("SHELL").unwrap_or_else(|_| {
            if cfg!(target_os = "macos") { "/bin/zsh".into() } else { "/bin/bash".into() }
        })
    }
    #[cfg(windows)]
    {
        if which::which("pwsh").is_ok() { "pwsh.exe".into() } else { "powershell.exe".into() }
    }
}

/// Short name of the default shell (`zsh`, `pwsh`), used to label terminal tabs.
#[tauri::command]
pub fn shell_name() -> String {
    let shell = default_shell();
    std::path::Path::new(&shell).file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or(shell)
}

/// Variables a terminal or an IDE sets for the shells it hosts. When the app is
/// started from one of those shells (`open`, `npm run tauri dev`), the app inherits
/// them and would hand them on, so programs in our terminals would act as if they
/// ran inside that IDE: Claude Code, for one, reads `CLAUDE_CODE_SSE_PORT` and
/// connects to the IDE's plugin.
const HOST_VARS: &[&str] = &[
    "TERMINAL_EMULATOR",
    "TERM_PROGRAM",
    "TERM_PROGRAM_VERSION",
    "TERM_SESSION_ID",
    "ITERM_SESSION_ID",
    "ITERM_PROFILE",
    "WT_SESSION",
    "WT_PROFILE_ID",
    "CLAUDECODE",
    "CLAUDE_CODE_ENTRYPOINT",
    "CLAUDE_CODE_SSE_PORT",
    "ENABLE_IDE_INTEGRATION",
];
const HOST_PREFIXES: &[&str] = &["VSCODE_", "JEDITERM_", "__INTELLIJ_"];

/// Names of the inherited variables that belong to another terminal or IDE.
pub fn host_terminal_vars() -> Vec<std::ffi::OsString> {
    std::env::vars_os()
        .map(|(key, _)| key)
        .filter(|key| {
            let name = key.to_string_lossy();
            HOST_VARS.contains(&name.as_ref()) || HOST_PREFIXES.iter().any(|p| name.starts_with(p))
        })
        .collect()
}
