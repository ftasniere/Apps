/**
 * Écrivain PDF minimal, sans dépendance : A4, polices standard Helvetica (encodage WinAnsi), texte, tableaux paginés
 * (en-tête répété), barres horizontales vectorielles, numéros de page. Flux non compressés (texte recherchable).
 * Le résultat est un `Uint8Array` : chaque caractère de la chaîne interne est un octet (aucun caractère > 255).
 */
const PAGE = { w: 595, h: 842, margin: 40 };
const WINANSI = new Map(
  Object.entries({
    '€': 0x80,
    '‚': 0x82,
    ƒ: 0x83,
    '„': 0x84,
    '…': 0x85,
    '†': 0x86,
    '‡': 0x87,
    ˆ: 0x88,
    '‰': 0x89,
    Š: 0x8a,
    '‹': 0x8b,
    Œ: 0x8c,
    Ž: 0x8e,
    '‘': 0x91,
    '’': 0x92,
    '“': 0x93,
    '”': 0x94,
    '•': 0x95,
    '–': 0x96,
    '—': 0x97,
    '˜': 0x98,
    '™': 0x99,
    š: 0x9a,
    '›': 0x9b,
    œ: 0x9c,
    ž: 0x9e,
    Ÿ: 0x9f,
  }),
);
const SPACES = new RegExp('[\\u202f\\u2009\\u2007\\u2002\\u2003]', 'g');

/** Texte → octets WinAnsi (hors couverture : « ? »), parenthèses et barres échappées. */
export function pdfText(value) {
  let out = '';
  for (const ch of String(value ?? '').replace(SPACES, ' ')) {
    const code = ch.codePointAt(0);
    let byte = '?';
    if (WINANSI.has(ch)) byte = String.fromCharCode(WINANSI.get(ch));
    else if (code >= 0x20 && code <= 0x7e) byte = ch;
    else if (code >= 0xa0 && code <= 0xff) byte = ch;
    else if (code === 0x0a || code === 0x09) byte = ' ';
    out += byte === '(' || byte === ')' || byte === '\\' ? `\\${byte}` : byte;
  }
  return out;
}

const width = (text, size, bold) => String(text).length * size * (bold ? 0.56 : 0.5);
/** Tronque pour tenir dans `max` points (« … » final). */
function fit(text, size, max, bold = false) {
  const s = String(text ?? '');
  if (width(s, size, bold) <= max) return s;
  const chars = Math.max(1, Math.floor(max / (size * (bold ? 0.56 : 0.5))) - 1);
  return `${s.slice(0, chars)}…`;
}
function wrap(text, size, max, bold = false) {
  const lines = [];
  let line = '';
  for (const word of String(text ?? '').split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (width(next, size, bold) > max && line) (lines.push(line), (line = word));
    else line = next;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

/**
 * @param {{ blocks: object[] }} doc blocs : title, text, kpis, bars, table
 * @returns {Uint8Array}
 */
export function renderPdf({ blocks }) {
  const pages = [];
  let ops;
  let y;
  const newPage = () => {
    ops = [];
    pages.push(ops);
    y = PAGE.h - PAGE.margin;
  };
  const room = (height) => {
    if (y - height < PAGE.margin + 18) newPage();
  };
  const text = (x, yy, value, size = 10, bold = false) =>
    ops.push(`BT /F${bold ? 2 : 1} ${size} Tf ${x.toFixed(2)} ${yy.toFixed(2)} Td (${pdfText(value)}) Tj ET`);
  const rect = (x, yy, w, hgt, rgb) => ops.push(`${rgb} rg ${x.toFixed(2)} ${yy.toFixed(2)} ${w.toFixed(2)} ${hgt.toFixed(2)} re f 0 g`);
  const inner = PAGE.w - PAGE.margin * 2;
  newPage();

  for (const block of blocks) {
    if (block.type === 'title') {
      room(30);
      text(PAGE.margin, y - 18, block.text, 18, true);
      y -= 30;
    } else if (block.type === 'text') {
      const size = block.size ?? 10;
      for (const line of wrap(block.text, size, inner, block.bold)) {
        room(size + 4);
        text(PAGE.margin, y - size, line, size, block.bold);
        y -= size + 4;
      }
      y -= 4;
    } else if (block.type === 'kpis') {
      for (const item of block.items) {
        room(16);
        text(PAGE.margin, y - 11, fit(`${item.label} : `, 10, inner * 0.6), 10, false);
        text(PAGE.margin + inner * 0.6, y - 11, fit(item.value, 10, inner * 0.4, true), 10, true);
        y -= 16;
      }
      y -= 6;
    } else if (block.type === 'bars') {
      room(30);
      text(PAGE.margin, y - 12, block.title, 12, true);
      y -= 20;
      const max = block.max ?? Math.max(1, ...block.series.map((s) => s.value));
      for (const s of block.series) {
        room(14);
        text(PAGE.margin, y - 9, fit(s.label, 9, 120), 9);
        const w = Math.max(0, Math.min(1, s.value / max)) * (inner - 190);
        rect(PAGE.margin + 130, y - 10, Math.max(w, 0.5), 9, '0.12 0.37 0.75');
        text(PAGE.margin + 135 + w, y - 9, s.value, 9);
        y -= 14;
      }
      y -= 8;
    } else if (block.type === 'table') {
      const cols = block.columns;
      const sizes = cols.map((c, i) =>
        Math.min(30, Math.max(String(c.label).length, ...block.rows.map((r) => String(r[i] ?? '').length), 4)),
      );
      const total = sizes.reduce((a, b) => a + b, 0);
      const widths = sizes.map((s) => (s / total) * inner);
      const drawHeader = () => {
        room(36);
        let x = PAGE.margin;
        rect(PAGE.margin, y - 14, inner, 14, '0.9 0.92 0.96');
        cols.forEach((c, i) => {
          text(x + 2, y - 11, fit(c.label, 8, widths[i] - 4, true), 8, true);
          x += widths[i];
        });
        y -= 16;
      };
      room(40);
      text(PAGE.margin, y - 12, block.title, 12, true);
      y -= 20;
      drawHeader();
      for (const row of block.rows) {
        if (y - 13 < PAGE.margin + 18) {
          newPage();
          drawHeader();
        }
        let x = PAGE.margin;
        cols.forEach((c, i) => {
          text(x + 2, y - 10, fit(row[i], 8, widths[i] - 4), 8);
          x += widths[i];
        });
        y -= 13;
      }
      if (!block.rows.length) {
        text(PAGE.margin + 2, y - 10, 'Aucune ligne.', 8);
        y -= 13;
      }
      y -= 10;
    }
  }

  // Numéros de page
  pages.forEach((p, i) => {
    ops = p;
    text(PAGE.w - PAGE.margin - 60, 24, `Page ${i + 1} / ${pages.length}`, 8);
  });

  const objects = [];
  const add = (body) => objects.push(body) && objects.length;
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(''); // Pages : renseigné plus bas
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids = [];
  for (const p of pages) {
    const content = p.join('\n');
    const contentId = objects.length + 2;
    kids.push(
      add(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.w} ${PAGE.h}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`,
      ),
    );
    add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  }
  objects[1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] >>`;

  let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(out, (c) => c.charCodeAt(0));
}
