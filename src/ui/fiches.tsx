import { useEffect, useRef, useState } from 'preact/hooks';
import { chiffrer, dechiffrer } from '../depot/chiffrement';
import { canonique, parLots, pause } from '../depot/outils';
import { acquerir, type Verrou } from '../depot/verrous';
import { ancetre, charger, enregistrer, fusionner, publier, type EtatFiche, type Valeurs } from '../depot/versions';
import { message, type Contexte } from './contexte';
import { CHAMPS, enClair, listerDemo, sceller } from './donnees';

const DUREE_VERROU = 5 * 60_000;

export function Fiches({ ctx }: { ctx: Contexte }) {
  const [liste, setListe] = useState<{ id: string; titre: string; conflit: boolean }[]>();
  const [ouverte, setOuverte] = useState<string>();

  const actualiser = async () =>
    setListe(
      await parLots(await listerDemo(ctx.fs), 4, async (id) => {
        const e = await charger(ctx.fs, id);
        return { id, titre: String(e.versions.get(e.tetes[0])?.valeurs.titre ?? '(illisible)'), conflit: e.tetes.length > 1 };
      }),
    );
  useEffect(() => { actualiser(); }, []);

  return (
    <div class="deux-colonnes">
      <section class="carte">
        <div class="entete"><h2>Fiches</h2><button onClick={actualiser}>Actualiser</button></div>
        {!liste && <p role="status">Chargement…</p>}
        <ul class="liste">
          {liste?.map((f) => (
            <li key={f.id}>
              <button aria-current={f.id === ouverte} onClick={() => setOuverte(f.id)}>
                <strong>{f.id}</strong> {f.titre} {f.conflit && <span class="puce">conflit</span>}
              </button>
            </li>
          ))}
        </ul>
      </section>
      {ouverte ? <Fiche key={ouverte} ctx={ctx} id={ouverte} onChange={actualiser} /> : <section class="carte"><p>Choisir une fiche.</p></section>}
    </div>
  );
}

type EtatVerrou = { etat: 'aucun' } | { etat: 'confirmation' } | { etat: 'detenu' } | { etat: 'refuse'; par: string };

