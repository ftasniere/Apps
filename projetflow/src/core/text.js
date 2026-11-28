/** Minuscules sans accents ni espaces superflus, pour comparer et rechercher. */
export const normalizeText = (text) =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
