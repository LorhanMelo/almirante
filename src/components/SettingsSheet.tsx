import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { api, type Settings, type Tool } from "../lib/api";
import { shortcut } from "../lib/platform";
import { DEFAULT_FONT_SIZE, MAX_FONT_SIZE, MIN_FONT_SIZE } from "../lib/terminalTheme";
import { FolderIcon, MinusIcon, PlusIcon } from "./icons";

interface Props {
  settings: Settings;
  editors: Tool[];
  agents: Tool[];
  /** First run: the sheet becomes the welcome screen and can't be dismissed without folders. */
  welcome: boolean;
  onSave: (settings: Settings) => void;
  onCancel: () => void;
}

const AUTO = "__auto__";
const CUSTOM = "__custom__";
const NONE = "__none__";

export function SettingsSheet({ settings, editors, agents, welcome, onSave, onCancel }: Props) {
  const [roots, setRoots] = useState<string[]>(settings.roots);
  const [suggested, setSuggested] = useState<string[]>([]);

  const editorIsCustom = settings.editor?.startsWith("custom:") ?? false;
  const [editorChoice, setEditorChoice] = useState(editorIsCustom ? CUSTOM : (settings.editor ?? AUTO));
  const [editorCommand, setEditorCommand] = useState(editorIsCustom ? settings.editor!.slice(7) : "");

  const agentIsCustom = settings.agent !== null && settings.agent !== "" && !agents.some((a) => a.id === settings.agent);
  const [agentChoice, setAgentChoice] = useState(
    settings.agent === null ? AUTO : settings.agent === "" ? NONE : agentIsCustom ? CUSTOM : settings.agent,
  );
  const [agentCommand, setAgentCommand] = useState(agentIsCustom ? settings.agent! : "");
  const [font, setFont] = useState(settings.terminalFont ?? "");
  const [fontSize, setFontSize] = useState(String(settings.terminalFontSize ?? DEFAULT_FONT_SIZE));

  useEffect(() => {
    if (!welcome) return;
    void api.suggestedRoots().then((found) => {
      setSuggested(found);
      // On first run, start with every suggestion ticked; the user unticks what they don't want.
      setRoots((current) => (current.length ? current : found));
    });
  }, [welcome]);

  const candidates = [...new Set([...suggested, ...roots])];

  const addFolder = async () => {
    const picked = await open({ directory: true, multiple: true, title: "Choose project folders" });
    const paths = Array.isArray(picked) ? picked : picked ? [picked] : [];
    setRoots((current) => [...new Set([...current, ...paths])]);
  };

  const toggle = (path: string) =>
    setRoots((current) => (current.includes(path) ? current.filter((r) => r !== path) : [...current, path]));

  const save = () => {
    const editor =
      editorChoice === AUTO ? null : editorChoice === CUSTOM ? (editorCommand.trim() ? `custom:${editorCommand.trim()}` : null) : editorChoice;
    const agent = agentChoice === AUTO ? null : agentChoice === NONE ? "" : agentChoice === CUSTOM ? agentCommand.trim() || null : agentChoice;
    const size = Math.round(Number(fontSize));
    const terminalFontSize = Number.isFinite(size) && size !== DEFAULT_FONT_SIZE ? Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, size)) : null;
    onSave({ ...settings, roots, editor, agent, terminalFont: font.trim() || null, terminalFontSize });
  };

  return (
    <div className="overlay" onMouseDown={welcome ? undefined : onCancel}>
      <div className="sheet" onMouseDown={(e) => e.stopPropagation()}>
        {welcome ? (
          <header className="sheet-header">
            <h2>Welcome</h2>
            <p>Pick the folders where you keep your projects. Every project inside them shows up in the sidebar.</p>
          </header>
        ) : (
          <header className="sheet-header">
            <h2>Settings</h2>
          </header>
        )}

        <section className="sheet-section">
          <h3>Project folders</h3>
          <div className="folder-list">
            {(welcome ? candidates : roots).map((path) => (
              <div key={path} className="folder-row">
                {welcome ? (
                  <input type="checkbox" checked={roots.includes(path)} onChange={() => toggle(path)} />
                ) : (
                  <FolderIcon />
                )}
                <span className="folder-path" title={path}>
                  {path}
                </span>
                {!welcome && (
                  <button className="icon-button small" title="Remove" onClick={() => toggle(path)}>
                    <MinusIcon />
                  </button>
                )}
              </div>
            ))}
            {(welcome ? candidates : roots).length === 0 && <div className="folder-empty">No folders yet.</div>}
          </div>
          <button className="button" onClick={addFolder}>
            <PlusIcon />
            Add Folder…
          </button>
        </section>

        {!welcome && (
          <>
            <section className="sheet-section">
              <h3>Editor</h3>
              <div className="field-row">
                <select value={editorChoice} onChange={(e) => setEditorChoice(e.target.value)}>
                  <option value={AUTO}>Automatic{editors[0] ? ` (${editors[0].name})` : ""}</option>
                  {editors.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                  <option value={CUSTOM}>Custom command…</option>
                </select>
                {editorChoice === CUSTOM && (
                  <input
                    className="text-field"
                    placeholder="my-editor {path}"
                    value={editorCommand}
                    spellCheck={false}
                    onChange={(e) => setEditorCommand(e.target.value)}
                  />
                )}
              </div>
              {editorChoice === CUSTOM && (
                <p className="hint">
                  The command runs directly, without a shell. Don’t wrap it in <code>sh -c</code> or similar: a file name
                  would then run as shell code.
                </p>
              )}
              <p className="hint">Projects can use a different editor: pick it from the arrow next to “Open in”.</p>
            </section>

            <section className="sheet-section">
              <h3>AI agent</h3>
              <div className="field-row">
                <select value={agentChoice} onChange={(e) => setAgentChoice(e.target.value)}>
                  <option value={AUTO}>Automatic{agents[0] ? ` (${agents[0].name})` : " (none found)"}</option>
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                  <option value={CUSTOM}>Custom command…</option>
                  <option value={NONE}>None</option>
                </select>
                {agentChoice === CUSTOM && (
                  <input
                    className="text-field"
                    placeholder="claude --model opus"
                    value={agentCommand}
                    spellCheck={false}
                    onChange={(e) => setAgentCommand(e.target.value)}
                  />
                )}
              </div>
              <p className="hint">The agent button opens a new terminal and runs this command in it.</p>
            </section>

            <section className="sheet-section">
              <h3>Terminal</h3>
              <div className="field-row">
                <input
                  className="text-field"
                  placeholder="Font, such as JetBrains Mono or MesloLGS NF"
                  value={font}
                  spellCheck={false}
                  onChange={(e) => setFont(e.target.value)}
                />
                <input
                  className="text-field size-field"
                  type="number"
                  min={MIN_FONT_SIZE}
                  max={MAX_FONT_SIZE}
                  value={fontSize}
                  title="Text size in points"
                  onChange={(e) => setFontSize(e.target.value)}
                />
              </div>
              <p className="hint">
                Leave the font empty for the system’s monospaced font. {shortcut("+")} and {shortcut("−")} change the size,{" "}
                {shortcut("0")} resets it.
              </p>
            </section>
          </>
        )}

        <footer className="sheet-footer">
          {!welcome && (
            <button className="button" onClick={onCancel}>
              Cancel
            </button>
          )}
          <button className="button primary" onClick={save} disabled={welcome && roots.length === 0}>
            {welcome ? "Continue" : "Save"}
          </button>
        </footer>
      </div>
    </div>
  );
}
