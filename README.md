# Polymatik AI

A discovery-first, cross-platform learning application for curious, interdisciplinary learners. Explore source-attributed readings, lectures, interactives, and books across 16 subjects; organize them into private shelves; take structured study notes; and test understanding through guided explanations and transparent learning memory.

[Live Preview](https://polymatik-web-preview.remyoreo11.workers.dev) · [Product Requirements](docs/01_PRODUCT_PRD.md) · [Architecture](docs/04_ARCHITECTURE.md) · [Documentation Index](docs/00_SOURCE_OF_TRUTH.md)

## Features

- **Curated Discovery & Search:** Browse a reviewed, source-attributed catalog across 16 subjects (including Mathematics, Physics, Computing, Engineering, Chemistry, Biology, Psychology, Sociology, Economics, Politics, History, Philosophy, Metaphysics, Literature, Science Fiction, and Art) and 7 formats (`Chapter`, `Interactive`, `Article`, `Course`, `Video`, `Book`, `Poem`), with integrated search, subject/format filters, and interest-aware `For you` ranking.
- **Private Library & Bookshelves:** Save resources to a private account Library, organize saved items across multiple custom named shelves (`My shelves`), manage an ordered **Continue learning** Watch later queue, and resume video lessons directly to your study notes.
- **Active Learning & Inquiry Studio:** Guided learning paths with interactive micro-labs, rubric-grounded explanation and transfer checks, learner correction/disagreement controls, and cross-device Account Learn sync.
- **Transparent Learning Memory & Recommendations:** Inspect, confirm, correct, pause, or delete explicit and inferred learning memory, with explainable **Suggested next** recommendations (`Why this?` provenance and steering controls) that strictly exclude paused or disabled memory.
- **Grounded Resource Research:** Authenticated source-evidence lookup returning attributed quotations with source, version, and license details.
- **Cross-Platform Parity & Privacy Controls:** Web (Cloudflare Workers) and native iOS/Android (Expo React Native) sharing typed OpenAPI contracts and **Living Atlas** light/dark design tokens, Google sign-in via Neon Auth, self-service JSON data export, and atomic account deletion.

## Architecture

```text
Web (Next.js / vinext) ──┐
                         ├──► Product API Worker ──► Hyperdrive ──► Neon PostgreSQL (RLS)
Mobile (Expo / RN) ──────┘           │
                                     ├──► Neon Auth (Session / PKCE Bearer verification)
                                     └──► Python Agent Service (FastAPI + LangGraph)
```

| Layer | Technology |
| --- | --- |
| **Web** | React, Next.js App Router via `vinext`, Vite, Cloudflare Workers |
| **Mobile** | Expo SDK 58, React Native, Expo Router (iOS & Android) |
| **Product API** | TypeScript Cloudflare Worker, OpenAPI 3 schema, typed API client |
| **Database & Auth** | Neon PostgreSQL with forced Row-Level Security, Cloudflare Hyperdrive, Neon Auth (Better Auth + Google) |
| **Agent Service** | Python 3.12, FastAPI, LangGraph, Pydantic, optional LangSmith tracing |
| **Shared Packages** | `@polymatik/domain-types`, `@polymatik/api-client`, `@polymatik/ui-tokens` |

## Repository Layout

```text
apps/
  web/                    Web application and same-origin BFF routes
  api/                    Cloudflare Product API Worker
  mobile/                 Expo React Native application
packages/
  domain-types/           OpenAPI schema, generated TypeScript contracts, and validators
  api-client/             Typed, bounded HTTP client shared by Web and Mobile
  ui-tokens/              Living Atlas light/dark design tokens
services/
  agent/                  Python FastAPI + LangGraph agent and offline catalog discovery pipeline
catalog/                  Reviewed catalog packages and staging manifests
db/                       Additive PostgreSQL migrations and verification SQL
scripts/                  Local development, catalog curation, and guarded rollout scripts
tests/                    Contract, runtime, browser CDP, and offline evaluation suites
docs/                     PRDs, ADRs, architecture docs, and verification records
```

## Getting Started

### Prerequisites

- **Node.js** `24.x` (pinned via `.node-version`) and **pnpm** `10.x`
- **Python** `3.12+` and **uv** (for the agent service and catalog discovery pipeline)
- **Expo Go** (optional, for physical iOS/Android testing)

### Local Setup

```bash
git clone https://github.com/Oreolion/Polymatik-AI.git
cd Polymatik-AI
pnpm install --frozen-lockfile --ignore-scripts
cp -n apps/web/.dev.vars.example apps/web/.dev.vars
```

Start the API and Web development servers in separate terminals:

```bash
# Terminal 1 — Product API (http://127.0.0.1:8789)
pnpm dev:api

# Terminal 2 — Web App (http://127.0.0.1:5173)
pnpm dev:web
```

To run the Expo mobile app or optional Python agent service:

```bash
# Mobile (Expo Go)
pnpm dev:mobile

# Python Agent Service
uv sync --locked --all-packages
uv run --locked python -m polymatik_agent
```

> **Note:** A fresh checkout runs locally against deterministic preview fixtures with zero external credentials. Full catalog persistence, Google authentication, and synced account features require configuring a Neon development branch and Neon Auth in your local `.dev.vars` (never committed to Git).

## Common Commands

| Command | Description |
| --- | --- |
| `pnpm dev:web` / `pnpm dev:api` / `pnpm dev:mobile` | Start Web, API, or Expo development servers |
| `pnpm check` | Run ESLint, Prettier, workspace typechecks, and root contract/evaluation tests |
| `pnpm check:api` | Verify OpenAPI schema and generated TypeScript types are in sync |
| `pnpm build:web` | Build the Web Worker and client bundle |
| `pnpm test:api:runtime` / `pnpm test:web` | Run Worker runtime contract tests in local `workerd` |
| `pnpm test:mobile` | Run Expo Jest component and integration suites |
| `pnpm build:preview:check` | Package and locally smoke-test the Cloudflare preview artifact |

For Python checks:

```bash
uv run --locked ruff check .
uv run --locked ruff format --check .
uv run --locked pytest
```

## Privacy & Security

- **Private by default:** Account bookmarks, shelves, study notes, learning reflections, and memory items are protected by server-verified identity and forced PostgreSQL Row-Level Security (`FORCE ROW LEVEL SECURITY`).
- **Clear storage boundaries:** Browser-local saves remain separate from synced account data; copying requires explicit user action, and signing out or switching accounts immediately clears private state.
- **Self-service data rights:** Signed-in users can export a full JSON archive of their account data or permanently purge their account from **Profile → Data & Privacy**.
- **Secrets hygiene:** `.env*`, `.dev.vars*`, and local credentials are gitignored and never bundled into client assets or `EXPO_PUBLIC_*` variables.

## Contributing & Documentation

- Contributor & agent rules: [AGENTS.md](AGENTS.md)
- Product & technical docs: [docs/00_SOURCE_OF_TRUTH.md](docs/00_SOURCE_OF_TRUTH.md)
- Implementation backlog & evidence ledger: [docs/20_IMPLEMENTATION_BACKLOG.md](docs/20_IMPLEMENTATION_BACKLOG.md) · [docs/24_IMPLEMENTATION_LOG.md](docs/24_IMPLEMENTATION_LOG.md)
- Issues & proposals: [GitHub Issues](https://github.com/Oreolion/Polymatik-AI/issues)

No project-wide open-source license is currently declared. All linked educational resources and openly licensed media retain their respective authors' and publishers' rights.
