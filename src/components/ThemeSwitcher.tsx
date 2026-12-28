import { useEffect, useRef, useState } from 'react';
import { Check, Moon, Palette, Sun } from 'lucide-react';
import { THEME_OPTIONS, type ThemeId } from '../hooks/useTheme';

interface ThemeSwitcherProps {
  theme: ThemeId;
  onChangeTheme: (next: ThemeId) => void;
  placement?: 'header' | 'footer';
}

export function ThemeSwitcher({
  theme,
  onChangeTheme,
  placement = 'header',
}: ThemeSwitcherProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const activeOption =
    THEME_OPTIONS.find((item) => item.id === theme) ?? THEME_OPTIONS[0];
  const Icon = activeOption.isDark ? Moon : Sun;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Change appearance theme (current: ${activeOption.label})`}
        className={`inline-flex items-center gap-1.5 rounded-md border border-frame bg-panel px-2 text-xs font-medium text-fg transition-colors duration-150 hover:border-accent-gold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-gold sm:gap-2 sm:px-2.5 ${
          placement === 'header' ? 'min-h-[38px] sm:min-h-[40px]' : 'min-h-[36px]'
        }`}
      >
        <Icon className="h-3.5 w-3.5 text-accent-gold" aria-hidden="true" />
        <span className="hidden sm:inline">{activeOption.label}</span>
        <span
          aria-hidden="true"
          className="h-2.5 w-2.5 rounded-full border border-frame"
          style={{ backgroundColor: activeOption.swatches[1] }}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Appearance themes"
          className={`animate-pop-in absolute z-50 w-56 rounded-lg border border-frame bg-panel p-1.5 shadow-2xl ${
            placement === 'header'
              ? 'right-0 top-[calc(100%+8px)]'
              : 'bottom-[calc(100%+8px)] left-0 sm:left-auto sm:right-0'
          }`}
        >
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-mono uppercase tracking-widest text-fg-muted">
            <Palette className="h-3 w-3 text-accent-gold" aria-hidden="true" />
            <span>Theme</span>
          </div>

          <div className="mt-1 space-y-0.5">
            {THEME_OPTIONS.map((option) => {
              const selected = option.id === theme;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  onClick={() => {
                    onChangeTheme(option.id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-panel-alt text-fg'
                      : 'text-fg-muted hover:bg-panel-alt hover:text-fg'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className="flex h-5 w-5 shrink-0 overflow-hidden rounded-full border border-frame"
                    >
                      <span
                        className="h-full w-1/2"
                        style={{ backgroundColor: option.swatches[0] }}
                      />
                      <span
                        className="h-full w-1/2"
                        style={{ backgroundColor: option.swatches[1] }}
                      />
                    </span>
                    <div>
                      <span className="block text-xs font-semibold text-fg">
                        {option.label}
                      </span>
                      <span className="block text-[11px] text-fg-muted">
                        {option.description}
                      </span>
                    </div>
                  </div>
                  {selected && (
                    <Check
                      className="h-3.5 w-3.5 shrink-0 text-accent-gold"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
