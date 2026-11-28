import { evaluateCondition } from '../../modules/settings/conditions.js';
import { computeFormulas, optionsOf } from '../../modules/settings/custom-field-rules.js';
import { h, uniqueId } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { button } from '../components/button.js';
import { formModal } from '../components/login-modal.js';
import { field } from '../components/field.js';
import { HEALTH, PHASES, PRIORITIES, STATUSES, VISIBILITIES, parseAmount, toDecimal } from '../../modules/projects/project-model.js';
import { dataError, loadingBlock } from './page-helpers.js';

const FIELD_LINES = ['objectives', 'benefits', 'exclusions'];

/** Réutilise les identifiants existants (par texte, sinon par position) pour ne pas « modifier » des éléments inchangés. */
function withIds(existing = [], texts, key) {
  const used = new Set();
  return texts.map((text, index) => {
    const same = existing.find((e) => e[key] === text && !used.has(e.id));
    const byIndex = existing[index] && !used.has(existing[index].id) ? existing[index] : undefined;
    const reused = same ?? byIndex;
    if (reused) used.add(reused.id);
    return reused ? { id: reused.id, [key]: text } : { [key]: text };
  });
}

/**
 * Formulaire de création / modification d'un projet. Mode création sans `params.id`.
 * Les erreurs sont affichées par champ et résumées en tête (annoncées, avec focus sur le premier champ en erreur).
 */
