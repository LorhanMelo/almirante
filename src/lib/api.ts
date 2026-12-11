import { Channel, invoke } from "@tauri-apps/api/core";

export type ProjectKind = "php" | "node" | "rust" | "go" | "python" | "ruby" | "java" | "git";

export interface Project {
  id: string;
  name: string;
  path: string;
  root: string;
  kind: ProjectKind;
}

export interface GitStatus {
  branch: string | null;
  ahead: number;
  behind: number;
  changes: number;
}

export interface Settings {
  roots: string[];
  /** Editor id, or `custom:<command>`. Null means the first editor detected. */
  editor: string | null;
  /** Agent command. Null means the first agent detected; "" hides the agent button. */
  agent: string | null;
  editorByProject: Record<string, string>;
  /** What the Run button starts, by project path. Missing: the suggested tasks. */
  runByProject: Record<string, Task[]>;
  /** Sidebar folders the user made, in order. */
  folders: Folder[];
  /** Project paths the user took out of the main sidebar list; they wait in the Hidden section. */
  hidden: string[];
  /** Font the terminals use first; null for the built-in list. */
  terminalFont?: string | null;
  /** Terminal text size in points; null for the default. */
  terminalFontSize?: number | null;
}

export interface Task {
  /** Tab name: `dev`, `compose up`. */
  name: string;
  /** Typed into the shell. */
  command: string;
  /** File it came from, such as `package.json`; empty when the user wrote it. */
  source: string;
}

export interface ProjectTasks {
  tasks: Task[];
  suggested: Task[];
}

export interface Folder {
  id: string;
  name: string;
  /** Project paths. */
  projects: string[];
}

export interface Tool {
  id: string;
  name: string;
}

export interface Worktree {
  path: string;
  branch: string | null;
}

export interface Change {
  /** Relative to the repository. */
  file: string;
  /** Where a renamed or copied file came from. */
  from: string | null;
  /** `M` modified, `A` added, `D` deleted, `R` renamed, `C` copied, `U` conflicted, `?` untracked. */
  status: string;
}

export interface TrayEntry {
  projectId: string;
  tabId: string;
  label: string;
  /** True for a terminal waiting for the user, false for one working. */
  waiting: boolean;
}

export type PtyEvent = { type: "data"; data: string } | { type: "exit" };

export const api = {
  getSettings: () => invoke<{ settings: Settings; firstRun: boolean }>("get_settings"),
  saveSettings: (settings: Settings) => invoke<void>("save_settings", { settings }),
  suggestedRoots: () => invoke<string[]>("suggested_roots"),
  scanProjects: (roots: string[]) => invoke<Project[]>("scan_projects", { roots }),
  gitStatuses: (paths: string[]) => invoke<Record<string, GitStatus>>("git_statuses", { paths }),
  gitWorktrees: (path: string) => invoke<Worktree[]>("git_worktrees", { path }),
  gitChanges: (path: string) => invoke<Change[]>("git_changes", { path }),
  gitDiff: (path: string, file: string, untracked: boolean) => invoke<string>("git_diff", { path, file, untracked }),
  gitDiscard: (path: string, change: Change) =>
    invoke<void>("git_discard", { path, file: change.file, from: change.from, untracked: change.status === "?" }),
  gitCommitAll: (path: string, message: string) => invoke<void>("git_commit_all", { path, message }),
  detectEditors: () => invoke<Tool[]>("detect_editors"),
  detectAgents: () => invoke<Tool[]>("detect_agents"),
  openInEditor: (editor: string, path: string) => invoke<void>("open_in_editor", { editor, path }),
  openFile: (editor: string, file: string, line?: number, column?: number) =>
    invoke<void>("open_file_in_editor", { editor, file, line: line ?? null, column: column ?? null }),
  resolveFile: (project: string, candidate: string) => invoke<string | null>("resolve_file", { project, candidate }),
  projectTasks: (path: string) => invoke<ProjectTasks>("project_tasks", { path }),
  updateTray: (entries: TrayEntry[]) => invoke<void>("update_tray", { entries }),
  shellName: () => invoke<string>("shell_name"),
  ptySpawn: (cwd: string, cols: number, rows: number, onEvent: Channel<PtyEvent>) =>
    invoke<number>("pty_spawn", { cwd, cols, rows, onEvent }),
  ptyWrite: (id: number, data: string) => invoke<void>("pty_write", { id, data }),
  ptyResize: (id: number, cols: number, rows: number) => invoke<void>("pty_resize", { id, cols, rows }),
  ptyBusy: (id: number) => invoke<boolean>("pty_busy", { id }),
  ptyKill: (id: number) => invoke<void>("pty_kill", { id }),
};

/** Last path segment, for showing a folder by name. */
export function basename(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? path;
}
