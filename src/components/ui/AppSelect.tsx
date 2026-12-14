import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Plus } from 'lucide-react';

export interface AppSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface AppSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: AppSelectOption[];
  placeholder?: string;
  emptyText?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  actionOption?: {
    label: string;
    onClick: () => void;
  };
  ariaLabel?: string;
}

export const AppSelect: React.FC<AppSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Select...',
  emptyText = 'No options available',
  disabled = false,
  size = 'md',
  className = '',
  actionOption,
  ariaLabel,
}) => {
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const selectedOption = options.find((o) => o.value === value);

  const updatePosition = () => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const availableBelow = Math.max(120, window.innerHeight - rect.bottom - 12);

    setMenuStyle({
      position: 'fixed',
      left: rect.left,
      top: rect.bottom + 4,
      width: Math.max(rect.width, 160),
      maxHeight: Math.min(256, availableBelow),
      zIndex: 9999,
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const activeIdx = options.findIndex((o) => o.value === value && !o.disabled);
    setHighlightedIndex(activeIdx >= 0 ? activeIdx : 0);
  }, [open, options.length, value]);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };

    const handleScrollOrResize = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => {
        for (let step = 1; step <= options.length; step++) {
          const next = (prev + step) % options.length;
          if (!options[next]?.disabled) return next;
        }
        return prev;
      });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => {
        for (let step = 1; step <= options.length; step++) {
          const next = (prev - step + options.length) % options.length;
          if (!options[next]?.disabled) return next;
        }
        return prev;
      });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = options[highlightedIndex];
      if (target && !target.disabled) {
        onChange(target.value);
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
  };

  const handleSelect = (opt: AppSelectOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const textSizeClass = size === 'sm' ? 'text-xs' : 'text-sm';

  return (
    <div className={`relative ${className || 'w-full'}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2 ${textSizeClass} text-left rounded-md border transition-colors ${
          disabled
            ? 'bg-[#F1F5F9] border-[#E2E8F0] text-[#94A3B8] cursor-not-allowed'
            : open
            ? 'bg-white border-[#0F766E] ring-2 ring-[#0F766E]/15 text-[#1E293B] cursor-pointer'
            : 'bg-[#F8FAFC] border-[#E2E8F0] hover:border-[#0D9488]/60 text-[#1E293B] cursor-pointer'
        }`}
      >
        <span className={`truncate ${selectedOption ? 'text-[#1E293B]' : 'text-[#64748B]'}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-[#64748B] transition-transform duration-150 ${
            open ? 'rotate-180 text-[#0F766E]' : ''
          }`}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            style={menuStyle}
            className="bg-white border border-[#CBD5E1] rounded-lg shadow-lg py-1 max-h-64 overflow-y-auto"
          >
            {options.length === 0 ? (
              <div className="px-3 py-2 text-xs text-[#64748B]">{emptyText}</div>
            ) : (
              options.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <button
                    key={`${opt.value}-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    onMouseEnter={() => !opt.disabled && setHighlightedIndex(idx)}
                    onMouseLeave={() => setHighlightedIndex(-1)}
                    onClick={() => handleSelect(opt)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 ${textSizeClass} text-left transition-colors ${
                      opt.disabled
                        ? 'text-[#94A3B8] cursor-not-allowed'
                        : isHighlighted
                        ? 'bg-[#0F766E] text-white cursor-pointer'
                        : isSelected
                        ? 'bg-[#F0FDFA] text-[#0F766E] font-medium cursor-pointer'
                        : 'text-[#1E293B] hover:bg-[#0F766E] hover:text-white cursor-pointer'
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
                    {isSelected && (
                      <Check
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isHighlighted ? 'text-white' : 'text-[#0F766E]'
                        }`}
                      />
                    )}
                  </button>
                );
              })
            )}

            {actionOption && (
              <div className="border-t border-[#E2E8F0] mt-1 pt-1">
                <button
                  type="button"
                  onMouseEnter={() => setHighlightedIndex(-1)}
                  onClick={() => {
                    setOpen(false);
                    actionOption.onClick();
                  }}
                  className={`w-full flex items-center gap-1.5 px-3 py-2 ${textSizeClass} font-medium text-[#0F766E] hover:bg-[#0F766E] hover:text-white transition-colors cursor-pointer`}
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{actionOption.label}</span>
                </button>
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
