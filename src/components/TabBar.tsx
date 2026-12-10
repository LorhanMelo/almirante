import { useState } from "react";
import { tabLabel, type Session } from "../lib/workspace";
import { CloseIcon, PlayIcon, SparkleIcon, TerminalIcon } from "./icons";

interface Props {
  session: Session;
  onActivate: (tabId: string) => void;
  onClose: (tabId: string) => void;
  onRename: (tabId: string, name: string) => void;
}

export function TabBar({ session, onActivate, onClose, onRename }: Props) {
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <div className="tab-bar" role="tablist">
      {session.tabs.map((tab) => {
        const active = tab.id === session.activeTab;
        const isAgent = tab.panes.some((p) => p.kind === "agent");
        const icon = tab.run ? <PlayIcon /> : isAgent ? <SparkleIcon /> : <TerminalIcon />;
        return (
          <div
            key={tab.id}
            role="tab"
            aria-selected={active}
            className={`tab${active ? " active" : ""}${tab.attention ? " attention" : ""}${tab.unread ? " unread" : ""}${tab.run ? " run" : ""}${tab.working ? " working" : ""}`}
            onMouseDown={(e) => {
              // Middle click closes, as in browsers and IDEs.
              if (e.button === 1) {
                e.preventDefault();
                onClose(tab.id);
              } else if (e.button === 0) onActivate(tab.id);
            }}
            onDoubleClick={() => setEditing(tab.id)}
            title="Double-click to rename"
          >
            <span className="tab-icon">{icon}</span>
            {editing === tab.id ? (
              <input
                className="tab-rename"
                autoFocus
                defaultValue={tab.name ?? ""}
                placeholder={tabLabel(tab)}
                onBlur={(e) => {
                  onRename(tab.id, e.target.value);
                  setEditing(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") setEditing(null);
                }}
              />
            ) : (
              <span className="tab-label">{tabLabel(tab)}</span>
            )}
            {tab.panes.length > 1 && <span className="tab-panes">{tab.panes.length}</span>}
            <button
              className="tab-close"
              title="Close"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => onClose(tab.id)}
            >
              <CloseIcon />
            </button>
          </div>
        );
      })}
    </div>
  );
}