function Fiche({ ctx, id, onChange }: { ctx: Contexte; id: string; onChange: () => void }) {
  const [fiche, setFiche] = useState<EtatFiche>();
  const [valeurs, setValeurs] = useState<Valeurs>({});
  const [base, setBase] = useState<string>();
  const [edition, setEdition] = useState(false);
  const [verrou, setVerrou] = useState<EtatVerrou>({ etat: 'aucun' });
  const [info, setInfo] = useState('');
  const [erreur, setErreur] = useState('');
  const tenu = useRef<Verrou | undefined>(undefined);
  const actif = useRef(true);
  /** Invalide les demandes de verrou dont l'édition a été abandonnée. */
  const tour = useRef(0);
  const cleBrouillon = `brouillon:${ctx.depotId}:${ctx.poste}:${id}`;

  async function lire() {
    const e = await charger(ctx.fs, id);
    if (!actif.current) return;
    setFiche(e);
    setBase(e.tetes[0]);
    setValeurs(await enClair(ctx.cle, e.versions.get(e.tetes[0])?.valeurs ?? {}));
  }

  function liberer() {
    tour.current++;
    tenu.current?.liberer();
    tenu.current = undefined;
    setVerrou({ etat: 'aucun' });
  }

  useEffect(() => {
    actif.current = true;
    lire().catch((e) => setErreur(message(e)));
    const renouvellement = setInterval(() => tenu.current?.renouveler(), DUREE_VERROU / 3);
    return () => {
      actif.current = false;
      clearInterval(renouvellement);
      tour.current++;
      tenu.current?.liberer();
    };
  }, []);

  async function modifier() {
    setErreur('');
    setInfo('');
    await lire();
    const garde = localStorage.getItem(cleBrouillon);
    if (garde) {
      const b = JSON.parse(await dechiffrer(ctx.cle, JSON.parse(garde)));
      setValeurs(b.valeurs);
      setBase(b.base);
      setInfo('Saisie non enregistrée retrouvée.');
    }
    setEdition(true);
    setVerrou({ etat: 'confirmation' });
    const moi = ++tour.current;
    try {
      const r = await acquerir(ctx.fs, `verrous/${id}`, {
        session: ctx.session, utilisateur: ctx.poste, ...ctx.verrou, duree: DUREE_VERROU,
      });
      if (moi !== tour.current) {
        if (r.obtenu) await r.verrou.liberer();
        return;
      }
      if (r.obtenu) {
        tenu.current = r.verrou;
        setVerrou({ etat: 'detenu' });
      } else {
        setVerrou({ etat: 'refuse', par: r.detenteur });
        setEdition(false);
      }
    } catch (e) {
      setErreur(message(e));
    }
  }

  async function saisir(champ: string, v: unknown) {
    const nouvelles = { ...valeurs, [champ]: v };
    setValeurs(nouvelles);
    // Brouillon chiffré : la saisie survit à une fermeture du navigateur.
    localStorage.setItem(cleBrouillon, JSON.stringify(await chiffrer(ctx.cle, JSON.stringify({ base, valeurs: nouvelles }))));
  }

  async function enregistrerSaisie(e: Event) {
    e.preventDefault();
    setErreur('');
    try {
      const depart = fiche!.versions.get(base!) ?? (await charger(ctx.fs, id)).versions.get(base!);
      const scellees = await sceller(ctx.cle, valeurs, [depart?.valeurs ?? {}]);
      const r = await enregistrer(ctx.fs, id, base!, scellees, ctx.poste, ctx.session);
      if (!r.ok) {
        setFiche(r.etat);
        setInfo('La fiche a changé entre-temps : la saisie est conservée, résoudre ci-dessous.');
        setEdition(false);
        liberer();
        return;
      }
      localStorage.removeItem(cleBrouillon);
      setEdition(false);
      liberer();
      await lire();
      onChange();
      setInfo('Enregistré. Contrôle de conflit en cours…');
      await pause(ctx.verrou.delai);
      if (!actif.current) return;
      const apres = await charger(ctx.fs, id);
      setFiche(apres);
      setInfo(apres.tetes.length > 1 ? 'Conflit détecté : une autre saisie a été faite en même temps.' : 'Enregistré, aucun conflit.');
      onChange();
    } catch (err) {
      setErreur(message(err));
    }
  }

  if (!fiche) return <section class="carte"><p role="status">Chargement…</p>{erreur && <p class="alerte">{erreur}</p>}</section>;

  const brouillonEnConflit = !edition && localStorage.getItem(cleBrouillon) !== null && base !== fiche.tetes[0];

  return (
    <section class="carte">
      <div class="entete">
        <h2>{id}</h2>
        <span class="discret">version {fiche.versions.get(fiche.tetes[0])?.version}</span>
      </div>
      {verrou.etat === 'confirmation' && <p class="note" role="status">Verrou en cours de confirmation (environ {Math.round(ctx.verrou.delai / 1000)} s). La saisie est possible.</p>}
      {verrou.etat === 'detenu' && <p class="note">Vous détenez le verrou.</p>}
      {verrou.etat === 'refuse' && <p class="alerte" role="alert">Fiche verrouillée par {verrou.par}. Consultation en lecture seule ; réessayer plus tard.</p>}
      {info && <p class="note" role="status">{info}</p>}
      {erreur && <p class="alerte" role="alert">{erreur}</p>}
      {fiche.invalides.length > 0 && <p class="alerte">Fichiers incomplets ignorés : {fiche.invalides.join(', ')}</p>}

      {brouillonEnConflit ? (
        <Resolution ctx={ctx} id={id} etat={fiche} base={base!} mienne={valeurs}
          onFait={async () => { localStorage.removeItem(cleBrouillon); await lire(); onChange(); setInfo('Conflit résolu.'); }} />
      ) : fiche.tetes.length > 1 && !edition ? (
        <Resolution ctx={ctx} id={id} etat={fiche}
          onFait={async () => { await lire(); onChange(); setInfo('Conflit résolu.'); }} />
      ) : (
        <form onSubmit={enregistrerSaisie}>
          {CHAMPS.map((c) => (
            <label key={c.id}>
              {c.libelle}
              {c.type === 'liste' ? (
                <select disabled={!edition} value={String(valeurs[c.id] ?? '')} onChange={(e) => saisir(c.id, e.currentTarget.value)}>
                  {c.valeurs.map((v) => <option key={v}>{v}</option>)}
                </select>
              ) : (
                <input name={c.id} type={c.type as 'text'} required={c.id === 'titre'} readOnly={!edition} value={String(valeurs[c.id] ?? '')}
                  onInput={(e) => saisir(c.id, c.type === 'number' ? Number(e.currentTarget.value) : e.currentTarget.value)} />
              )}
            </label>
          ))}
          <div class="actions">
            {edition ? (
              <>
                <button class="principal">Enregistrer</button>
                <button type="button" onClick={async () => { localStorage.removeItem(cleBrouillon); setEdition(false); liberer(); await lire(); }}>Annuler</button>
              </>
            ) : (
              <button type="button" class="principal" onClick={modifier}>Modifier</button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}

/** Résolution d'un conflit : entre deux versions, ou entre la saisie en attente et la version courante. */
function Resolution({ ctx, id, etat, base, mienne, onFait }: {
  ctx: Contexte; id: string; etat: EtatFiche; base?: string; mienne?: Valeurs; onFait: () => void;
}) {
  const [vue, setVue] = useState<{ moi: Valeurs; autre: Valeurs; fusion: Valeurs; conflits: string[]; refs: Valeurs[] }>();
  const [choix, setChoix] = useState<Record<string, 'moi' | 'autre'>>({});
  const [erreur, setErreur] = useState('');

  useEffect(() => {
    (async () => {
      const [x, y] = etat.tetes;
      const origine = mienne ? etat.versions.get(base!)! : ancetre(etat, x, y);
      const autreBrut = etat.versions.get(mienne ? x : y)!.valeurs;
      const moi = mienne ?? (await enClair(ctx.cle, etat.versions.get(x)!.valeurs));
      const autre = await enClair(ctx.cle, autreBrut);
      const f = fusionner(await enClair(ctx.cle, origine?.valeurs ?? {}), moi, autre);
      const refs = [autreBrut, ...(mienne ? [] : [etat.versions.get(x)!.valeurs]), origine?.valeurs ?? {}];
      setVue({ moi, autre, fusion: f.valeurs, conflits: f.conflits, refs });
    })().catch((e) => setErreur(message(e)));
  }, [canonique(etat.tetes)]);

  async function resoudre() {
    try {
      const valeurs = { ...vue!.fusion };
      for (const k of vue!.conflits) valeurs[k] = choix[k] === 'autre' ? vue!.autre[k] : vue!.moi[k];
      const actuel = await charger(ctx.fs, id);
      if (canonique(actuel.tetes) !== canonique(etat.tetes)) throw new Error('La fiche a encore changé : la rouvrir.');
      await publier(ctx.fs, {
        id, version: actuel.versions.get(actuel.tetes[0])!.version + 1, // Seules les versions comparées sont réunies : une troisième reste en conflit et sera présentée ensuite.
        parents: etat.tetes.slice(0, mienne ? 1 : 2), auteur: ctx.poste,
        session: ctx.session, date: new Date().toISOString(), valeurs: await sceller(ctx.cle, valeurs, vue!.refs),
      });
      onFait();
    } catch (e) {
      setErreur(message(e));
    }
  }

  if (!vue) return <p>{erreur || 'Préparation de la comparaison…'}</p>;
  return (
    <div>
      <h3>Conflit de modification</h3>
      {vue.conflits.length === 0 && <p>Les deux saisies portent sur des champs différents : elles peuvent être réunies.</p>}
      {vue.conflits.map((k) => (
        <fieldset key={k}>
          <legend>{CHAMPS.find((c) => c.id === k)?.libelle ?? k}</legend>
          {(['moi', 'autre'] as const).map((c) => (
            <label key={c} class="ligne">
              <input type="radio" name={k} checked={(choix[k] ?? 'moi') === c} onChange={() => setChoix({ ...choix, [k]: c })} />
              {c === 'moi' ? (mienne ? 'Ma saisie' : 'Première version') : 'Autre version'} : {String(vue[c][k] ?? '')}
            </label>
          ))}
        </fieldset>
      ))}
      {erreur && <p class="alerte" role="alert">{erreur}</p>}
      <button class="principal" onClick={resoudre}>Enregistrer la version fusionnée</button>
    </div>
  );
}
