import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { Contexte } from './contexte';
import { Diagnostic } from './diagnostic';
import { Fiches } from './fiches';
import { Ouverture } from './ouverture';

function App() {
  const [ctx, setCtx] = useState<Contexte>();
  const [onglet, setOnglet] = useState<'fiches' | 'diagnostic'>('fiches');
  const [theme, setTheme] = useState(
    localStorage.getItem('theme') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'sombre' : 'clair'),
  );
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('theme', theme);
  }, [theme]);

  return (
    <>
      <header>
        <strong>Gestion de données — prototype P0</strong>
        {ctx && (
          <nav>
            <button aria-current={onglet === 'fiches'} onClick={() => setOnglet('fiches')}>Fiches</button>
            <button aria-current={onglet === 'diagnostic'} onClick={() => setOnglet('diagnostic')}>Diagnostic</button>
          </nav>
        )}
        <span class="droite">{ctx?.poste}</span>
        <button onClick={() => setTheme(theme === 'clair' ? 'sombre' : 'clair')}>Thème {theme === 'clair' ? 'sombre' : 'clair'}</button>
      </header>
      {!ctx ? (
        <Ouverture onOuvert={setCtx} />
      ) : (
        <>
          <div hidden={onglet !== 'fiches'}><Fiches ctx={ctx} /></div>
          {/* Reste monté : une participation à une campagne continue en arrière-plan. */}
          <div hidden={onglet !== 'diagnostic'}><Diagnostic ctx={ctx} /></div>
        </>
      )}
    </>
  );
}

render(<App />, document.getElementById('app')!);
