import { useCallback, useMemo, useState, type DragEvent, type ReactNode } from "react";
import { basename, type Folder, type GitStatus, type Project } from "../lib/api";
import type { Session } from "../lib/workspace";
import { age, useNow } from "../lib/time";
import { ContextMenu, type MenuItem } from "./ContextMenu";
import { ChevronRightIcon, FolderPlusIcon, GearIcon, RefreshIcon, SearchIcon } from "./icons";

interface Props {
  projects: Project[];
  statuses: Record<string, GitStatus>;
  sessions: Record<string, Session>;
  folders: Folder[];
  /** Paths of the projects shown only in the Hidden section. */
  hidden: string[];
  /** Ids of the last projects opened, newest first. */
  recent: string[];
  selected: string | null;
  loading: boolean;
  onSelect: (id: string) => void;
  onFoldersChange: (folders: Folder[]) => void;
  onHiddenChange: (hidden: string[]) => void;
  onRefresh: () => void;
  onOpenSettings: () => void;
}

/** Drag payload type for a project row, so drops from outside the app are ignored. */
const DRAG_TYPE = "application/x-project-path";
const COLLAPSED_KEY = "sidebar.collapsed";
/** Key of the Hidden section. It starts closed, so the collapsed set records it when it is open. */
const HIDDEN_KEY = "hidden";
/** Branches not worth a line under the project name. */
const DEFAULT_BRANCHES = new Set(["main", "master"]);

interface Section {
  key: string;
  title: string;
  projects: Project[];
  /** Folder the section shows, if it is one of the user's. */
  folder?: Folder;
  /** Sunk to the bottom and dimmed. */
  muted?: boolean;
  /** Where a dropped project goes: a folder id, or null to take it out of its folder. Undefined: not a drop target. */
  dropTo?: string | null;
}

/** Moves a project into a folder (or out of all of them with `null`), keeping the other folders' order. */
export function moveProject(folders: Folder[], path: string, to: string | null): Folder[] {
  return folders.map((f) => {
    const without = f.projects.filter((p) => p !== path);
    return f.id === to ? { ...f, projects: [...without, path] } : { ...f, projects: without };
  });
}

function loadCollapsed(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]"));
  } catch {
    return new Set();
  }
}

