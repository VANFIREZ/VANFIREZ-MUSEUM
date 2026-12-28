import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'hero' | 'footer';
}

export function PWAInstallButton({ variant = 'footer' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  const buttonClassName =
    variant === 'hero'
      ? 'inline-flex min-h-[46px] items-center gap-2 rounded-md border border-frame bg-panel px-4 py-2.5 text-sm font-medium text-fg transition-colors duration-150 hover:border-accent-gold hover:text-accent-gold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-gold'
      : 'inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-accent-gold/60 bg-panel px-3 py-1.5 text-xs font-semibold text-fg transition-colors duration-150 hover:bg-cta hover:text-cta-ink hover:border-cta whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-gold';

  return (
    <>
      <button type="button" onClick={handleClick} className={buttonClassName}>
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Install App</span>
      </button>

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="animate-pop-in w-full max-w-sm rounded-lg border border-frame bg-canvas p-6 text-fg shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-widest text-accent-blue">
                  Home Screen App
                </p>
                <h2
                  id="ios-install-title"
                  className="mt-1 font-serif text-2xl font-semibold text-fg"
                >
                  Install VANFIREZ MUSEUM
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close install instructions"
                className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-frame bg-panel text-fg hover:bg-panel-alt cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <ol className="mt-4 space-y-2 text-sm leading-relaxed text-fg-muted list-decimal list-inside">
              <li>
                Tap the <strong className="text-fg">Share</strong> icon in
                Safari&apos;s toolbar.
              </li>
              <li>
                Scroll down and tap{' '}
                <strong className="text-fg">Add to Home Screen</strong>.
              </li>
              <li>
                Tap <strong className="text-fg">Add</strong> to save the app
                icon.
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-6 min-h-[42px] w-full rounded-md bg-cta px-4 py-2.5 text-xs font-semibold text-cta-ink hover:bg-cta-hover cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
