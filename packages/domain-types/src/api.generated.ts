// Generated from openapi/v1.json by openapi-typescript. Do not edit.
// Schema SHA-256: 48907d8f1d5335d17440b881c7cabb35851d3a5d569d9ba4093ab3a9e60d9942
export interface paths {
  '/v1/health': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Public liveness */
    get: operations['getHealth'];
    put?: never;
    post?: never;
    delete?: never;
    /** Exact-origin CORS preflight; GET with authorization/content-type only. */
    options: operations['getHealthPreflight'];
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/me': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Verified subject boundary */
    get: operations['getMe'];
    put?: never;
    post?: never;
    delete?: never;
    /** Exact-origin CORS preflight; GET with authorization/content-type only. */
    options: operations['getMePreflight'];
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/resources': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Public finite preview catalog */
    get: operations['listResources'];
    put?: never;
    post?: never;
    delete?: never;
    /** Exact-origin CORS preflight; GET with authorization/content-type only. */
    options: operations['listResourcesPreflight'];
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/resources/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    /** Public preview resource metadata */
    get: operations['getResource'];
    put?: never;
    post?: never;
    delete?: never;
    /** Exact-origin CORS preflight; GET with authorization/content-type only. */
    options: operations['getResourcePreflight'];
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/library': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Read the private account Library
     * @description Returns only the current verified account?s reviewed public saved-resource metadata, newest saves first. Unsigned requests are denied; no device Library fallback.
     */
    get: operations['getLibrary'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/library/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    /**
     * Save a reviewed resource to the account Library
     * @description Idempotent mutation of only the current verified account. Exact allowed Origin and an empty request body are required; the response is the current Library.
     */
    put: operations['saveResource'];
    post?: never;
    /**
     * Remove a resource from the account Library
     * @description Idempotent mutation of only the current verified account. Exact allowed Origin and an empty request body are required; the response is the current Library.
     */
    delete: operations['removeResource'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v1/interests': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Read current private subject choices
     * @description Request body and query parameters are not supported.
     */
    get: operations['getInterests'];
    /**
     * Replace current subject choices or explicitly skip
     * @description Returns only the current verified account?s reviewed public saved-resource metadata, newest saves first. Unsigned requests are denied; no device Library fallback.
     */
    put: operations['updateInterests'];
    post?: never;
    /**
     * Clear current subject choices without changing saved resources
     * @description Request body and query parameters are not supported.
     */
    delete: operations['resetInterests'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v2/resources': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Bounded expanded public catalog
     * @description Only limit, cursor, subject, kind, q are accepted, once each. Decoded responses are capped at 64 KiB. Requires catalog schema 0003; unconfigured fixture mode returns 503. Queries do not personalize ranking or update preferences.
     */
    get: operations['getCatalogPage'];
    put?: never;
    post?: never;
    delete?: never;
    /** Exact-origin CORS preflight; GET with authorization/content-type only. */
    options: operations['getCatalogPagePreflight'];
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v2/resources/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** Published canonical resource or approved public alias */
    get: operations['getCatalogResource'];
    put?: never;
    post?: never;
    delete?: never;
    /** Exact-origin CORS preflight; GET with authorization/content-type only. */
    options: operations['getCatalogResourcePreflight'];
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v2/library': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Read the private account Library (expanded catalog)
     * @description Private expanded Library; managed identity and exact mutation origin are rechecked. Saved identities remain removable if resource metadata becomes unavailable. No device fallback.
     */
    get: operations['getLibraryV2'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v2/library/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    /**
     * Save a reviewed resource to the account Library (expanded catalog)
     * @description Private expanded Library; managed identity and exact mutation origin are rechecked. Saved identities remain removable if resource metadata becomes unavailable. No device fallback.
     */
    put: operations['saveResourceV2'];
    post?: never;
    /**
     * Remove a resource from the account Library (expanded catalog)
     * @description Private expanded Library; managed identity and exact mutation origin are rechecked. Saved identities remain removable if resource metadata becomes unavailable. No device fallback.
     */
    delete: operations['removeResourceV2'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v2/interests': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Read current private subject choices (expanded catalog)
     * @description Optional private choices from fourteen subjects, at most five selected. Managed identity and exact origin are rechecked. No ranking or mastery inference.
     */
    get: operations['getInterestsV2'];
    /**
     * Replace current subject choices or explicitly skip (expanded catalog)
     * @description Optional private choices from fourteen subjects, at most five selected. Managed identity and exact origin are rechecked. No ranking or mastery inference.
     */
    put: operations['updateInterestsV2'];
    post?: never;
    /**
     * Clear current subject choices without changing saved resources (expanded catalog)
     * @description Optional private choices from fourteen subjects, at most five selected. Managed identity and exact origin are rechecked. No ranking or mastery inference.
     */
    delete: operations['resetInterestsV2'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v2/feed': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /**
     * Read a private subject-aware discovery page
     * @description POST keeps visit exclusions out of URLs. Managed identity, exact origin and interests:read are rechecked. The first page reuses or creates one private 24-hour batch of at most 100 reviewed IDs/reasons per account; continuation only reads that stored batch. Verified session rotation retains it. Changed account, preferences, filters, candidates, expiry or a replaced batch invalidate continuation with 409 feed_changed. Storage failure returns 503 without an ephemeral fallback. No AI calls or durable dismissal mutation.
     */
    post: operations['readFeedV2'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v2/feed/dismissals': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /**
     * Read ten own set-aside resources
     * @description Verified managed identity and interests:read required. Reviewed public title/source only; unavailable rows have null labels. Cursor is a bounded own-list offset, not authorization. No caller-selected user or other query fields.
     */
    get: operations['readFeedDismissalsV2'];
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v2/feed/dismissals/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    /**
     * Set aside a resource in the account
     * @description Exact origin, independently verified identity and interests:write required. No body/query or client-selected user. Idempotent own-account acknowledgement. New dismissal requires a public reviewed canonical ID and enforces the 500 cap; restoration does not require current publication.
     */
    put: operations['dismissFeedResourceV2'];
    post?: never;
    /**
     * Restore an own set-aside resource
     * @description Exact origin, independently verified identity and interests:write required. No body/query or client-selected user. Idempotent own-account acknowledgement. New dismissal requires a public reviewed canonical ID and enforces the 500 cap; restoration does not require current publication.
     */
    delete: operations['restoreFeedResourceV2'];
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v2/evidence/search': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    get?: never;
    put?: never;
    /** Find reviewed quotations for one public resource; no generated answer */
    post: operations['searchResourceEvidence'];
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v2/study/notes/{id}': {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    /** @description Verified account only; no query/body/user selector. No-store. */
    get: operations['getStudySnapshot'];
    /** @description Exact origin and verified account. Expected revision required; null only creates an absent record. No automatic browser upload. */
    put: operations['putStudySnapshot'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  '/v2/study/queue': {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    /** @description Verified account only; no query/body/user selector. No-store. */
    get: operations['getQueueSnapshot'];
    /** @description Exact origin and verified account. Expected revision required; null only creates an absent record. No automatic browser upload. */
    put: operations['putQueueSnapshot'];
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
}
export type webhooks = Record<string, never>;
export interface components {
  schemas: {
    Health: {
      /** @enum {string} */
      status: 'ok';
      /** @enum {string} */
      service: 'polymatik-api';
      version: string;
    };
    Me: {
      user_id: string;
    };
    ApiError: {
      error: {
        code: string;
        message: string;
        /** Format: uuid */
        request_id: string;
        retryable: boolean;
      };
    };
    PreviewResource: {
      id: string;
      title: string;
      source: string;
      publisher: string;
      /** @enum {string} */
      kind: 'Chapter' | 'Interactive' | 'Article' | 'Course';
      /** @enum {string} */
      topic: 'Physics' | 'Mathematics' | 'Computing';
      /**
       * Format: uri
       * @description Fixed reviewed original HTTPS URL from the preview catalog.
       */
      url: string;
      description: string;
      note: string;
    };
    ResourceList: {
      items: components['schemas']['PreviewResource'][];
    };
    InterestUpdate:
      | {
          /** @constant */
          status: 'selected';
          subjects: ('Physics' | 'Mathematics' | 'Computing')[];
        }
      | {
          /** @constant */
          status: 'skipped';
          subjects: ('Physics' | 'Mathematics' | 'Computing')[];
        };
    Interests:
      | {
          /** @constant */
          status: 'not_started';
          subjects: ('Physics' | 'Mathematics' | 'Computing')[];
        }
      | {
          /** @constant */
          status: 'selected';
          subjects: ('Physics' | 'Mathematics' | 'Computing')[];
        }
      | {
          /** @constant */
          status: 'skipped';
          subjects: ('Physics' | 'Mathematics' | 'Computing')[];
        };
    /** @description Approved selected cover metadata with exact 3:2 dimensions; no master path or reviewer fields. */
    CatalogCover: {
      /** @description Must match the enclosing canonical ID and version. Delivery is enabled separately after asset review. */
      key: string;
      version: number;
      alt: string;
      width: number;
      height: number;
      /** @constant */
      media_type: 'image/webp';
    };
    /** @description Expanded reviewed public metadata. Editorial scores, rights evidence, reviewers and source-run internals are excluded. Cover is either null for an intentional text/video layout or an approved versioned storage reference; never an arbitrary remote URL. */
    CatalogEntry: {
      id: string;
      title: string;
      source: string;
      publisher: string;
      /** @enum {string} */
      kind:
        | 'Chapter'
        | 'Interactive'
        | 'Article'
        | 'Course'
        | 'Video'
        | 'Book'
        | 'Poem';
      /** @enum {string} */
      topic:
        | 'Physics'
        | 'Mathematics'
        | 'Computing'
        | 'Biology'
        | 'Psychology'
        | 'Philosophy'
        | 'Sociology'
        | 'Chemistry'
        | 'Art'
        | 'Metaphysics'
        | 'Politics'
        | 'History'
        | 'Literature'
        | 'Economics'
        | 'Engineering'
        | 'Science Fiction';
      /**
       * Format: uri
       * @description Canonical ASCII HTTPS source URL, with no credentials; publication review is separate from transport validation.
       */
      url: string;
      description: string;
      note: string;
      /** @description Canonical subject order; excludes the primary topic. */
      secondary_subjects: (
        | 'Physics'
        | 'Mathematics'
        | 'Computing'
        | 'Biology'
        | 'Psychology'
        | 'Philosophy'
        | 'Sociology'
        | 'Chemistry'
        | 'Art'
        | 'Metaphysics'
        | 'Politics'
        | 'History'
        | 'Literature'
        | 'Economics'
        | 'Engineering'
        | 'Science Fiction'
      )[];
      cover: components['schemas']['CatalogCover'] | null;
    };
    CatalogPage: {
      items: components['schemas']['CatalogEntry'][];
      /** @description Opaque versioned continuation, bound to subject/kind/q; null at end. Not an authorization token or snapshot guarantee. */
      next_cursor: string | null;
    };
    InterestsV2:
      | {
          /** @constant */
          status: 'not_started';
          subjects: (
            | 'Physics'
            | 'Mathematics'
            | 'Computing'
            | 'Biology'
            | 'Psychology'
            | 'Philosophy'
            | 'Sociology'
            | 'Chemistry'
            | 'Art'
            | 'Metaphysics'
            | 'Politics'
            | 'History'
            | 'Literature'
            | 'Economics'
          )[];
        }
      | {
          /** @constant */
          status: 'selected';
          subjects: (
            | 'Physics'
            | 'Mathematics'
            | 'Computing'
            | 'Biology'
            | 'Psychology'
            | 'Philosophy'
            | 'Sociology'
            | 'Chemistry'
            | 'Art'
            | 'Metaphysics'
            | 'Politics'
            | 'History'
            | 'Literature'
            | 'Economics'
          )[];
        }
      | {
          /** @constant */
          status: 'skipped';
          subjects: (
            | 'Physics'
            | 'Mathematics'
            | 'Computing'
            | 'Biology'
            | 'Psychology'
            | 'Philosophy'
            | 'Sociology'
            | 'Chemistry'
            | 'Art'
            | 'Metaphysics'
            | 'Politics'
            | 'History'
            | 'Literature'
            | 'Economics'
          )[];
        };
    InterestUpdateV2:
      | {
          /** @constant */
          status: 'selected';
          subjects: (
            | 'Physics'
            | 'Mathematics'
            | 'Computing'
            | 'Biology'
            | 'Psychology'
            | 'Philosophy'
            | 'Sociology'
            | 'Chemistry'
            | 'Art'
            | 'Metaphysics'
            | 'Politics'
            | 'History'
            | 'Literature'
            | 'Economics'
          )[];
        }
      | {
          /** @constant */
          status: 'skipped';
          subjects: (
            | 'Physics'
            | 'Mathematics'
            | 'Computing'
            | 'Biology'
            | 'Psychology'
            | 'Philosophy'
            | 'Sociology'
            | 'Chemistry'
            | 'Art'
            | 'Metaphysics'
            | 'Politics'
            | 'History'
            | 'Literature'
            | 'Economics'
          )[];
        };
    /** @description Only the verified account owns this save. Null metadata retains an unavailable saved identity without exposing unpublished content. */
    AccountLibraryItem: {
      id: string;
      resource: components['schemas']['CatalogEntry'] | null;
    };
    /** @description Newest saves first, canonical ID breaks timestamp ties. Five-item keyset pages; continuations never confer identity or snapshot guarantees. */
    AccountLibraryPage: {
      items: components['schemas']['AccountLibraryItem'][];
      next_cursor: string | null;
    };
    /** @description Idempotent mutation acknowledgement; refresh paginated reads separately. PUT resolves public aliases to canonical IDs. */
    AccountLibraryChange: {
      id: string;
      saved: boolean;
    };
    FeedRequest: {
      /** @description Account/filter/catalog/preference-bound continuation; freshness only, never authorization. */
      cursor?: string;
      /** @enum {string} */
      subject?:
        | 'Physics'
        | 'Mathematics'
        | 'Computing'
        | 'Biology'
        | 'Psychology'
        | 'Philosophy'
        | 'Sociology'
        | 'Chemistry'
        | 'Art'
        | 'Metaphysics'
        | 'Politics'
        | 'History'
        | 'Literature'
        | 'Economics'
        | 'Engineering'
        | 'Science Fiction';
      /** @enum {string} */
      kind?:
        | 'Chapter'
        | 'Interactive'
        | 'Article'
        | 'Course'
        | 'Video'
        | 'Book'
        | 'Poem';
      q?: string;
      /** @description Explicit resource exclusions for this browsing session; not persisted or inferred. */
      excluded?: string[];
    };
    FeedItem: {
      resource: components['schemas']['CatalogEntry'];
      reason:
        | {
            /** @constant */
            kind: 'interest';
            /** @enum {string} */
            subject:
              | 'Physics'
              | 'Mathematics'
              | 'Computing'
              | 'Biology'
              | 'Psychology'
              | 'Philosophy'
              | 'Sociology'
              | 'Chemistry'
              | 'Art'
              | 'Metaphysics'
              | 'Politics'
              | 'History'
              | 'Literature'
              | 'Economics';
          }
        | {
            /** @constant */
            kind: 'explore';
            subject: null;
          };
    };
    FeedPage: {
      items: components['schemas']['FeedItem'][];
      next_cursor: string | null;
      /** @enum {string} */
      basis: 'interests' | 'cold_start' | 'no_matches';
      /** @description True if the reviewed candidate selection is bounded; Explore all remains the complete catalog. */
      limited: boolean;
    };
    /** @description Private set-aside metadata, sorted by canonical resource ID. Unavailable resources retain an ID with null title/source so an owner can restore them. Both labels are null together. Non-null cursor matches the last of ten rows. */
    FeedDismissalPage: {
      items: {
        id: string;
        title: string | null;
        source: string | null;
      }[];
      next_cursor: string | null;
    };
    /** @description Idempotent, confirmed own-account change. Restoring also works after resource withdrawal. */
    FeedDismissalChange: {
      id: string;
      dismissed: boolean;
    };
    /** EvidenceInput */
    EvidenceInput: {
      /** Resource Id */
      resource_id: string;
      /** Query */
      query: string;
    };
    /** Citation */
    EvidenceCitation: {
      /** Passage Id */
      passage_id: string;
      /** Source Id */
      source_id: string;
      /** Title */
      title: string;
      /** Author */
      author: string;
      /** Url */
      url: string;
      /** License Label */
      license_label: string;
      /** License Url */
      license_url: string | null;
      /** Attribution Notice */
      attribution_notice: string;
      /** Changes Notice */
      changes_notice: string;
      /** Version */
      version: string;
      /** Checksum */
      checksum: string;
      /** Normalization Version */
      normalization_version: string;
      /** Start */
      start: number;
      /** End */
      end: number;
      /** Line Start */
      line_start: number;
      /** Line End */
      line_end: number;
      /** Quote */
      quote: string;
    };
    /** EvidenceResponse */
    EvidenceResponse: {
      /**
       * Protocol Version
       * @default evidence-read-v1
       * @constant
       */
      protocol_version: 'evidence-read-v1';
      /** Resource Id */
      resource_id: string;
      /**
       * Status
       * @enum {string}
       */
      status: 'evidence' | 'no_evidence' | 'quotation_unavailable';
      /** Citations */
      citations: components['schemas']['EvidenceCitation'][];
      /**
       * Retriever Version
       * @default lexical-overlap-v1
       * @enum {string}
       */
      retriever_version: 'lexical-overlap-v1' | 'postgres-fts-simple-v1';
      /**
       * Limitations
       * @default [
       *       "Reference lexical retrieval only; these quotations are not a generated answer or a claim-support assessment."
       *     ]
       */
      limitations: string[];
      /**
       * Request Id
       * Format: uuid
       */
      request_id: string;
    };
    StudyNote: {
      text: string;
      seconds: number | null;
      watched: boolean;
      practiced: boolean;
    };
    StudySnapshot: {
      revision: string | null;
      note: components['schemas']['StudyNote'] | null;
    };
    QueueSnapshot: {
      revision: string | null;
      ids: string[];
    };
    NoteUpdate: {
      expected_revision: string | null;
      note: components['schemas']['StudyNote'] | null;
    };
    QueueUpdate: {
      expected_revision: string | null;
      ids: string[];
    };
  };
  responses: {
    /** @description Unknown route. */
    NotFound: {
      headers: {
        /** @description Server-generated correlation ID. */
        'X-Request-Id'?: string;
        [name: string]: unknown;
      };
      content: {
        'application/json': components['schemas']['ApiError'];
      };
    };
  };
  parameters: never;
  requestBodies: never;
  headers: never;
  pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
  getHealth: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Liveness only; no downstream readiness guarantee. */
      200: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Health'];
        };
      };
      /** @description Origin or permission denied. */
      403: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Unsupported method. */
      405: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Unsupported query parameters. */
      422: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Sanitized internal error. */
      500: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getHealthPreflight: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Allowed preflight. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Origin, method or request headers denied. */
      403: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getMe: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Verified subject only; profile persistence is not implemented. */
      200: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Me'];
        };
      };
      /** @description Missing, expired or rejected verified identity. */
      401: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Origin or permission denied. */
      403: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Unsupported method. */
      405: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Unsupported query parameters. */
      422: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Sanitized internal error. */
      500: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Identity verifier unavailable; retryable. */
      503: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getMePreflight: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Allowed preflight. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Origin, method or request headers denied. */
      403: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  listResources: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Reviewed metadata only; no article body or private user data. */
      200: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ResourceList'];
        };
      };
      /** @description Origin or permission denied. */
      403: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Unsupported method. */
      405: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Unsupported query parameters. */
      422: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Sanitized internal error. */
      500: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Catalog backend unavailable; retryable. No preview fallback in database mode. */
      503: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  listResourcesPreflight: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Allowed preflight. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Origin, method or request headers denied. */
      403: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getResource: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Reviewed metadata only; no article body or private user data. */
      200: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['PreviewResource'];
        };
      };
      /** @description Origin or permission denied. */
      403: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Resource not found. */
      404: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Unsupported method. */
      405: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Unsupported query parameters. */
      422: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Sanitized internal error. */
      500: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Catalog backend unavailable; retryable. No preview fallback in database mode. */
      503: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getResourcePreflight: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Allowed preflight. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Origin, method or request headers denied. */
      403: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getLibrary: {
    parameters: {
      query?: never;
      header?: {
        /** @description Optional expected-account precondition. Compared with the independently verified subject; it never supplies identity. */
        'x-polymatik-account'?: string;
      };
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Current private Library. Saving does not imply learning or mastery. */
      200: {
        headers: {
          'Cache-Control'?: 'no-store';
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ResourceList'];
        };
      };
      /** @description Verified identity required. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Origin or scope denied. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Resource or route not found. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Method not allowed. */
      405: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body deadline exceeded. */
      408: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Signed-in account changed; reload before continuing. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body exceeds byte budget. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Invalid resource ID, query or nonempty request body. */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Identity or private Library unavailable; no fallback. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  saveResource: {
    parameters: {
      query?: never;
      header: {
        /** @description Exact configured public web origin. */
        Origin: string;
        /** @description Optional expected-account precondition. Compared with the independently verified subject; it never supplies identity. */
        'x-polymatik-account'?: string;
      };
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Current private Library. Saving does not imply learning or mastery. */
      200: {
        headers: {
          'Cache-Control'?: 'no-store';
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ResourceList'];
        };
      };
      /** @description Verified identity required. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Origin or scope denied. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Resource or route not found. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Method not allowed. */
      405: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body deadline exceeded. */
      408: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Signed-in account changed; reload before continuing. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body exceeds byte budget. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Invalid resource ID, query or nonempty request body. */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Identity or private Library unavailable; no fallback. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  removeResource: {
    parameters: {
      query?: never;
      header: {
        /** @description Exact configured public web origin. */
        Origin: string;
        /** @description Optional expected-account precondition. Compared with the independently verified subject; it never supplies identity. */
        'x-polymatik-account'?: string;
      };
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Current private Library. Saving does not imply learning or mastery. */
      200: {
        headers: {
          'Cache-Control'?: 'no-store';
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ResourceList'];
        };
      };
      /** @description Verified identity required. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Origin or scope denied. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Resource or route not found. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Method not allowed. */
      405: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body deadline exceeded. */
      408: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Signed-in account changed; reload before continuing. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body exceeds byte budget. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Invalid resource ID, query or nonempty request body. */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Identity or private Library unavailable; no fallback. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getInterests: {
    parameters: {
      query?: never;
      header?: {
        /** @description Optional precondition matched against the independently verified account; never selects identity. */
        'X-Polymatik-Account'?: string;
      };
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Current private subject selection. No learning progress or ranking is inferred. */
      200: {
        headers: {
          'Cache-Control'?: 'no-store';
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Interests'];
        };
      };
      /** @description Verified identity required. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Origin or scope denied. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Resource or route not found. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Method not allowed. */
      405: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body deadline exceeded. */
      408: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Verified account no longer matches the account precondition. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Body exceeds 1024 bytes. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description PUT requires application/json. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Invalid query, body, subject or selection status. */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Identity or persistence unavailable; no fallback. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  updateInterests: {
    parameters: {
      query?: never;
      header?: {
        /** @description Optional precondition matched against the independently verified account; never selects identity. */
        'X-Polymatik-Account'?: string;
      };
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['InterestUpdate'];
      };
    };
    responses: {
      /** @description Current private subject selection. No learning progress or ranking is inferred. */
      200: {
        headers: {
          'Cache-Control'?: 'no-store';
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Interests'];
        };
      };
      /** @description Verified identity required. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Origin or scope denied. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Resource or route not found. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Method not allowed. */
      405: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body deadline exceeded. */
      408: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Verified account no longer matches the account precondition. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Body exceeds 1024 bytes. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description PUT requires application/json. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Invalid query, body, subject or selection status. */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Identity or persistence unavailable; no fallback. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  resetInterests: {
    parameters: {
      query?: never;
      header?: {
        /** @description Optional precondition matched against the independently verified account; never selects identity. */
        'X-Polymatik-Account'?: string;
      };
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Current private subject selection. No learning progress or ranking is inferred. */
      200: {
        headers: {
          'Cache-Control'?: 'no-store';
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['Interests'];
        };
      };
      /** @description Verified identity required. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Origin or scope denied. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Resource or route not found. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Method not allowed. */
      405: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body deadline exceeded. */
      408: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Verified account no longer matches the account precondition. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Body exceeds 1024 bytes. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description PUT requires application/json. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Invalid query, body, subject or selection status. */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Identity or persistence unavailable; no fallback. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getCatalogPage: {
    parameters: {
      query?: {
        /** @description Canonical decimal 1..5. Fetches at most limit+1 rows for continuation. */
        limit?: number;
        /** @description Unmodified next_cursor from the same filters. Unsigned and non-secret; altered positions never change publication checks. */
        cursor?: string;
        /** @description Matches primary OR secondary subject. */
        subject?:
          | 'Physics'
          | 'Mathematics'
          | 'Computing'
          | 'Biology'
          | 'Psychology'
          | 'Philosophy'
          | 'Sociology'
          | 'Chemistry'
          | 'Art'
          | 'Metaphysics'
          | 'Politics'
          | 'History'
          | 'Literature'
          | 'Economics'
          | 'Engineering'
          | 'Science Fiction';
        /** @description Exact resource format. */
        kind?:
          | 'Chapter'
          | 'Interactive'
          | 'Article'
          | 'Course'
          | 'Video'
          | 'Book'
          | 'Poem';
        /** @description Trimmed nonempty literal case-insensitive substring of title/source/publisher/description. Percent and underscore are literal. No full-text ingestion or semantic ranking. */
        q?: string;
      };
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Up to five public resources; unique stable sort_order/id keyset order. No totals or private editorial metadata. Mutations to publication/order between pages may change results; restart to refresh. */
      200: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CatalogPage'];
        };
      };
      /** @description Origin or permission denied. */
      403: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Unsupported method. */
      405: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Malformed ID, unknown/duplicate query key, invalid bounds or cursor/filter mismatch. */
      422: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Sanitized internal error. */
      500: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Catalog storage/schema unavailable or invalid. No bundled fallback. */
      503: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getCatalogPagePreflight: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Allowed preflight. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Origin, method or request headers denied. */
      403: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getCatalogResource: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Published canonical resource. An approved public alias resolves to its canonical ID, without an HTTP redirect. */
      200: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['CatalogEntry'];
        };
      };
      /** @description Origin or permission denied. */
      403: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Resource not found. */
      404: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Unsupported method. */
      405: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Malformed ID, unknown/duplicate query key, invalid bounds or cursor/filter mismatch. */
      422: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Sanitized internal error. */
      500: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Catalog storage/schema unavailable or invalid. No bundled fallback. */
      503: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getCatalogResourcePreflight: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Allowed preflight. */
      204: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Origin, method or request headers denied. */
      403: {
        headers: {
          /** @description Server-generated correlation ID. */
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getLibraryV2: {
    parameters: {
      query?: {
        limit?: number;
        cursor?: string;
      };
      header?: {
        /** @description Optional expected-account precondition. Compared with the independently verified subject; it never supplies identity. */
        'x-polymatik-account'?: string;
      };
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description At most five private saves and an opaque continuation. Unavailable public metadata is null; the saved identity remains removable. */
      200: {
        headers: {
          'Cache-Control'?: 'no-store';
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AccountLibraryPage'];
        };
      };
      /** @description Verified identity required. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Origin or scope denied. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Resource or route not found. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Method not allowed. */
      405: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body deadline exceeded. */
      408: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Signed-in account changed; reload before continuing. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body exceeds byte budget. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Invalid resource ID, query or nonempty request body. */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Identity or private Library unavailable; no fallback. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  saveResourceV2: {
    parameters: {
      query?: never;
      header: {
        /** @description Exact configured public web origin. */
        Origin: string;
        /** @description Optional expected-account precondition. Compared with the independently verified subject; it never supplies identity. */
        'x-polymatik-account'?: string;
      };
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Idempotent acknowledgement with canonical saved identity and saved state; no Library list or learning inference. */
      200: {
        headers: {
          'Cache-Control'?: 'no-store';
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AccountLibraryChange'];
        };
      };
      /** @description Verified identity required. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Origin or scope denied. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Resource or route not found. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Method not allowed. */
      405: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body deadline exceeded. */
      408: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Signed-in account changed; reload before continuing. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body exceeds byte budget. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Invalid resource ID, query or nonempty request body. */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Identity or private Library unavailable; no fallback. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  removeResourceV2: {
    parameters: {
      query?: never;
      header: {
        /** @description Exact configured public web origin. */
        Origin: string;
        /** @description Optional expected-account precondition. Compared with the independently verified subject; it never supplies identity. */
        'x-polymatik-account'?: string;
      };
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Idempotent acknowledgement with canonical saved identity and saved state; no Library list or learning inference. */
      200: {
        headers: {
          'Cache-Control'?: 'no-store';
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['AccountLibraryChange'];
        };
      };
      /** @description Verified identity required. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Origin or scope denied. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Resource or route not found. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Method not allowed. */
      405: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body deadline exceeded. */
      408: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Signed-in account changed; reload before continuing. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body exceeds byte budget. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Invalid resource ID, query or nonempty request body. */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Identity or private Library unavailable; no fallback. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getInterestsV2: {
    parameters: {
      query?: never;
      header?: {
        /** @description Optional precondition matched against the independently verified account; never selects identity. */
        'X-Polymatik-Account'?: string;
      };
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Current private subject selection. No learning progress or ranking is inferred. */
      200: {
        headers: {
          'Cache-Control'?: 'no-store';
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['InterestsV2'];
        };
      };
      /** @description Verified identity required. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Origin or scope denied. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Resource or route not found. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Method not allowed. */
      405: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body deadline exceeded. */
      408: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Verified account no longer matches the account precondition. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Body exceeds 1024 bytes. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description PUT requires application/json. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Invalid query, body, subject or selection status. */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Identity or persistence unavailable; no fallback. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  updateInterestsV2: {
    parameters: {
      query?: never;
      header?: {
        /** @description Optional precondition matched against the independently verified account; never selects identity. */
        'X-Polymatik-Account'?: string;
      };
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['InterestUpdateV2'];
      };
    };
    responses: {
      /** @description Current private subject selection. No learning progress or ranking is inferred. */
      200: {
        headers: {
          'Cache-Control'?: 'no-store';
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['InterestsV2'];
        };
      };
      /** @description Verified identity required. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Origin or scope denied. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Resource or route not found. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Method not allowed. */
      405: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body deadline exceeded. */
      408: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Verified account no longer matches the account precondition. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Body exceeds 1024 bytes. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description PUT requires application/json. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Invalid query, body, subject or selection status. */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Identity or persistence unavailable; no fallback. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  resetInterestsV2: {
    parameters: {
      query?: never;
      header?: {
        /** @description Optional precondition matched against the independently verified account; never selects identity. */
        'X-Polymatik-Account'?: string;
      };
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Current private subject selection. No learning progress or ranking is inferred. */
      200: {
        headers: {
          'Cache-Control'?: 'no-store';
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['InterestsV2'];
        };
      };
      /** @description Verified identity required. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Origin or scope denied. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Resource or route not found. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Method not allowed. */
      405: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body deadline exceeded. */
      408: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Verified account no longer matches the account precondition. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Body exceeds 1024 bytes. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description PUT requires application/json. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Invalid query, body, subject or selection status. */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Identity or persistence unavailable; no fallback. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  readFeedV2: {
    parameters: {
      query?: never;
      header?: {
        /** @description Optional precondition matched against the independently verified account; never selects identity. */
        'X-Polymatik-Account'?: string;
      };
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['FeedRequest'];
      };
    };
    responses: {
      /** @description A private bounded discovery selection with transparent reasons. */
      200: {
        headers: {
          'Cache-Control'?: 'no-store';
          'X-Request-Id'?: string;
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['FeedPage'];
        };
      };
      /** @description Verified identity required. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Origin or scope denied. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Resource or route not found. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Only POST is supported. */
      405: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body deadline exceeded. */
      408: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Feed selection changed; refresh, or authenticated account precondition failed. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Feed JSON exceeds 8192 bytes. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description POST requires application/json. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Invalid query, body, subject or selection status. */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Identity or persistence unavailable; no fallback. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  readFeedDismissalsV2: {
    parameters: {
      query?: {
        cursor?: string;
      };
      header?: {
        /** @description Optional precondition matched against the independently verified account; never selects identity. */
        'X-Polymatik-Account'?: string;
      };
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Private account result; no-store. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['FeedDismissalPage'];
        };
      };
      /** @description Verified identity required. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Origin or scope denied. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Resource is not currently public/reviewed when setting aside; restoration remains available. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Only POST is supported. */
      405: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body deadline exceeded. */
      408: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Authenticated account precondition failed, or dismissal_limit: restore one of the maximum 500 before adding another. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Feed JSON exceeds 8192 bytes. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description POST requires application/json. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Invalid query, body, subject or selection status. */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Identity or persistence unavailable; no fallback. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  dismissFeedResourceV2: {
    parameters: {
      query?: never;
      header?: {
        /** @description Optional precondition matched against the independently verified account; never selects identity. */
        'X-Polymatik-Account'?: string;
      };
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Private account result; no-store. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['FeedDismissalChange'];
        };
      };
      /** @description Verified identity required. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Origin or scope denied. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Resource is not currently public/reviewed when setting aside; restoration remains available. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Only POST is supported. */
      405: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body deadline exceeded. */
      408: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Authenticated account precondition failed, or dismissal_limit: restore one of the maximum 500 before adding another. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Feed JSON exceeds 8192 bytes. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description POST requires application/json. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Invalid query, body, subject or selection status. */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Identity or persistence unavailable; no fallback. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  restoreFeedResourceV2: {
    parameters: {
      query?: never;
      header?: {
        /** @description Optional precondition matched against the independently verified account; never selects identity. */
        'X-Polymatik-Account'?: string;
      };
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Private account result; no-store. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['FeedDismissalChange'];
        };
      };
      /** @description Verified identity required. */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Origin or scope denied. */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Resource is not currently public/reviewed when setting aside; restoration remains available. */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content?: never;
      };
      /** @description Only POST is supported. */
      405: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Request body deadline exceeded. */
      408: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Authenticated account precondition failed, or dismissal_limit: restore one of the maximum 500 before adding another. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Feed JSON exceeds 8192 bytes. */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description POST requires application/json. */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Invalid query, body, subject or selection status. */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Identity or persistence unavailable; no fallback. */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  searchResourceEvidence: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['EvidenceInput'];
      };
    };
    responses: {
      /** @description Validated source quotations or explicit absence */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['EvidenceResponse'];
        };
      };
      /** @description Verified identity required */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Origin or scope denied */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Resource unavailable */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Account changed */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Body too large */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description JSON required */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Invalid request */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Evidence unavailable */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Evidence deadline */
      504: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getStudySnapshot: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Private revisioned study data. Empty note tombstones retain revisions; absent records use null. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['StudySnapshot'];
        };
      };
      /** @description Bounded error */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      405: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      408: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description study_conflict, study_limit or account_changed; preserve local work. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  putStudySnapshot: {
    parameters: {
      query?: never;
      header?: never;
      path: {
        id: string;
      };
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['NoteUpdate'];
      };
    };
    responses: {
      /** @description Private revisioned study data. Empty note tombstones retain revisions; absent records use null. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['StudySnapshot'];
        };
      };
      /** @description Bounded error */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      405: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      408: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description study_conflict, study_limit or account_changed; preserve local work. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  getQueueSnapshot: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody?: never;
    responses: {
      /** @description Private revisioned study data. Empty note tombstones retain revisions; absent records use null. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['QueueSnapshot'];
        };
      };
      /** @description Bounded error */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      405: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      408: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description study_conflict, study_limit or account_changed; preserve local work. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
  putQueueSnapshot: {
    parameters: {
      query?: never;
      header?: never;
      path?: never;
      cookie?: never;
    };
    requestBody: {
      content: {
        'application/json': components['schemas']['QueueUpdate'];
      };
    };
    responses: {
      /** @description Private revisioned study data. Empty note tombstones retain revisions; absent records use null. */
      200: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['QueueSnapshot'];
        };
      };
      /** @description Bounded error */
      401: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      403: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      404: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      405: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      408: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description study_conflict, study_limit or account_changed; preserve local work. */
      409: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      413: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      415: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      422: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
      /** @description Bounded error */
      503: {
        headers: {
          [name: string]: unknown;
        };
        content: {
          'application/json': components['schemas']['ApiError'];
        };
      };
    };
  };
}
