<p align="center">
  <img src="assets/icon.png" width="128" alt="Almirante icon: a shell prompt over an admiral's sleeve stripes">
</p>

<h1 align="center">Almirante</h1>

<p align="center">🇺🇸 English · <a href="README.pt-BR.md">🇧🇷 Português</a></p>

<p align="center">
  <strong>Manage all your projects, and the AI agents working on them, from one window.</strong><br>
  Every repo on your machine in one sidebar, with its git state, its terminals, its dev servers and its coding agents.
</p>

<p align="center">
  <a href="https://github.com/LorhanMelo/almirante/releases/latest"><img src="https://img.shields.io/github/v/release/LorhanMelo/almirante?label=download" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/macOS-11%2B-black" alt="macOS 11+">
  <img src="https://img.shields.io/badge/Windows-experimental-lightgrey" alt="Windows: experimental">
  <img src="https://img.shields.io/badge/Linux-experimental-lightgrey" alt="Linux: experimental">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
</p>

<p align="center">
  <img src="assets/screenshot.png" alt="Almirante with a project sidebar on the left and split terminals on the right">
  <br><sub><em>The info in this screenshot is mock data, just for the image.</em></sub>
</p>

---

You have a dozen repos. One has a dev server running in some tab, two have uncommitted work you forgot about, and Claude Code is waiting for your answer in a terminal you can't find. Your IDE opens one project at a time, and your terminal shows a pile of tabs without knowing which project each one belongs to.

**Almirante is the place where you manage all of it.** Point it at the folders where you keep code and it lists every project with its state. Each project gets its own terminals, dev servers and AI agents, which keep running while you move between projects. When something needs you, the sidebar shows you which project it is.

> Your editor is where you work on one project. Almirante is where you keep watch over all of them.

It doesn't replace your editor or your agent. It opens them in the right folder and keeps track of what each one is doing.

## Who it's for

- You work on several repos at once: client projects, microservices, side projects.
- You run coding agents (Claude Code, Codex, Gemini CLI, Aider…) and often have more than one going at a time.
- You're tired of hunting through terminal tabs for the one running a dev server.

## How to use it

1. **Choose your code folders.** On first launch, Almirante suggests the folders in your home that hold projects; tick yours or add others. It finds every project inside them.
2. **Pick a project** in the sidebar, or press ⌘K and type its name. The header shows its branch, uncommitted files and commits ahead/behind, with buttons to open it in your editor and to run it.
3. **Open terminals in it.** ⌘T opens a shell already in the project folder, ⌘⇧A starts your AI agent there, and ⌘D splits the pane.
4. **Run it.** Run (⌘R) starts the commands Almirante picked from the project's files, such as `npm run dev`, `docker compose up` or `php artisan serve`, each in its own tab. ⌘. stops them. The menu next to the button runs any single command it found, and lets you change what Run starts or write your own commands. Almirante remembers the choice for that project.
5. **Switch freely.** Terminals keep running when you change projects. The sidebar shows the state of each project:
   - a number: how many terminals are open, in green while the project is running;
   - a spinner: an agent is working;
   - a solid dot: a terminal is asking for you, for example an agent that finished or needs permission;
   - a hollow dot: a terminal printed something while you were away, then went quiet.

   Next to the spinner and the solid dot, a time says how long the agent has been working, or how long it has been waiting for you. The tab of each terminal carries the same marks.
6. **Organise.** Right-click a project to put it in a folder or hide it. "Running" and "Recent" at the top keep the projects you're using within reach.

## Built for working with AI agents

Coding agents work for minutes at a time and then stop to wait for you. With a few running across projects, the hard part is knowing which one is waiting.

