/** Erreurs applicatives et conversion en messages lisibles. */
export class AppError extends Error {
  /**
   * @param {string} code identifiant stable (ex. « E_ONEDRIVE_CONFLICT »)
   * @param {string} userMessage message affichable à l'utilisateur
   */
  constructor(code, userMessage, { cause, details } = {}) {
    super(userMessage, { cause });
    this.name = 'AppError';
    this.code = code;
    this.userMessage = userMessage;
    /** Données structurées non sensibles (ex. délai avant nouvel essai). */
    this.details = details;
  }
}

const GENERIC = 'Une erreur inattendue est survenue. Réessayez ou contactez un administrateur.';

/** Ne divulgue jamais le détail technique d'une erreur inconnue. */
export function toUserMessage(error) {
  return error instanceof AppError ? error.userMessage : GENERIC;
}

/** Branche `error` et `unhandledrejection` sur le système de notifications. */
export function installGlobalErrorHandlers(target, notifier, { log = console.error } = {}) {
  const report = (error) => {
    log(error);
    notifier.notify({ level: 'error', message: toUserMessage(error) });
  };
  const onError = (event) => report(event.error ?? new Error('Erreur de script'));
  const onRejection = (event) => report(event.reason);
  target.addEventListener('error', onError);
  target.addEventListener('unhandledrejection', onRejection);
  return () => {
    target.removeEventListener('error', onError);
    target.removeEventListener('unhandledrejection', onRejection);
  };
}
