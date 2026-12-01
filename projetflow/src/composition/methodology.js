/** Racine de composition du module « Boîte à outils méthodologique » : dépôts → contexte → services. Aucun accès direct à OneDrive. */
import { createMethodologyRepository } from '../data/repositories/methodology-repository.js';
import {
  createMethodologyTaxonomyRepository,
  createMethodologyTemplateRepository,
} from '../data/repositories/methodology-taxonomy-repository.js';
import { createMethodologyContext } from '../modules/methodology/methodology-context.js';
import { createMethodologyTaxonomyService } from '../modules/methodology/methodology-taxonomy-service.js';
import { createMethodologyService } from '../modules/methodology/methodology-service.js';
import { createMethodologyReviewService } from '../modules/methodology/methodology-review-service.js';
import { createMethodologyVersionService } from '../modules/methodology/methodology-version-service.js';
import { createMethodologyUsageService } from '../modules/methodology/methodology-usage-service.js';
import { createMethodologyTemplateService } from '../modules/methodology/methodology-template-service.js';
import { createMethodologyActionService } from '../modules/methodology/methodology-action-service.js';
import { createMethodologyRecommendationService } from '../modules/methodology/methodology-recommendation-service.js';

export function createMethodology({
  engine,
  auth,
  audit,
  projectService,
  customFields,
  notifications,
  planning = null,
  governance = null,
  documents = null,
  attachments = null,
  organization = null,
  now = Date.now,
}) {
  const assertCan = (permission, resource) => auth.assertCan(permission, resource);
  const actorId = () => auth.state().user?.id ?? null;
  const base = { engine, assertCan, actorId, now };
  const repos = {
    cards: createMethodologyRepository(base),
    taxonomy: createMethodologyTaxonomyRepository(base),
    templates: createMethodologyTemplateRepository(base),
  };
  const ctx = createMethodologyContext({ auth, audit, projectService, notifications, now });
  const taxonomy = createMethodologyTaxonomyService(ctx, { repo: repos.taxonomy, cardsRepo: repos.cards });
  const cards = createMethodologyService(ctx, { repo: repos.cards, taxonomy, templatesRepo: repos.templates, customFields });
  const reviews = createMethodologyReviewService(ctx, { repo: repos.cards, service: cards });
  cards.attachReviews(reviews);
  const versions = createMethodologyVersionService(ctx, { repo: repos.cards, service: cards });
  const usage = createMethodologyUsageService(ctx, { repo: repos.cards, service: cards });
  const templates = createMethodologyTemplateService(ctx, {
    repo: repos.templates,
    usage,
    documents,
    governance,
    attachments,
    organization,
  });
  const actions = createMethodologyActionService(ctx, { service: cards, usage, planning, governance });
  const recommendations = createMethodologyRecommendationService(ctx, { repo: repos.cards, taxonomy, planning, governance, documents });
  return { repos, ctx, taxonomy, cards, reviews, versions, usage, templates, actions, recommendations };
}
