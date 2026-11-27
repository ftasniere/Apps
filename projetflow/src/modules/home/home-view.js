import { h } from '../../core/dom.js';
import { card } from '../../ui/components/card.js';
import { alert } from '../../ui/components/alert.js';

export function homeView() {
  return h(
    'div',
    { class: 'stack' },
    h('h1', {}, 'Bienvenue dans ProjetFlow'),
    h('p', { class: 'lead' }, 'Pilotez vos projets et votre portefeuille, en local, dans l’esprit du PMBOK et de PRINCE2.'),
    alert({
      level: 'info',
      message: 'L’accès aux données OneDrive n’est pas encore configuré. Il sera proposé dans une prochaine version.',
    }),
    card({
      title: 'Pour commencer',
      children: ['Utilisez le bouton « Profil » pour choisir votre profil. Le profil Utilisateur est actif par défaut.'],
    }),
  );
}
