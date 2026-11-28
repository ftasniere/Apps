/** Racine de composition du module « Documentation projet » : dépôt → contexte → services. Aucun accès direct à OneDrive. */
import { createDocumentRepository } from '../data/repositories/document-repository.js';
import { createDocumentContext } from '../modules/documents/document-context.js';
import { createDocumentService } from '../modules/documents/document-service.js';
import { createDocumentVersionService } from '../modules/documents/document-version-service.js';
import { createDocumentReviewService } from '../modules/documents/document-review-service.js';
import { createDocumentLinkService } from '../modules/documents/document-link-service.js';
import { createDocumentTemplateService } from '../modules/documents/document-template-service.js';

export function createDocuments({
  engine,
  auth,
  audit,
  projectService,
  customFields,
  notifications,
  planning,
  governance,
  attachments = null,
  organization = null,
  now = Date.now,
}) {
  const assertCan = (permission, resource) => auth.assertCan(permission, resource);
  const actorId = () => auth.state().user?.id ?? null;
  const repo = createDocumentRepository({ engine, assertCan, actorId, now });
  const ctx = createDocumentContext({ repo, auth, audit, projectService, customFields, notifications, now });
  const service = createDocumentService(ctx);
  return {
    repo,
    ctx,
    service,
    templates: createDocumentTemplateService(ctx, { documentService: service, governance, planning, attachments, organization }),
    versions: createDocumentVersionService(ctx),
    reviews: createDocumentReviewService(ctx),
    links: createDocumentLinkService(ctx, { planning, governance }),
  };
}