export function createProjectFormPage({ service, notifier, router }) {
  return function render(ctx) {
    const editId = ctx.params.id;
    const host = h('div', { class: 'stack' }, loadingBlock());

    async function load() {
      try {
        const [resources, definitions, valueLists, existing, code] = await Promise.all([
          service.listResources(),
          service.listCustomFields({ includeInactive: false }),
          service.listValueLists(),
          editId ? service.get(editId) : null,
          editId ? null : service.suggestCode(),
        ]);
        host.replaceChildren(buildForm({ resources: [...resources], definitions, valueLists, project: existing, suggestedCode: code }));
      } catch (error) {
        host.replaceChildren(
          dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }),
          h('a', { href: '#/projets' }, '← Retour à la liste'),
        );
      }
    }

    function buildForm({ resources, definitions, valueLists, project, suggestedCode }) {
      const p = project ?? {
        code: suggestedCode,
        status: 'idea',
        priority: 'medium',
        health: 'green',
        progress: 0,
        visibility: 'all',
        phase: 'start',
        budget: {},
      };
      const refs = new Map(); // chemin d'erreur → champ
      const errorBox = h('div', { class: 'form-error error-summary', role: 'alert', tabindex: '-1', hidden: true });
      const currency = p.budget?.planned?.currency ?? p.budget?.committed?.currency ?? p.budget?.spent?.currency ?? 'EUR';

      const control = (path, label, input, { hint, required } = {}) => {
        const id = uniqueId('pf');
        input.id = id;
        const err = h('p', { class: 'field__error', id: `${id}-error`, hidden: true });
        refs.set(path, { input, err });
        return h(
          'div',
          { class: 'field' },
          h('label', { class: 'field__label', for: id }, label, required ? h('span', { 'aria-hidden': 'true' }, ' *') : null),
          input,
          hint ? h('p', { class: 'field__hint', id: `${id}-hint` }, hint) : null,
          err,
        );
      };
      const text = (path, label, value, opts = {}) =>
        control(
          path,
          label,
          h('input', {
            class: 'input',
            name: path,
            type: opts.type ?? 'text',
            value: value ?? '',
            autocomplete: 'off',
            ...(opts.attrs ?? {}),
          }),
          opts,
        );
      const area = (path, label, value, opts = {}) =>
        control(path, label, h('textarea', { class: 'input', name: path, rows: opts.rows ?? 3 }, value ?? ''), opts);
      const select = (path, label, items, value, opts = {}) =>
        control(
          path,
          label,
          h(
            'select',
            { class: 'input', name: path },
            ...(opts.empty ? [h('option', { value: '' }, opts.empty)] : []),
            ...items.map((i) => h('option', { value: i.code ?? i.id, selected: (i.code ?? i.id) === value }, i.label ?? i.displayName)),
          ),
          opts,
        );

      const resourceSelects = [];
      const fillResources = (el, selected, empty) => {
        el.replaceChildren(
          ...(empty ? [h('option', { value: '' }, empty)] : []),
          ...resources.map((r) => h('option', { value: r.id, selected: r.id === selected }, r.displayName)),
        );
      };
      const resourceControl = (path, label, value, { empty, required } = {}) => {
        const wrapper = select(path, label, [], value, { empty, required });
        const el = refs.get(path).input;
        fillResources(el, value, empty);
        resourceSelects.push({ el, empty });
        return wrapper;
      };
      const addPerson = () =>
        formModal({
          title: 'Ajouter une personne',
          submitLabel: 'Ajouter',
          passwordNames: [],
          fields: [
            field({ label: 'Nom affiché', name: 'displayName', required: true, autocomplete: 'off' }),
            field({ label: 'Fonction (facultatif)', name: 'title', autocomplete: 'off' }),
          ],
          onSubmit: async ({ displayName, title }) => {
            const { resource } = await service.createResource({ displayName, title });
            resources.push(resource);
            resources.sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr'));
            for (const { el, empty } of resourceSelects) {
              const current = el.value;
              fillResources(el, current, empty);
            }
            notifier.notify({ level: 'success', message: `« ${resource.displayName} » ajouté(e).` });
          },
        });

      // Équipe : lignes répétables (personne + rôle)
      const teamRows = h('div', { class: 'stack', 'data-role': 'team-rows' });
      const addTeamRow = (member = {}) => {
        const sel = h('select', { class: 'input', 'aria-label': 'Membre de l’équipe' });
        fillResources(sel, member.resourceId, 'Choisir…');
        resourceSelects.push({ el: sel, empty: 'Choisir…' });
        const role = h('input', { class: 'input', 'aria-label': 'Rôle du membre', value: member.role ?? '', placeholder: 'Rôle' });
        const row = h(
          'div',
          { class: 'field-row', 'data-row': 'team' },
          sel,
          role,
          button({
            label: 'Retirer',
            variant: 'ghost',
            onClick: () => {
              row.remove();
              resourceSelects.splice(
                resourceSelects.findIndex((r) => r.el === sel),
                1,
              );
            },
            attrs: { 'aria-label': 'Retirer ce membre' },
          }),
        );
        row.refs = { sel, role };
        teamRows.append(row);
      };
      (p.team ?? []).forEach(addTeamRow);

      // Livrables : lignes répétables (nom + échéance)
      const deliverableRows = h('div', { class: 'stack', 'data-role': 'deliverable-rows' });
      const addDeliverable = (d = {}) => {
        const name = h('input', { class: 'input', 'aria-label': 'Nom du livrable', value: d.name ?? '', placeholder: 'Livrable' });
        const due = h('input', { class: 'input', type: 'date', 'aria-label': 'Échéance du livrable', value: d.dueDate ?? '' });
        const row = h(
          'div',
          { class: 'field-row', 'data-row': 'deliverable' },
          name,
          due,
          button({ label: 'Retirer', variant: 'ghost', onClick: () => row.remove(), attrs: { 'aria-label': 'Retirer ce livrable' } }),
        );
        row.refs = { name, due };
        row.deliverableId = d.id;
        deliverableRows.append(row);
      };
      (p.deliverables ?? []).forEach(addDeliverable);

      // Champs personnalisés : tous les types, visibilité conditionnelle, formules calculées en direct.
      const customWrappers = new Map();
      const customInputs = definitions.map((d) => {
        const path = `custom.${d.key}`;
        const value = p.custom?.[d.key];
        const opts = { required: d.required };
        let wrapper;
        if (d.type === 'list')
          wrapper = select(
            path,
            d.label,
            optionsOf(d, valueLists).map((o) => ({ code: o.code, label: o.label })),
            value,
            { ...opts, empty: '—' },
          );
        else if (d.type === 'boolean')
          wrapper = select(
            path,
            d.label,
            [
              { code: 'true', label: 'Oui' },
              { code: 'false', label: 'Non' },
            ],
            value === undefined ? undefined : String(value),
            { ...opts, empty: '—' },
          );
        else if (d.type === 'user') wrapper = resourceControl(path, d.label, value, { empty: '—', required: d.required });
        else if (d.type === 'formula')
          wrapper = text(path, d.label, value === undefined ? '' : String(value), {
            hint: 'Calculé automatiquement.',
            attrs: { readonly: true, 'aria-readonly': 'true' },
          });
        else
          wrapper = text(path, d.label, value, {
            ...opts,
            type: { number: 'number', date: 'date', link: 'url' }[d.type] ?? 'text',
            attrs: d.type === 'number' ? { step: 'any' } : {},
          });
        customWrappers.set(d.key, wrapper);
        return wrapper;
      });
      const STANDARD = ['status', 'priority', 'phase', 'health', 'visibility'];
      const readCustom = () => {
        const out = {};
        for (const d of definitions) {
          if (d.type === 'formula') continue;
          const raw = refs.get(`custom.${d.key}`)?.input.value ?? '';
          if (raw === '') continue;
          out[d.key] = d.type === 'number' ? Number(raw) : d.type === 'boolean' ? raw === 'true' : raw;
        }
        return out;
      };
      /** Conditions et formules : réévaluées à chaque saisie. */
      const syncCustom = () => {
        const standard = Object.fromEntries(STANDARD.map((k) => [k, refs.get(k)?.input.value]));
        const values = readCustom();
        const all = { ...standard, ...values };
        for (const d of definitions) {
          const wrapper = customWrappers.get(d.key);
          wrapper.hidden = !evaluateCondition(d.visibleWhen, all);
          const star = d.required || (d.requiredWhen && evaluateCondition(d.requiredWhen, all));
          refs.get(`custom.${d.key}`)?.input.setAttribute('aria-required', star ? 'true' : 'false');
        }
        const computed = computeFormulas(values, definitions);
        for (const d of definitions.filter((x) => x.type === 'formula')) {
          const input = refs.get(`custom.${d.key}`).input;
          input.value = computed[d.key] === undefined ? '' : String(computed[d.key]);
        }
      };

      const money = (path, label, minor) =>
        text(path, label, minor === undefined ? '' : toDecimal(minor), { attrs: { inputmode: 'decimal' }, hint: 'Ex. 12 500,00' });

      const form = h(
        'form',
        {
          class: 'project-form stack',
          novalidate: true,
          'aria-label': project ? 'Modifier le projet' : 'Nouveau projet',
          onSubmit: (e) => {
            e.preventDefault();
            submit();
          },
        },
        errorBox,
        h(
          'fieldset',
          { class: 'form-section' },
          h('legend', {}, 'Identité'),
          h(
            'div',
            { class: 'form-grid' },
            text('code', 'Code', p.code, { required: true, hint: 'Unique. Suggestion automatique.' }),
            text('name', 'Nom du projet', p.name, { required: true }),
            area('description', 'Description', p.description),
          ),
        ),
        h(
          'fieldset',
          { class: 'form-section' },
          h('legend', {}, 'Pilotage'),
          h(
            'div',
            { class: 'form-grid' },
            select(
              'status',
              'Statut',
              STATUSES.filter((s) => s.code !== 'archived'),
              p.status,
              { required: true },
            ),
            project
              ? text('transitionReason', 'Motif du changement de statut', '', {
                  hint: 'Exigé par certaines transitions du cycle de vie (voir la fiche projet).',
                })
              : null,
            select('phase', 'Phase', PHASES, p.phase, { empty: '—' }),
            select('priority', 'Priorité', PRIORITIES, p.priority, { required: true }),
            select('health', 'Santé', HEALTH, p.health),
            text('progress', 'Avancement (%)', p.progress ?? 0, { type: 'number', attrs: { min: 0, max: 100, step: 1 } }),
            select('visibility', 'Visibilité', VISIBILITIES, p.visibility ?? 'all', {
              hint: 'Les projets « gestionnaires » sont invisibles pour le profil Utilisateur.',
            }),
          ),
        ),
        h(
          'fieldset',
          { class: 'form-section' },
          h('legend', {}, 'Personnes'),
          h(
            'div',
            { class: 'form-grid' },
            resourceControl('managerId', 'Chef de projet', p.managerId, { empty: 'Choisir…', required: true }),
            resourceControl('sponsorId', 'Sponsor', p.sponsorId, { empty: '—' }),
          ),
          button({ label: 'Ajouter une personne', variant: 'ghost', onClick: addPerson, attrs: { 'data-action': 'add-person' } }),
          h('h3', {}, 'Équipe'),
          teamRows,
          button({ label: 'Ajouter un membre', onClick: () => addTeamRow(), attrs: { 'data-action': 'add-team-member' } }),
        ),
        h(
          'fieldset',
          { class: 'form-section' },
          h('legend', {}, 'Dates'),
          h(
            'div',
            { class: 'form-grid' },
            text('plannedStart', 'Début prévu', p.plannedStart, { type: 'date' }),
            text('plannedEnd', 'Fin prévue', p.plannedEnd, { type: 'date' }),
            text('actualStart', 'Début réel', p.actualStart, { type: 'date' }),
            text('actualEnd', 'Fin réelle', p.actualEnd, { type: 'date' }),
          ),
        ),
        h(
          'fieldset',
          { class: 'form-section' },
          h('legend', {}, 'Budget'),
          h(
            'div',
            { class: 'form-grid' },
            text('budget.currency', 'Devise', currency, {
              attrs: { maxlength: 3, autocapitalize: 'characters' },
              hint: 'Code à 3 lettres (EUR).',
            }),
            money('budget.planned', 'Budget prévu', p.budget?.planned?.amountMinor),
            money('budget.committed', 'Budget engagé', p.budget?.committed?.amountMinor),
            money('budget.spent', 'Budget consommé', p.budget?.spent?.amountMinor),
          ),
        ),
        h(
          'fieldset',
          { class: 'form-section' },
          h('legend', {}, 'Cadrage'),
          area('objectives', 'Objectifs', (p.objectives ?? []).join('\n'), { hint: 'Un élément par ligne.' }),
          area('benefits', 'Bénéfices attendus', (p.benefits ?? []).join('\n'), { hint: 'Un élément par ligne.' }),
          area('scope', 'Périmètre', p.scope, { rows: 4 }),
          area('exclusions', 'Exclusions', (p.exclusions ?? []).join('\n'), { hint: 'Un élément par ligne.' }),
          h('h3', {}, 'Livrables'),
          deliverableRows,
          button({ label: 'Ajouter un livrable', onClick: () => addDeliverable(), attrs: { 'data-action': 'add-deliverable' } }),
          area('acceptanceCriteria', 'Critères d’acceptation', (p.acceptanceCriteria ?? []).map((c) => c.text).join('\n'), {
            hint: 'Un critère par ligne.',
          }),
        ),
        customInputs.length
          ? h(
              'fieldset',
              { class: 'form-section' },
              h('legend', {}, 'Champs personnalisés'),
              h('div', { class: 'form-grid' }, ...customInputs),
            )
          : null,
        h(
          'div',
          { class: 'toolbar' },
          button({
            label: project ? 'Enregistrer' : 'Créer le projet',
            variant: 'primary',
            type: 'submit',
            attrs: { 'data-action': 'save' },
          }),
          h('a', { class: 'btn btn--ghost', href: project ? `#/projets/${project.id}` : '#/projets' }, 'Annuler'),
        ),
      );

      const value = (path) => refs.get(path).input.value.trim();
      const lines = (path) =>
        refs
          .get(path)
          .input.value.split('\n')
          .map((l) => l.trim())
          .filter(Boolean);

      function collect() {
        const local = {};
        const input = {
          code: value('code'),
          name: value('name'),
          description: value('description'),
          status: value('status'),
          phase: value('phase'),
          priority: value('priority'),
          health: value('health'),
          visibility: value('visibility'),
          managerId: value('managerId'),
          sponsorId: value('sponsorId'),
          plannedStart: value('plannedStart'),
          plannedEnd: value('plannedEnd'),
          actualStart: value('actualStart'),
          actualEnd: value('actualEnd'),
          scope: value('scope'),
        };
        const progress = value('progress');
        input.progress = progress === '' ? 0 : Number(progress);
        for (const key of FIELD_LINES) input[key] = lines(key);

        const cur = value('budget.currency').toUpperCase() || 'EUR';
        const budget = {};
        for (const key of ['planned', 'committed', 'spent']) {
          const raw = value(`budget.${key}`);
          if (raw === '') continue;
          const amountMinor = parseAmount(raw);
          if (Number.isNaN(amountMinor)) local[`budget.${key}`] = 'Montant invalide : saisissez un nombre positif, ex. 12 500,00.';
          else budget[key] = { amountMinor, currency: cur };
        }
        input.budget = Object.keys(budget).length ? budget : undefined;

        const members = [...teamRows.children];
        input.team = members.map((row, i) => {
          refs.set(`team.${i}.resourceId`, { input: row.refs.sel, err: null });
          refs.set(`team.${i}.role`, { input: row.refs.role, err: null });
          return { resourceId: row.refs.sel.value, role: row.refs.role.value.trim() || undefined };
        });
        const delivs = [...deliverableRows.children].filter((row) => row.refs.name.value.trim() || row.refs.due.value);
        input.deliverables = delivs.map((row, i) => {
          refs.set(`deliverables.${i}.name`, { input: row.refs.name, err: null });
          refs.set(`deliverables.${i}.dueDate`, { input: row.refs.due, err: null });
          return {
            ...(row.deliverableId ? { id: row.deliverableId } : {}),
            name: row.refs.name.value.trim(),
            ...(row.refs.due.value ? { dueDate: row.refs.due.value } : {}),
          };
        });
        input.acceptanceCriteria = withIds(p.acceptanceCriteria, lines('acceptanceCriteria'), 'text');

        input.custom = {};
        for (const d of definitions) {
          if (d.type === 'formula' || customWrappers.get(d.key)?.hidden) continue;
          const raw = value(`custom.${d.key}`);
          if (raw === '') continue;
          input.custom[d.key] = d.type === 'number' ? Number(raw) : d.type === 'boolean' ? raw === 'true' : raw;
          if (d.type === 'number' && Number.isNaN(input.custom[d.key])) local[`custom.${d.key}`] = `${d.label} : nombre attendu.`;
        }
        // Valeurs de champs désactivés : conservées telles quelles.
        for (const [k, v] of Object.entries(p.custom ?? {}))
          if (!(k in input.custom) && !definitions.some((d) => d.key === k)) input.custom[k] = v;
        if (project) input.transitionReason = value('transitionReason');
        return { input, local };
      }

      const refFor = (path) => refs.get(path) ?? refs.get(path.split('.')[0]);

      form.addEventListener('input', syncCustom);
      form.addEventListener('change', syncCustom);
      syncCustom();

      function showErrors(errors) {
        for (const { input, err } of refs.values()) {
          input.removeAttribute('aria-invalid');
          input.removeAttribute('aria-describedby');
          if (err) err.hidden = true;
        }
        const items = [];
        for (const [path, message] of Object.entries(errors)) {
          const ref = refFor(path);
          if (ref) {
            ref.input.setAttribute('aria-invalid', 'true');
            if (ref.err) {
              ref.err.textContent = message;
              ref.err.hidden = false;
              ref.input.setAttribute('aria-describedby', ref.err.id);
            }
          }
          items.push(
            h('li', {}, ref ? h('button', { type: 'button', class: 'link-button', onClick: () => ref.input.focus() }, message) : message),
          );
        }
        errorBox.replaceChildren(h('p', {}, h('strong', {}, `${items.length} erreur(s) à corriger :`)), h('ul', {}, ...items));
        errorBox.hidden = false;
        errorBox.focus();
      }

      async function submit() {
        errorBox.hidden = true;
        const { input, local } = collect();
        if (Object.keys(local).length) return showErrors(local);
        const save = form.querySelector('[data-action="save"]');
        save.disabled = true;
        try {
          const { project: saved, status } = project ? await service.update(project.id, input) : await service.create(input);
          notifier.notify(
            status === 'queued'
              ? { level: 'warning', message: 'Enregistrement en attente : il sera écrit sur OneDrive dès que l’accès sera rétabli.' }
              : { level: 'success', message: project ? 'Projet modifié.' : 'Projet créé.' },
          );
          router.navigate(`/projets/${saved.id}`);
        } catch (error) {
          if (error.details?.errors) showErrors(error.details.errors);
          else notifier.notify({ level: 'error', message: toUserMessage(error) });
          save.disabled = false;
        }
      }

      return h(
        'div',
        { class: 'stack' },
        h('p', {}, h('a', { href: project ? `#/projets/${project.id}` : '#/projets' }, '← Retour')),
        h('h1', {}, project ? `Modifier « ${project.name} »` : 'Nouveau projet'),
        h('p', { class: 'field__hint' }, 'Les champs marqués * sont obligatoires.'),
        form,
      );
    }

    load();
    return h('div', { class: 'stack' }, host);
  };
}
