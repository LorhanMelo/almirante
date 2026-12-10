use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::mpsc::{self, Sender};
use std::sync::Mutex;
use tauri::ipc::Channel;
use tauri::State;

use crate::shell_env::{default_shell, host_terminal_vars};

#[derive(Serialize, Clone)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum PtyEvent {
    Data { data: String },
    Exit,
}

struct Session {
    master: Box<dyn MasterPty + Send>,
    /// Input for the terminal, written by the session's own thread in the order sent.
    input: Sender<String>,
    child: Box<dyn Child + Send + Sync>,
}

/// Live terminal sessions. Closing a terminal, or quitting the app, hangs up its
/// shell and then kills it, which ends the shell and the programs it runs in the
/// foreground. A program that detached itself (`nohup`, a daemon) is left running.
#[derive(Default)]
pub struct PtyState {
    sessions: Mutex<HashMap<u32, Session>>,
    next_id: AtomicU32,
}

impl PtyState {
    /// Ends every shell before the app exits. Each kill can wait a moment for the
    /// shell to go after the hang-up, so they run side by side.
    pub fn kill_all(&self) {
        let sessions: Vec<Session> = self.sessions.lock().unwrap().drain().map(|(_, s)| s).collect();
        let handles: Vec<_> = sessions.into_iter().map(|s| std::thread::spawn(move || end(s))).collect();
        for handle in handles {
            let _ = handle.join();
        }
    }
}

/// Hangs up and kills a session's shell, then collects its exit status so it doesn't
/// linger as a zombie. `kill` can block for a moment, so callers run this off the UI thread.
fn end(mut session: Session) {
    let _ = session.child.kill();
    let _ = session.child.wait();
}

/// Splits off the longest valid UTF-8 prefix of `buf`, keeping a character cut
/// in half by the read boundary for the next read.
fn take_utf8(buf: &mut Vec<u8>) -> String {
    match std::str::from_utf8(buf) {
        Ok(text) => {
            let text = text.to_owned();
            buf.clear();
            text
        }
        // Bytes that are invalid, not merely incomplete: replace them rather than wait forever.
        Err(e) if e.error_len().is_some() => {
            let text = String::from_utf8_lossy(buf).into_owned();
            buf.clear();
            text
        }
        Err(e) => {
            let valid = e.valid_up_to();
            let text = String::from_utf8_lossy(&buf[..valid]).into_owned();
            buf.drain(..valid);
            text
        }
    }
}

#[tauri::command]
pub fn pty_spawn(
    state: State<'_, PtyState>,
    cwd: String,
    cols: u16,
    rows: u16,
    on_event: Channel<PtyEvent>,
) -> Result<u32, String> {
    let pair = native_pty_system()
        .openpty(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })
        .map_err(|e| e.to_string())?;

    let mut cmd = CommandBuilder::new(default_shell());
    // A login shell, as Terminal.app and iTerm2 start, so profile files run.
    #[cfg(unix)]
    cmd.arg("-l");
    #[cfg(windows)]
    cmd.arg("-NoLogo");
    cmd.cwd(&cwd);
    for key in host_terminal_vars() {
        cmd.env_remove(key);
    }
    cmd.env("TERM", "xterm-256color");
    cmd.env("COLORTERM", "truecolor");
    // Apps started from the Dock get no locale, and shells then mangle non-ASCII text.
    if std::env::var_os("LANG").is_none() {
        cmd.env("LANG", "en_US.UTF-8");
    }

    let child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
    // The shell holds its own handle to the terminal; keeping ours would stop the
    // reader from seeing end-of-file when the shell exits.
    drop(pair.slave);

    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let mut writer = pair.master.take_writer().map_err(|e| e.to_string())?;

    // A program that stops reading its input fills the terminal's buffer, and a write
    // then blocks. Writing here, not in the command, keeps that from freezing the app.
    let (input, inbox) = mpsc::channel::<String>();
    std::thread::spawn(move || {
        for data in inbox {
            if writer.write_all(data.as_bytes()).and_then(|_| writer.flush()).is_err() {
                break;
            }
        }
    });
    let id = state.next_id.fetch_add(1, Ordering::Relaxed) + 1;

    std::thread::spawn(move || {
        let mut buf = [0u8; 16 * 1024];
        let mut pending = Vec::new();
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    pending.extend_from_slice(&buf[..n]);
                    let text = take_utf8(&mut pending);
                    if !text.is_empty() && on_event.send(PtyEvent::Data { data: text }).is_err() {
                        break;
                    }
                }
            }
        }
        let _ = on_event.send(PtyEvent::Exit);
    });

    state.sessions.lock().unwrap().insert(id, Session { master: pair.master, input, child });
    Ok(id)
}

#[tauri::command]
pub fn pty_write(state: State<'_, PtyState>, id: u32, data: String) -> Result<(), String> {
    let sessions = state.sessions.lock().unwrap();
    let session = sessions.get(&id).ok_or("No such terminal")?;
    session.input.send(data).map_err(|_| "The terminal has closed".to_string())
}

#[tauri::command]
pub fn pty_resize(state: State<'_, PtyState>, id: u32, cols: u16, rows: u16) -> Result<(), String> {
    let sessions = state.sessions.lock().unwrap();
    let session = sessions.get(&id).ok_or("No such terminal")?;
    session
        .master
        .resize(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 })
        .map_err(|e| e.to_string())
}

/// Whether a program other than the shell holds the terminal, such as a dev server
/// or an agent, so closing it would stop that program. A Unix shell leads its own
/// process group, and a command it runs in the foreground gets another one. Windows
/// has no such signal, so there the answer is always false.
#[tauri::command]
pub fn pty_busy(state: State<'_, PtyState>, id: u32) -> bool {
    let sessions = state.sessions.lock().unwrap();
    let Some(session) = sessions.get(&id) else { return false };
    #[cfg(unix)]
    if let (Some(foreground), Some(shell)) = (session.master.process_group_leader(), session.child.process_id()) {
        return foreground as u32 != shell;
    }
    #[cfg(not(unix))]
    let _ = session;
    false
}

#[tauri::command]
pub fn pty_kill(state: State<'_, PtyState>, id: u32) {
    let session = state.sessions.lock().unwrap().remove(&id);
    if let Some(session) = session {
        std::thread::spawn(move || end(session));
    }
}
