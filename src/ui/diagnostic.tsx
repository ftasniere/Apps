import { useRef, useState } from 'preact/hooks';
import { essaiEcritures, essaiVerrous, essaiVisibilite, listerParticipants, participer, prefixer, type Participant } from '../diag/campagne';
import { essaiFichiers, essaiInterruption, genererJeu, mesurerJeu } from '../diag/essais';
import { CRITERES, rapport, type Constat, type Mesure } from '../diag/rapport';
import { message, type Contexte } from './contexte';
import { publierReglageVerrou } from './donnees';

const nomSur = (s: string) => s.replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 40) || 'essai';

function telecharger(nom: string, contenu: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([contenu], { type }));
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function Diagnostic({ ctx }: { ctx: Contexte }) {
  const stocke = <T,>(cle: string, defaut: T): T => JSON.parse(localStorage.getItem(cle) ?? 'null') ?? defaut;
  const cleMesures = `mesures:${ctx.depotId}`, cleConstats = `constats:${ctx.depotId}`;
  const [mesures, setMesures] = useState<Mesure[]>(() => stocke(cleMesures, []));
  const [constats, setConstats] = useState<Record<number, Constat>>(() => stocke(cleConstats, {}));
  const [campagne, setCampagne] = useState('essai-1');
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [essais, setEssais] = useState(50);
  const [fiches, setFiches] = useState(200);
  const [journal, setJournal] = useState<string[]>([]);
  const [occupe, setOccupe] = useState('');
  const arret = useRef<AbortController | undefined>(undefined);
  const [participe, setParticipe] = useState(false);

  const noter = (m: string) => setJournal((j) => [`${new Date().toLocaleTimeString('fr-FR')} ${m}`, ...j].slice(0, 30));
  const commun = () => prefixer(ctx.fs, `diagnostic/campagne-${nomSur(campagne)}`);

  async function lancer(titre: string, f: () => Promise<Record<string, unknown>>) {
    setOccupe(titre);
    try {
      const resultat = await f();
      setMesures((m) => {
        const n = [...m, { essai: titre, date: new Date().toISOString(), poste: ctx.poste, resultat }];
        localStorage.setItem(cleMesures, JSON.stringify(n));
        return n;
      });
      noter(`${titre} : terminé`);
    } catch (e) {
      noter(`${titre} : échec — ${message(e)}`);
    } finally {
      setOccupe('');
    }
  }

  async function presents() {
    const p = await listerParticipants(commun());
    setParticipants(p);
    return p;
  }

  async function avecParticipants(titre: string, f: (p: Participant[]) => Promise<Record<string, unknown>>) {
    await lancer(titre, async () => {
      const p = await presents();
      if (p.length < 2) throw new Error('Il faut au moins deux participants.');
      return { participants: p.length, postes: [...new Set(p.map((x) => x.poste))].join(', '), ...(await f(p)) };
    });
  }

  const suivi = (titre: string) => (i: number, n: number) => setOccupe(`${titre} ${i}/${n}`);

  async function basculer() {
    if (participe) {
      arret.current?.abort();
      setParticipe(false);
      return;
    }
    arret.current = new AbortController();
    setParticipe(true);
    participer(commun(), { session: ctx.session, poste: ctx.poste, agent: navigator.userAgent }, arret.current.signal, noter)
      .catch((e) => { noter(`Participant arrêté — ${message(e)}`); setParticipe(false); });
  }

  const juger = (id: number, c: Partial<Constat>) => {
    const n: Record<number, Constat> = { ...constats, [id]: { ...(constats[id] ?? { verdict: '', commentaire: '' }), ...c } };
    setConstats(n);
    localStorage.setItem(cleConstats, JSON.stringify(n));
  };

  async function exporter() {
    const texte = rapport(mesures, constats, navigator.userAgent);
    const nom = `rapport-${new Date().toISOString().slice(0, 19).replace(/:/g, '')}`;
    await ctx.fs.ecrire(`diagnostic/rapports/${nom}.md`, texte);
    telecharger(`${nom}.md`, texte, 'text/markdown');
    noter(`Rapport enregistré : diagnostic/rapports/${nom}.md`);
  }

  const nombre = (set: (n: number) => void) => (e: Event) => set(Math.max(1, Number((e.currentTarget as HTMLInputElement).value)));
  const bloque = occupe !== '' || participe;

  return (
    <div class="pile">
      <section class="carte">
        <h2>1. Ce poste</h2>
        <p class="discret">{location.protocol}//, autorisation à l’ouverture : {ctx.autorisationInitiale}</p>
        <div class="actions">
          <button disabled={bloque} onClick={() => lancer('Fichiers et chiffrement', async () => ({
            protocole: location.protocol, autorisationInitiale: ctx.autorisationInitiale, navigateur: navigator.userAgent,
            ...(await essaiFichiers(ctx.fs, ctx.cle)), ...(await essaiInterruption(ctx.racine)),
          }))}>Vérifier fichiers et chiffrement</button>
        </div>
      </section>

      <section class="carte">
        <h2>2. Plusieurs postes</h2>
        <p>Sur chaque poste : même dossier, même nom de campagne, puis « Participer ». Un autre onglet ou poste coordonne.</p>
        <label>Nom de la campagne<input value={campagne} disabled={participe} onInput={(e) => setCampagne(e.currentTarget.value)} /></label>
        <div class="actions">
          <button class={participe ? 'principal' : ''} disabled={occupe !== ''} onClick={basculer}>{participe ? 'Quitter la campagne' : 'Participer'}</button>
          <button disabled={bloque} onClick={presents}>Voir les participants ({participants.length})</button>
        </div>
        {participants.length > 0 && <p class="discret">{participants.map((p) => `${p.poste} (${p.session})`).join(', ')}</p>}
        <h3>Coordination</h3>
        <label>Nombre d’essais<input type="number" min="1" value={essais} onInput={nombre(setEssais)} /></label>
        <div class="actions">
          <button disabled={bloque} onClick={() => avecParticipants('Délai de visibilité', async (p) => {
            const r = await essaiVisibilite(commun(), p, Math.min(essais, 100), suivi('Visibilité'));
            ctx.verrou = { delai: r.delaiVerrouProposeMs, marge: r.margeMs };
            await publierReglageVerrou(ctx.fs, ctx.verrou);
            return r;
          })}>a. Mesurer la visibilité</button>
          <button disabled={bloque} onClick={() => avecParticipants('Verrous', (p) =>
            essaiVerrous(commun(), p, essais, ctx.verrou.delai, ctx.verrou.marge, suivi('Verrou')))}>b. Essayer les verrous</button>
          <button disabled={bloque} onClick={() => avecParticipants('Écritures concurrentes', (p) =>
            essaiEcritures(commun(), p, essais, ctx.verrou.delai, suivi('Écriture')))}>c. Écritures concurrentes</button>
        </div>
        <p class="discret">Attente du verrou utilisée : {ctx.verrou.delai / 1000} s (marge {ctx.verrou.marge / 1000} s).</p>
      </section>

      <section class="carte">
        <h2>3. Volume</h2>
        <p>Générer sur un poste, puis mesurer la lecture depuis un autre pour éviter le cache.</p>
        <label>Nombre de fiches<input type="number" min="1" max="50000" value={fiches} onInput={nombre(setFiches)} /></label>
        <div class="actions">
          <button disabled={bloque} onClick={() => lancer(`Génération de ${fiches} fiches`, () =>
            genererJeu(ctx.fs, String(fiches), fiches, (i) => setOccupe(`Génération ${i}/${fiches}`)))}>Générer</button>
          <button disabled={bloque} onClick={() => lancer(`Lecture de ${fiches} fiches`, () =>
            mesurerJeu(ctx.fs, String(fiches), (i) => setOccupe(`Lecture ${i}/${fiches}`)))}>Mesurer la lecture</button>
        </div>
      </section>

      <section class="carte">
        <h2>Déroulement</h2>
        <p role="status">{occupe || (participe ? 'Participation en cours' : 'Au repos')}</p>
        <pre>{journal.join('\n')}</pre>
      </section>

      <section class="carte">
        <h2>4. Constats et rapport</h2>
        {CRITERES.map((c) => (
          <fieldset key={c.id}>
            <legend>{c.id}. {c.titre}</legend>
            <select aria-label={`Verdict du critère ${c.id}`} value={constats[c.id]?.verdict ?? ''} onChange={(e) => juger(c.id, { verdict: e.currentTarget.value as Constat['verdict'] })}>
              <option value="">non évalué</option><option>conforme</option><option>non conforme</option>
            </select>
            <input aria-label={`Commentaire du critère ${c.id}`} placeholder="Commentaire" value={constats[c.id]?.commentaire ?? ''} onInput={(e) => juger(c.id, { commentaire: e.currentTarget.value })} />
          </fieldset>
        ))}
        <p>{mesures.length} mesure(s) conservée(s) sur ce poste.</p>
        <div class="actions">
          <button class="principal" disabled={occupe !== ''} onClick={exporter}>Produire le rapport</button>
          <button disabled={occupe !== ''} onClick={() => { localStorage.removeItem(cleMesures); setMesures([]); }}>Effacer les mesures</button>
        </div>
      </section>
    </div>
  );
}
