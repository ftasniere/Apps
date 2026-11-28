/** Téléchargement local d'un texte (export) : aucune écriture sur OneDrive. */
/** `text` (CSV, JSON) ou `bytes` (PDF). */
export function downloadText(win, { filename, mime, text, bytes }) {
  const url = win.URL.createObjectURL(new win.Blob([bytes ?? text], { type: mime }));
  const link = win.document.createElement('a');
  link.href = url;
  link.download = filename;
  link.hidden = true;
  win.document.body.append(link);
  link.click();
  link.remove();
  win.setTimeout(() => win.URL.revokeObjectURL(url), 1000);
}
