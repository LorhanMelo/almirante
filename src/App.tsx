import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow, UserAttentionType } from "@tauri-apps/api/window";
import { api, type TrayEntry, type Folder, type GitStatus, type Project, type ProjectTasks, type Settings, type Task, type Tool } from "./lib/api";
import type { FileTarget } from "./lib/fileLinks";
import { isMac, shortcut } from "./lib/platform";
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import { initialWorkspace, reducer, tabLabel, type NewPane } from "./lib/workspace";
import { DEFAULT_FONT_SIZE, MAX_FONT_SIZE, MIN_FONT_SIZE, terminalFont } from "./lib/terminalTheme";
import { Sidebar } from "./components/Sidebar";
import { ProjectHeader } from "./components/ProjectHeader";
import { TabBar } from "./components/TabBar";
import { finders, shells, TerminalPane } from "./components/TerminalPane";
import { RunSheet } from "./components/RunSheet";
import { QuickOpen } from "./components/QuickOpen";
import { SettingsSheet } from "./components/SettingsSheet";
import { ChangesPanel } from "./components/ChangesPanel";
import { ConfirmHost, confirmDialog } from "./components/ConfirmDialog";
import { PlusIcon, SparkleIcon } from "./components/icons";

const emptySettings: Settings = { roots: [], editor: null, agent: null, editorByProject: {}, runByProject: {}, folders: [], hidden: [] };

/** How often the selected project's git status is re-read while the window is open. */
const GIT_POLL_MS = 15_000;

/** Stop sends Ctrl+C, then `exit` this much later: a terminal drops pending input on Ctrl+C, so an `exit` sent with it would be lost. */
const EXIT_AFTER_INTERRUPT_MS = 400;
/** Run tabs whose process ignores Ctrl+C are closed (killing it) after this long. */
const STOP_TIMEOUT_MS = 20_000;

type Command =
  | "new-tab"
  | "new-agent"
  | "split"
  | "close"
  | "quick-open"
  | "open-editor"
  | "next-tab"
  | "prev-tab"
  | "refresh"
  | "run"
  | "stop"
  | "find"
  | "changes"
  | "zoom-in"
  | "zoom-out"
  | "zoom-reset"
  | "settings";

/** Shortcuts outside macOS, where the menu bar doesn't carry them. Ctrl+Shift keeps Ctrl+W, Ctrl+D and the rest free for the shell. */
const KEY_COMMANDS: Record<string, Command> = {
  T: "new-tab",
  A: "new-agent",
  D: "split",
  W: "close",
  K: "quick-open",
  O: "open-editor",
  R: "run",
  F: "find",
  G: "changes",
};

