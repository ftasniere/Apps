/**
 * Prévisualisation de la présentation : une vignette SVG par diapositive, construite à partir des MÊMES diapositives que celles
 * envoyées à PptxGenJS (aperçu fidèle en contenu et en disposition ; la mise en page finale dépend de PowerPoint). Chaque vignette
 * a un nom accessible et une version texte repliable pour les lecteurs d'écran.
 */
import { h } from '../../core/dom.js';
import { svg } from '../../core/svg.js';
import { SLIDE, isRasterImage, statusColor, statusTint } from '../../modules/reports/pptx-deck.js';

const K = 100; // 1 pouce = 100 unités SVG
const PT = K / 72; // 1 point = 1,39 unité

/** Découpe un texte en lignes selon la largeur disponible (approximation : 0,5 em par caractère). */
function wrap(text, width, size) {
  const max = Math.max(4, Math.floor((width * K) / (size * PT * 0.5)));
  const lines = [];
  for (const paragraph of String(text).split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      if (!word) continue;
      if (`${line} ${word}`.trim().length > max && line) {
        lines.push(line);
        line = word;
      } else line = `${line} ${word}`.trim();
    }
    lines.push(line);
  }
  return lines;
}
const clip = (t, n) => (String(t).length > n ? `${String(t).slice(0, Math.max(1, n - 1))}…` : String(t));
const hexOf = (c, fallback) => `#${c ?? fallback}`;

function drawElement(e, theme) {
  if (e.kind === 'text') {
    const size = e.size ?? 14;
    const lines = wrap(e.text, e.w, size).slice(0, Math.max(1, Math.floor((e.h * K) / (size * PT * 1.25))));
    return svg(
      'text',
      {
        x: e.x * K,
        y: e.y * K + size * PT,
        'font-size': size * PT,
        'font-weight': e.bold ? 700 : 400,
        'font-style': e.italic ? 'italic' : 'normal',
        'text-decoration': e.underline ? 'underline' : null,
        fill: hexOf(e.color, theme.text),
        'font-family': theme.font,
      },
      ...lines.map((line, i) => svg('tspan', { x: e.x * K, dy: i === 0 ? 0 : size * PT * 1.25 }, line)),
    );
  }
  if (e.kind === 'line')
    return svg('line', {
      x1: e.x * K,
      x2: (e.x + e.w) * K,
      y1: e.y * K,
      y2: e.y * K,
      stroke: hexOf(e.color, theme.accent),
      'stroke-width': 3,
    });
  if (e.kind === 'rect')
    return svg('rect', {
      x: e.x * K,
      y: e.y * K,
      width: e.w * K,
      height: e.h * K,
      fill: `#${e.fill}`,
      stroke: `#${e.line ?? e.fill}`,
      'stroke-width': 2,
    });
  if (e.kind === 'status') {
    const [x, y, s] = [e.x * K, e.y * K, e.size * K];
    const common = { fill: `#${statusColor(e.status)}`, stroke: '#1B2330', 'stroke-width': 3 };
    if (e.status === 'amber') return svg('polygon', { points: `${x + s / 2},${y} ${x + s},${y + s} ${x},${y + s}`, ...common });
    if (e.status === 'red') return svg('rect', { x, y, width: s, height: s, ...common });
    return svg('circle', { cx: x + s / 2, cy: y + s / 2, r: s / 2, ...common });
  }
  if (e.kind === 'image' && isRasterImage(e.data))
    return svg('image', { href: e.data, x: e.x * K, y: e.y * K, width: e.w * K, height: e.h * K, preserveAspectRatio: 'xMinYMin meet' });
  if (e.kind === 'table') {
    const rowH = 0.42 * K;
    const nodes = [];
    let y = e.y * K;
    const draw = (cells, header) => {
      let x = e.x * K;
      cells.forEach((cell, i) => {
        const w = e.columns[i].w * K;
        const status = typeof cell === 'object' && cell ? cell.status : null;
        const label = typeof cell === 'object' && cell ? cell.text : cell;
        nodes.push(
          svg('rect', {
            x,
            y,
            width: w,
            height: rowH,
            fill: header ? hexOf(theme.primary) : status ? `#${statusTint(status)}` : '#FFFFFF',
            stroke: '#C9CED6',
          }),
          svg(
            'text',
            {
              x: x + 8,
              y: y + rowH * 0.64,
              'font-size': 12 * PT,
              'font-weight': header || status ? 700 : 400,
              fill: header ? '#FFFFFF' : hexOf(theme.text),
            },
            clip(label ?? '', Math.floor(w / (12 * PT * 0.5))),
          ),
        );
        x += w;
      });
      y += rowH;
    };
    draw(
      e.columns.map((c) => c.label),
      true,
    );
    for (const row of e.rows) draw(row, false);
    return svg('g', {}, ...nodes);
  }
  return null;
}

/** Texte lisible d'une diapositive (nom accessible et version repliable). */
export function slideText(slide) {
  return slide.elements
    .flatMap((e) =>
      e.kind === 'text'
        ? [e.text]
        : e.kind === 'table'
          ? [
              e.columns.map((c) => c.label).join(' | '),
              ...e.rows.map((r) => r.map((c) => (typeof c === 'object' && c ? c.text : c)).join(' | ')),
            ]
          : [],
    )
    .filter(Boolean)
    .join('\n');
}

/** @param {{ slides: object[], hidden: { id: string, reason: string }[], theme: object, slideTitles?: Record<string, string> }} preview */
export function pptxPreview({ slides, hidden = [], theme, slideTitles = {} }) {
  return h(
    'div',
    { class: 'stack', 'data-role': 'pptx-preview' },
    h(
      'p',
      { role: 'status', 'data-role': 'preview-count' },
      `${slides.length} diapositive(s)${hidden.length ? `, ${hidden.length} masquée(s)` : ''}.`,
    ),
    hidden.length
      ? h(
          'p',
          { class: 'muted', 'data-role': 'hidden-slides' },
          `Masquées : ${hidden.map((x) => `${slideTitles[x.id] ?? x.id} (${x.reason})`).join(' ; ')}.`,
        )
      : null,
    h(
      'ol',
      { class: 'pptx-slides', 'aria-label': 'Diapositives de la présentation' },
      ...slides.map((s) =>
        h(
          'li',
          { class: 'pptx-slide', 'data-slide': s.id },
          svg(
            'svg',
            {
              viewBox: `0 0 ${SLIDE.width * K} ${SLIDE.height * K}`,
              role: 'img',
              'aria-label': `Diapositive ${s.number} : ${s.title}`,
              class: 'pptx-slide__svg',
              width: '100%',
            },
            svg('rect', { x: 0, y: 0, width: SLIDE.width * K, height: SLIDE.height * K, fill: hexOf(theme.background), stroke: '#C9CED6' }),
            ...s.elements.map((e) => drawElement(e, theme)),
          ),
          h(
            'details',
            { class: 'pptx-slide__text' },
            h('summary', {}, `Diapositive ${s.number} : ${s.title} (texte)`),
            h('pre', {}, slideText(s)),
          ),
        ),
      ),
    ),
  );
}
