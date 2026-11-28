/** Téléchargement local d'un texte (export) : aucune écriture sur OneDrive. */
export function downloadText(win, { filename, mime, text }) {
  const url = win.URL.createObjectURL(new win.Blob([text], { type: mime }));
  const link = win.document.createElement('a');
  link.href = url;
  link.download = filename;
  link.hidden = true;
  win.document.body.append(link);
  link.click();
  link.remove();
  win.setTimeout(() => win.URL.revokeObjectURL(url), 1000);
}