export default function App() {
  const [settings, setSettings] = useState<Settings>(emptySettings);
  const [sheet, setSheet] = useState<"welcome" | "settings" | null>(null);
  const [ready, setReady] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [statuses, setStatuses] = useState<Record<string, GitStatus>>({});
  const [loading, setLoading] = useState(false);
  const [editors, setEditors] = useState<Tool[]>([]);
  const [agents, setAgents] = useState<Tool[]>([]);
  const [shellName, setShellName] = useState("shell");
  const [quickOpen, setQuickOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [tasksByPath, setTasksByPath] = useState<Record<string, ProjectTasks>>({});
  const [runSheet, setRunSheet] = useState(false);
  const [stopping, setStopping] = useState<Set<string>>(new Set());
  const [changesOpen, setChangesOpen] = useState(false);
  const [ws, dispatch] = useReducer(reducer, initialWorkspace);

  const project = projects.find((p) => p.id === ws.selected) ?? null;
  const recent = useRecent(ws.selected);
  const session = project ? ws.sessions[project.id] : undefined;

  // ---- Loading -----------------------------------------------------------

  useEffect(() => {
    void (async () => {
      const [loaded, eds, ags, shell] = await Promise.all([
        api.getSettings(),
        api.detectEditors(),
        api.detectAgents(),
        api.shellName(),
      ]);
      setSettings(loaded.settings);
      setEditors(eds);
      setAgents(ags);
      setShellName(shell);
      if (loaded.firstRun) setSheet("welcome");
      setReady(true);
    })();
  }, []);

  const refreshStatuses = useCallback(async (paths: string[]) => {
    if (paths.length === 0) return;
    const fresh = await api.gitStatuses(paths);
    setStatuses((current) => {
      const next = { ...current };
      for (const p of paths) {
        if (fresh[p]) next[p] = fresh[p];
        else delete next[p];
      }
      return next;
    });
  }, []);

  const scan = useCallback(
    async (roots: string[]) => {
      setLoading(true);
      try {
        const found = await api.scanProjects(roots);
        setProjects(found);
        dispatch({ type: "forget", keep: new Set(found.map((p) => p.id)) });
        await refreshStatuses(found.map((p) => p.path));
      } finally {
        setLoading(false);
      }
    },
    [refreshStatuses],
  );

  const rootsKey = settings.roots.join("\n");
  useEffect(() => {
    if (ready) void scan(settings.roots);
    // Rescan only when the folder list itself changes, not on every settings edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, rootsKey]);

  // Coming back to the window: git may have moved while you were in the editor.
  useEffect(() => {
    const onFocus = () => {
      attentionRequested = false;
      // After a notification, coming back to the window (clicking the notification is one way) lands on the terminal that sent it.
      const jump = pendingJump;
      pendingJump = null;
      const waiting = jump && current.current.ws.sessions[jump.projectId]?.tabs.find((t) => t.id === jump.tabId)?.attention;
      if (jump && waiting) {
        dispatch({ type: "select", projectId: jump.projectId, firstPane: current.current.shellPane });
        dispatch({ type: "activateTab", projectId: jump.projectId, tabId: jump.tabId });
      }
      void refreshStatuses(projects.map((p) => p.path));
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [projects, refreshStatuses]);

  const loadTasks = useCallback((path: string) => {
    void api.projectTasks(path).then((found) => setTasksByPath((current) => ({ ...current, [path]: found })));
  }, []);

  const selectedPath = project?.path;
  useEffect(() => {
    if (selectedPath) loadTasks(selectedPath);
  }, [selectedPath, loadTasks]);

  useEffect(() => {
    if (!selectedPath) return;
    void refreshStatuses([selectedPath]);
    const timer = setInterval(() => void refreshStatuses([selectedPath]), GIT_POLL_MS);
    return () => clearInterval(timer);
  }, [selectedPath, refreshStatuses]);

  // ---- Editor and agent --------------------------------------------------

  const editorFor = useCallback(
    (p: Project): { id: string; name: string } | null => {
      const id = settings.editorByProject[p.path] ?? settings.editor ?? editors[0]?.id;
      if (!id) return null;
      if (id.startsWith("custom:")) return { id, name: "Editor" };
      return editors.find((e) => e.id === id) ?? null;
    },
    [settings, editors],
  );

  const agent: Tool | null = useMemo(() => {
    if (settings.agent === "") return null;
    if (settings.agent === null) return agents[0] ?? null;
    const known = agents.find((a) => a.id === settings.agent);
    if (known) return known;
    const word = settings.agent.split(/\s+/)[0];
    return { id: settings.agent, name: word.charAt(0).toUpperCase() + word.slice(1) };
  }, [settings.agent, agents]);

  const shellPane: NewPane = useMemo(() => ({ kind: "shell", label: shellName }), [shellName]);
  const agentPane: NewPane | null = useMemo(
    () => (agent ? { kind: "agent", label: agent.name, command: agent.id } : null),
    [agent],
  );

  const showToast = useCallback((message: string) => {
    setToast(message);
    setTimeout(() => setToast((t) => (t === message ? null : t)), 4000);
  }, []);

  const openEditor = useCallback(
    (p: Project) => {
      const editor = editorFor(p);
      if (!editor) return showToast("No editor found. Choose one in Settings.");
      api.openInEditor(editor.id, p.path).catch((err) => showToast(String(err)));
    },
    [editorFor, showToast],
  );

  const openFile = useCallback(
    (p: Project, target: FileTarget) => {
      const editor = editorFor(p);
      if (!editor) return showToast("No editor found. Choose one in Settings.");
      api.openFile(editor.id, target.file, target.line, target.column).catch((err) => showToast(String(err)));
    },
    [editorFor, showToast],
  );

  const saveSettings = async (next: Settings) => {
    setSettings(next);
    setSheet(null);
    try {
      await api.saveSettings(next);
    } catch (err) {
      showToast(`Couldn't save settings: ${err}`);
    }
  };

  const changesChanged = useCallback(() => {
    if (selectedPath) void refreshStatuses([selectedPath]);
  }, [selectedPath, refreshStatuses]);

  // ---- Run ---------------------------------------------------------------

  const recipeFor = useCallback(
    (p: Project): Task[] => settings.runByProject[p.path] ?? tasksByPath[p.path]?.suggested ?? [],
    [settings.runByProject, tasksByPath],
  );

  const runTasks = useCallback((p: Project, tasks: Task[]) => {
    const panes = tasks.map((t) => ({ kind: "run" as const, label: t.name, command: t.command }));
    dispatch({ type: "run", projectId: p.id, panes });
  }, []);

  const stopProject = useCallback((p: Project) => {
    const runTabs = (ws.sessions[p.id]?.tabs ?? []).filter((t) => t.run);
    if (runTabs.length === 0) return;
    setStopping((current) => new Set(current).add(p.id));
    // Interrupt each command, then exit its shell once the command has let go: the tab
    // closes itself when the shell ends, so a slow graceful shutdown still finishes.
    for (const tab of runTabs) {
      for (const pane of tab.panes) {
        const write = shells.get(pane.id)?.write;
        if (!write) continue;
        write("\x03");
        setTimeout(() => write("exit\r"), EXIT_AFTER_INTERRUPT_MS);
      }
    }
    setTimeout(() => {
      for (const tab of runTabs) dispatch({ type: "closeTab", projectId: p.id, tabId: tab.id });
    }, STOP_TIMEOUT_MS);
  }, [ws.sessions]);

  // A project stops "stopping" once its last run tab is gone.
  useEffect(() => {
    setStopping((current) => {
      const still = [...current].filter((id) => ws.sessions[id]?.tabs.some((t) => t.run));
      return still.length === current.size ? current : new Set(still);
    });
  }, [ws.sessions]);

  // ---- Attention ---------------------------------------------------------

  const attentionCount = useMemo(
    () => Object.values(ws.sessions).reduce((n, s) => n + s.tabs.filter((t) => t.attention).length, 0),
    [ws.sessions],
  );
  useEffect(() => {
    // The Dock icon carries the count on macOS and Linux; Windows has no badge API here.
    getCurrentWindow()
      .setBadgeCount(attentionCount || undefined)
      .catch(() => {});
  }, [attentionCount]);

  // The bell and focus handlers outlive a render; they read the current state through this ref.
  const current = useRef({ ws, projects, shellPane });
  current.current = { ws, projects, shellPane };

  // The menu-bar icon lists the terminals waiting and working. The list is compared as
  // text so the menu is only rebuilt when an entry changes, not on every keystroke's render.
  const trayEntries = useMemo(() => {
    const entries: TrayEntry[] = [];
    for (const p of projects) {
      for (const tab of ws.sessions[p.id]?.tabs ?? []) {
        if (tab.attention || tab.working) entries.push({ projectId: p.id, tabId: tab.id, label: `${p.name}: ${tabLabel(tab)}`, waiting: !!tab.attention });
      }
    }
    return JSON.stringify(entries);
  }, [projects, ws.sessions]);
  useEffect(() => {
    void api.updateTray(JSON.parse(trayEntries)).catch(() => {});
  }, [trayEntries]);

  useEffect(() => {
    const unlisten = listen<[string, string]>("tray-open", ({ payload: [projectId, tabId] }) => {
      dispatch({ type: "select", projectId, firstPane: current.current.shellPane });
      dispatch({ type: "activateTab", projectId, tabId });
    });
    return () => void unlisten.then((stop) => stop());
  }, []);

  const onBell = useCallback((projectId: string, tabId: string, visible: boolean) => {
    const focused = document.hasFocus();
    const tab = current.current.ws.sessions[projectId]?.tabs.find((t) => t.id === tabId);
    // A notification for the first call only: a tab already marked has already sent one. The mark
    // lands on the next render, so a second call in the same moment (a status report and a bell
    // together) is caught by `pendingJump` instead.
    if (!focused && tab && !tab.attention && pendingJump?.tabId !== tabId) {
      const name = current.current.projects.find((p) => p.id === projectId)?.name ?? "A project";
      void notify(name, `${tabLabel(tab)} is waiting for you`);
      pendingJump = { projectId, tabId };
    }
    dispatch({ type: "bell", projectId, tabId, seen: visible && focused });
    // One bounce until the window is focused again, however many bells come in.
    if (!focused && !attentionRequested) {
      attentionRequested = true;
      void getCurrentWindow().requestUserAttention(UserAttentionType.Informational).catch(() => {});
    }
  }, []);

  // A program that stops working, whether it finished or stopped to ask for something,
  // calls for the user like a bell. `idle` is the state a program starts in, and
  // `clear` is sent as it exits: neither means anything happened.
  const onStatus = useCallback(
    (projectId: string, tabId: string, visible: boolean, state: string) => {
      dispatch({ type: "working", projectId, tabId, working: state === "working" });
      if (state !== "working" && state !== "idle" && state !== "clear") onBell(projectId, tabId, visible);
    },
    [onBell],
  );

  // ---- Commands ----------------------------------------------------------

  const selectProject = useCallback(
    (id: string) => {
      dispatch({ type: "select", projectId: id, firstPane: shellPane });
      setQuickOpen(false);
    },
    [shellPane],
  );

  // Menu events and key handlers are registered once; they read live state through this ref.
  const live = useRef({ project, session, agentPane, shellPane, openEditor, settings, saveSettings, sheet, recipeFor, runTasks, stopProject });
  live.current = { project, session, agentPane, shellPane, openEditor, settings, saveSettings, sheet, recipeFor, runTasks, stopProject };

  const runCommand = useCallback(
    (command: Command) => {
      const { project, session, agentPane, shellPane, openEditor, settings, saveSettings, sheet, recipeFor, runTasks, stopProject } = live.current;
      if (sheet === "welcome") return;
      switch (command) {
        case "quick-open":
          return setQuickOpen((o) => !o);
        case "settings":
          return setSheet("settings");
        case "refresh":
          return void scan(settings.roots);
        case "zoom-in":
        case "zoom-out":
        case "zoom-reset": {
          const current = settings.terminalFontSize ?? DEFAULT_FONT_SIZE;
          const size = command === "zoom-reset" ? DEFAULT_FONT_SIZE : Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, current + (command === "zoom-in" ? 1 : -1)));
          return void saveSettings({ ...settings, terminalFontSize: size === DEFAULT_FONT_SIZE ? null : size });
        }
      }
      if (!project) return;
      const projectId = project.id;
      switch (command) {
        case "new-tab":
          return dispatch({ type: "newTab", projectId, pane: shellPane });
        case "new-agent":
          return agentPane ? dispatch({ type: "newTab", projectId, pane: agentPane }) : undefined;
        case "split":
          return dispatch({ type: "split", projectId, pane: shellPane });
        case "close": {
          const tab = session?.tabs.find((t) => t.id === session.activeTab);
          if (!tab) return;
          // Close the pane that was active when asked, even if focus moves while the dialog is up.
          const paneId = tab.activePane;
          return void confirmClose([paneId]).then((ok) => ok && dispatch({ type: "closePane", projectId, tabId: tab.id, paneId }));
        }
        case "changes":
          return setChangesOpen((o) => !o);
        case "find": {
          const tab = session?.tabs.find((t) => t.id === session.activeTab);
          return tab ? finders.get(tab.activePane)?.() : undefined;
        }
        case "next-tab":
          return dispatch({ type: "cycleTab", projectId, step: 1 });
        case "prev-tab":
          return dispatch({ type: "cycleTab", projectId, step: -1 });
        case "open-editor":
          return openEditor(project);
        case "run": {
          // Already running: bring its first tab to the front instead of starting it twice.
          const runTab = session?.tabs.find((t) => t.run);
          if (runTab) return dispatch({ type: "activateTab", projectId, tabId: runTab.id });
          const recipe = recipeFor(project);
          return recipe.length ? runTasks(project, recipe) : setRunSheet(true);
        }
        case "stop":
          return stopProject(project);
      }
    },
    [scan],
  );

  useEffect(() => {
    if (isMac) {
      const unlisten = listen<string>("menu", (e) => runCommand(e.payload as Command));
      return () => void unlisten.then((stop) => stop());
    }
    const onKey = (e: KeyboardEvent) => {
      let command: Command | undefined;
      if (e.ctrlKey && e.shiftKey && !e.altKey) command = KEY_COMMANDS[e.key.toUpperCase()];
      // By physical key: with Shift held, `.` types `>` on most layouts.
      if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === "Period") command = "stop";
      if (e.ctrlKey && !e.shiftKey && e.key === ",") command = "settings";
      if (e.ctrlKey && e.key === "Tab") command = e.shiftKey ? "prev-tab" : "next-tab";
      if (e.key === "F5" && !e.ctrlKey && !e.shiftKey && !e.altKey) command = "refresh";
      // By physical key, like Stop: with Shift held, these keys type other characters.
      if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === "Equal") command = "zoom-in";
      if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === "Minus") command = "zoom-out";
      if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === "Digit0") command = "zoom-reset";
      if (!command) return;
      e.preventDefault();
      e.stopPropagation();
      runCommand(command);
    };
    // Capture phase, so the shortcut wins over the focused terminal.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [runCommand]);

  // ⌘1…⌘9 (Alt+1…9 elsewhere) jump to a tab, as in browsers; 9 is always the last tab.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const modifier = isMac ? e.metaKey : e.altKey;
      if (!modifier || e.shiftKey || !/^[1-9]$/.test(e.key)) return;
      const { project, session } = live.current;
      if (!project || !session?.tabs.length) return;
      e.preventDefault();
      e.stopPropagation();
      const tabs = session.tabs;
      const tab = e.key === "9" ? tabs[tabs.length - 1] : tabs[Number(e.key) - 1];
      if (tab) dispatch({ type: "activateTab", projectId: project.id, tabId: tab.id });
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // ---- Render ------------------------------------------------------------

  const fontFamily = useMemo(() => terminalFont(settings.terminalFont), [settings.terminalFont]);
  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  return (
    <div className="app">
      <Sidebar
        projects={projects}
        statuses={statuses}
        sessions={ws.sessions}
        selected={ws.selected}
        loading={loading || !ready}
        folders={settings.folders}
        hidden={settings.hidden ?? []}
        recent={recent}
        onFoldersChange={(folders: Folder[]) => void saveSettings({ ...settings, folders })}
        onHiddenChange={(hidden: string[]) => void saveSettings({ ...settings, hidden })}
        onSelect={selectProject}
        onRefresh={() => void scan(settings.roots)}
        onOpenSettings={() => setSheet("settings")}
      />

      <main className="main">
        {project ? (
          <>
            <ProjectHeader
              project={project}
              status={statuses[project.path]}
              urls={[...new Set((session?.tabs ?? []).flatMap((t) => (t.url ? [t.url] : [])))]}
              onShowChanges={() => setChangesOpen(true)}
              editors={editors}
              editor={editorFor(project)}
              editorOverridden={project.path in settings.editorByProject}
              agent={agent}
              onOpenEditor={() => openEditor(project)}
              onChooseEditor={(id) => {
                const editorByProject = { ...settings.editorByProject };
                if (id) editorByProject[project.path] = id;
                else delete editorByProject[project.path];
                void saveSettings({ ...settings, editorByProject });
              }}
              onAgent={() => runCommand("new-agent")}
              onNewTerminal={() => runCommand("new-tab")}
              onSplit={() => runCommand("split")}
              tasks={tasksByPath[project.path] ?? null}
              recipe={recipeFor(project)}
              running={session?.tabs.some((t) => t.run) ?? false}
              stopping={stopping.has(project.id)}
              onRun={() => runCommand("run")}
              onStop={() => runCommand("stop")}
              onRunTask={(task) => runTasks(project, [task])}
              onEditRecipe={() => {
                loadTasks(project.path);
                setRunSheet(true);
              }}
            />
            {session && session.tabs.length > 0 && (
              <TabBar
                session={session}
                onActivate={(tabId) => dispatch({ type: "activateTab", projectId: project.id, tabId })}
                onClose={(tabId) => {
                  const panes = session.tabs.find((t) => t.id === tabId)?.panes ?? [];
                  void confirmClose(panes.map((p) => p.id)).then((ok) => ok && dispatch({ type: "closeTab", projectId: project.id, tabId }));
                }}
                onRename={(tabId, name) => dispatch({ type: "renameTab", projectId: project.id, tabId, name })}
                onMove={(tabId, toIndex) => dispatch({ type: "moveTab", projectId: project.id, tabId, toIndex })}
              />
            )}
          </>
        ) : (
          <div className="main-titlebar" data-tauri-drag-region />
        )}

        <div className="work-area">
          <div className="terminal-area">
            {/* Every terminal of every project stays mounted and is only hidden when not in front, so its shell keeps running. */}
            {Object.entries(ws.sessions).map(([projectId, s]) => {
              const owner = projectById.get(projectId);
              if (!owner) return null;
              return s.tabs.map((tab) => {
                const visible = projectId === ws.selected && tab.id === s.activeTab;
                return (
                  <div key={tab.id} className="pane-row" style={{ display: visible ? "flex" : "none" }}>
                    {tab.panes.map((pane) => (
                      <div
                        key={pane.id}
                        className={`pane${tab.panes.length > 1 && pane.id === tab.activePane ? " pane-active" : ""}`}
                      >
                        <TerminalPane
                          paneId={pane.id}
                          cwd={owner.path}
                          command={pane.command}
                          visible={visible}
                          focused={pane.id === tab.activePane}
                          fontFamily={fontFamily}
                          fontSize={settings.terminalFontSize ?? DEFAULT_FONT_SIZE}
                          onFocus={() => dispatch({ type: "focusPane", projectId, tabId: tab.id, paneId: pane.id })}
                          onTitle={(title) =>
                            dispatch({ type: "setTitle", projectId, tabId: tab.id, paneId: pane.id, title })
                          }
                          onBell={() => onBell(projectId, tab.id, visible)}
                          onActivity={() => dispatch({ type: "activity", projectId, tabId: tab.id })}
                          onStatus={(state) => onStatus(projectId, tab.id, visible, state)}
                          onOpenFile={(target) => openFile(owner, target)}
                          onUrl={pane.kind === "agent" ? undefined : (url) => dispatch({ type: "url", projectId, tabId: tab.id, url })}
                          onExit={() => dispatch({ type: "closePane", projectId, tabId: tab.id, paneId: pane.id })}
                        />
                      </div>
                    ))}
                  </div>
                );
              });
            })}

            {project && (!session || session.tabs.length === 0) && (
              <div className="empty-state">
                <p className="empty-title">No terminals open</p>
                <div className="empty-actions">
                  <button className="button" onClick={() => runCommand("new-tab")}>
                    <PlusIcon />
                    New Terminal
                  </button>
                  {agent && (
                    <button className="button" onClick={() => runCommand("new-agent")}>
                      <SparkleIcon />
                      {agent.name}
                    </button>
                  )}
                </div>
              </div>
            )}

            {!project && ready && (
              <div className="empty-state">
                <p className="empty-title">Choose a project</p>
                <p className="empty-hint">
                  Pick one from the sidebar, or press <kbd>{shortcut("K")}</kbd> to jump to it.
                </p>
              </div>
            )}
          </div>
          {changesOpen && project && (
            <ChangesPanel
              key={project.path}
              projectPath={project.path}
              onOpenFile={(file) => openFile(project, { file })}
              onChanged={changesChanged}
              onClose={() => setChangesOpen(false)}
            />
          )}
        </div>
      </main>

      {quickOpen && (
        <QuickOpen projects={projects} statuses={statuses} onPick={selectProject} onClose={() => setQuickOpen(false)} />
      )}

      {sheet && (
        <SettingsSheet
          settings={settings}
          editors={editors}
          agents={agents}
          welcome={sheet === "welcome"}
          onSave={(next) => void saveSettings(next)}
          onCancel={() => setSheet(null)}
        />
      )}

      {runSheet && project && (
        <RunSheet
          project={project}
          saved={settings.runByProject[project.path] ?? null}
          tasks={tasksByPath[project.path] ?? null}
          onCancel={() => setRunSheet(false)}
          onSave={(recipe) => {
            setRunSheet(false);
            const runByProject = { ...settings.runByProject };
            if (recipe) runByProject[project.path] = recipe;
            else delete runByProject[project.path];
            void saveSettings({ ...settings, runByProject });
          }}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
      <ConfirmHost />
    </div>
  );
}

const RECENT_KEY = "sidebar.recent";
const RECENT_MAX = 5;

/** Ids of the last projects selected, newest first, kept across launches. */
function useRecent(selected: string | null): string[] {
  const [recent, setRecent] = useState<string[]>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
      return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    if (!selected) return;
    setRecent((current) => {
      if (current[0] === selected) return current;
      const next = [selected, ...current.filter((id) => id !== selected)].slice(0, RECENT_MAX);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      return next;
    });
  }, [selected]);
  return recent;
}

/** Asks before closing terminals that are running a program, such as a dev server or an agent. */
/** Whether the Dock icon was already asked to bounce since the window last had focus. */
let attentionRequested = false;

/** The terminal behind the last notification, opened when the window is next focused. */
let pendingJump: { projectId: string; tabId: string } | null = null;

/** Shows a system notification, asking for permission the first time one is needed. */
async function notify(title: string, body: string) {
  try {
    if (!(await isPermissionGranted()) && (await requestPermission()) !== "granted") return;
    sendNotification({ title, body });
  } catch {
    // No notification service (some Linux desktops): the sidebar mark and the badge still show.
  }
}

async function confirmClose(paneIds: string[]): Promise<boolean> {
  const busy = await Promise.all(paneIds.map((id) => shells.get(id)?.busy().catch(() => false) ?? false));
  if (!busy.some(Boolean)) return true;
  return confirmDialog({
    title: paneIds.length > 1 ? "Close these terminals?" : "Close this terminal?",
    message: "A program is still running here. Closing the terminal stops it.",
    okLabel: "Close",
  });
}
