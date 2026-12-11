/**
 * Which terminals are open, per project. Pure state: the shells themselves live
 * in `TerminalPane`, which starts one on mount and ends it on unmount, so a
 * pane removed here is a shell killed.
 */

export type PaneKind = "shell" | "agent" | "run";

export interface Pane {
  id: string;
  kind: PaneKind;
  /** Typed into the shell once it starts, such as `claude`. */
  command?: string;
  /** Default label: the shell name, or the agent's name. */
  label: string;
  /** Title the running program sets through the terminal, if any. */
  title?: string;
}

export interface Tab {
  id: string;
  panes: Pane[];
  activePane: string;
  /** Name the user gave the tab. */
  name?: string;
  /** Asked for the user (bell or a terminal notification) while they were looking elsewhere. */
  attention?: boolean;
  /** Printed something while hidden, then went quiet: a command finished or a prompt is waiting. */
  unread?: boolean;
  /** Started by the Run button; Stop ends these tabs and no others. */
  run?: boolean;
  /** A program in the tab reported through OSC 7501 that it is working, such as an agent mid-task. */
  working?: boolean;
  /** When `working` last turned on, in ms since the epoch. */
  workingSince?: number;
  /** When `attention` turned on, in ms since the epoch. */
  attentionSince?: number;
  /** Address of a local server a program in the tab printed, such as `http://localhost:5173`. */
  url?: string;
}

export interface Session {
  tabs: Tab[];
  activeTab: string | null;
}

export interface Workspace {
  selected: string | null;
  sessions: Record<string, Session>;
}

export type NewPane = Omit<Pane, "id" | "title">;

export type Action =
  | { type: "select"; projectId: string; firstPane: NewPane }
  | { type: "newTab"; projectId: string; pane: NewPane }
  | { type: "split"; projectId: string; pane: NewPane }
  | { type: "closePane"; projectId: string; tabId: string; paneId: string }
  | { type: "closeTab"; projectId: string; tabId: string }
  | { type: "activateTab"; projectId: string; tabId: string }
  | { type: "cycleTab"; projectId: string; step: 1 | -1 }
  | { type: "focusPane"; projectId: string; tabId: string; paneId: string }
  | { type: "setTitle"; projectId: string; tabId: string; paneId: string; title: string }
  | { type: "renameTab"; projectId: string; tabId: string; name: string }
  | { type: "bell"; projectId: string; tabId: string; seen: boolean }
  | { type: "activity"; projectId: string; tabId: string }
  | { type: "working"; projectId: string; tabId: string; working: boolean }
  | { type: "url"; projectId: string; tabId: string; url: string }
  /** `toIndex` counts the tabs without the one being moved. */
  | { type: "moveTab"; projectId: string; tabId: string; toIndex: number }
  | { type: "run"; projectId: string; panes: NewPane[] }
  | { type: "forget"; keep: Set<string> };

/** Panes side by side in one tab; past four each is too narrow to use. */
export const MAX_PANES = 4;

export const initialWorkspace: Workspace = { selected: null, sessions: {} };

const uid = () => crypto.randomUUID();

function makeTab(pane: NewPane): Tab {
  const first: Pane = { ...pane, id: uid() };
  return { id: uid(), panes: [first], activePane: first.id };
}

/**
 * A title is whatever a program printed, so it is cut to a tab's worth of text and
 * stripped of control characters and of the bidirectional overrides that could make
 * it read as some other name.
 */
function cleanTitle(title: string): string | undefined {
  // eslint-disable-next-line no-control-regex
  const clean = title.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, "").slice(0, 200).trim();
  return clean || undefined;
}

/** Looking at a tab clears what it was flagging. */
const seen = (t: Tab): Tab => (t.attention || t.unread ? { ...t, attention: false, unread: false } : t);

function updateSession(ws: Workspace, projectId: string, fn: (s: Session) => Session): Workspace {
  const session = ws.sessions[projectId] ?? { tabs: [], activeTab: null };
  return { ...ws, sessions: { ...ws.sessions, [projectId]: fn(session) } };
}

function updateTab(session: Session, tabId: string, fn: (t: Tab) => Tab): Session {
  return { ...session, tabs: session.tabs.map((t) => (t.id === tabId ? fn(t) : t)) };
}

function removePane(session: Session, tabId: string, paneId: string): Session {
  const index = session.tabs.findIndex((t) => t.id === tabId);
  const tab = session.tabs[index];
  if (!tab) return session;

  const panes = tab.panes.filter((p) => p.id !== paneId);
  if (panes.length > 0) {
    const activePane = tab.activePane === paneId ? panes[Math.max(0, tab.panes.findIndex((p) => p.id === paneId) - 1)].id : tab.activePane;
    return updateTab(session, tabId, (t) => ({ ...t, panes, activePane }));
  }

  // Last pane gone: the tab goes too, and its left neighbour takes over, as in a browser.
  const tabs = session.tabs.filter((t) => t.id !== tabId);
  const activeTab = session.activeTab === tabId ? (tabs[Math.max(0, index - 1)]?.id ?? null) : session.activeTab;
  return { tabs, activeTab };
}

