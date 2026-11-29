/** Historique des versions d'une fiche : comparaison de deux versions et restauration (sous forme de NOUVELLE version, motif obligatoire). */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { STATUSES, labelOf } from '../../modules/methodology/methodology-model.js';
import { button } from './button.js';
import { selectField } from './governance-fields.js';
import { table } from './table.js';
import { confirmDialog, formatDateTime, loadingBlock } from '../pages/page-helpers.js';

export function methodologyVersionHistory({ card, methods, auth, notify, reload }) {
  const host = h('div', { class: 'stack' }, loadingBlock());
  const result = h('div', { 'data-role': 'diff', role: 'status' });
  (async () => {
    try {
      const history = await methods.versions.history(card.id);
      const options = history.map((v) => ({ value: v.version, label: `Version ${v.version}${v.current ? ' (courante)' : ''}` }));
      const form = h(
        'form',
        {
          class: 'toolbar',
          'aria-label': 'Comparer deux versions',
          onSubmit: async (event) => {
            event.preventDefault();
            try {
              const diff = await methods.versions.compare(card.id, form.elements.a.value, form.elements.b.value);
              replace(
                result,
                diff.length
                  ? h(
                      'ul',
                      { class: 'list' },
                      ...diff.map((d) =>
                        h(
                          'li',
                          {},
                          h('strong', {}, `${d.field} : `),
                          `${JSON.stringify(d.from ?? null)} → ${JSON.stringify(d.to ?? null)}`,
                        ),
                      ),
                    )
                  : h('p', {}, 'Aucune différence entre ces deux versions.'),
              );
            } catch (error) {
              notify('error', toUserMessage(error));
            }
          },
        },
        selectField({ label: 'De', name: 'a', options, value: history[1]?.version ?? history[0].version }),
        selectField({ label: 'À', name: 'b', options, value: history[0].version }),
        button({ label: 'Comparer', type: 'submit', attrs: { 'data-action': 'compare' } }),
      );
      replace(
        host,
        form,
        result,
        table({
          caption: 'Versions',
          columns: [
            { key: 'version', label: 'Version' },
            { key: 'status', label: 'Statut', render: (v) => (v.status ? labelOf(STATUSES, v.status) : '—') },
            { key: 'at', label: 'Date', render: (v) => formatDateTime(v.at) },
            { key: 'reason', label: 'Motif', render: (v) => v.reason || '—' },
            {
              key: 'restore',
              label: 'Action',
              render: (v) =>
                !v.current && auth.can('methodology.update') && ['draft', 'validated', 'published', 'obsolete'].includes(card.status)
                  ? button({
                      label: 'Restaurer',
                      variant: 'ghost',
                      attrs: { 'aria-label': `Restaurer la version ${v.version}`, 'data-action': 'restore-version' },
                      onClick: () =>
                        confirmDialog({
                          title: `Restaurer la version ${v.version}`,
                          message: 'Une nouvelle version est créée à partir de celle-ci ; rien n’est écrasé.',
                          confirmLabel: 'Restaurer',
                          reasonLabel: 'Motif (obligatoire)',
                          onConfirm: async (reason) => {
                            await methods.versions.restore(card.id, v.version, { reason });
                            notify('success', 'Version restaurée sous forme de nouvelle version.');
                            await reload('versions');
                          },
                        }),
                    })
                  : '—',
            },
          ],
          rows: history,
        }),
      );
    } catch (error) {
      replace(host, h('p', { class: 'form-error', role: 'alert' }, toUserMessage(error)));
    }
  })();
  return host;
}
