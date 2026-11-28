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
      message:
        'Les données sont lues et enregistrées dans le dossier OneDrive synchronisé. L’indicateur en haut de page indique l’état de l’accès ; un administrateur choisit le dossier une fois par poste.',
    }),
    card({
      title: 'Pour commencer',
      children: [
        h(
          'p',
          {},
          'Utilisez le bouton « Profil » pour choisir votre profil. Le profil Utilisateur, en consultation, est actif par défaut.',
        ),
        h(
          'p',
          {},
          h('a', { class: 'btn btn--primary', href: '#/projets' }, 'Voir les projets'),
          ' ',
          h('a', { class: 'btn btn--secondary', href: '#/projets/tableau-de-bord' }, 'Tableau de bord'),
        ),
      ],
    }),
  );
}
