import { createApi } from './index';
import {
  createManagedBearerVerifier,
  createManagedSessionVerifier,
  hasManagedAuthConfig,
} from './managed-session';
import { workerCatalog, workerCatalogQuery } from './catalog';
import { postgresCatalogV2, postgresFeedCandidates } from './catalog-v2';
import {
  FEED_POLICY_V2,
  postgresInterestAwareFeedCandidates,
  resolveFeedRankingPolicy,
} from './feed-retrieval';
import { workerLibrary } from './library';
import { workerLibraryV2 } from './library-v2';
import { workerInterests } from './interests';
import { workerFeedStorage } from './feed-storage';
import { evidenceGateway } from './evidence-gateway';
import { workerEvidenceReader } from './evidence-postgres';
import { workerStudy } from './study';
import { workerLearnStorage } from './learn-storage';
import { workerMemoryStorage } from './memory-storage';
import { workerPrivacyStorage } from './privacy-storage';
import { workerShelfStorage } from './shelf-storage';

const unavailable = () =>
  Response.json(
    { code: 'AUTH_UNAVAILABLE', message: 'Account access is unavailable.' },
    {
      status: 503,
      headers: {
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    },
  );

export default {
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    const authRoute = path.startsWith('/api/auth/');
    const allowedOrigins = env.ALLOWED_ORIGINS.split(',').filter(Boolean);
    // Managed Auth is mounted on the web BFF; do not retain a second issuer.
    if (authRoute) return unavailable();
    const catalog = workerCatalog(env, ctx);
    const catalogV2Query = workerCatalogQuery(env, ctx);
    const catalogV2 = catalogV2Query
      ? postgresCatalogV2(catalogV2Query)
      : undefined;
    const library = workerLibrary(env, ctx);
    const interests = workerInterests(env, ctx);
    const libraryV2 = workerLibraryV2(env, ctx);
    const interestsV2 = workerInterests(env, ctx, true);
    const feedStorage = workerFeedStorage(env, ctx);
    const feedPolicy = resolveFeedRankingPolicy(env);
    const study = workerStudy(env, ctx);
    const learn = workerLearnStorage(env, ctx);
    const memory = workerMemoryStorage(env, ctx);
    const privacy = workerPrivacyStorage(env, ctx);
    const shelves = workerShelfStorage(env, ctx);
    // Misconfigured optional research must not take down the catalog or accounts.
    let evidence;
    try {
      evidence = evidenceGateway(env) ?? workerEvidenceReader(env, ctx);
    } catch {
      evidence = undefined;
    }
    return createApi({
      allowedOrigins,
      verifySession: createManagedSessionVerifier(env),
      ...(hasManagedAuthConfig(env)
        ? { verifyBearer: createManagedBearerVerifier(env) }
        : {}),
      ...(evidence ? { evidence } : {}),
      ...(catalog ? { catalog } : {}),
      ...(catalogV2 ? { catalogV2 } : {}),
      ...(library ? { library } : {}),
      ...(interests ? { interests } : {}),
      ...(libraryV2 ? { libraryV2 } : {}),
      ...(interestsV2 ? { interestsV2 } : {}),
      ...(feedStorage ? { feedStorage } : {}),
      ...(study ? { study } : {}),
      ...(learn ? { learn } : {}),
      ...(memory ? { memory } : {}),
      ...(privacy ? { privacy } : {}),
      ...(shelves ? { shelves } : {}),
      ...(feedStorage ? { feedDismissals: feedStorage } : {}),
      feedPolicy,
      ...(catalogV2Query
        ? {
            feedCandidates:
              feedPolicy === FEED_POLICY_V2
                ? (input, interests) =>
                    postgresInterestAwareFeedCandidates(catalogV2Query)({
                      ...input,
                      ...(interests ? { interests } : {}),
                    })
                : postgresFeedCandidates(catalogV2Query),
          }
        : {}),
    }).fetch(request);
  },
} satisfies ExportedHandler<Env>;
