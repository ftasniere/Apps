/**
 * Modèle de présentation « météo » : vocabulaire FERMÉ, modèle par défaut (10 diapositives), validation des modèles et construction
 * des diapositives sous forme de REPRÉSENTATION INTERMÉDIAIRE (éléments positionnés en pouces, format 16:9 de 13,33 × 7,5).
 * Cette représentation sert à la prévisualisation (SVG) ET à PptxGenJS : l'aperçu montre ce qui sera généré.
 * Fonctions PURES : aucune donnée n'est modifiée, aucune bibliothèque n'est chargée ici.
 */
import { contrastRatio, validateLogo } from '../settings/config.js';
import { isSafeLink } from '../../core/safe-link.js';
import { DIMENSIONS, STATUSES, TRENDS, labelOf } from '../weather/weather-model.js';
import { renderBody, validateBody, vocabularyOf } from '../documents/document-template-engine.js';

export const SLIDE = Object.freeze({ width: 13.333, height: 7.5 });
const freeze = (items) => Object.freeze(items.map((i) => Object.freeze({ ...i })));

export const SLIDE_TYPES = freeze([
  { code: 'cover', label: 'Page de garde' },
  { code: 'global', label: 'Météo globale' },
  { code: 'dimensions', label: 'Synthèse par dimension' },
  { code: 'kpis', label: 'Indicateurs clés' },
  { code: 'schedule', label: 'Planning et jalons à venir' },
  { code: 'risks', label: 'Risques majeurs et plans d’action' },
  { code: 'decisions', label: 'Décisions demandées' },
  { code: 'attention', label: 'Points d’attention et actions' },
  { code: 'next', label: 'Prochaines étapes' },
  { code: 'annexes', label: 'Annexes et documents liés' },
  { code: 'custom', label: 'Diapositive libre' },
]);
export const BLOCK_TYPES = freeze([
  { code: 'field', label: 'Champ dynamique' },
  { code: 'text', label: 'Texte libre' },
  { code: 'image', label: 'Image ou logo' },
  { code: 'link', label: 'Lien' },
]);
const v = (name, label) => Object.freeze({ name, label });
/** Champs dynamiques scalaires (utilisables dans un bloc « champ » ou entre {{ }} dans un texte). */
export const FIELDS = Object.freeze([
  v('project.name', 'Nom du projet'),
  v('project.code', 'Code du projet'),
  v('project.sponsor', 'Sponsor'),
  v('project.manager', 'Chef de projet'),
  v('period.label', 'Période'),
  v('period.start', 'Début de période'),
  v('period.end', 'Fin de période'),
  v('date.today', 'Date du jour'),
  v('author.name', 'Auteur'),
  v('version', 'Version'),
  v('organisation.name', 'Organisation'),
  v('weather.status', 'Statut global'),
  v('weather.trend', 'Tendance'),
  v('weather.keyMessage', 'Message clé'),
  v('weather.summary', 'Commentaire de direction'),
  v('indicator.progress', 'Avancement'),
  v('indicator.budget', 'Budget consommé'),
  v('indicator.deadline', 'Échéance'),
  v('indicator.risks', 'Risques'),
  v('indicator.decisions', 'Décisions en attente'),
  v('indicator.actions', 'Actions en retard'),
]);
/** Listes (sources) utilisables dans un bloc « champ » : `list.<source>`. */
export const LIST_SOURCES = freeze([
  { code: 'dimensions', label: 'Statuts par dimension' },
  { code: 'risks', label: 'Risques' },
  { code: 'decisions', label: 'Décisions demandées' },
  { code: 'actions', label: 'Actions en retard' },
  { code: 'milestones', label: 'Jalons à venir' },
  { code: 'documents', label: 'Documents liés' },
  { code: 'nextSteps', label: 'Prochaines étapes' },
  { code: 'attention', label: 'Points d’attention' },
]);
const VOCAB = vocabularyOf(FIELDS, {});
/** PowerPoint : seules les images PNG et JPEG sont embarquées (le SVG est ignoré, sans erreur). */
export const isRasterImage = (data) => /^data:image\/(png|jpeg|jpg);base64,/i.test(String(data ?? ''));
export const LIMITS = Object.freeze({ slides: 40, blocks: 20, text: 1000, rows: 12, name: 120 });
const HEX = /^#[0-9a-fA-F]{6}$/;

