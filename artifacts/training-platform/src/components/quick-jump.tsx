import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { Search, X } from "lucide-react";

type Item = { href: string; label: string };

export function QuickJump({ items }: { items: Item[] }) {
  const [location, navigate] = useLocation();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  function openDialog() {
    if (!dialog.current || dialog.current.open) return;
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setQuery("");
    setActive(0);
    dialog.current.showModal();
    input.current?.focus();
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      openDialog();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const results = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const seen = new Set<string>();
    return items.filter(item => {
      if (seen.has(item.href)) return false;
      seen.add(item.href);
      return !normalized || item.label.toLowerCase().includes(normalized) || item.href.includes(normalized);
    }).slice(0, 12);
  }, [items, query]);

  function go(item?: Item) {
    if (!item) return;
    if (item.href !== location) returnFocus.current = null;
    dialog.current?.close();
    navigate(item.href);
  }

  return <>
    <button type="button" className="quick-jump-trigger" onClick={openDialog} aria-label="Quick jump to a page" aria-keyshortcuts="Control+K Meta+K">
      <Search size={15} aria-hidden="true" /><span>Jump to…</span><kbd aria-hidden="true">Ctrl K</kbd>
    </button>
    <dialog ref={dialog} className="quick-jump" aria-labelledby="quick-jump-title" onClose={() => returnFocus.current?.focus()}>
      <div className="quick-jump-heading">
        <h2 id="quick-jump-title">Quick jump</h2>
        <button type="button" aria-label="Close quick jump" onClick={() => dialog.current?.close()}><X size={18} aria-hidden="true" /></button>
      </div>
      <input
        ref={input}
        value={query}
        onChange={event => { setQuery(event.target.value); setActive(0); }}
        onKeyDown={event => {
          if (!results.length) return;
          if (event.key === "ArrowDown") { event.preventDefault(); setActive(index => Math.min(results.length - 1, index + 1)); }
          else if (event.key === "ArrowUp") { event.preventDefault(); setActive(index => Math.max(0, index - 1)); }
          else if (event.key === "Enter") { event.preventDefault(); go(results[active]); }
        }}
        placeholder="Search by page name"
        aria-label="Search pages"
        aria-controls="quick-jump-list"
        aria-activedescendant={results[active] ? `qj-${active}` : undefined}
        role="combobox"
        aria-expanded="true"
      />
      <ul id="quick-jump-list" role="listbox" aria-label="Pages">
        {results.map((item, index) => <li key={item.href} id={`qj-${index}`} role="option" aria-selected={index === active}
          className={index === active ? "active" : ""} onMouseEnter={() => setActive(index)} onClick={() => go(item)}>{item.label}</li>)}
      </ul>
      {!results.length && <p role="status" className="quick-jump-hint">No matching page</p>}
      <p className="quick-jump-hint">Use the arrow keys to choose a page, Enter to open it, or Esc to close.</p>
    </dialog>
  </>;
}
