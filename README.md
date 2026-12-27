# Quality Inspection: AI-Assisted Defect Classification

A Quality Engineer photographs a unit, a vision model suggests a defect type, and the engineer
**accepts or overrides** the suggestion before it is saved. The AI's original answer and the
human's final call are both stored as separate columns you can query, so every correction is
kept as data instead of being overwritten. An inspection list and a KPI dashboard are built on
top of that.

**Stack:** TypeScript end to end · Node 22 + Express 5 · PostgreSQL + Prisma 7 · React 19 +
Vite + TanStack Query · Zod · Google Gemini (`gemini-3.5-flash-lite`) · Vitest + Supertest +
Testing Library.

**Live demo:** https://qi.websndev.com — pick a user at the top right (any seeded user; auth is
demo-only). It runs the real Gemini model, with photos in S3 and the database on Neon Postgres,
and AI calls are capped at 60 per user per hour. See
[how it is hosted](#how-the-live-demo-is-hosted).

---

## Contents

- [Setup and run](#setup-and-run) · [How the live demo is hosted](#how-the-live-demo-is-hosted)
- [Using the real AI model](#using-the-real-ai-model) · [Model choice and cost](#model-choice-and-cost)
- [Trying it out](#trying-it-out)
- [Tests](#tests)
- [Pre-commit checks](#pre-commit-checks)
- [Architecture](#architecture) · [Data model](#data-model) · [Key decisions](#key-decisions)
- [API](#api) · [KPI definitions](#kpi-definitions) · [Security](#security)
- [Known limitations and shortcuts](#known-limitations-and-shortcuts)

---

## Setup and run

Requirements: **Node 22.12+** and **PostgreSQL** (14+).

```bash
nvm use                                   # reads .nvmrc (Node 22)
npm install                               # also builds packages/shared and generates the Prisma client
createdb quality_inspection && createdb quality_inspection_test
cp apps/api/.env.example apps/api/.env    # then adjust DATABASE_URL / TEST_DATABASE_URL if needed
npm run db:deploy -w @qi/api              # apply migrations
npm run db:seed -w @qi/api                # demo users, batches and demo inspections
npm run dev                               # API on :3000, web on http://localhost:5173
```

Open **http://localhost:5173**. The seed adds demo users, three batches and ten demo
inspections, so the dashboard has data right away. The AI provider defaults to a **mock**, so
no API key is needed to try it (see [Using the real AI model](#using-the-real-ai-model)).

### Configuration (`apps/api/.env`)

| Variable               | Default                 | Purpose                                                   |
| ---------------------- | ----------------------- | --------------------------------------------------------- |
| `DATABASE_URL`         | (required)              | Postgres connection                                       |
| `TEST_DATABASE_URL`    | (tests only)            | Separate DB for integration tests; **wiped on every run** |
| `AI_PROVIDER`          | `mock`                  | `mock` or `gemini`                                        |
| `GEMINI_API_KEY`       | (required for `gemini`) | Your key; **this is where the API key goes**              |
| `GEMINI_MODEL`         | `gemini-3.5-flash-lite` | Pinned model id                                           |
| `AI_TIMEOUT_MS`        | `30000`                 | Overall budget per classification, retries included       |
| `PREDICTIONS_PER_HOUR` | `60`                    | Per-user cap on AI calls                                  |
| `MOCK_AI_DELAY_MS`     | `800`                   | Fake latency so the loading state is visible              |
| `STORAGE_DRIVER`       | `local`                 | `local` (the `UPLOAD_DIR` folder) or `s3`                 |
| `UPLOAD_DIR`           | `./uploads`             | Photo folder for `local`                                  |
| `S3_BUCKET`            | (required for `s3`)     | Private bucket for photos                                 |
| `AWS_REGION`           | (required for `s3`)     | The bucket's region, e.g. `ap-south-1`                    |
| `S3_PREFIX`            | `photos/`               | Objects are stored as `<prefix><uuid>.<ext>`              |
| `HOST`                 | `0.0.0.0`               | Interface to listen on; `127.0.0.1` behind a local proxy  |
| `WEB_DIST_DIR`         | (unset)                 | Built web app to serve from the API (production)          |
| `TRUST_PROXY`          | (unset)                 | Express `trust proxy`, e.g. `loopback` behind Nginx       |

Config is validated with Zod at startup. A missing or invalid value stops the server with a
readable message instead of failing later.

### How the live demo is hosted

```
Browser ──HTTPS──▶ Nginx (TLS via Let's Encrypt) on AWS EC2, ap-south-1 (Mumbai)
                     └─▶ Node 24 + Express on 127.0.0.1:3100 (PM2, unprivileged user)
                           ├─▶ Neon Postgres (pooled connection, TLS)
                           ├─▶ Private S3 bucket for photos (EC2 IAM role, no access keys)
                           └─▶ Google Gemini API
```

- **One process, one origin.** Express serves both `/api` and the built React app, so there
  is no CORS and nothing else to host. The port is bound to loopback; only Nginx is public.
- **Database:** [Neon](https://neon.tech) serverless Postgres. The app uses the pooled URL;
  migrations run over the direct URL.
- **Photos:** a private S3 bucket in the same region (public access blocked, SSE-S3). The
  instance's IAM role allows only `GetObject`/`PutObject` on the photo prefix, so no AWS
  keys exist anywhere. Browsers never get S3 URLs; photos are served through the API.
- **Shared, small server.** The instance also runs other apps, so the build happens on the
  developer machine (never on the server), the Node heap is capped at 256 MB, and PM2
  restarts only this app. The app runs as a non-root user with its own Node binary.
- **Deploys:** `scripts/deploy.sh` (below) uploads a release, switches a symlink and checks
  `/api/health`, rolling back automatically if the check fails.
- **Secrets** (database URL, Gemini key) live only in a `600`-mode `.env` on the server.
  The server address, bucket name and account details are not in this repository.

### Running in production

In production one Node process serves both the API and the built web app, so there is one
port and one origin (no CORS):

```bash
npm ci && npm run build                     # build anywhere; the server only needs the output
cd apps/api && npm run db:deploy            # apply migrations
NODE_ENV=production HOST=127.0.0.1 PORT=3100 \
  WEB_DIST_DIR=../web/dist TRUST_PROXY=loopback node dist/server.js
```

Put a reverse proxy (e.g. Nginx with TLS) in front, and allow request bodies a little over the
5 MB photo limit (`client_max_body_size 6m`). Hashed files under `/assets` are cached for a
year; `index.html` is never cached, so a new deploy shows up on the next page load. Any other
GET outside `/api` returns `index.html` for client-side routes, and unknown `/api` paths still
return JSON errors. The Content Security Policy allows only same-origin resources, plus `blob:`
images for photo previews.

### Deploying to a server

`scripts/deploy.sh` deploys to one Linux server over SSH. The build runs on the deploying
machine, never on the server, so a small server that also runs other apps is never put under
build-time memory pressure. Settings go in `scripts/deploy.env` (git-ignored, see
`scripts/deploy.env.example`).

```bash
scripts/deploy.sh setup      # once: folders, a pinned Node (checksum-verified), shared/.env template
scripts/deploy.sh            # checks + build + upload + install + switch + restart + health check
scripts/deploy.sh rollback   # back to the previous release
scripts/deploy.sh status     # live release, PM2 state, memory, health
```

On the server (`DEPLOY_DIR`, default `/home/ubuntu/app/qi`):

```
releases/<date>-<sha>/   one folder per deploy (the newest 3 are kept)
current -> releases/…    what PM2 runs; switched atomically
shared/.env              secrets and site settings, mode 600, never touched by a deploy
node/                    the app's own Node, separate from any system Node
logs/
```

A deploy installs production dependencies only (`npm ci --omit=dev --ignore-scripts`), switches
`current`, restarts only this PM2 app and polls `/api/health`. If the health check fails, it
switches back to the previous release. The PM2 definition is `deploy/ecosystem.config.cjs`: the
app runs as an unprivileged user, with a 256 MB heap cap and a 300 MB restart limit. Migrations
are run from the deploying machine (`npm run db:deploy -w @qi/api` against the production
database), so the server needs no Prisma CLI.

### Photo storage on S3 (optional)

Photos go through a `StorageService` interface, and the database stores only the key
(`<uuid>.<ext>`), never a path or URL. Local disk is the default. To use S3:

1. Create a **private** bucket in the same region as the server (Block Public Access on, default
   encryption). Same-region traffic between EC2 and S3 is not billed for transfer.
2. Give the server an **IAM role** (EC2 instance profile) with only this policy. No access keys
   go in `.env`: the AWS SDK picks up the role's temporary credentials automatically.
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": ["s3:PutObject", "s3:GetObject"],
         "Resource": "arn:aws:s3:::<bucket>/photos/*"
       }
     ]
   }
   ```
3. Set `STORAGE_DRIVER=s3`, `S3_BUCKET=<bucket>` and `AWS_REGION=<region>`, then restart. The
   startup log shows `"storage":"s3"`.
4. Photos already on disk keep their keys, so they can be copied over as they are:
   `aws s3 sync apps/api/uploads/ s3://<bucket>/photos/`

Uploads use a conditional write (`If-None-Match: *`), so an existing photo is never
overwritten. A missing object returns 404, and any other S3 error (e.g. access denied) fails
the request with a 500 and is logged.

## Using the real AI model

1. Create a free key at https://aistudio.google.com/apikey. No card is needed. Don't enable
   billing if you want it to stay free.
2. In `apps/api/.env`, set `AI_PROVIDER=gemini` and `GEMINI_API_KEY=...`.
3. Restart `npm run dev`. The startup log shows the provider and model.

## Model choice and cost

**Provider: Google Gemini**, because it has a free tier with vision support and structured
(JSON-schema) output, and it is reachable from a plain API key. The provider sits behind an
interface (`VisionModel`), so adding Claude or OpenAI means adding one class.

**Model: `gemini-3.5-flash-lite`, pinned.** I compared the stable models available to a new
free-tier key on the six images in `samples/`:

| Model                                                     | Result                                                                                                             |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `gemini-2.5-flash`                                        | 404: no longer available to new users                                                                              |
| `gemini-3.5-flash`, `3.6-flash`, `3.7-flash`, `3.8-flash` | Frequent `503 high demand` and 30 s timeouts on the free tier; `-latest`-style ids silently served another version |
| **`gemini-3.5-flash-lite`**                               | **6/6 correct, 1 to 4.4 s**, and the prompt-injection image was still classified correctly                         |

The id is pinned instead of using a `*-latest` alias, so the behaviour can't change between
runs. The exact version the API reports is stored on every prediction anyway.

**Cost: $0.** All testing ran on the free tier. One classification is about **1,270 tokens**
(1,064 image + 180 prompt + 24 output). On the free tier, Google may use request data to improve
its products, so don't upload sensitive photos with a free key.

The **confidence** shown is the model's own estimate, returned in its JSON. It is not a
calibrated probability, and the UI says so in a tooltip.

## Trying it out

**Demo users.** There is no login (see [Security](#security)). Pick who you're acting as in the
top-right switcher.

| User        | Role                  | Can log inspections              |
| ----------- | --------------------- | -------------------------------- |
| Priya Singh | Quality Engineer      | Yes                              |
| Vikram Rao  | Quality Engineer      | Yes, but only on his own uploads |
| Rahul Mehta | Production Supervisor | No: API returns 403              |

**Sample photos.** The images in [`samples/`](samples/README.md) are synthetic, since no real
defect photos were provided. The mock AI answers from the **filename** (`dent.jpg` → Dent).
`ai-error.jpg` and `ai-invalid.jpg` simulate a provider failure and an unusable answer, which
shows the manual-classification path.

**Things to try:**

1. As Priya, upload `samples/dent.jpg`. "Dent" is preselected. Pick _Paint Issue_, add a comment
   and save. The list shows ✎ Overridden, and the dashboard counts it.
2. Upload `samples/ai-error.jpg`. There's no suggestion, so pick a type manually. It's shown as
   _Manual_ and excluded from the AI acceptance rate.
3. Switch to Rahul. The Inspect tab disappears, and the API also refuses the request:

   ```bash
   curl -i -X POST localhost:3000/api/inspections \
     -H 'X-User-Id: 7a1d9e4b-2c3f-4b8a-a6d5-0e9f8a7b6c02' -H 'Content-Type: application/json' \
     -d '{"predictionId":"00000000-0000-4000-8000-000000000000","batchId":"00000000-0000-4000-8000-000000000000","finalDefectType":"DENT"}'
   # HTTP/1.1 403 Forbidden  {"error":{"code":"FORBIDDEN",...}}
   ```

4. The dashboard's seeded data has the same shape as the brief's worked example: 10 inspected,
   40% defect rate, 80% AI acceptance, and Scratch 1 / Dent 2 / Paint 1 / Missing 0.

## Tests

```bash
npm test                  # everything: unit + API integration + web (needs TEST_DATABASE_URL)
npm run test:unit         # unit + web only, no database (this is what the pre-commit hook runs)
npm run test:integration  # API against a real Postgres
```

210+ tests. The main areas are:

- **Defect-type validation**: `apps/api/src/ai/parse-output.test.ts`. Valid answers, our label
  variants, and rejected cases: unknown categories, synonyms like "none", prose, prose-wrapped
  JSON, truncated JSON, and confidence out of range or not a number.
- **AI failure handling**: `defect-classifier.test.ts` and `gemini-model.test.ts`. Timeout,
  auth, quota, 503 retry (and no retry for errors that can't be fixed by retrying), and the
  technical detail never reaching the user message. The Gemini adapter is tested against a fake
  SDK, so the tests make no network calls.
- **Accept/override logic**: `override.test.ts`, plus the API tests. The server derives the
  flag, a client-sent `wasOverridden` is rejected, manual saves after an AI failure work, a
  double submit returns 409 (including a concurrent double-click race), and saving another
  engineer's prediction returns 404.
- **KPIs**: `kpis.test.ts`, plus `dashboard.int.test.ts`. The brief's worked example is checked
  both as a unit test and through the real HTTP flow, along with zero denominators, AI-failed
  rows, and batch scoping.
- **Authorization**: the Supervisor gets 403 on both write endpoints, and no AI call is made.
- **UI**: the suggestion is preselected, the override indicator shows, the manual flow appears
  on failure, server errors are displayed, the Supervisor sees no form, and the dashboard shows
  "—" instead of 0%.

Integration tests use a real Postgres, the mock AI and in-memory photo storage.

## Pre-commit checks

The checks are wired with **Husky**. `npm install` runs the `prepare` script, which sets
`git config core.hooksPath .husky/_`. Every `git commit` then runs
[`.husky/pre-commit`](.husky/pre-commit), and any failing step blocks the commit:

1. `lint-staged`: ESLint (`--max-warnings=0`, with autofix) and Prettier on the staged files
2. `npm run typecheck`: `tsc --noEmit` in every workspace
3. `npm run test:unit`: the unit and web test suites
4. `npm run audit`: `npm audit --audit-level=high` (dependency/security scan)

**To verify it's active:**

```bash
git config core.hooksPath           # → .husky/_
echo "const x: number = 'nope';" > apps/api/src/oops.ts
git add apps/api/src/oops.ts && git commit -m "should fail"   # blocked by lint/typecheck
git restore --staged apps/api/src/oops.ts && rm apps/api/src/oops.ts
```

Two transitive dev dependencies of Prisma 7 (`effect`, `mysql2`) had high-severity advisories.
They are pinned to patched versions with npm `overrides` in the root `package.json`, so the
audit gate passes without downgrading Prisma.

## Architecture

```
apps/web (React)  ──HTTP /api──►  apps/api (Express)  ──►  PostgreSQL
                                     │
                                     ├─ http/       auth (X-User-Id → DB user), requireRole, upload, errors
                                     ├─ modules/    batches · predictions · inspections · dashboard
                                     │              (routes → service → Prisma)
                                     ├─ ai/         VisionModel (Mock | Gemini) → DefectClassifier → parseModelOutput
                                     └─ storage/    StorageService (local disk or S3; memory in tests)
packages/shared: Zod enums/schemas + DTO types used by both sides
```

It's a **modular monolith**: one API process and one database, split into feature modules.
Every dependency (Prisma, classifier, storage) is injected through `createApp()`, so the tests
can swap in fakes.

**Inspection flow (two requests):**

```
POST /api/predictions   photo → magic-byte check → store → AI (timeout, 1 retry on 503)
                        → parse/validate → ai_predictions row (ALWAYS, even on failure) → 201
UI shows the suggestion; engineer accepts / overrides / classifies manually
POST /api/inspections   load own prediction → copy AI suggestion → derive wasOverridden
                        → inspections row (UNIQUE per prediction) → 201
```

## Data model

The schema is in [`apps/api/prisma/schema.prisma`](apps/api/prisma/schema.prisma). The SQL,
including the hand-written CHECK constraints, is in
[`apps/api/prisma/migrations/20261226154359_init/migration.sql`](apps/api/prisma/migrations/20261226154359_init/migration.sql).

```mermaid
erDiagram
    users ||--o{ ai_predictions : "creates (created_by)"
    users ||--o{ inspections : "inspects (inspector_id)"
    batches ||--o{ inspections : "contains (batch_id)"
    ai_predictions ||--o| inspections : "decided by (ai_prediction_id UNIQUE)"

    users {
        uuid id PK
        string name
        Role role
    }
    batches {
        uuid id PK
        string code UK
        string product_name
        string production_line
        timestamptz created_at
    }
    ai_predictions {
        uuid id PK
        string image_ref "StorageService key"
        string provider
        string model
        PredictionStatus status
        DefectType parsed_defect_type "NULL unless success"
        float confidence "0..1"
        jsonb raw_response "never returned by the API"
        string error_message
        int latency_ms
        uuid created_by FK
        timestamptz created_at
    }
    inspections {
        uuid id PK
        uuid batch_id FK
        uuid ai_prediction_id FK,UK
        DefectType ai_suggested_defect_type "NULL when the AI failed"
        DefectType final_defect_type
        boolean was_overridden "NULL when no AI suggestion"
        varchar comments "max 1000"
        uuid inspector_id FK
        timestamptz inspected_at
    }
```

- **users → ai_predictions** (1:N): every AI call records who made it, failed calls included.
- **users → inspections** (1:N): the engineer who made the final decision.
- **batches → inspections** (1:N): each inspection belongs to one batch.
- **ai_predictions → inspections** (1:0..1): a prediction gets at most one final decision,
  enforced by `UNIQUE(ai_prediction_id)`. A prediction with no inspection is an upload the
  engineer never confirmed.

**Enums**

| Enum               | Values                                                             |
| ------------------ | ------------------------------------------------------------------ |
| `Role`             | `QUALITY_ENGINEER`, `SUPERVISOR`                                   |
| `DefectType`       | `SCRATCH`, `DENT`, `PAINT_ISSUE`, `MISSING_COMPONENT`, `NO_DEFECT` |
| `PredictionStatus` | `success`, `invalid_output`, `error`                               |

**Indexes** (besides the PKs and the unique keys `batches.code` and
`inspections.ai_prediction_id`): `inspections(batch_id)`, `inspections(final_defect_type)` and
`inspections(inspected_at DESC)` serve the list filters and the newest-first ordering, and
`ai_predictions(created_by, created_at DESC)` serves the per-user rate limit.

In short:

```
users(id, name, role)                              batches(id, code UNIQUE, product_name, production_line)
ai_predictions(id, image_ref, provider, model, status, parsed_defect_type, confidence,
               raw_response jsonb, error_message, latency_ms, created_by → users, created_at)
inspections(id, batch_id → batches, ai_prediction_id → ai_predictions UNIQUE,
            ai_suggested_defect_type, final_defect_type, was_overridden, comments ≤1000,
            inspector_id → users, inspected_at)
```

The CHECK constraints are in the hand-written part of the init migration:

- `confidence` must be between 0 and 1.
- `status = 'success'` exactly when `parsed_defect_type IS NOT NULL`.
- `was_overridden` is NULL exactly when there's no AI suggestion, and otherwise equals
  `final <> suggested`. So the flag can never contradict the data it summarises.

## Key decisions

- **The AI call and the inspection are separate records.** An `ai_predictions` row is written for
  _every_ AI attempt, including failures and invalid output. That makes AI reliability
  measurable, and it means a manual save after a failure needs no special case.
- **The override is derived on the server and enforced in the database.** The client sends only
  its final choice. `wasOverridden` is computed from the stored prediction, a client-sent value
  is rejected with 400, and a CHECK constraint backs it up. This stops anyone from inflating the
  AI acceptance rate.
- **The AI suggestion is copied onto the inspection.** A CHECK constraint can't reference
  another table, and with the copy, the list and dashboard queries need no join.
- **Model output is untrusted input.** The model gets a JSON schema with an enum of the five
  categories, and its answer is re-validated with Zod. Formatting variants of our own labels are
  accepted ("Paint Issue"); synonyms and anything else become `invalid_output`, and we never
  guess.
- **Failures are data, not exceptions.** `DefectClassifier.classify()` never throws. It returns
  `success`, `invalid_output` or `error`, with a message the user can read. The technical reason
  goes to the database and the logs, never to the client.
- **Retries are deliberately narrow.** There is one retry, only on "unavailable" (HTTP 503),
  within the same overall timeout. Auth, quota and bad-request errors fail fast. I added this
  because the free tier actually returned 503s during testing.
- **One prediction can be inspected once, and only by its uploader.** The UNIQUE constraint
  handles double submits and races (409). Someone else's prediction returns 404, so its
  existence isn't revealed.
- **Dashboard:** one SQL query using `COUNT(*) FILTER (...)`, so all the numbers come from the
  same snapshot. The result is validated with Zod, and the arithmetic lives in a pure, unit-tested
  `computeKpis()`.

## API

All JSON is camelCase. Every route except `/health` and `/users` requires an `X-User-Id` header.
Errors look like `{ "error": { "code", "message", "details"? } }`.

| Method | Path                         | Who        | Notes                                                                                                      |
| ------ | ---------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------- |
| GET    | `/api/health`                | anyone     | DB check                                                                                                   |
| GET    | `/api/users`                 | anyone     | user switcher                                                                                              |
| GET    | `/api/batches`               | both roles |                                                                                                            |
| POST   | `/api/predictions`           | QE         | multipart `image` (jpg/png/webp ≤ 5 MB). **201 even if the AI failed** (`status: error \| invalid_output`) |
| GET    | `/api/predictions/:id/image` | both roles | photo bytes                                                                                                |
| POST   | `/api/inspections`           | QE         | `{ predictionId, batchId, finalDefectType, comments? }`                                                    |
| GET    | `/api/inspections`           | both roles | `?defectType=&result=accepted\|overridden\|manual&batchId=&page=&pageSize=` (max 100), newest first        |
| GET    | `/api/dashboard`             | both roles | `?batchId=` (omit for all batches); KPIs + breakdown + AI-vs-final matrix                                  |

Status codes: 400 `VALIDATION_ERROR` / `INVALID_FILE`, 401 `UNAUTHENTICATED`, 403 `FORBIDDEN`,
404 `NOT_FOUND`, 409 `ALREADY_INSPECTED`, 429 `RATE_LIMITED`, 500 `INTERNAL_ERROR` (no internals
leaked).

## KPI definitions

| KPI                | Definition                                                                            |
| ------------------ | ------------------------------------------------------------------------------------- |
| Total inspected    | count of inspections                                                                  |
| Passed / Rejected  | final type `NO_DEFECT` / anything else                                                |
| Defect rate        | Rejected ÷ **Total inspected**                                                        |
| AI acceptance rate | inspections with `was_overridden = false` ÷ inspections **that had an AI suggestion** |
| Defect breakdown   | rejected count per defect type, including types with zero                             |

**AI suggestion vs final call (bonus).** The dashboard also shows a matrix of the AI's
suggestion against the engineer's final type, with an "agreed" rate for each suggestion
and the most common correction. This makes the override data useful: it shows _where_ the
model is wrong, for example "when it says Dent, engineers often change it to Paint Issue". It
comes from the same data as the KPIs, read in the same repeatable-read transaction, so the two
always agree. The inspection list can also be filtered by AI result (accepted / overridden /
manual) to review the corrections themselves.

**Assumption:** if the AI failed, the engineer had nothing to accept or override. Those
inspections still count for the defect rate, but they are left out of the acceptance rate's
denominator, and the dashboard says how many were excluded. When the AI never fails (as in the
brief's worked example), this is exactly "% of inspections with `was_overridden` false". A zero
denominator shows "—", never 0% or NaN.

## Security

- **Authorization is enforced on the server.** `requireRole('QUALITY_ENGINEER')` guards both
  write endpoints, and the role is always loaded from the database, never taken from the client.
  Hiding the UI is only for convenience.
- **Uploads:** the real type is detected from magic bytes (the extension and Content-Type are
  ignored). There is a 5 MB limit, and storage keys are generated by the server, so path
  traversal isn't possible.
- **AI:** output is constrained to the taxonomy. The prompt tells the model to ignore text
  inside the image, and the sample prompt-injection image was still classified correctly. That
  can't be guaranteed, which is why a human confirms every result.
- **Abuse limits:** 60 AI calls per user per hour (`PREDICTIONS_PER_HOUR`), a 100 KB JSON
  body limit, and `helmet` security headers. The AI limit is backed by Postgres: before calling
  the AI, `POST /api/predictions` counts the user's `ai_predictions` rows from the last hour.
  Every AI attempt already writes one row (failures included), so no extra table is needed, and
  the limit holds across restarts and multiple instances. The check runs before the upload is
  parsed, so a limited request (429 `RATE_LIMITED`) never stores a photo or calls the AI. Request logs use an allowlist (method, URL, status), so headers such as cookies, the auth header and API keys never reach the logs.

## Known limitations and shortcuts

- **Auth is demo-only**, as the brief allows. Anyone can send any seeded user's id. In
  production, `authenticate` would verify a JWT or SSO session, and the rest stays the same.
- **Photos default to local disk**, which is fine for one server. With `STORAGE_DRIVER=s3` they
  go to a private bucket instead, which multiple instances can share. Photos are always served
  through the API (which checks the user), not through presigned URLs, so every image passes
  through the server.
- **Abandoned predictions are kept.** If an engineer uploads a photo and never saves, the
  prediction and photo stay. That's useful for measuring AI behaviour, but there's no cleanup
  job.
- The **rate limit can be slightly exceeded under concurrency.** The count and the insert are
  not atomic, so a few requests from the same user arriving at the same moment can all see a
  count just under the limit and all pass. That's acceptable for protecting an AI quota; a
  strict limit would need a per-user advisory lock or a counter row. It is a sliding one-hour
  window, and there is no `Retry-After` header.
- **Batches are seeded.** There is no batch management UI, which is out of scope per the brief.
- Inspections can't be **edited or deleted**, and there is one defect per photo.
- **Confidence** is self-reported by the model and not calibrated.
- No E2E browser tests. A GitHub Actions workflow (`.github/workflows/ci.yml`: lint, format,
  typecheck, all tests against a Postgres service, audit, build) is included.

## Repository layout

```
apps/api      Express API, Prisma schema + migrations, seed, tests (src/**/*.test.ts, test/*.int.test.ts)
apps/web      React app (pages, components, tests)
packages/shared  Zod enums, request schemas, DTO types
samples/      synthetic test photos
```
