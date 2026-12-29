/**
 * Converts common hosted document links (Google Docs, Slides, Sheets, Drive, Dropbox)
 * into a direct one-tap download link while strictly requiring https://.
 */
export function getDirectDownloadUrl(rawUrl: string): {
  downloadUrl: string;
  label: string;
} {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed.startsWith('https://')) {
    return { downloadUrl: '', label: 'Download' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { downloadUrl: trimmed, label: 'Download' };
  }

  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname;

  // Google Docs -> export directly as PDF
  const docMatch =
    host === 'docs.google.com'
      ? pathname.match(/^\/document\/d\/([a-zA-Z0-9_-]+)/)
      : null;
  if (docMatch) {
    return {
      downloadUrl: `https://docs.google.com/document/d/${docMatch[1]}/export?format=pdf`,
      label: 'Download PDF',
    };
  }

  // Google Slides -> export directly as PDF
  const slideMatch =
    host === 'docs.google.com'
      ? pathname.match(/^\/presentation\/d\/([a-zA-Z0-9_-]+)/)
      : null;
  if (slideMatch) {
    return {
      downloadUrl: `https://docs.google.com/presentation/d/${slideMatch[1]}/export/pdf`,
      label: 'Download PDF',
    };
  }

  // Google Sheets -> export directly as Excel
  const sheetMatch =
    host === 'docs.google.com'
      ? pathname.match(/^\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/)
      : null;
  if (sheetMatch) {
    return {
      downloadUrl: `https://docs.google.com/spreadsheets/d/${sheetMatch[1]}/export?format=xlsx`,
      label: 'Download File',
    };
  }

  // Google Drive file links -> direct download
  if (host === 'drive.google.com') {
    const fileMatch = pathname.match(/^\/file\/d\/([a-zA-Z0-9_-]+)/);
    const idParam = parsed.searchParams.get('id');
    const fileId = fileMatch?.[1] || (idParam && /^[a-zA-Z0-9_-]+$/.test(idParam) ? idParam : '');
    if (fileId) {
      return {
        downloadUrl: `https://drive.google.com/uc?export=download&id=${fileId}`,
        label: 'Download File',
      };
    }
  }

  // Dropbox -> switch dl=0 to dl=1
  if (host === 'www.dropbox.com' || host === 'dropbox.com') {
    parsed.searchParams.set('dl', '1');
    return {
      downloadUrl: parsed.toString(),
      label: 'Download File',
    };
  }

  // Fallback for direct PDFs, EPUBs, or other hosted files
  const label = /\.pdf(\?|$)/i.test(trimmed)
    ? 'Download PDF'
    : /\.epub(\?|$)/i.test(trimmed)
      ? 'Download EPUB'
      : 'Download File';
  return {
    downloadUrl: trimmed,
    label,
  };
}
