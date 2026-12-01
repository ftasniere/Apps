/**
 * Réglage des durées de session (propre à l'appareil). Réservé à l'Administrateur (`settings.global.update`), vérifié ICI
 * (couche service) et non seulement dans l'interface ; chaque changement est journalisé avec les valeurs avant et après.
 */
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;

const asDisplay = ({ idleTimeoutMs, maxLifetimeMs }) => ({
  idleMinutes: Math.round(idleTimeoutMs / MINUTE_MS),
  maxHours: Math.round((maxLifetimeMs / HOUR_MS) * 100) / 100,
});

export function createSessionSettings({ session, auth, audit }) {
  return {
    getConfig: () => session.getConfig(),

    /** @throws {AppError} E_FORBIDDEN | E_VALIDATION */
    async setConfig(next) {
      auth.assertCan('settings.global.update');
      const before = session.getConfig();
      await session.setConfig(next);
      const after = session.getConfig();
      await audit.record({
        action: 'session.config.update',
        actorId: auth.state().user?.id ?? null,
        objectType: 'settings',
        objectId: 'session',
        oldValue: asDisplay(before),
        newValue: asDisplay(after),
      });
      return after;
    },
  };
}
