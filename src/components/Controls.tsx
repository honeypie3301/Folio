import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

interface SharpCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  ariaLabel?: string;
  bordered?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

export function SharpCheckbox({
  checked,
  onChange,
  label,
  ariaLabel,
  bordered = false,
  size = 'md',
  className = '',
}: SharpCheckboxProps) {
  const boxClass = size === 'sm' ? 'w-3.5 h-3.5' : 'w-3.5 h-3.5';
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={ariaLabel ?? label}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={
        bordered
          ? `h-8 px-2.5 border border-neutral-800 bg-black text-xs text-neutral-200 hover:border-neutral-500 hover:text-white transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer select-none ${className}`
          : `inline-flex items-center gap-2 cursor-pointer select-none text-left ${className}`
      }
    >
      <span
        aria-hidden="true"
        className={`${boxClass} shrink-0 border flex items-center justify-center transition-colors ${
          checked
            ? 'border-white bg-white text-black'
            : 'border-neutral-600 bg-black text-transparent hover:border-neutral-300'
        }`}
      >
        {checked ? <Check className="w-2.5 h-2.5" strokeWidth={3} /> : null}
      </span>
      {label ? <span>{label}</span> : null}
    </button>
  );
}

export interface SharpSelectOption<T extends string> {
  value: T;
  label: string;
}

interface SharpSelectProps<T extends string> {
  value: T;
  options: SharpSelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  align?: 'left' | 'right';
  placement?: 'down' | 'up';
  className?: string;
}

export function SharpSelect<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  size = 'sm',
  align = 'left',
  placement = 'down',
  className = '',
}: SharpSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(() =>
    Math.max(0, options.findIndex((o) => o.value === value)),
  );
  const rootRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();

  const selected = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    setHighlightedIndex(Math.max(0, options.findIndex((o) => o.value === value)));

    const handlePointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open, options, value]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setHighlightedIndex((idx) => (idx + 1) % options.length);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setHighlightedIndex((idx) => (idx - 1 + options.length) % options.length);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else {
        const target = options[highlightedIndex];
        if (target) {
          onChange(target.value);
        }
        setOpen(false);
      }
    }
  };

  const triggerHeight = size === 'sm' ? 'h-7' : 'h-8';
  const positionClass =
    placement === 'up' ? 'bottom-full mb-1' : 'top-full mt-1';

  return (
    <div ref={rootRef} className={`relative shrink-0 ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={handleKeyDown}
        className={`${triggerHeight} px-2.5 border bg-black font-mono text-[11px] text-neutral-200 flex items-center justify-between gap-2 transition-colors whitespace-nowrap w-full cursor-pointer ${
          open ? 'border-white text-white' : 'border-neutral-800 hover:border-neutral-500 hover:text-white'
        }`}
      >
        <span className="truncate">{selected?.label}</span>
        <ChevronDown
          className={`w-3 h-3 text-neutral-500 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-white' : ''
          }`}
          strokeWidth={1.7}
        />
      </button>

      {open ? (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className={`absolute ${positionClass} z-50 min-w-full w-max border border-neutral-700 bg-black py-0.5 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isHighlighted = idx === highlightedIndex;
            return (
              <li key={opt.value} role="option" aria-selected={isSelected}>
                <button
                  type="button"
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full px-2.5 py-1.5 font-mono text-[11px] flex items-center justify-between gap-3 text-left transition-colors whitespace-nowrap cursor-pointer ${
                    isSelected
                      ? 'bg-white text-black font-medium'
                      : isHighlighted
                        ? 'bg-neutral-900 text-white'
                        : 'bg-black text-neutral-300'
                  }`}
                >
                  <span>{opt.label}</span>
                  {isSelected ? <Check className="w-3 h-3 shrink-0" strokeWidth={2.5} /> : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
