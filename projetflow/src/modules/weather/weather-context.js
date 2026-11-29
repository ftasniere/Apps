/** Contexte commun des services « météo » : même mécanique que la communication (identité, projets visibles, écriture transactionnelle, journal). */
export { createCommunicationContext as createWeatherContext, invalid, notFound, rule } from '../communication/communication-context.js';
