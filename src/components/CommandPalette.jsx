import { useEffect, useMemo, useRef, useState } from "react";
import useFocusTrap from "../hooks/useFocusTrap.js";

const optionId = (command) => `pf-command-${command.id}`;

// Mounted only while open, so every opening starts with an empty search.
function CommandPaletteDialog({ commands, onClose }) {
  const [query, setQuery] = useState("");
  const [highlightedId, setHighlightedId] = useState(null);
  const containerRef = useRef(null);
  const listRef = useRef(null);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(command => `${command.label} ${command.group || ""}`.toLowerCase().includes(q));
  }, [commands, query]);
  const runnable = filtered.filter(command => !command.disabled);
  // Falls back to the first runnable result when a search drops the old one.
  const active = runnable.find(command => command.id === highlightedId) || runnable[0] || null;
  const activeId = active ? optionId(active) : undefined;

  // Focus trap owns Escape. The previous window-level Escape handler is
  // dropped to avoid double-firing onClose with the trap's onEscape.
  useFocusTrap(true, containerRef, { restore: true, autoFocus: true, onEscape: onClose });

  useEffect(() => {
    if (!activeId) return;
    listRef.current?.querySelector(`[id="${activeId}"]`)?.scrollIntoView?.({ block: "nearest" });
  }, [activeId]);

  const runCommand = (command) => {
    command.run();
    onClose();
  };

  const onSearchKeyDown = (event) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!active) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = (runnable.indexOf(active) + step + runnable.length) % runnable.length;
      setHighlightedId(runnable[next].id);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (active) runCommand(active);
    }
  };

  return (
    <div className="pf-modal-backdrop" onClick={onClose}>
      <div
        ref={containerRef}
        className="pf-modal pf-command-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pf-command-title"
        onClick={e => e.stopPropagation()}
      >
        <div className="pf-modal-head">
          <div className="pf-modal-title" id="pf-command-title">Command Palette</div>
          <div className="pf-modal-copy">Run editor tools, adjustments, filters, view options, and layer effects. Up and Down choose, Enter runs.</div>
        </div>
        <div className="pf-modal-body">
          <input
            className="pf-input"
            autoFocus
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={onSearchKeyDown}
            placeholder="Search commands"
            aria-label="Search commands"
            role="combobox"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-controls="pf-command-list"
            aria-activedescendant={activeId}
          />
          <div ref={listRef} className="pf-command-list" id="pf-command-list" role="listbox" aria-label="Commands">
            {filtered.map(command => (
              <button
                key={command.id}
                id={optionId(command)}
                className={`pf-command-item ${command === active ? "active" : ""}`}
                type="button"
                role="option"
                aria-selected={command === active}
                tabIndex={-1}
                disabled={command.disabled}
                onMouseMove={() => { if (command !== active) setHighlightedId(command.id); }}
                onClick={() => runCommand(command)}
              >
                <span>{command.label}</span>
                {command.group && <small>{command.group}</small>}
              </button>
            ))}
          </div>
          {!filtered.length && <p className="pf-command-empty" role="status">No commands match “{query.trim()}”.</p>}
        </div>
        <div className="pf-modal-actions">
          <button className="pf-mbtn" type="button" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

export default function CommandPalette({ open, commands, onClose }) {
  if (!open) return null;
  return <CommandPaletteDialog commands={commands} onClose={onClose} />;
}
