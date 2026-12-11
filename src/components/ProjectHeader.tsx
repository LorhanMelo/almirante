import { useState } from "react";
import type { GitStatus, Project, ProjectTasks, Task, Tool } from "../lib/api";
import { shortcut } from "../lib/platform";
import { openUrl } from "@tauri-apps/plugin-opener";
import { BranchIcon, ChevronDownIcon, CodeIcon, GlobeIcon, PlayIcon, PlusIcon, SparkleIcon, SplitIcon, StopIcon } from "./icons";
import { Popover } from "./Popover";

interface Props {
  project: Project;
  status?: GitStatus;
  /** Local server addresses the project's terminals printed, in tab order. */
  urls: string[];
  /** Opens the changes panel. */
  onShowChanges: () => void;
  editors: Tool[];
  /** The editor this project opens in, if any is configured or detected. */
  editor: { id: string; name: string } | null;
  /** True when this project has its own editor instead of the default. */
  editorOverridden: boolean;
  agent: Tool | null;
  onOpenEditor: () => void;
  onChooseEditor: (editorId: string | null) => void;
  onAgent: () => void;
  onNewTerminal: () => void;
  onSplit: () => void;
  /** Tasks found in the project's files; null while loading. */
  tasks: ProjectTasks | null;
  /** What Run starts: the user's recipe, or the suggested tasks. */
  recipe: Task[];
  /** Run tabs are open. */
  running: boolean;
  stopping: boolean;
  onRun: () => void;
  onStop: () => void;
  onRunTask: (task: Task) => void;
  onEditRecipe: () => void;
}

export function ProjectHeader(props: Props) {
  const { project, status, editors, editor, editorOverridden, agent } = props;
  const [menuOpen, setMenuOpen] = useState(false);
  const [runMenuOpen, setRunMenuOpen] = useState(false);
  const { recipe, running, stopping, tasks } = props;
  const runTitle = recipe.length
    ? `Run ${recipe.map((t) => t.command).join(", ")} (${shortcut("R")})`
    : "Choose what Run starts";

  return (
    <header className="project-header" data-tauri-drag-region>
      <div className="project-heading" data-tauri-drag-region>
        <h1 data-tauri-drag-region>{project.name}</h1>
        {status && (
          <div className="git-pills">
            <span className="pill" title="Current branch">
              <BranchIcon />
              {status.branch ?? "detached HEAD"}
            </span>
            {status.changes > 0 && (
              <button className="pill pill-warn pill-button" onClick={props.onShowChanges} title={`Show the changes (${shortcut("G", { shift: true })})`}>
                {status.changes} uncommitted
              </button>
            )}
            {(status.ahead > 0 || status.behind > 0) && (
              <span className="pill" title="Commits ahead of and behind the upstream branch">
                {status.ahead > 0 && `↑${status.ahead}`} {status.behind > 0 && `↓${status.behind}`}
              </span>
            )}
          </div>
        )}
        {props.urls.map((url) => (
          <button key={url} className="pill pill-button" onClick={() => void openUrl(url)} title={`Open ${url} in the browser`}>
            <GlobeIcon />
            {url.replace(/^https?:\/\//, "").replace(/\/$/, "")}
          </button>
        ))}
      </div>

      <div className="toolbar">
        <div className="split-button">
          {running ? (
            <button className="button" onClick={props.onStop} disabled={stopping} title="Stop the running tasks and close their tabs">
              <StopIcon />
              {stopping ? "Stopping…" : "Stop"}
            </button>
          ) : (
            <button className="button" onClick={recipe.length ? props.onRun : props.onEditRecipe} title={runTitle}>
              <PlayIcon />
              Run
            </button>
          )}
          <button className="button button-chevron" onClick={() => setRunMenuOpen((o) => !o)} title="Run one task">
            <ChevronDownIcon />
          </button>
          <Popover open={runMenuOpen} onClose={() => setRunMenuOpen(false)}>
            {tasks && tasks.tasks.length > 0 && (
              <>
                <div className="popover-label">Run in a new tab</div>
                <div className="popover-scroll">
                  {tasks.tasks.map((t, i) => [
                    t.source !== tasks.tasks[i - 1]?.source && (
                      <div key={`h${i}`} className="popover-source">
                        {t.source}
                      </div>
                    ),
                    <button
                      key={i}
                      className="popover-item task-item"
                      title={t.command}
                      onClick={() => {
                        props.onRunTask(t);
                        setRunMenuOpen(false);
                      }}
                    >
                      <span>{t.name}</span>
                      <span className="task-command">{t.command}</span>
                    </button>,
                  ])}
                </div>
                <div className="popover-separator" />
              </>
            )}
            {tasks && tasks.tasks.length === 0 && <div className="popover-label">No tasks found in this project</div>}
            <button
              className="popover-item"
              onClick={() => {
                props.onEditRecipe();
                setRunMenuOpen(false);
              }}
            >
              Edit Run Command…
            </button>
          </Popover>
        </div>

        <div className="split-button">
          <button
            className="button"
            onClick={props.onOpenEditor}
            disabled={!editor}
            title={editor ? `Open in ${editor.name} (${shortcut("O")})` : "No editor found"}
          >
            <CodeIcon />
            {editor ? `Open in ${editor.name}` : "No editor found"}
          </button>
          {editors.length > 0 && (
            <button className="button button-chevron" onClick={() => setMenuOpen((o) => !o)} title="Choose editor">
              <ChevronDownIcon />
            </button>
          )}
          <Popover open={menuOpen} onClose={() => setMenuOpen(false)}>
            <div className="popover-label">Open this project with</div>
            {editors.map((e) => (
              <button
                key={e.id}
                className={`popover-item${editor?.id === e.id ? " checked" : ""}`}
                onClick={() => {
                  props.onChooseEditor(e.id);
                  setMenuOpen(false);
                }}
              >
                {e.name}
              </button>
            ))}
            {editorOverridden && (
              <>
                <div className="popover-separator" />
                <button
                  className="popover-item"
                  onClick={() => {
                    props.onChooseEditor(null);
                    setMenuOpen(false);
                  }}
                >
                  Use Default Editor
                </button>
              </>
            )}
          </Popover>
        </div>

        {agent && (
          <button className="button" onClick={props.onAgent} title={`New terminal running ${agent.id} (${shortcut("A", { shift: true })})`}>
            <SparkleIcon />
            {agent.name}
          </button>
        )}
        <button className="icon-button" onClick={props.onSplit} title={`Split pane (${shortcut("D")})`}>
          <SplitIcon />
        </button>
        <button className="icon-button" onClick={props.onNewTerminal} title={`New terminal (${shortcut("T")})`}>
          <PlusIcon />
        </button>
      </div>
    </header>
  );
}