export function reducer(ws: Workspace, action: Action): Workspace {
  switch (action.type) {
    case "select": {
      const next = { ...ws, selected: action.projectId };
      const session = ws.sessions[action.projectId];
      if (!session || session.tabs.length === 0) {
        const tab = makeTab(action.firstPane);
        return updateSession(next, action.projectId, () => ({ tabs: [tab], activeTab: tab.id }));
      }
      return updateSession(next, action.projectId, (s) =>
        s.activeTab ? updateTab(s, s.activeTab, seen) : s,
      );
    }

    case "newTab": {
      const tab = makeTab(action.pane);
      return updateSession(ws, action.projectId, (s) => ({ tabs: [...s.tabs, tab], activeTab: tab.id }));
    }

    case "split":
      return updateSession(ws, action.projectId, (s) => {
        const tab = s.tabs.find((t) => t.id === s.activeTab);
        if (!tab) {
          const fresh = makeTab(action.pane);
          return { tabs: [...s.tabs, fresh], activeTab: fresh.id };
        }
        if (tab.panes.length >= MAX_PANES) return s;
        const pane: Pane = { ...action.pane, id: uid() };
        return updateTab(s, tab.id, (t) => ({ ...t, panes: [...t.panes, pane], activePane: pane.id }));
      });

    case "closePane":
      return updateSession(ws, action.projectId, (s) => removePane(s, action.tabId, action.paneId));

    case "closeTab":
      return updateSession(ws, action.projectId, (s) => {
        const tab = s.tabs.find((t) => t.id === action.tabId);
        return tab ? tab.panes.reduce((acc, p) => removePane(acc, tab.id, p.id), s) : s;
      });

    case "activateTab":
      return updateSession(ws, action.projectId, (s) => ({
        ...updateTab(s, action.tabId, seen),
        activeTab: action.tabId,
      }));

    case "cycleTab":
      return updateSession(ws, action.projectId, (s) => {
        if (s.tabs.length < 2) return s;
        const index = s.tabs.findIndex((t) => t.id === s.activeTab);
        const next = s.tabs[(index + action.step + s.tabs.length) % s.tabs.length];
        return { ...updateTab(s, next.id, seen), activeTab: next.id };
      });

    case "focusPane":
      return updateSession(ws, action.projectId, (s) => updateTab(s, action.tabId, (t) => ({ ...t, activePane: action.paneId })));

    case "setTitle":
      return updateSession(ws, action.projectId, (s) =>
        updateTab(s, action.tabId, (t) => ({
          ...t,
          panes: t.panes.map((p) => (p.id === action.paneId ? { ...p, title: cleanTitle(action.title) } : p)),
        })),
      );

    case "renameTab":
      return updateSession(ws, action.projectId, (s) =>
        updateTab(s, action.tabId, (t) => ({ ...t, name: action.name.trim() || undefined })),
      );

    case "bell":
      // A program can ring thousands of times a second; once the tab is marked, the rest change nothing.
      if (action.seen || ws.sessions[action.projectId]?.tabs.find((t) => t.id === action.tabId)?.attention) return ws;
      return updateSession(ws, action.projectId, (s) => updateTab(s, action.tabId, (t) => ({ ...t, attention: true, attentionSince: Date.now() })));

    case "activity":
      return updateSession(ws, action.projectId, (s) => updateTab(s, action.tabId, (t) => ({ ...t, unread: true })));

    case "working":
      return updateSession(ws, action.projectId, (s) =>
        updateTab(s, action.tabId, (t) =>
          !!t.working === action.working ? t : { ...t, working: action.working, workingSince: action.working ? Date.now() : undefined },
        ),
      );

    case "url":
      // The first address stays: dev servers print the local one before the network ones.
      return updateSession(ws, action.projectId, (s) => updateTab(s, action.tabId, (t) => (t.url ? t : { ...t, url: action.url })));

    case "moveTab":
      return updateSession(ws, action.projectId, (s) => {
        const tab = s.tabs.find((t) => t.id === action.tabId);
        if (!tab) return s;
        const tabs = s.tabs.filter((t) => t.id !== action.tabId);
        tabs.splice(Math.max(0, Math.min(action.toIndex, tabs.length)), 0, tab);
        return { ...s, tabs };
      });

    case "run": {
      // One tab per task, named after it; the first one comes to the front.
      const tabs = action.panes.map((pane) => ({ ...makeTab(pane), name: pane.label, run: true }));
      if (tabs.length === 0) return ws;
      const next = { ...ws, selected: action.projectId };
      return updateSession(next, action.projectId, (s) => ({ tabs: [...s.tabs, ...tabs], activeTab: tabs[0].id }));
    }

    case "forget": {
      // Projects that vanished from a rescan (folder removed from settings) lose their terminals.
      const sessions = Object.fromEntries(Object.entries(ws.sessions).filter(([id]) => action.keep.has(id)));
      const selected = ws.selected && action.keep.has(ws.selected) ? ws.selected : null;
      return { selected, sessions };
    }
  }
}

export function tabLabel(tab: Tab): string {
  const pane = tab.panes.find((p) => p.id === tab.activePane) ?? tab.panes[0];
  return tab.name ?? pane?.title ?? pane?.label ?? "Terminal";
}