- **One click to start an agent in the right place.** ⌘⇧A starts your agent in the project folder. Almirante detects Claude Code, Codex, Gemini, OpenCode, Amp, Cursor Agent, Copilot and Aider, and you can set any other command in Settings.
- **Run several at once.** Give each project its own agent, or put two side by side in split panes.
- **See who's working and who's waiting.** Claude Code tells Almirante what it's doing through the OSC 7501 status protocol, with no setup: a spinner marks the project while it works, and a dot plus a badge on the app icon appear the moment it finishes or asks for permission, even while you're in another project or another app. Other agents get the same dot when they ring the terminal bell or send a notification.
- **Hear from it while you're in another app.** When an agent finishes or asks for something while Almirante is in the background, a system notification says which project it is, and coming back to the window lands on that terminal. The icon in the menu bar (the notification area on Windows; Linux doesn't have it yet) lists every agent that is working or waiting; pick one to go straight to it.
- **Review what it changed.** ⌘⇧G, or a click on "N uncommitted" in the header, opens the changes panel: every file changed since the last commit, with its diff. Open a file in your editor, discard its changes, or commit them all. If an agent works in its own git worktree (`claude -w`), choose that worktree at the top of the panel.
- **Jump to the code it mentions.** ⌘-click any `file:line` an agent prints to open your editor at that line.
- **Keep the dev server next to the agent.** Run starts your project in its own tabs, so you can watch the app while the agent changes it.

## Features

**Finds your projects by itself.** It looks through the folders you choose for git repos and manifests (`package.json`, `composer.json`, `Cargo.toml`, `go.mod`, `pyproject.toml`, `Gemfile`, `pom.xml`, `build.gradle`…). It needs no config file and nothing goes into your repos.

**Git state at a glance.** Every project in the sidebar shows its branch when it's not `main`/`master`, and a dot when there are uncommitted files. The project header adds ahead/behind counts.

**Terminals that belong to a project.** Each project gets its own tabs and split panes, which keep running when you switch to another project. On macOS and Windows they also survive closing the window, and only quitting ends them; on Windows the app stays in the notification area, where a click brings the window back.

**One Run button.** Almirante reads the project and suggests how to start it: npm/pnpm/yarn/bun scripts, Deno tasks, Composer scripts and `artisan serve`, Docker Compose, Make targets, `just` recipes, Procfiles, `cargo`, `go`, Django, Rails and Gradle/Maven wrappers. ⌘R starts them in their own tabs and ⌘. stops them. Change the selection once and Almirante remembers it for that project.

**Knows when you're needed.** Programs that report their state (OSC 7501, as Claude Code does) show a spinner while they work and a mark when they're done. A terminal that rings the bell or sends a notification marks its project in the sidebar and badges the app icon. A hidden terminal that printed output and then went quiet gets an "unread" mark.

**A link to the dev server.** When a terminal prints a local address, such as Vite's `http://localhost:5173/` or `php artisan serve`'s `http://127.0.0.1:8000`, a button with that address shows in the project header and opens it in your browser.

**Find in the terminal.** ⌘F searches the output of the terminal in front, highlighting every match.

**⌘-click to open in your editor.** Paths like `src/app.ts:42:7` in any output open your editor at that line. Paths from inside a Docker container (`/var/www/html/app/User.php`) are mapped back to the project.

**Your editor, your agent.** It detects VS Code, Cursor, Windsurf, Zed, the JetBrains IDEs, Sublime Text and Nova, and you can set a different editor per project. The agent button starts Claude Code, Codex, Gemini, OpenCode, Amp, Cursor Agent, Copilot or Aider, or any command you give it.

**Organise it your way.** A "Running" section shows what's live, "Recent" holds the last projects you opened, and you can drag projects into your own folders. Drag tabs to put them in another order. Pick the terminal font in Settings (a Nerd Font, say, for your prompt's icons) and change its size with ⌘+ and ⌘−. Projects you rarely touch can be hidden; they wait in a Hidden section at the bottom instead of disappearing.

