import { useEffect, useState } from 'react';
import { Download, RefreshCw, X } from 'lucide-react';

export function PreviewExportButton() {
  const [available, setAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [showHint, setShowHint] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/export/status', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return null;
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) return null;
        return (await res.json()) as { available?: boolean };
      })
      .then((data) => {
        if (active && data?.available === true) {
          setAvailable(true);
        }
      })
      .catch(() => {
        // Static hosts like Netlify do not expose this preview route — keep hidden.
      });
    return () => {
      active = false;
    };
  }, []);

  if (!available || dismissed) return null;

  const handleClick = () => {
    setDownloading(true);
    setShowHint(true);
    window.setTimeout(() => {
      setDownloading(false);
    }, 8000);
  };

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2">
      {showHint && (
        <div
          role="status"
          className="max-w-[260px] rounded-md border border-frame bg-panel px-3 py-2 text-[11px] leading-relaxed text-fg-muted shadow-md"
        >
          Building ZIP (takes ~6s). If your browser blocks the download inside
          this preview, open the Dev App URL directly in a new Chrome tab and
          tap this button there.
        </div>
      )}

      <div className="animate-pop-in inline-flex items-center gap-1 rounded-lg border border-accent-gold/60 bg-panel p-1 text-fg shadow-2xl">
        <a
          href="/api/export/netlify"
          download="vanfirez-museum-netlify.zip"
          onClick={handleClick}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-md bg-cta px-3.5 py-2 text-xs font-semibold text-cta-ink transition-all duration-150 hover:bg-cta-hover active:scale-[0.98] whitespace-nowrap cursor-pointer"
          title="Download built website files for Netlify (preview mode only — hidden on live site)"
        >
          {downloading ? (
            <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>
            {downloading ? 'Preparing ZIP...' : 'Download Website (Netlify)'}
          </span>
        </a>

        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Hide Netlify download button"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-fg-muted transition-colors hover:bg-panel-alt hover:text-fg cursor-pointer"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