export const DEFAULT_THEME = Object.freeze({
  primary: '#1F5FBF',
  accent: '#17693A',
  background: '#FFFFFF',
  text: '#1B2330',
  font: 'Calibri',
  logo: null,
});
const slide = (type, hideIfEmpty = false) => ({
  id: `s-${type}`,
  type,
  title: labelOf(SLIDE_TYPES, type),
  enabled: true,
  hideIfEmpty,
  blocks: [],
});
/** Modèle livré avec l'application : les 10 diapositives demandées, dans l'ordre. Non modifiable, duplicable. */
export const DEFAULT_PRESENTATION_TEMPLATE = Object.freeze({
  id: 'builtin-default',
  name: 'Comité de pilotage (modèle standard)',
  description:
    'Page de garde, météo globale, dimensions, indicateurs, planning, risques, décisions, points d’attention, prochaines étapes, annexes.',
  theme: DEFAULT_THEME,
  footer: '{{project.code}} · {{period.label}}',
  builtIn: true,
  active: true,
  version: 1,
  slides: Object.freeze([
    slide('cover'),
    slide('global'),
    slide('dimensions'),
    slide('kpis'),
    slide('schedule', true),
    slide('risks', true),
    slide('decisions', true),
    slide('attention', true),
    slide('next', true),
    slide('annexes', true),
  ]),
});

const colorOf = (status) => ({ green: '1E8E3E', amber: 'F59E0B', red: 'D93025' })[status] ?? '6B7280';
const tintOf = (status) => ({ green: 'E6F4EA', amber: 'FEF3C7', red: 'FDE7E7' })[status] ?? 'F3F4F6';
export const statusColor = colorOf;
export const statusTint = tintOf;
const hex = (c) =>
  String(c ?? '')
    .replace('#', '')
    .toUpperCase();
const symbolOf = (status) => ({ green: '●', amber: '▲', red: '■' })[status] ?? '○';
const statusText = (status) => `${symbolOf(status)} ${labelOf(STATUSES, status)}`;
const trendText = (code) => {
  const t = TRENDS.find((x) => x.code === code);
  return t ? `${t.symbol} ${t.label}` : '—';
};