**Small and native.** Built with [Tauri](https://tauri.app), so the macOS app is about 5 MB. It runs your real login shell, so your aliases, `PATH` and prompt all work.

## Download

No need to clone or build anything. Open the **[latest release](https://github.com/LorhanMelo/almirante/releases/latest)**, scroll down to **Assets**, and download the file for your system:

| Platform | File |
| --- | --- |
| macOS 11+ (Apple silicon and Intel) | `Almirante_x.y.z_universal.dmg` |
| Windows 10/11 (experimental) | `Almirante_x.y.z_x64-setup.exe` (or the `.msi`) |
| Linux (experimental) | `Almirante_x.y.z_amd64.AppImage` (or the `.deb`) |

The builds aren't signed yet, so each system asks you to confirm the first time.

**macOS**

1. Open the `.dmg` and drag Almirante to Applications.
2. In Terminal, clear the download quarantine once (otherwise macOS says the app "is damaged" or "can't be opened"):
   ```sh
   xattr -dr com.apple.quarantine /Applications/Almirante.app
   ```
3. Open Almirante from Applications and add the folder where your projects live.

**Windows**

1. Run the `-setup.exe`.
2. If SmartScreen warns about an unknown publisher, choose *More info → Run anyway*.

**Linux**

- AppImage: `chmod +x Almirante_*.AppImage`, then run it.
- Debian or Ubuntu: `sudo apt install ./Almirante_*.deb`.

To check that a download really came from this repository (worth it if you got the file anywhere but the Releases page), use the `SHA256SUMS` file and the build provenance attestation each release carries:

```sh
shasum -a 256 -c SHA256SUMS --ignore-missing          # the file matches the release
gh attestation verify Almirante_*.dmg --repo LorhanMelo/almirante  # and was built by this repo's workflow
```

## Build from source

You need [Node.js](https://nodejs.org) 20+ and [Rust](https://rustup.rs). On Windows and Linux you also need the [Tauri prerequisites](https://tauri.app/start/prerequisites/) (WebView2 on Windows, WebKitGTK on Linux).

```sh
git clone https://github.com/LorhanMelo/almirante.git
cd almirante
npm install
npm run tauri dev                    # run it in development
npm run tauri build -- --bundles app # build the app into src-tauri/target/release/bundle
```

## Keyboard shortcuts

On Windows and Linux, use Ctrl+Shift in place of ⌘ (Ctrl+Shift+T, Ctrl+Shift+R…), so plain Ctrl keys stay with the shell. The exceptions are Ctrl+, for Settings, Ctrl+Tab for the next terminal and F5 to refresh. Copy and paste in the terminal are Ctrl+Shift+C and Ctrl+Shift+V.

| Shortcut | Action |
| --- | --- |
| ⌘K | Go to project |
| ⌘T | New terminal |
| ⌘⇧A | New agent terminal |
| ⌘D | Split pane |
| ⌘W | Close terminal (asks first if a program is still running) |
| ⌘⇧] / ⌘⇧[ | Next / previous terminal |
| ⌘R | Run project |
| ⌘. | Stop project |
| ⌘O | Open in editor |
| ⌘F | Find in terminal |
| ⌘⇧G | Show changes |
| ⌘+ / ⌘− / ⌘0 | Bigger / smaller / default text size |
| ⌘⇧R | Refresh projects |
| ⌘, | Settings |

## FAQ

**Does it replace my IDE or my terminal app?** It sits next to your IDE, which is still where you edit code; ⌘O opens the project there. It does take over from a general-purpose terminal for project work, because every shell it opens belongs to a project.

**Will it run something from a repo without asking?** No. It only reads manifests to *suggest* commands. Nothing runs until you press Run, and you can edit the commands first.

**Where are my settings?** In one JSON file, never inside your projects:
- macOS: `~/Library/Application Support/dev.lorhanmelo.almirante/settings.json`
- Windows: `%APPDATA%\dev.lorhanmelo.almirante\settings.json`
- Linux: `~/.config/dev.lorhanmelo.almirante/settings.json`

**Does it work on Windows and Linux?** The code is cross-platform and each release has builds for both. They get less testing than the macOS build, so bug reports are welcome.

## Why "Almirante"?

*Almirante* is Portuguese for **admiral**: the one who commands the whole fleet rather than a single ship. Here the fleet is your projects. The icon is a shell prompt over an admiral's sleeve stripes, and the stripes double as lines of terminal output.

## Contributing

Issues and pull requests are welcome. Before opening a PR, run:

```sh
npm run build                               # type-check and build the frontend
cargo test --manifest-path src-tauri/Cargo.toml
```

The code is split into a Rust core in `src-tauri/src` (project discovery, git, terminals, task detection, menus) and a React + xterm.js interface in `src`.

## License

[MIT](LICENSE) © Lorhan Melo
