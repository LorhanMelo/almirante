import { useState, type DragEvent } from "react";
import { age, useNow } from "../lib/time";
import { tabLabel, type Session } from "../lib/workspace";
import { CloseIcon, PlayIcon, SparkleIcon, TerminalIcon } from "./icons";

interface Props {
  session: Session;
  onActivate: (tabId: string) => void;
  onClose: (tabId: string) => void;
  onRename: (tabId: string, name: string) => void;
  /** `toIndex` counts the tabs without the one being moved. */
  onMove: (tabId: string, toIndex: number) => void;
}

/** Drag payload type for a tab, so drops from outside the tab bar are ignored. */
const DRAG_TYPE = "application/x-terminal-tab";

export function TabBar({ session, onActivate, onClose, onRename, onMove }: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  /** Where a dragged tab would land: before the tab at this index (`tabs.length` for the end). */
  const [dropAt, setDropAt] = useState<number | null>(null);
  const now = useNow();

  const dropIndex = (e: DragEvent<HTMLDivElement>, index: number) => {
    const box = e.currentTarget.getBoundingClientRect();
    return e.clientX < box.left + box.width / 2 ? index : index + 1;
  };

  const drop = () => {
    const from = session.tabs.findIndex((t) => t.id === dragging);
    if (dragging && from >= 0 && dropAt !== null) {
      const to = dropAt > from ? dropAt - 1 : dropAt;
      if (to !== from) onMove(dragging, to);
    }
    setDragging(null);
    setDropAt(null);
  };

  return (
    <div className="tab-bar" role="tablist">
      {session.tabs.map((tab, index) => {
        const active = tab.id === session.activeTab;
        const isAgent = tab.panes.some((p) => p.kind === "agent");
        // The same marks as the sidebar, so with two agents in one project the tab shows which one it was.
        let icon = tab.run ? <PlayIcon /> : isAgent ? <SparkleIcon /> : <TerminalIcon />;
        let status = "Double-click to rename";
        if (tab.attention) {
          icon = <span className="attention-dot" />;
          if (tab.attentionSince) status = `Waiting for you for ${age(tab.attentionSince, now)}`;
        } else if (tab.working) {
          icon = <span className="working-spinner" />;
          if (tab.workingSince) status = `Working for ${age(tab.workingSince, now)}`;
        }
        const dropClass = dragging && dragging !== tab.id ? (dropAt === index ? " drop-before" : dropAt === index + 1 ? " drop-after" : "") : "";
        return (
          <div
            key={tab.id}
            role="tab"
            aria-selected={active}
            className={`tab${active ? " active" : ""}${tab.attention ? " attention" : ""}${tab.unread ? " unread" : ""}${tab.run ? " run" : ""}${tab.working ? " working" : ""}${dragging === tab.id ? " dragging" : ""}${dropClass}`}
            draggable={editing !== tab.id}
            onDragStart={(e) => {
              e.dataTransfer.setData(DRAG_TYPE, tab.id);
              e.dataTransfer.effectAllowed = "move";
              setDragging(tab.id);
            }}
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              setDropAt(dropIndex(e, index));
            }}
            onDrop={(e) => {
              e.preventDefault();
              drop();
            }}
            onDragEnd={() => {
              setDragging(null);
              setDropAt(null);
            }}
            onMouseDown={(e) => {
              // Middle click closes, as in browsers and IDEs.
              if (e.button === 1) {
                e.preventDefault();
                onClose(tab.id);
              } else if (e.button === 0) onActivate(tab.id);
            }}
            onDoubleClick={() => setEditing(tab.id)}
            title={status}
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
