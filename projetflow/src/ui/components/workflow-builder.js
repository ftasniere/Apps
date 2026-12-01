import { h, uniqueId } from '../../core/dom.js';
import { button } from './button.js';
import { TRANSITION_ROLES } from '../../modules/settings/workflow-rules.js';

const ROLE_LABEL = { manager: 'Gestionnaire', admin: 'Administrateur' };

const blank = () => ({ stages: [], statuses: [], transitions: [] });

/**
 * Éditeur d'un cycle de vie : étapes, statuts (départ / final), transitions (rôles, motif, approbation).
 * Les modifications s'appliquent à l'état interne ; `read()` retourne le cycle de vie édité.
 */
export function workflowBuilder({ value }) {
  const state = structuredClone(value ?? blank());
  state.stages ??= [];
  state.statuses ??= [];
  state.transitions ??= [];
  const root = h('div', { class: 'stack', 'data-role': 'workflow-builder' });
  const label = (text, node) => {
    const id = uniqueId('wb');
    node.id = id;
    return h('label', { class: 'wb-field', for: id }, h('span', { class: 'visually-hidden' }, text), node);
  };
  const input = (text, v, on, extra = {}) =>
    label(text, h('input', { class: 'input', value: v ?? '', 'aria-label': text, onInput: (e) => on(e.target.value), ...extra }));
  const pick = (text, options, v, on) =>
    label(
      text,
      h(
        'select',
        { class: 'input', 'aria-label': text, onChange: (e) => on(e.target.value) },
        h('option', { value: '' }, '—'),
        ...options.map((o) => h('option', { value: o.value, selected: o.value === v }, o.label)),
      ),
    );
  const box = (text, checked, on) =>
    h(
      'label',
      { class: 'checkbox' },
      h('input', { type: 'checkbox', checked: Boolean(checked), 'aria-label': text, onChange: (e) => on(e.target.checked) }),
      ` ${text}`,
    );
  const roleBoxes = (title, roles = [], on) =>
    h(
      'span',
      { class: 'toolbar', role: 'group', 'aria-label': title },
      ...TRANSITION_ROLES.map((r) =>
        box(`${title} : ${ROLE_LABEL[r]}`, roles.includes(r), (on_) =>
          on(on_ ? [...new Set([...roles, r])] : roles.filter((x) => x !== r)),
        ),
      ),
    );

  function draw() {
    const statusOptions = state.statuses.filter((s) => s.code).map((s) => ({ value: s.code, label: `${s.label || s.code}` }));
    const stageOptions = state.stages.filter((s) => s.code).map((s) => ({ value: s.code, label: s.label || s.code }));
    root.replaceChildren(
      h('h3', {}, 'Étapes'),
      ...state.stages.map((s, i) =>
        h(
          'div',
          { class: 'field-row', 'data-row': 'stage' },
          input('Code de l’étape', s.code, (v) => (s.code = v)),
          input('Libellé de l’étape', s.label, (v) => (s.label = v)),
          button({
            label: 'Retirer',
            variant: 'ghost',
            onClick: () => (state.stages.splice(i, 1), draw()),
            attrs: { 'aria-label': `Retirer l’étape ${s.label || s.code}` },
          }),
        ),
      ),
      button({
        label: 'Ajouter une étape',
        onClick: () => (state.stages.push({ code: '', label: '' }), draw()),
        attrs: { 'data-action': 'add-stage' },
      }),
      h('h3', {}, 'Statuts'),
      ...state.statuses.map((s, i) =>
        h(
          'div',
          { class: 'field-row', 'data-row': 'status' },
          input('Code du statut', s.code, (v) => (s.code = v)),
          input('Libellé du statut', s.label, (v) => (s.label = v)),
          pick('Étape du statut', stageOptions, s.stage, (v) => (s.stage = v)),
          box('Statut initial', s.initial, (on) => (state.statuses.forEach((x) => delete x.initial), on && (s.initial = true), draw())),
          box('Statut final', s.final, (on) => (on ? (s.final = true) : delete s.final)),
          button({
            label: 'Retirer',
            variant: 'ghost',
            onClick: () => (state.statuses.splice(i, 1), draw()),
            attrs: { 'aria-label': `Retirer le statut ${s.label || s.code}` },
          }),
        ),
      ),
      button({
        label: 'Ajouter un statut',
        onClick: () => (state.statuses.push({ code: '', label: '', stage: state.stages[0]?.code }), draw()),
        attrs: { 'data-action': 'add-status' },
      }),
      h('h3', {}, 'Transitions'),
      ...state.transitions.map((t, i) =>
        h(
          'div',
          { class: 'workflow-transition stack', 'data-row': 'transition' },
          h(
            'div',
            { class: 'field-row' },
            pick('Statut de départ', statusOptions, t.from, (v) => (t.from = v)),
            pick('Statut d’arrivée', statusOptions, t.to, (v) => (t.to = v)),
            button({
              label: 'Retirer',
              variant: 'ghost',
              onClick: () => (state.transitions.splice(i, 1), draw()),
              attrs: { 'aria-label': `Retirer la transition ${t.from} vers ${t.to}` },
            }),
          ),
          h(
            'div',
            { class: 'toolbar' },
            roleBoxes('Peut effectuer', t.roles, (roles) => (t.roles = roles)),
            box('Motif obligatoire', t.requireReason, (on) => (on ? (t.requireReason = true) : delete t.requireReason)),
            box(
              'Approbation requise',
              Boolean(t.approval),
              (on) => ((t.approval = on ? { roles: ['admin'] } : undefined), on || delete t.approval, draw()),
            ),
            t.approval ? roleBoxes('Approuve', t.approval.roles, (roles) => (t.approval.roles = roles)) : null,
          ),
        ),
      ),
      button({
        label: 'Ajouter une transition',
        onClick: () => (state.transitions.push({ id: `t${Date.now()}`, from: '', to: '', roles: ['manager', 'admin'] }), draw()),
        attrs: { 'data-action': 'add-transition' },
      }),
    );
  }
  draw();
  return {
    element: root,
    read: () => {
      const copy = structuredClone(state);
      copy.transitions.forEach((t) => (t.id = `${t.from}-${t.to}`));
      return copy;
    },
  };
}
