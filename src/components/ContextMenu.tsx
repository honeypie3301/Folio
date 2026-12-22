import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { clampMenuPosition } from '../contextMenuLayout';

export interface ContextMenuItem {
  id: string;
  label: string;
  hint?: string;
  disabled?: boolean;
  checked?: boolean;
  onSelect: () => void;
}

export interface ContextMenuSeparator {
  type: 'separator';
  id: string;
}

export type ContextMenuEntry = ContextMenuItem | ContextMenuSeparator;

interface ContextMenuProps {
  x: number;
  y: number;
  entries: ContextMenuEntry[];
  onClose: () => void;
}

function isSeparator(entry: ContextMenuEntry): entry is ContextMenuSeparator {
  return 'type' in entry && entry.type === 'separator';
}

export function ContextMenu({ x, y, entries, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState<number>(-1);

  const actionableIndices = entries.reduce<number[]>((acc, entry, idx) => {
    if (!isSeparator(entry) && !entry.disabled) {
      acc.push(idx);
    }
    return acc;
  }, []);

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pos = clampMenuPosition({
      x,
      y,
      menuWidth: rect.width,
      menuHeight: rect.height,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    });
    el.style.setProperty('--menu-x', `${pos.left}px`);
    el.style.setProperty('--menu-y', `${pos.top}px`);
  }, [x, y, entries]);

  useEffect(() => {
    setActiveIndex(-1);
    menuRef.current?.focus({ preventScroll: true });
  }, [x, y]);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (actionableIndices.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const curPos = actionableIndices.indexOf(activeIndex);
        const nextPos = curPos < 0 ? 0 : (curPos + 1) % actionableIndices.length;
        setActiveIndex(actionableIndices[nextPos]);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const curPos = actionableIndices.indexOf(activeIndex);
        const nextPos =
          curPos < 0
            ? actionableIndices.length - 1
            : (curPos - 1 + actionableIndices.length) % actionableIndices.length;
        setActiveIndex(actionableIndices[nextPos]);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setActiveIndex(actionableIndices[0]);
      } else if (e.key === 'End') {
        e.preventDefault();
        setActiveIndex(actionableIndices[actionableIndices.length - 1]);
      } else if (e.key === 'Enter' || e.key === ' ') {
        if (activeIndex >= 0) {
          const entry = entries[activeIndex];
          if (entry && !isSeparator(entry) && !entry.disabled) {
            e.preventDefault();
            onClose();
            entry.onSelect();
          }
        }
      }
    };
    const handleDismiss = () => onClose();

    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('blur', handleDismiss);
    window.addEventListener('resize', handleDismiss);
    window.addEventListener('scroll', handleDismiss, true);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('blur', handleDismiss);
      window.removeEventListener('resize', handleDismiss);
      window.removeEventListener('scroll', handleDismiss, true);
    };
  }, [actionableIndices, activeIndex, entries, onClose]);

  return (
    <div
      ref={menuRef}
      role="menu"
      tabIndex={-1}
      aria-label="Folio actions"
      onContextMenu={(e) => e.preventDefault()}
      className="no-print fixed left-[var(--menu-x)] top-[var(--menu-y)] z-50 min-w-[220px] max-w-[280px] border border-neutral-700 bg-black py-1 shadow-[0_12px_32px_rgba(0,0,0,0.85)] focus:outline-none select-none"
    >
      {entries.map((entry, idx) => {
        if (isSeparator(entry)) {
          return (
            <div
              key={entry.id}
              role="separator"
              className="my-1 h-px bg-neutral-800"
            />
          );
        }

        const isHighlighted = idx === activeIndex;
        return (
          <button
            key={entry.id}
            type="button"
            role="menuitem"
            disabled={entry.disabled}
            onMouseDown={(e) => e.preventDefault()}
            onMouseEnter={() => {
              if (!entry.disabled) setActiveIndex(idx);
            }}
            onClick={() => {
              if (entry.disabled) return;
              onClose();
              entry.onSelect();
            }}
            className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between gap-4 transition-colors ${
              entry.disabled
                ? 'text-neutral-600 cursor-not-allowed'
                : isHighlighted
                  ? 'bg-white text-black cursor-pointer'
                  : 'bg-black text-neutral-200 hover:bg-white hover:text-black cursor-pointer'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0 truncate">
              <span className="w-3 shrink-0 flex items-center justify-center">
                {entry.checked ? <Check className="w-3 h-3" strokeWidth={2.5} /> : null}
              </span>
              <span className="truncate">{entry.label}</span>
            </span>
            {entry.hint ? (
              <span
                className={`font-mono text-[10px] shrink-0 ${
                  entry.disabled
                    ? 'text-neutral-700'
                    : isHighlighted
                      ? 'text-neutral-700'
                      : 'text-neutral-500'
                }`}
              >
                {entry.hint}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
