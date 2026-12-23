import { useEffect, useState } from 'preact/hooks';
import { initialiserDepot, lireDepot, ouvrirDepot, type Depot } from '../depot/chiffrement';
import type { Fs } from '../depot/fs';
import { fsHandle } from '../depot/fsHandle';
import { aleatoire } from '../depot/outils';
import { message, type Contexte } from './contexte';
import { memoriser, retrouver } from './memoire';
import { creerDemo, lireReglageVerrou } from './donnees';

interface Choix { racine: FileSystemDirectoryHandle; fs: Fs; depot: Depot | null; autorisation: string }

export function Ouverture({ onOuvert }: { onOuvert: (c: Contexte) => void }) {
  const [connu, setConnu] = useState<FileSystemDirectoryHandle>();
  const [choix, setChoix] = useState<Choix>();
  const [poste, setPoste] = useState(localStorage.getItem('poste') ?? '');
  const [mdp, setMdp] = useState('');
  const [erreur, setErreur] = useState('');
  const [occupe, setOccupe] = useState(false);
  // En test automatique, le stockage privé du navigateur remplace le sélecteur de dossier.
  const modeTest = location.protocol !== 'file:' && location.search.includes('opfs');
  const compatible = modeTest || 'showDirectoryPicker' in window;

  useEffect(() => {
    retrouver().then(setConnu).catch(() => {});
  }, []);

  async function tenter(f: () => Promise<void>) {
    setErreur('');
    setOccupe(true);
    try {
      await f();
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setErreur(message(e));
    } finally {
      setOccupe(false);
    }
  }

  const utiliser = (dossier: () => Promise<FileSystemDirectoryHandle>) =>
    tenter(async () => {
      const racine = await dossier();
      let autorisation = 'granted';
      if (!modeTest) {
        const h = racine as any;
        autorisation = await h.queryPermission({ mode: 'readwrite' });
        if (autorisation !== 'granted' && (await h.requestPermission({ mode: 'readwrite' })) !== 'granted')
          throw new Error('Écriture refusée sur ce dossier.');
        await memoriser(racine);
      }
      const fs = fsHandle(racine);
      setChoix({ racine, fs, depot: await lireDepot(fs), autorisation });
    });

  const valider = (e: Event) => {
    e.preventDefault();
    tenter(async () => {
      const { fs, racine, autorisation } = choix!;
      let depot = choix!.depot;
      if (!depot && mdp.length < 8) throw new Error('Choisir un mot de passe d’au moins 8 caractères.');
      const cle = depot ? await ouvrirDepot(depot, mdp) : await initialiserDepot(fs, mdp);
      if (!depot) {
        await creerDemo(fs, cle);
        depot = (await lireDepot(fs))!;
      }
      localStorage.setItem('poste', poste.trim());
      onOuvert({
        fs, racine, cle, depotId: depot.id, poste: poste.trim(), session: aleatoire(6),
        autorisationInitiale: autorisation, verrou: await lireReglageVerrou(fs),
      });
    });
  };

  return (
    <main class="ouverture carte">
      <h1>Ouvrir le dépôt</h1>
      {!compatible && <p class="alerte">Ce navigateur ne permet pas l’accès aux dossiers. Utiliser Google Chrome ou Microsoft Edge.</p>}
      <div class="actions">
        {connu && !modeTest && (
          <button class="principal" disabled={occupe} onClick={() => utiliser(async () => connu)}>
            Rouvrir « {connu.name} »
          </button>
        )}
        <button
          disabled={occupe || !compatible}
          onClick={() => utiliser(() => (modeTest ? navigator.storage.getDirectory() : (window as any).showDirectoryPicker({ mode: 'readwrite' })))}
        >
          Choisir le dossier de données…
        </button>
      </div>
      {choix && (
        <form onSubmit={valider}>
          <p>{choix.depot ? 'Dépôt existant.' : 'Dossier sans dépôt : il sera initialisé avec des fiches de démonstration.'}</p>
          <label>
            Nom de ce poste (ou votre nom)
            <input required value={poste} onInput={(e) => setPoste(e.currentTarget.value)} />
          </label>
          <label>
            Mot de passe du prototype
            <input required type="password" value={mdp} onInput={(e) => setMdp(e.currentTarget.value)} />
          </label>
          <button class="principal" disabled={occupe}>{choix.depot ? 'Ouvrir' : 'Initialiser le dépôt'}</button>
        </form>
      )}
      {erreur && <p class="alerte" role="alert">{erreur}</p>}
      {occupe && <p role="status">Traitement en cours…</p>}
    </main>
  );
}