export function Sidebar(props: Props) {
  const { projects, statuses, sessions, folders, hidden, recent, selected, loading, onSelect, onFoldersChange, onHiddenChange } = props;
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState(loadCollapsed);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const now = useNow();

  const toggle = (key: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]));
      return next;
    });

  const isOpen = (key: string) => (key === HIDDEN_KEY ? collapsed.has(key) : !collapsed.has(key));

  const sections = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = (p: Project) => !q || p.name.toLowerCase().includes(q);
    const byPath = new Map(projects.map((p) => [p.path, p]));
    const byId = new Map(projects.map((p) => [p.id, p]));
    const isHidden = new Set(hidden);
    const inFolder = new Set(folders.flatMap((f) => f.projects));

    const out: Section[] = [];
    // A project with a terminal open shows here as well as in its own place, hidden or not: this is a shortcut, not a move.
    const running = projects.filter((p) => (sessions[p.id]?.tabs.length ?? 0) > 0 && matches(p));
    if (running.length) out.push({ key: "running", title: "Running", projects: running });

    // Another shortcut, left out while searching. A project already under Running is not repeated.
    if (!q) {
      const shown = new Set(running.map((p) => p.id));
      const items = recent.map((id) => byId.get(id)).filter((p): p is Project => !!p && !shown.has(p.id) && !isHidden.has(p.path));
      if (items.length) out.push({ key: "recent", title: "Recent", projects: items });
    }

    for (const folder of folders) {
      const items = folder.projects
        .map((path) => byPath.get(path))
        .filter((p): p is Project => !!p && matches(p) && !isHidden.has(p.path));
      // An empty folder stays visible so it can be dropped on, except while searching.
      if (items.length || !q) out.push({ key: `folder:${folder.id}`, title: folder.name, projects: items, folder, dropTo: folder.id });
    }

    const byRoot = new Map<string, Project[]>();
    for (const p of projects) {
      if (inFolder.has(p.path) || isHidden.has(p.path) || !matches(p)) continue;
      byRoot.set(p.root, [...(byRoot.get(p.root) ?? []), p]);
    }
    for (const [root, items] of byRoot) out.push({ key: `root:${root}`, title: basename(root), projects: items, dropTo: null });

    const hiddenItems = projects.filter((p) => isHidden.has(p.path) && matches(p));
    if (hiddenItems.length) out.push({ key: HIDDEN_KEY, title: "Hidden", projects: hiddenItems, muted: true });
    return out;
  }, [projects, sessions, folders, hidden, recent, query]);

  const firstMatch = sections.find((s) => s.projects.length)?.projects[0];

  const newFolder = useCallback(
    (withProject?: string) => {
      const folder: Folder = { id: crypto.randomUUID(), name: "New Folder", projects: [] };
      const next = [...folders, folder];
      onFoldersChange(withProject ? moveProject(next, withProject, folder.id) : next);
      setRenaming(folder.id);
    },
    [folders, onFoldersChange],
  );

  const projectMenu = (e: React.MouseEvent, project: Project) => {
    e.preventDefault();
    const current = folders.find((f) => f.projects.includes(project.path));
    const items: MenuItem[] = [];
    if (folders.length) {
      items.push({ heading: "Move to Folder" });
      for (const f of folders) {
        items.push({ label: f.name, checked: f === current, onSelect: () => onFoldersChange(moveProject(folders, project.path, f.id)) });
      }
      items.push("separator");
    }
    items.push({ label: "New Folder with Project", onSelect: () => newFolder(project.path) });
    if (current) items.push({ label: `Remove from “${current.name}”`, onSelect: () => onFoldersChange(moveProject(folders, project.path, null)) });
    items.push("separator");
    if (hidden.includes(project.path)) {
      items.push({ label: "Unhide", onSelect: () => onHiddenChange(hidden.filter((p) => p !== project.path)) });
    } else {
      items.push({ label: "Hide", onSelect: () => onHiddenChange([...hidden, project.path]) });
    }
    setMenu({ x: e.clientX, y: e.clientY, items });
  };

  const folderMenu = (e: React.MouseEvent, folder: Folder) => {
    e.preventDefault();
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: "Rename", onSelect: () => setRenaming(folder.id) },
        { label: "Delete Folder", onSelect: () => onFoldersChange(folders.filter((f) => f.id !== folder.id)) },
      ],
    });
  };

  const rename = (folder: Folder, name: string) => {
    setRenaming(null);
    const clean = name.trim();
    if (clean && clean !== folder.name) onFoldersChange(folders.map((f) => (f.id === folder.id ? { ...f, name: clean } : f)));
  };

  const dropHandlers = (section: Section) => {
    if (section.dropTo === undefined) return {};
    const accepts = (e: DragEvent) => e.dataTransfer.types.includes(DRAG_TYPE);
    return {
      onDragOver: (e: DragEvent) => {
        if (!accepts(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setDropTarget(section.key);
      },
      onDragLeave: (e: DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropTarget((t) => (t === section.key ? null : t));
      },
      onDrop: (e: DragEvent) => {
        setDropTarget(null);
        const path = e.dataTransfer.getData(DRAG_TYPE);
        if (path) {
          e.preventDefault();
          onFoldersChange(moveProject(folders, path, section.dropTo ?? null));
        }
      },
    };
  };

  return (
    <aside className="sidebar">
      <div className="titlebar-space" data-tauri-drag-region />

      <label className="search">
        <SearchIcon />
        <input
          type="search"
          placeholder="Search"
          value={query}
          spellCheck={false}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setQuery("");
            if (e.key === "Enter" && firstMatch) onSelect(firstMatch.id);
          }}
        />
      </label>

      <nav className="project-list">
        {sections.map((section) => {
          // Searching opens every section, so a match is never hidden in a collapsed one.
          const open = !!query.trim() || isOpen(section.key);
          let title: ReactNode = section.title;
          if (section.folder && renaming === section.folder.id) {
            const folder = section.folder;
            title = (
              <input
                className="group-rename"
                autoFocus
                defaultValue={folder.name}
                onFocus={(e) => e.target.select()}
                onClick={(e) => e.stopPropagation()}
                onBlur={(e) => rename(folder, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") setRenaming(null);
                }}
              />
            );
          }
          return (
            <section
              key={section.key}
              className={`group${section.muted ? " group-muted" : ""}${dropTarget === section.key ? " drop-target" : ""}`}
              {...dropHandlers(section)}
            >
              <h2
                className={`group-title${open ? " open" : ""}`}
                onClick={() => toggle(section.key)}
                onContextMenu={section.folder ? (e) => folderMenu(e, section.folder!) : undefined}
                onDoubleClick={section.folder ? () => setRenaming(section.folder!.id) : undefined}
              >
                <ChevronRightIcon />
                <span className="group-name">{title}</span>
                {!open && <span className="group-count">{section.projects.length}</span>}
              </h2>
              {open &&
                section.projects.map((p) => (
                  <ProjectRow
                    key={p.id}
                    project={p}
                    status={statuses[p.path]}
                    session={sessions[p.id]}
                    selected={p.id === selected}
                    now={now}
                    onSelect={() => onSelect(p.id)}
                    onContextMenu={(e) => projectMenu(e, p)}
                  />
                ))}
              {open && section.folder && section.projects.length === 0 && (
                <p className="group-empty">Drag projects here</p>
              )}
            </section>
          );
        })}

        {!loading && projects.length === 0 && (
          <p className="sidebar-note">No projects found. Add the folders where you keep them in Settings.</p>
        )}
        {projects.length > 0 && query.trim() && !firstMatch && <p className="sidebar-note">No matches.</p>}
      </nav>

      <footer className="sidebar-footer">
        <button className="icon-button" onClick={props.onOpenSettings} title="Settings">
          <GearIcon />
        </button>
        <button className="icon-button" onClick={() => newFolder()} title="New folder">
          <FolderPlusIcon />
        </button>
        <span className="sidebar-count">
          {loading ? "Looking for projects…" : `${projects.length} project${projects.length === 1 ? "" : "s"}`}
        </span>
        <button className="icon-button" onClick={props.onRefresh} title="Refresh projects" disabled={loading}>
          <RefreshIcon />
        </button>
      </footer>

      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} />}
    </aside>
  );
}

