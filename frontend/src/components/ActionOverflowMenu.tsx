import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

type Action = {
  id: string;
  label: string;
  description?: string;
  icon?: React.ReactNode;
  shortcut?: string;
  disabled?: boolean;
  danger?: boolean;
  onClick: () => void;
};

interface Props {
  label?: string;
  icon?: React.ReactNode;
  groups: { title?: string; items: Action[] }[];
  align?: 'left' | 'right';
}

export function ActionOverflowMenu({ label = '更多操作', icon, groups, align = 'right' }: Props) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const enabled = () => Array.from(panel.current?.querySelectorAll<HTMLButtonElement>('button:enabled') ?? []);

  function dismiss() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    const box = panel.current;
    const button = trigger.current;
    if (!open || !box || !button) return;
    function position() {
      if (!box || !button) return;
      const r = button.getBoundingClientRect();
      const left = align === 'right' ? r.right - box.offsetWidth : r.left;
      const below = window.innerHeight - r.bottom - 18;
      const above = r.top - 18;
      const upward = below < box.scrollHeight && above > below;
      box.style.maxHeight = Math.max(0, upward ? above : below) + 'px';
      box.style.top = (upward ? r.top - 7 - box.offsetHeight : r.bottom + 7) + 'px';
      box.style.left = Math.max(10, Math.min(left, window.innerWidth - box.offsetWidth - 10)) + 'px';
      box.style.transformOrigin = align + (upward ? ' bottom' : ' top');
    }
    function outside(e: Event) {
      if (!box?.contains(e.target as Node) && !button?.contains(e.target as Node)) setOpen(false);
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        dismiss();
      }
    }
    position();
    enabled()[0]?.focus({ preventScroll: true });
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open, align]);

  return <>
    <button ref={trigger} type="button" className="hk-action-menu-trigger" aria-haspopup="menu"
      aria-controls={open ? id : undefined} aria-expanded={open} onClick={() => setOpen(v => !v)}
      onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); } }}>
      {icon}{label}<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
        <path d="m2 4 4 4 4-4" stroke="currentColor" strokeWidth="1.5" fill="none" />
      </svg>
    </button>
    {open && createPortal(
      <div id={id} ref={panel} role="menu" aria-label={label} className="hk-action-menu-popover"
        onKeyDown={e => {
          e.stopPropagation();
          if (e.key === 'Tab') { dismiss(); return; }
          const items = enabled();
          const i = items.indexOf(document.activeElement as HTMLButtonElement);
          const next = { ArrowUp: i - 1, ArrowDown: i + 1, Home: 0, End: items.length - 1 }[e.key];
          if (next !== undefined && items.length) {
            e.preventDefault();
            items[(next + items.length) % items.length].focus();
          }
        }}>
        {groups.filter(g => g.items.length).map(group => (
          <div key={group.title ?? group.items[0].id} role="group" aria-label={group.title}>
            {group.title && <div className="hk-action-menu-group-label">{group.title}</div>}
            {group.items.map(item => (
              <button key={item.id} type="button" role="menuitem" tabIndex={-1} data-testid={item.id}
                className="hk-action-menu-item" disabled={item.disabled} data-danger={item.danger}
                onClick={() => { dismiss(); item.onClick(); }}>
                {item.icon}<span>{item.label}{item.description && <small>{item.description}</small>}</span>
                {item.shortcut && <kbd>{item.shortcut}</kbd>}
              </button>
            ))}
          </div>
        ))}
      </div>, document.body)}
  </>;
}
