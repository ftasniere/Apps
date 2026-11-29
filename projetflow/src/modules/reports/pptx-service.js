/**
 * Génération du fichier .pptx avec PptxGenJS, ENTIÈREMENT dans le navigateur : la bibliothèque est chargée à la demande, aucune
 * donnée n'est envoyée à un service tiers (la CSP n'autorise aucune connexion) et seules des images `data:` sont embarquées.
 * Entrée : les diapositives de `buildDeck` (représentation intermédiaire). Sortie : octets du fichier.
 */
import { AppError } from '../../core/errors.js';
import { isRasterImage, statusColor, statusTint } from './pptx-deck.js';

const loadPptxGenJs = async () => (await import('pptxgenjs')).default;

/** @param {{ loadLibrary?: () => Promise<Function> }} [options] `loadLibrary` : remplaçable (tests, mode sans bibliothèque) */
export function createPptxService({ loadLibrary = loadPptxGenJs } = {}) {
  return {
    /**
     * @param {{ slides: object[], theme: object, name: string }} deck
     * @param {{ title: string, author: string, company?: string, subject?: string }} meta
     * @returns {Promise<{ bytes: Uint8Array, slideCount: number }>}
     */
    async build(deck, meta) {
      let PptxGenJS;
      try {
        PptxGenJS = await loadLibrary();
      } catch {
        throw new AppError(
          'E_PPTX_UNAVAILABLE',
          'La génération PowerPoint n’est pas disponible dans cette version : utilisez le fichier construit (projetflow.html).',
        );
      }
      const pptx = new PptxGenJS();
      pptx.layout = 'LAYOUT_WIDE';
      pptx.title = meta.title;
      pptx.author = meta.author;
      pptx.company = meta.company ?? '';
      pptx.subject = meta.subject ?? 'Météo projet';
      const font = deck.theme.font;
      for (const s of deck.slides) {
        const slide = pptx.addSlide();
        slide.background = { color: deck.theme.background };
        const spoken = [];
        for (const e of s.elements) {
          if (e.kind === 'text') {
            slide.addText(e.text, {
              x: e.x,
              y: e.y,
              w: e.w,
              h: e.h,
              fontFace: font,
              fontSize: e.size ?? 14,
              bold: Boolean(e.bold),
              italic: Boolean(e.italic),
              underline: e.underline ? { style: 'sng' } : undefined,
              color: e.color ?? deck.theme.text,
              align: e.align ?? 'left',
              valign: 'top',
              fit: 'shrink',
              hyperlink: e.link ? { url: e.link, tooltip: e.link } : undefined,
            });
            if (e.role === 'title' || e.role === 'heading') spoken.unshift(e.text);
            else if (e.role !== 'footer') spoken.push(e.text);
          } else if (e.kind === 'line') {
            slide.addShape(pptx.ShapeType.line, { x: e.x, y: e.y, w: e.w, h: 0, line: { color: e.color ?? deck.theme.accent, width: 2 } });
          } else if (e.kind === 'rect') {
            slide.addShape(pptx.ShapeType.rect, {
              x: e.x,
              y: e.y,
              w: e.w,
              h: e.h,
              fill: { color: e.fill },
              line: { color: e.line ?? e.fill, width: 1.5 },
            });
          } else if (e.kind === 'status') {
            const shape =
              { green: pptx.ShapeType.ellipse, amber: pptx.ShapeType.triangle, red: pptx.ShapeType.rect }[e.status] ??
              pptx.ShapeType.ellipse;
            slide.addShape(shape, {
              x: e.x,
              y: e.y,
              w: e.size,
              h: e.size,
              fill: { color: statusColor(e.status) },
              line: { color: '1B2330', width: 2 },
            });
          } else if (e.kind === 'table') {
            const header = e.columns.map((c) => ({
              text: c.label,
              options: { bold: true, color: 'FFFFFF', fill: { color: deck.theme.primary } },
            }));
            const body = e.rows.map((row) =>
              row.map((cell) =>
                typeof cell === 'object' && cell !== null
                  ? { text: cell.text, options: { bold: true, color: deck.theme.text, fill: { color: statusTint(cell.status) } } }
                  : { text: String(cell ?? ''), options: { color: deck.theme.text } },
              ),
            );
            slide.addTable([header, ...body], {
              x: e.x,
              y: e.y,
              w: e.w,
              colW: e.columns.map((c) => c.w),
              fontFace: font,
              fontSize: 12,
              border: { type: 'solid', color: 'C9CED6', pt: 1 },
              valign: 'middle',
              autoPage: false,
            });
            spoken.push(e.rows.map((row) => row.map((c) => (typeof c === 'object' && c ? c.text : c)).join(' ; ')).join('\n'));
          } else if (e.kind === 'image' && isRasterImage(e.data)) {
            slide.addImage({
              data: e.data.replace(/^data:/, ''),
              x: e.x,
              y: e.y,
              w: e.w,
              h: e.h,
              altText: e.alt || 'Image',
              sizing: { type: 'contain', w: e.w, h: e.h },
            });
          }
        }
        // Texte de la diapositive dans les notes : accessible aux lecteurs d'écran et à la recherche.
        slide.addNotes(spoken.filter(Boolean).join('\n').slice(0, 4000));
      }
      const bytes = await pptx.write({ outputType: 'uint8array' });
      return { bytes: bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), slideCount: deck.slides.length };
    },
  };
}

export const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