function ProjectRow({
  project,
  status,
  session,
  selected,
  now,
  onSelect,
  onContextMenu,
}: {
  project: Project;
  status?: GitStatus;
  session?: Session;
  selected: boolean;
  now: number;
  onSelect: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
}) {
  const terminals = session?.tabs.reduce((n, t) => n + t.panes.length, 0) ?? 0;
  const attention = session?.tabs.some((t) => t.attention) ?? false;
  const unread = session?.tabs.some((t) => t.unread) ?? false;
  const running = session?.tabs.some((t) => t.run) ?? false;
  const working = session?.tabs.some((t) => t.working) ?? false;

  // Only a branch off the default one, or a detached head, earns the second line.
  const branch = status && (status.branch === null ? "detached" : DEFAULT_BRANCHES.has(status.branch) ? null : status.branch);

  // The oldest wait and the longest run: the terminal that has waited longest is the one to answer first.
  const oldest = (times: (number | undefined)[]) => {
    const known = times.filter((t): t is number => t !== undefined);
    return known.length ? Math.min(...known) : undefined;
  };
  const waitingSince = oldest(session?.tabs.filter((t) => t.attention).map((t) => t.attentionSince) ?? []);
  const workingSince = oldest(session?.tabs.filter((t) => t.working).map((t) => t.workingSince) ?? []);

  let badge: ReactNode = null;
  if (attention)
    badge = (
      <>
        {waitingSince !== undefined && <span className="row-age">{age(waitingSince, now)}</span>}
        <span className="attention-dot" title={waitingSince !== undefined ? `Waiting for you for ${age(waitingSince, now)}` : "A terminal is asking for you"} />
      </>
    );
  else if (working)
    badge = (
      <>
        {workingSince !== undefined && <span className="row-age">{age(workingSince, now)}</span>}
        <span className="working-spinner" title={workingSince !== undefined ? `An agent has been working for ${age(workingSince, now)}` : "An agent is working"} />
      </>
    );
  else if (unread) badge = <span className="unread-dot" title="A terminal printed something and went quiet" />;
  else if (terminals > 0)
    badge = (
      <span className={`terminal-count${running ? " running" : ""}`} title={`${terminals} terminal${terminals === 1 ? "" : "s"} open${running ? ", project running" : ""}`}>
        {terminals}
      </span>
    );

  return (
    <button
      className={`project-row${selected ? " selected" : ""}`}
      onClick={onSelect}
      onContextMenu={onContextMenu}
      title={project.path}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_TYPE, project.path);
        e.dataTransfer.effectAllowed = "move";
      }}
    >
      <span className={`monogram kind-${project.kind}`}>{project.name.charAt(0).toUpperCase()}</span>
      <span className="project-text">
        <span className="project-name">{project.name}</span>
        {branch && <span className="project-meta">{branch}</span>}
      </span>
      {!!status?.changes && (
        <span className="changes-dot" title={`${status.changes} uncommitted file${status.changes === 1 ? "" : "s"}`} />
      )}
      {badge}
    </button>
  );
}