/** @returns {Record<string, string>} erreurs par champ (vide si le modèle est valide) */
export function validateTemplate(t) {
  const errors = {};
  if (!String(t.name ?? '').trim()) errors.name = 'Le nom du modèle est obligatoire.';
  else if (t.name.length > LIMITS.name) errors.name = `Le nom ne doit pas dépasser ${LIMITS.name} caractères.`;
  const theme = { ...DEFAULT_THEME, ...(t.theme ?? {}) };
  for (const key of ['primary', 'accent', 'background', 'text'])
    if (!HEX.test(theme[key] ?? '')) errors[`theme.${key}`] = 'Couleur attendue au format #rrggbb.';
  if (HEX.test(theme.primary) && contrastRatio(theme.primary, '#ffffff') < 4.5)
    errors['theme.primary'] =
      'Couleur principale trop claire : le texte blanc des en-têtes de tableau doit rester lisible (contraste 4,5 : 1).';
  if (HEX.test(theme.text) && HEX.test(theme.background) && contrastRatio(theme.text, theme.background) < 4.5)
    errors['theme.text'] = 'Contraste insuffisant entre le texte et le fond (4,5 : 1 au minimum).';
  if (!String(theme.font ?? '').trim() || theme.font.length > 60) errors['theme.font'] = 'Police obligatoire (60 caractères au plus).';
  if (theme.logo) Object.assign(errors, Object.fromEntries(Object.entries(validateLogo(theme.logo)).map(([k, m]) => [`theme.${k}`, m])));
  if (theme.logo && !errors['theme.logo'] && !isRasterImage(theme.logo))
    errors['theme.logo'] = 'Les présentations PowerPoint acceptent les logos PNG et JPEG.';
  if (t.footer) {
    const problems = validateBody(t.footer, VOCAB);
    if (problems.length) errors.footer = problems.join(' ');
  }
  const slides = t.slides ?? [];
  if (!Array.isArray(slides) || !slides.length) errors.slides = 'Le modèle doit contenir au moins une diapositive.';
  else if (slides.length > LIMITS.slides) errors.slides = `Au plus ${LIMITS.slides} diapositives.`;
  const ids = new Set();
  slides.forEach((s, i) => {
    const at = `slides.${i}`;
    if (!s.id || ids.has(s.id)) errors[`${at}.id`] = 'Identifiant de diapositive manquant ou en double.';
    ids.add(s.id);
    if (!SLIDE_TYPES.some((x) => x.code === s.type)) errors[`${at}.type`] = 'Type de diapositive inconnu.';
    if (String(s.title ?? '').length > LIMITS.name) errors[`${at}.title`] = `Titre : ${LIMITS.name} caractères au plus.`;
    if (!Array.isArray(s.blocks ?? [])) return void (errors[`${at}.blocks`] = 'Liste de blocs attendue.');
    if ((s.blocks ?? []).length > LIMITS.blocks) errors[`${at}.blocks`] = `Au plus ${LIMITS.blocks} blocs par diapositive.`;
    (s.blocks ?? []).forEach((b, j) => {
      const key = `${at}.blocks.${j}`;
      if (!BLOCK_TYPES.some((x) => x.code === b.type)) return void (errors[key] = 'Type de bloc inconnu.');
      if (b.type === 'field') {
        const ok =
          FIELDS.some((f) => f.name === b.field) ||
          (String(b.field).startsWith('list.') && LIST_SOURCES.some((l) => `list.${l.code}` === b.field));
        if (!ok) errors[`${key}.field`] = 'Champ dynamique inconnu.';
      } else if (b.type === 'text') {
        const problems = validateBody(b.text ?? '', VOCAB);
        if (problems.length) errors[`${key}.text`] = problems.join(' ');
        else if (String(b.text ?? '').length > LIMITS.text) errors[`${key}.text`] = `Texte : ${LIMITS.text} caractères au plus.`;
      } else if (b.type === 'link') {
        if (!isSafeLink(b.url)) errors[`${key}.url`] = 'Lien invalide : seules les adresses http ou https sont acceptées.';
        if (!String(b.label || b.url || '').trim()) errors[`${key}.label`] = 'Libellé du lien obligatoire.';
      } else if (b.type === 'image') {
        const problems = validateLogo(b.image);
        if (Object.keys(problems).length)
          errors[`${key}.image`] = Object.values(problems)[0].replace('Le logo', 'L’image').replace('logo', 'image');
        else if (!isRasterImage(b.image)) errors[`${key}.image`] = 'Les présentations PowerPoint acceptent les images PNG et JPEG.';
        if (!String(b.alt ?? '').trim()) errors[`${key}.alt`] = 'Un texte alternatif est obligatoire pour une image.';
      }
      for (const dim of ['x', 'y', 'w', 'h'])
        if (
          b[dim] !== undefined &&
          b[dim] !== null &&
          (!Number.isFinite(b[dim]) || b[dim] < 0 || b[dim] > SLIDE[dim === 'x' || dim === 'w' ? 'width' : 'height'])
        )
          errors[`${key}.${dim}`] = 'Position ou taille hors de la diapositive.';
    });
  });
  return errors;
}

// --- Données dynamiques ------------------------------------------------------------------------------------------------------------
const frDate = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');
const pct = (value) => (value === null || value === undefined ? '—' : `${value} %`);

