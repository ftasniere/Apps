import { h, uniqueId } from '../../core/dom.js';
import { button } from './button.js';

const DAY_MS = 86_400_000;
const WEEKDAYS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
const monthName = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayName = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const iso = (d) => d.toISOString().slice(0, 10);

/** Semaines (lundi en premier) couvrant le mois `YYYY-MM` : tableau de tableaux de 7 dates ISO. */
export function monthGrid(month) {
  const [year, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(year, m - 1, 1));
  const start = new Date(first.getTime() - ((first.getUTCDay() + 6) % 7) * DAY_MS);
  const weeks = [];
  for (let w = 0; w < 6; w += 1) {
    const week = Array.from({ length: 7 }, (_, d) => iso(new Date(start.getTime() + (w * 7 + d) * DAY_MS)));
    if (w > 0 && week[0].slice(0, 7) !== month && new Date(`${week[0]}T00:00:00Z`).getUTCMonth() !== m - 1) break;
    weeks.push(week);
  }
  return weeks;
}

const shiftMonth = (month, delta) => {
  const [y, m] = month.split('-').map(Number);
  return iso(new Date(Date.UTC(y, m - 1 + delta, 1))).slice(0, 7);
};

/**
 * Calendrier mensuel des échéances (fins de tâches, jalons). Navigation clavier : flèches entre jours,
 * PageHaut/PageBas pour changer de mois. Les retards sont indiqués en texte.
 */
export function createCalendarView({ tasks, milestones, today, month = today.slice(0, 7), doneStatuses = new Set(), onOpen }) {
  let current = month;
  const title = h('h3', { id: uniqueId('cal-title'), 'aria-live': 'polite', class: 'calendar__title' });
  const gridHost = h('div', { class: 'table-wrap' });
  const done = (e) => (e.progress ?? 0) >= 100 || doneStatuses.has(e.status);

  function dueOn(day) {
    return [
      ...tasks
        .filter((t) => !t.deletedAt && t.kind !== 'phase' && t.end === day)
        .map((t) => ({ id: t.id, name: t.name, kind: 'Tâche', late: day < today && !done(t), item: t })),
      ...milestones
        .filter((m) => !m.deletedAt && m.date === day)
        .map((m) => ({ id: m.id, name: m.name, kind: 'Jalon', late: day < today && !done(m), item: m })),
    ];
  }

  function paint() {
    title.textContent = monthName.format(new Date(`${current}-01T00:00:00Z`));
    const weeks = monthGrid(current);
    const cells = [];
    const body = weeks.map((week) =>
      h(
        'tr',
        {},
        ...week.map((day) => {
          const due = dueOn(day);
          const outside = day.slice(0, 7) !== current;
          const label = `${dayName.format(new Date(`${day}T00:00:00Z`))}${due.length ? `, ${due.length} échéance(s)` : ''}${day === today ? ', aujourd’hui' : ''}`;
          const cell = h(
            'td',
            {
              class: `calendar__day${outside ? ' calendar__day--outside' : ''}${day === today ? ' calendar__day--today' : ''}`,
              role: 'gridcell',
              tabindex: '-1',
              'data-day': day,
              'aria-label': label,
            },
            h('span', { class: 'calendar__num' }, String(Number(day.slice(8)))),
            ...due.map((d) =>
              h(
                'button',
                {
                  type: 'button',
                  class: `calendar__item${d.late ? ' calendar__item--late' : ''}`,
                  'data-id': d.id,
                  onClick: () => onOpen?.(d.item),
                },
                `${d.kind} : ${d.name}`,
                d.late ? ' (en retard)' : '',
              ),
            ),
          );
          cells.push(cell);
          return cell;
        }),
      ),
    );
    // Un seul jour dans l'ordre de tabulation (« roving tabindex »).
    const focusable = cells.find((c) => c.dataset.day === (current === today.slice(0, 7) ? today : `${current}-01`)) ?? cells[0];
    cells.forEach((c) => c.setAttribute('tabindex', c === focusable ? '0' : '-1'));
    gridHost.replaceChildren(
      h(
        'table',
        { class: 'table calendar', role: 'grid', 'aria-labelledby': title.id },
        h('thead', {}, h('tr', {}, ...WEEKDAYS.map((d) => h('th', { scope: 'col' }, d)))),
        h('tbody', {}, ...body),
      ),
    );
  }

  function go(delta) {
    current = delta === 0 ? today.slice(0, 7) : shiftMonth(current, delta);
    paint();
    gridHost.querySelector('[tabindex="0"]')?.focus();
  }

  const root = h(
    'div',
    { class: 'stack', 'data-role': 'calendar' },
    h(
      'div',
      { class: 'toolbar' },
      button({ label: 'Mois précédent', onClick: () => go(-1), attrs: { 'data-action': 'prev-month' } }),
      button({ label: 'Aujourd’hui', onClick: () => go(0) }),
      button({ label: 'Mois suivant', onClick: () => go(1), attrs: { 'data-action': 'next-month' } }),
      title,
    ),
    gridHost,
  );
  gridHost.addEventListener('keydown', (e) => {
    const cell = e.target.closest?.('[data-day]');
    if (!cell) return;
    const move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (move !== undefined) {
      e.preventDefault();
      const target = iso(new Date(new Date(`${cell.dataset.day}T00:00:00Z`).getTime() + move * DAY_MS));
      if (target.slice(0, 7) !== current) {
        current = target.slice(0, 7);
        paint();
      }
      const next = gridHost.querySelector(`[data-day="${target}"]`);
      gridHost.querySelectorAll('[data-day]').forEach((c) => c.setAttribute('tabindex', '-1'));
      next?.setAttribute('tabindex', '0');
      next?.focus();
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
      go(e.key === 'PageUp' ? -1 : 1);
    }
  });
  paint();
  return Object.assign(root, { month: () => current });
}
