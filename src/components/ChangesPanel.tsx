import { useCallback, useEffect, useState } from "react";
import { api, basename, type Change, type Worktree } from "../lib/api";
import { confirmDialog } from "./ConfirmDialog";
import { CloseIcon, CodeIcon, RefreshIcon, UndoIcon } from "./icons";

interface Props {
  /** The project's own folder; its worktrees are listed next to it. */
  projectPath: string;
  onOpenFile: (file: string) => void;
  /** Something changed the repository: the project's git status is out of date. */
  onChanged: () => void;
  onClose: () => void;
}

/** How often the list is re-read while the panel is open: an agent may be editing files. */
const POLL_MS = 3000;

const STATUS_NAMES: Record<string, string> = {
  M: "Modified",
  A: "Added",
  D: "Deleted",
  R: "Renamed",
  C: "Copied",
  U: "Conflicted",
  "?": "Untracked",
};

/**
 * What changed since the last commit, in the project or in one of its worktrees,
 * with each file's diff, a way to throw a file's changes away, and a commit for all of them.
 */
export function ChangesPanel({ projectPath, onOpenFile, onChanged, onClose }: Props) {
  const [worktrees, setWorktrees] = useState<Worktree[]>([]);
  const [root, setRoot] = useState(projectPath);
  const [changes, setChanges] = useState<Change[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [diff, setDiff] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [committing, setCommitting] = useState(false);
  /** Why the list couldn't be read, such as a folder that isn't a repository. */
  const [loadError, setLoadError] = useState<string | null>(null);
  /** Git's message from the last discard or commit that failed, such as a commit hook's output. */
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRoot(projectPath);
    void api.gitWorktrees(projectPath).then(setWorktrees);
  }, [projectPath]);

  const load = useCallback(() => {
    api
      .gitChanges(root)
      .then((list) => {
        setChanges(list);
        setLoadError(null);
        setSelected((current) => (current && list.some((c) => c.file === current) ? current : (list[0]?.file ?? null)));
      })
      .catch((err) => {
        setChanges([]);
        setLoadError(String(err));
      });
  }, [root]);

  useEffect(() => {
    setChanges(null);
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  const change = changes?.find((c) => c.file === selected) ?? null;
  // Each read of the list makes a new `change`, so the diff reloads with it and a file an agent keeps editing stays current.
  useEffect(() => {
    if (!change) return setDiff(null);
    let stale = false;
    api
      .gitDiff(root, change.file, change.status === "?")
      .then((text) => !stale && setDiff(text))
      .catch((err) => !stale && setDiff(String(err)));
    return () => {
      stale = true;
    };
  }, [root, change]);

  const discard = async (c: Change) => {
    const untracked = c.status === "?";
    const ok = await confirmDialog({
      title: untracked ? `Delete ${basename(c.file)}?` : `Discard changes to ${basename(c.file)}?`,
      message: untracked ? "The file is deleted. This can't be undone." : "Its changes since the last commit are lost. This can't be undone.",
      okLabel: untracked ? "Delete" : "Discard",
    });
    if (!ok) return;
    setError(null);
    try {
      await api.gitDiscard(root, c);
    } catch (err) {
      setError(String(err));
    }
    load();
    onChanged();
  };

  const commit = async () => {
    setCommitting(true);
    setError(null);
    try {
      await api.gitCommitAll(root, message);
      setMessage("");
    } catch (err) {
      setError(String(err));
    } finally {
      setCommitting(false);
    }
    load();
    onChanged();
  };

  const sep = root.includes("\\") ? "\\" : "/";

  return (
    <aside className="changes-panel">
      <header className="changes-header">
        <span className="changes-title">Changes{changes && changes.length > 0 ? ` (${changes.length})` : ""}</span>
        {worktrees.length > 1 && (
          <select className="changes-worktree" value={root} onChange={(e) => setRoot(e.target.value)} title="Working tree">
            {worktrees.map((w) => (
              <option key={w.path} value={w.path}>
                {w.path === projectPath ? "Main folder" : basename(w.path)}
                {w.branch ? ` · ${w.branch}` : ""}
              </option>
            ))}
          </select>
        )}
        <button className="icon-button small" title="Refresh" onClick={load}>
          <RefreshIcon />
        </button>
        <button className="icon-button small" title="Close" onClick={onClose}>
          <CloseIcon />
        </button>
      </header>

      <div className="changes-list">
        {changes?.length === 0 && !loadError && <p className="changes-empty">No changes since the last commit.</p>}
        {changes?.map((c) => (
          <div
            key={c.file}
            className={`change-row${c.file === selected ? " selected" : ""}`}
            onClick={() => setSelected(c.file)}
            title={c.from ? `${c.from} → ${c.file}` : c.file}
          >
            <span className={`change-status status-${c.status === "?" ? "new" : c.status}`} title={STATUS_NAMES[c.status]}>
              {c.status}
            </span>
            <span className="change-name">{basename(c.file)}</span>
            <span className="change-dir">{c.file.slice(0, -basename(c.file).length).replace(/\/$/, "")}</span>
            {c.status !== "D" && (
              <button
                className="icon-button small"
                title="Open in editor"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenFile(`${root}${sep}${c.file}`);
                }}
              >
                <CodeIcon />
              </button>
            )}
            <button
              className="icon-button small"
              title={c.status === "?" ? "Delete file" : "Discard changes"}
              onClick={(e) => {
                e.stopPropagation();
                void discard(c);
              }}
            >
              <UndoIcon />
            </button>
          </div>
        ))}
      </div>

      <div className="diff-view">{diff !== null && <DiffText text={diff} />}</div>

      {(error ?? loadError) && (
        <pre className="changes-error" onClick={() => setError(null)} title={error ? "Click to dismiss" : undefined}>
          {error ?? loadError}
        </pre>
      )}

      {changes && changes.length > 0 && (
        <footer className="changes-footer">
          <input
            className="text-field"
            placeholder="Commit message"
            value={message}
            spellCheck={false}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && message.trim() && !committing) void commit();
            }}
          />
          <button className="button primary" disabled={!message.trim() || committing} onClick={() => void commit()} title="Stage every change and commit it">
            {committing ? "Committing…" : "Commit All"}
          </button>
        </footer>
      )}
    </aside>
  );
}

function DiffText({ text }: { text: string }) {
  if (!text.trim()) return <p className="changes-empty">No text changes to show.</p>;
  const lines = text.split("\n");
  // The header (`diff --git`, `index`, `---`, `+++`) repeats what the list already shows.
  const start = Math.max(0, lines.findIndex((l) => l.startsWith("@@") || l.startsWith("Binary")));
  return (
    <pre className="diff-text">
      {lines.slice(start).map((line, i) => {
        const kind = line.startsWith("@@") ? "hunk" : line.startsWith("+") ? "add" : line.startsWith("-") ? "del" : "";
        return (
          <div key={i} className={`diff-line ${kind}`}>
            {line || " "}
          </div>
        );
      })}
    </pre>
  );
}
