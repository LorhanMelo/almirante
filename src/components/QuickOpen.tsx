import { useEffect, useMemo, useRef, useState } from "react";
import { basename, type GitStatus, type Project } from "../lib/api";
import { SearchIcon } from "./icons";

interface Props {
  projects: Project[];
  statuses: Record<string, GitStatus>;
  onPick: (id: string) => void;
  onClose: () => void;
}

/** Scores `name` against `query` as a subsequence; lower is better, null is no match. */
function score(name: string, query: string): number | null {
  const n = name.toLowerCase();
  const q = query.toLowerCase();
  if (!q) return 0;
  if (n.startsWith(q)) return 0;
  const at = n.indexOf(q);
  if (at >= 0) return 1 + at;
  let i = 0;
  let gaps = 0;
  for (const ch of n) {
    if (ch === q[i]) i++;
    else if (i > 0) gaps++;
    if (i === q.length) return 100 + gaps;
  }
  return null;
}

export function QuickOpen({ projects, statuses, onPick, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const list = useRef<HTMLDivElement>(null);

  const results = useMemo(
    () =>
      projects
        .map((p) => ({ p, s: score(p.name, query.trim()) }))
        .filter((r): r is { p: Project; s: number } => r.s !== null)
        .sort((a, b) => a.s - b.s || a.p.name.localeCompare(b.p.name))
        .map((r) => r.p),
    [projects, query],
  );

  useEffect(() => setIndex(0), [query]);
  useEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: "nearest" });
  }, [index]);

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className="quick-open" onMouseDown={(e) => e.stopPropagation()}>
        <label className="quick-open-input">
          <SearchIcon />
          <input
            autoFocus
            placeholder="Go to project"
            value={query}
            spellCheck={false}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setIndex((i) => Math.min(i + 1, results.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setIndex((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter" && results[index]) {
                onPick(results[index].id);
              } else if (e.key === "Escape") {
                onClose();
              }
            }}
          />
        </label>
        <div className="quick-open-list" ref={list}>
          {results.map((p, i) => (
            <button
              key={p.id}
              className={`quick-open-item${i === index ? " active" : ""}`}
              onMouseMove={() => setIndex(i)}
              onClick={() => onPick(p.id)}
            >
              <span className={`monogram kind-${p.kind}`}>{p.name.charAt(0).toUpperCase()}</span>
              <span className="quick-open-name">{p.name}</span>
              <span className="quick-open-meta">
                {statuses[p.path]?.branch ? `${statuses[p.path].branch} · ` : ""}
                {basename(p.root)}
              </span>
            </button>
          ))}
          {results.length === 0 && <div className="quick-open-empty">No projects match “{query}”.</div>}
        </div>
      </div>
    </div>
  );
}
