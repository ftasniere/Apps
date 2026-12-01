import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/', 'node_modules/', 'coverage/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  {
    files: ['src/**/*.js', 'tests/**/*.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: { ...globals.browser, ...globals.node } },
  },
  {
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'module', globals: { ...globals.node } },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
      eqeqeq: 'error',
      'no-var': 'error',
      'prefer-const': 'error',
    },
  },
  {
    files: ['src/**/*.js'],
    rules: { 'no-console': ['error', { allow: ['error', 'warn'] }] },
  },
  {
    // Séparation des couches : seul src/onedrive/file-store.js écrit sur OneDrive.
    files: ['src/ui/**/*.js', 'src/modules/**/*.js', 'src/core/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/onedrive/**', '**/data/repositories/**'],
              message: 'L’UI et le noyau ne doivent pas accéder directement à OneDrive ou aux dépôts.',
            },
          ],
        },
      ],
    },
  },
  {
    // Séparation interface / métier : les modules ne rendent aucune vue (les vues vivent dans src/ui/pages).
    files: ['src/modules/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/onedrive/**', '**/data/repositories/**'],
              message: 'L’UI et le noyau ne doivent pas accéder directement à OneDrive ou aux dépôts.',
            },
            {
              group: ['**/ui/**', '**/core/dom.js'],
              message: 'La logique métier ne rend pas d’interface : placer la vue dans src/ui/pages.',
            },
          ],
        },
      ],
    },
  },
  {
    // Le noyau ne dépend ni de l'interface, ni de OneDrive, ni des dépôts ; sécurité, données et OneDrive ne dépendent pas de l'interface.
    files: ['src/core/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/onedrive/**', '**/data/repositories/**'],
              message: 'L’UI et le noyau ne doivent pas accéder directement à OneDrive ou aux dépôts.',
            },
            { group: ['**/ui/**'], message: 'Le noyau ne dépend pas de l’interface.' },
          ],
        },
      ],
    },
  },
  {
    files: ['src/security/**/*.js', 'src/data/**/*.js', 'src/onedrive/**/*.js'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['**/ui/**'], message: 'La sécurité, les données et OneDrive ne dépendent pas de l’interface.' }] },
      ],
    },
  },
];
