import { useEffect, useRef, useState } from "react";
import type { Project, ProjectTasks, Task } from "../lib/api";
import { MinusIcon, PlusIcon } from "./icons";

interface Props {
  project: Project;
  /** The project's saved recipe, or null when it runs the suggested tasks. */
  saved: Task[] | null;
  tasks: ProjectTasks | null;
  /** Null resets the project to the suggested tasks. */
  onSave: (recipe: Task[] | null) => void;
  onCancel: () => void;
}

const blank = (): Task => ({ name: "", command: "", source: "" });

/**
 * Edits what the Run button starts for one project: a list of commands, each
 * run in its own tab. It starts from the tasks found in the project's files.
 */
export function RunSheet({ project, saved, tasks, onSave, onCancel }: Props) {
  const [steps, setSteps] = useState<Task[]>(() => saved ?? tasks?.suggested ?? []);
  // The project's tasks may still be loading when the sheet opens; fill in the
  // suggestion when they arrive, unless the user has started editing.
  const touched = useRef(false);
  useEffect(() => {
    if (!saved && !touched.current && tasks) setSteps(tasks.suggested);
  }, [saved, tasks]);
  const edit = (fn: (current: Task[]) => Task[]) => {
    touched.current = true;
    setSteps(fn);
  };
  const unused = (tasks?.tasks ?? []).filter((t) => !steps.some((s) => s.command === t.command));

  const update = (index: number, patch: Partial<Task>) =>
    edit((current) => current.map((s, i) => (i === index ? { ...s, ...patch, source: patch.command !== undefined ? "" : s.source } : s)));

  const save = () => {
    const clean = steps
      .map((s) => ({ ...s, name: s.name.trim() || s.command.trim().split(/\s+/).slice(-1)[0] || "", command: s.command.trim() }))
      .filter((s) => s.command);
    onSave(clean);
  };

  return (
    <div className="overlay" onMouseDown={onCancel}>
      <div className="sheet" onMouseDown={(e) => e.stopPropagation()}>
        <header className="sheet-header">
          <h2>Run {project.name}</h2>
          <p>Each command opens in its own tab, in your shell, from the project folder. Stop ends them all.</p>
        </header>

        <section className="sheet-section">
          <div className="folder-list">
            {steps.map((step, i) => (
              <div key={i} className="folder-row step-row">
                <input
                  className="text-field step-name"
                  placeholder="name"
                  value={step.name}
                  spellCheck={false}
                  onChange={(e) => update(i, { name: e.target.value })}
                />
                <input
                  className="text-field"
                  placeholder="docker compose up"
                  value={step.command}
                  spellCheck={false}
                  autoFocus={i === steps.length - 1 && !step.command}
                  onChange={(e) => update(i, { command: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && save()}
                />
                <button className="icon-button small" title="Remove" onClick={() => edit((c) => c.filter((_, j) => j !== i))}>
                  <MinusIcon />
                </button>
              </div>
            ))}
            {steps.length === 0 && <div className="folder-empty">Nothing runs yet. Add a command below.</div>}
          </div>

          <div className="field-row">
            <button className="button" onClick={() => edit((c) => [...c, blank()])}>
              <PlusIcon />
              Add Command
            </button>
            {unused.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  const picked = unused[Number(e.target.value)];
                  if (picked) edit((c) => [...c, picked]);
                }}
              >
                <option value="" disabled>
                  Add from project…
                </option>
                {unused.map((t, i) => (
                  <option key={i} value={i}>
                    {t.command} ({t.source})
                  </option>
                ))}
              </select>
            )}
          </div>
          <p className="hint">
            Commands run as if you typed them, so anything your shell can run works: <code>cd api &amp;&amp; npm run dev</code>, a
            script, a Make target.
          </p>
        </section>

        <footer className="sheet-footer">
          {saved && (
            <button className="button sheet-footer-left" onClick={() => onSave(null)} title="Forget these commands and run what the project files suggest">
              Use Suggested
            </button>
          )}
          <button className="button" onClick={onCancel}>
            Cancel
          </button>
          <button className="button primary" onClick={save}>
            Save
          </button>
        </footer>
      </div>
    </div>
  );
}