/** Valeurs des champs dynamiques scalaires ; listes de lignes `{ text }` pour les sources. */
export function resolveFields(data) {
  const w = data.weather;
  const i = w.indicators ?? {};
  const scalars = {
    'project.name': data.project.name,
    'project.code': data.project.code,
    'project.sponsor': data.project.sponsor || '—',
    'project.manager': data.project.manager || '—',
    'period.label': w.period.label || `${frDate(w.period.start)} – ${frDate(w.period.end)}`,
    'period.start': frDate(w.period.start),
    'period.end': frDate(w.period.end),
    'date.today': frDate(data.date),
    'author.name': data.author || '—',
    version: data.version,
    'organisation.name': data.organisation?.name || '—',
    'weather.status': statusText(w.globalStatus),
    'weather.trend': trendText(w.globalTrend),
    'weather.keyMessage': w.keyMessage || '—',
    'weather.summary': w.summary || '—',
    'indicator.progress': `${i.progress?.value ?? 0} % (attendu : ${i.progress?.expected ?? 0} %)`,
    'indicator.budget': pct(i.budget?.spentPercent),
    'indicator.deadline': deadlineText(i.schedule),
    'indicator.risks': `${i.risks?.open ?? 0} ouvert(s), ${i.risks?.critical ?? 0} critique(s)`,
    'indicator.decisions': String(i.decisions?.pending ?? 0),
    'indicator.actions': String(i.actions?.overdue ?? 0),
  };
  const lists = {
    dimensions: w.dimensions.map((d) => ({ text: `${statusText(d.status)} — ${labelOf(DIMENSIONS, d.code)}` })),
    risks: (w.risks ?? []).map((r) => ({
      text: `${r.title} (criticité ${r.criticality ?? '—'})${r.mitigation ? ` — ${r.mitigation}` : ''}`,
    })),
    decisions: (w.decisionsRequested ?? []).map((d) => ({ text: d.text })),
    actions: (data.actions ?? []).map((a) => ({ text: `${a.title} — ${a.owner || '—'} — ${frDate(a.dueDate)}` })),
    milestones: (i.schedule?.upcomingMilestones ?? []).map((m) => ({ text: `${m.name} — ${frDate(m.date)}` })),
    documents: (data.documents ?? []).map((d) => ({ text: `${d.title} (v${d.version})` })),
    nextSteps: (w.nextSteps ?? []).map((n) => ({ text: n.text })),
    attention: (data.attention ?? []).map((a) => ({ text: `${statusText(a.status)} — ${labelOf(DIMENSIONS, a.code)} : ${a.text}` })),
  };
  return { scalars, lists };
}
function deadlineText(schedule) {
  if (!schedule?.plannedEnd) return '—';
  if (schedule.daysOverdue > 0) return `${frDate(schedule.plannedEnd)} (dépassée de ${schedule.daysOverdue} j)`;
  return `${frDate(schedule.plannedEnd)} (dans ${schedule.daysToEnd} j)`;
}
const interpolate = (text, scalars) => renderBody(text, scalars, VOCAB);
// renderBody lit des chemins « a.b » dans un objet imbriqué : on convertit les clés plates.
const nested = (flat) => {
  const out = {};
  for (const [key, value] of Object.entries(flat)) {
    const parts = key.split('.');
    let node = out;
    for (const part of parts.slice(0, -1)) node = node[part] ??= {};
    node[parts.at(-1)] = value;
  }
  return out;
};

/** Une diapositive standard est « vide » quand elle n'a aucune donnée à montrer (règle « masquer si vide »). */
export function isEmptySlide(s, data, fields) {
  const w = data.weather;
  const i = w.indicators ?? {};
  switch (s.type) {
    case 'schedule':
      return !(i.schedule?.upcomingMilestones?.length || i.schedule?.lateTasks || i.schedule?.lateMilestones);
    case 'risks':
      return !(w.risks ?? []).length;
    case 'decisions':
      return !(w.decisionsRequested ?? []).length;
    case 'attention':
      return !((data.attention ?? []).length || (data.actions ?? []).length);
    case 'next':
      return !(w.nextSteps ?? []).length;
    case 'annexes':
      return !(data.documents ?? []).length;
    case 'custom':
      return !(s.blocks ?? []).some(
        (b) => b.type !== 'field' || (b.field.startsWith('list.') ? fields.lists[b.field.slice(5)]?.length : true),
      );
    default:
      return false;
  }
}

// --- Construction des diapositives -----------------------------------------------------------------------------------------------
const text = (t, x, y, w, h, o = {}) => ({ kind: 'text', text: String(t ?? ''), x, y, w, h, size: 14, ...o });
const rows = (items, max = LIMITS.rows) => (items.length > max ? [...items.slice(0, max), null] : items);

/**
 * @param {object} template modèle (par défaut ou enregistré) ; `sections` : identifiants de diapositives à inclure (tous si absent)
 * @param {object} data { project, weather, date, author, version, organisation, actions, documents, attention }
 * @returns {{ slides: object[], hidden: { id: string, reason: string }[], theme: object, name: string }}
 */
