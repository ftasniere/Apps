/** Libellés d'affichage des statuts et phases par type d'objet (vocabulaires des modules ; un code inconnu reste affiché tel quel). */
import { STATUSES as PROJECT_STATUSES, PHASES } from '../projects/project-model.js';
import { RISK_STATUSES } from '../governance/risk-model.js';
import { DECISION_STATUSES } from '../governance/decision-service.js';
import { DOC_STATUSES } from '../documents/document-model.js';
import { COMM_STATUSES } from '../communication/communication-model.js';
import { MEETING_STATUSES } from '../communication/meeting-service.js';
import { STATUSES as METHOD_STATUSES } from '../methodology/methodology-model.js';

const VOCABULARY = {
  project: PROJECT_STATUSES,
  risk: RISK_STATUSES,
  decision: DECISION_STATUSES,
  document: DOC_STATUSES,
  communication: COMM_STATUSES,
  meeting: MEETING_STATUSES,
  methodology: METHOD_STATUSES,
};
const lookup = (items, code) => items?.find((i) => i.code === code)?.label;
export const statusLabel = (type, code) => (code ? (lookup(VOCABULARY[type], code) ?? code) : '—');
export const phaseLabel = (code) => (code ? (lookup(PHASES, code) ?? code) : '—');