export function buildDeck(template, data, { sections = null } = {}) {
  const theme = { ...DEFAULT_THEME, ...(template.theme ?? {}) };
  const fields = resolveFields(data);
  const scalars = nested(fields.scalars);
  const color = { primary: hex(theme.primary), accent: hex(theme.accent), text: hex(theme.text), background: hex(theme.background) };
  const footer = template.footer ? interpolate(template.footer, scalars) : '';
  const out = [];
  const hidden = [];
  const w = data.weather;
  const i = w.indicators ?? {};
  for (const s of template.slides) {
    if (!s.enabled && s.enabled !== undefined) continue;
    if (sections && !sections.includes(s.id)) {
      hidden.push({ id: s.id, reason: 'section non sélectionnée' });
      continue;
    }
    if (s.hideIfEmpty && isEmptySlide(s, data, fields)) {
      hidden.push({ id: s.id, reason: 'aucune donnée' });
      continue;
    }
    const title = interpolate(s.title || labelOf(SLIDE_TYPES, s.type), scalars);
    const el = [];
    const header = () =>
      el.push(text(title, 0.6, 0.35, 12.1, 0.8, { size: 28, bold: true, color: color.primary, role: 'title' }), {
        kind: 'line',
        x: 0.6,
        y: 1.2,
        w: 12.1,
        color: color.accent,
      });
    switch (s.type) {
      case 'cover': {
        const logo = theme.logo ?? data.organisation?.logo ?? null;
        if (logo)
          el.push({ kind: 'image', data: logo, x: 0.6, y: 0.5, w: 2.2, h: 1.0, alt: `Logo ${data.organisation?.name ?? ''}`.trim() });
        el.push(
          text(data.project.name, 0.8, 2.3, 11.7, 1.3, { size: 40, bold: true, color: color.primary, role: 'title' }),
          text(`Météo projet — ${fields.scalars['period.label']}`, 0.8, 3.7, 11.7, 0.7, { size: 24, color: color.accent }),
          text(
            `${data.project.code}${data.project.sponsor ? ` · Sponsor : ${data.project.sponsor}` : ''}${data.project.manager ? ` · Chef de projet : ${data.project.manager}` : ''}`,
            0.8,
            4.6,
            11.7,
            0.5,
            { size: 16 },
          ),
          text(`${frDate(data.date)} · ${data.author || '—'} · ${data.version}`, 0.8, 5.2, 11.7, 0.5, { size: 16 }),
        );
        break;
      }
      case 'global':
        header();
        el.push(
          { kind: 'status', status: w.globalStatus, x: 0.9, y: 2.0, size: 2.2 },
          text(`Météo globale : ${labelOf(STATUSES, w.globalStatus)}`, 3.6, 2.0, 9.0, 0.8, { size: 32, bold: true, role: 'heading' }),
          text(
            `Tendance : ${trendText(w.globalTrend)}${data.previousStatus ? ` (précédente : ${labelOf(STATUSES, data.previousStatus)})` : ''}`,
            3.6,
            2.9,
            9.0,
            0.5,
            { size: 18 },
          ),
          text(w.keyMessage || 'Aucun message clé renseigné.', 3.6, 3.6, 9.0, 2.0, { size: 20 }),
        );
        if (w.globalOverride)
          el.push(
            text(
              `Dérogation au calcul (${labelOf(STATUSES, w.computedGlobalStatus)}) : ${w.globalOverride.justification}`,
              3.6,
              5.7,
              9.0,
              0.9,
              { size: 14, italic: true },
            ),
          );
        break;
      case 'dimensions':
        header();
        el.push({
          kind: 'table',
          x: 0.6,
          y: 1.5,
          w: 12.1,
          columns: [
            { label: 'Dimension', w: 2.6 },
            { label: 'Statut', w: 1.8 },
            { label: 'Tendance', w: 1.9 },
            { label: 'Justification', w: 5.8 },
          ],
          rows: w.dimensions.map((d) => [
            labelOf(DIMENSIONS, d.code),
            { text: statusText(d.status), status: d.status },
            trendText(d.trend),
            d.justification || '—',
          ]),
        });
        break;
      case 'kpis': {
        header();
        const tiles = [
          ['Avancement', `${i.progress?.value ?? 0} %`, `Attendu : ${i.progress?.expected ?? 0} %`, 'planning'],
          ['Budget consommé', pct(i.budget?.spentPercent), `Engagé : ${pct(i.budget?.committedPercent)}`, 'budget'],
          ['Échéance', frDate(i.schedule?.plannedEnd), deadlineText(i.schedule), 'planning'],
          ['Risques', String(i.risks?.open ?? 0), `${i.risks?.critical ?? 0} critique(s)`, 'risks'],
          [
            'Décisions en attente',
            String(i.decisions?.pending ?? 0),
            i.decisions?.pending ? `La plus ancienne : ${i.decisions.oldestDays} j` : 'Aucune',
            'decisions',
          ],
          [
            'Actions en retard',
            String(i.actions?.overdue ?? 0),
            `${i.actions?.overdueRiskActions ?? 0} risque(s), ${i.actions?.overdueMeetingActions ?? 0} réunion(s)`,
            'risks',
          ],
        ];
        tiles.forEach(([label, value, hint, dim], n) => {
          const x = 0.6 + (n % 3) * 4.1;
          const y = 1.6 + Math.floor(n / 3) * 2.7;
          const status = w.dimensions.find((d) => d.code === dim)?.status ?? 'green';
          el.push(
            { kind: 'rect', x, y, w: 3.9, h: 2.4, fill: tintOf(status), line: colorOf(status) },
            text(label, x + 0.2, y + 0.15, 3.5, 0.45, { size: 16, bold: true }),
            text(value, x + 0.2, y + 0.7, 3.5, 0.9, { size: 36, bold: true, color: color.primary }),
            text(`${symbolOf(status)} ${hint}`, x + 0.2, y + 1.7, 3.5, 0.6, { size: 13 }),
          );
        });
        break;
      }
      case 'schedule': {
        header();
        const ms = i.schedule?.upcomingMilestones ?? [];
        el.push(
          text(
            `Fin prévue : ${deadlineText(i.schedule)} · Tâches en retard : ${i.schedule?.lateTasks ?? 0} · Jalons en retard : ${i.schedule?.lateMilestones ?? 0}`,
            0.6,
            1.4,
            12.1,
            0.5,
            { size: 16 },
          ),
          {
            kind: 'table',
            x: 0.6,
            y: 2.1,
            w: 12.1,
            columns: [
              { label: 'Jalon à venir', w: 8.1 },
              { label: 'Date', w: 4.0 },
            ],
            rows: ms.length ? ms.map((m) => [m.name, frDate(m.date)]) : [['Aucun jalon à venir', '—']],
          },
        );
        break;
      }
      case 'risks':
        header();
        el.push({
          kind: 'table',
          x: 0.6,
          y: 1.5,
          w: 12.1,
          columns: [
            { label: 'Risque', w: 5.0 },
            { label: 'Criticité', w: 1.6 },
            { label: 'Plan d’action', w: 5.5 },
          ],
          rows: rows(w.risks ?? []).map((r) =>
            r
              ? [r.title, String(r.criticality ?? '—'), r.mitigation || '—']
              : [`… et ${(w.risks ?? []).length - LIMITS.rows} autre(s)`, '', ''],
          ),
        });
        break;
      case 'decisions':
        header();
        el.push({
          kind: 'table',
          x: 0.6,
          y: 1.5,
          w: 12.1,
          columns: [
            { label: 'Décision demandée', w: 7.6 },
            { label: 'Responsable', w: 2.5 },
            { label: 'Échéance', w: 2.0 },
          ],
          rows: rows(w.decisionsRequested ?? []).map((d) =>
            d
              ? [d.text, data.owners?.[d.ownerId] ?? '—', frDate(d.dueDate)]
              : [`… et ${(w.decisionsRequested ?? []).length - LIMITS.rows} autre(s)`, '', ''],
          ),
        });
        break;
      case 'attention': {
        header();
        const points = data.attention ?? [];
        const actions = data.actions ?? [];
        el.push(
          {
            kind: 'table',
            x: 0.6,
            y: 1.5,
            w: 12.1,
            columns: [
              { label: 'Point d’attention', w: 3.3 },
              { label: 'Détail', w: 8.8 },
            ],
            rows: points.length
              ? rows(points, 6).map((p) =>
                  p ? [{ text: `${statusText(p.status)} — ${labelOf(DIMENSIONS, p.code)}`, status: p.status }, p.text || '—'] : ['…', ''],
                )
              : [['Aucun point d’attention', '—']],
          },
          {
            kind: 'table',
            x: 0.6,
            y: 4.4,
            w: 12.1,
            columns: [
              { label: 'Action en retard', w: 6.6 },
              { label: 'Responsable', w: 3.2 },
              { label: 'Échéance', w: 2.3 },
            ],
            rows: actions.length
              ? rows(actions, 5).map((a) => (a ? [a.title, a.owner || '—', frDate(a.dueDate)] : ['…', '', '']))
              : [['Aucune action en retard', '—', '—']],
          },
        );
        break;
      }
      case 'next':
        header();
        el.push({
          kind: 'table',
          x: 0.6,
          y: 1.5,
          w: 12.1,
          columns: [
            { label: 'Prochaine étape', w: 7.6 },
            { label: 'Responsable', w: 2.5 },
            { label: 'Échéance', w: 2.0 },
          ],
          rows: rows(w.nextSteps ?? []).map((n) => (n ? [n.text, data.owners?.[n.ownerId] ?? '—', frDate(n.dueDate)] : ['…', '', ''])),
        });
        break;
      case 'annexes':
        header();
        el.push({
          kind: 'table',
          x: 0.6,
          y: 1.5,
          w: 12.1,
          columns: [
            { label: 'Document', w: 7.6 },
            { label: 'Version', w: 2.0 },
            { label: 'Statut', w: 2.5 },
          ],
          rows: rows(data.documents ?? []).map((d) => (d ? [d.title, `v${d.version}`, d.status] : ['…', '', ''])),
        });
        break;
      default:
        header();
    }
    // Blocs ajoutés par le modèle : champs dynamiques, textes libres, images, liens.
    let cursor = s.type === 'custom' ? 1.5 : 5.9;
    for (const b of s.blocks ?? []) {
      const box = { x: b.x ?? 0.6, y: b.y ?? cursor, w: b.w ?? 12.1, h: b.h ?? (b.type === 'image' ? 1.2 : 0.5) };
      if (b.y === undefined) cursor += box.h + 0.1;
      if (b.type === 'text')
        el.push(text(interpolate(b.text ?? '', scalars), box.x, box.y, box.w, box.h, { size: b.fontSize ?? 14, bold: Boolean(b.bold) }));
      else if (b.type === 'field' && b.field.startsWith('list.')) {
        const lines = fields.lists[b.field.slice(5)] ?? [];
        el.push(
          text(
            lines.length ? lines.map((l) => `• ${l.text}`).join('\n') : 'Aucune donnée.',
            box.x,
            box.y,
            box.w,
            Math.max(box.h, 0.35 * Math.min(lines.length || 1, 8)),
            { size: b.fontSize ?? 14 },
          ),
        );
      } else if (b.type === 'field')
        el.push(text(fields.scalars[b.field] ?? '—', box.x, box.y, box.w, box.h, { size: b.fontSize ?? 14, bold: Boolean(b.bold) }));
      else if (b.type === 'link' && isSafeLink(b.url))
        el.push(
          text(b.label || b.url, box.x, box.y, box.w, box.h, { size: b.fontSize ?? 14, link: b.url, color: '1F5FBF', underline: true }),
        );
      else if (b.type === 'image')
        el.push({ kind: 'image', data: b.image, x: box.x, y: box.y, w: box.w === 12.1 ? 3 : box.w, h: box.h, alt: b.alt ?? '' });
    }
    if (s.type !== 'cover' && footer) el.push(text(footer, 0.6, 7.0, 10.5, 0.3, { size: 10, color: '6B7280', role: 'footer' }));
    out.push({ id: s.id, type: s.type, title, elements: el, number: out.length + 1 });
  }
  return { slides: out, hidden, theme: { ...theme, ...color, font: theme.font }, name: template.name };
}
