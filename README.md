# Relay · Request desk

Relay is a two-role request workflow built with Next.js, TypeScript and PostgreSQL. A creator prepares a draft, submits it and follows the review. A reviewer can approve or reject a submitted request. Each successful transition adds an event to the request history.

[Open the live request desk](https://prewise-relay.vercel.app) · [Watch the narrated walkthrough (MP4)](https://github.com/9059Rohith/prewise-relay/releases/download/v1.0.0/relay-walkthrough.mp4)

![Creator workspace with a request queue and decision history](docs/request-desk.webp)

## Try the workflow

1. Open **New request → From a note** and enter a concrete request such as “Grant read-only dashboard access to the support team for the December release review.”
2. Choose **Prepare draft**, review the title and description, then choose **Create draft**. Expand **Compare with source note** to check the suggestion. **Use note directly** creates an editable preview immediately, including when the model download fails.
3. Select **Submit for review**. Switch the role selector to **Reviewer view** and approve the request.
4. Reload the page. The approval and the three activity events persist. A fresh browser profile opens a separate workspace with its own examples.

## Run locally

Use Node.js 22 or 24 and npm. The default setup runs embedded PostgreSQL on your machine.

```sh
git clone https://github.com/9059Rohith/prewise-relay.git
cd prewise-relay
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). The first request initializes five sample requests and a private demo session. Local data lives in `.relay/postgres`. Set a persistent `SESSION_SECRET` in `.env.local` to reopen the same workspace across server restarts. For example, generate one with `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"`.

## Workflow and assumptions

| Actor | Starting state | Action | Result |
| --- | --- | --- | --- |
| Owning creator | Draft | Submit | Submitted |
| Owning creator | Draft, Submitted, Rejected | Cancel | Cancelled |
| Reviewer | Submitted | Approve | Approved |
| Reviewer | Submitted | Reject | Rejected |

“In review” is the dashboard label for `Submitted`. Approved and Cancelled are terminal. A creator may close a rejected request because the brief permits cancellation before approval. A reviewer can explain a rejection and a creator can explain a cancellation. Each optional reason stays with its original event and is visible after reload. Reviewers can see requests that have reached submission at least once. Each visitor can switch between the two demo identities in their own workspace. A real organization would replace this selector with authenticated, provisioned roles.

## Design

- **UI** — The queue, filters, counters, detail pane and activity history share the same server-returned request data. Native dialogs support keyboard input and Escape. A destructive decision requires confirmation.
- **API boundary** — Route handlers establish a signed, expiring, HTTP-only session. Strict Zod schemas validate JSON and reject unknown properties. Client input cannot set an owner, status or activity event.
- **Business rules** — `lib/workflow.ts` is the transition matrix. The API enforces role, creator ownership and starting state. The UI uses the same rules to decide which actions to display.
- **PostgreSQL** — Each update locks the row, checks the expected version and writes the state and history in one transaction. A retry with an old version or an invalid starting state returns a conflict.
- **Demo storage** — Local execution uses PGlite, a WebAssembly build of PostgreSQL. The hosted demo runs the same SQL in PGlite and commits a per-workspace snapshot to private Vercel Blob with an ETag precondition. Conflicts reload the snapshot and retry. Workspaces are capped at 100 requests. This makes the small demo durable across serverless instances. For larger workloads, set `DATABASE_URL` to use the network PostgreSQL adapter directly and avoid rewriting snapshots.
- **Structured extraction** — The default browser worker runs pinned, quantized FLAN-T5-small. It proposes a title and preserves the note as the description. A generated title must match a span of the source. Otherwise the preview explicitly uses a source excerpt. This prevents invented names and dates from entering a draft silently. The first preview downloads the model from Hugging Face and the runtime from jsDelivr. The note stays on-device until the user saves. The preview and create endpoint both validate the draft schema.
- **Optional server inference** — Configure Ollama or Vercel AI Gateway for structured server inference. Both browser and server paths preserve the original description and check the proposed title against the note. A partial summary of a sentence with explicit negation or a condition falls back to a source excerpt. Users review the result before saving. The endpoint validates the model output, limits server inference to ten attempts per workspace and returns a recoverable error on provider failure.

## Configuration

Copy the settings you need from [.env.example](.env.example) to `.env.local`. No values are required for the default local experience.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Optional PostgreSQL connection string. Takes precedence over embedded storage. |
| `SESSION_SECRET` | Stable signing secret. Required on Vercel. |
| `RELAY_DATA_DIR` | Optional embedded database directory. Tests use `memory://`. |
| `BLOB_READ_WRITE_TOKEN` | Private Blob store token for the hosted embedded adapter. Vercel sets it when the store is linked. |
| `OLLAMA_MODEL`, `OLLAMA_URL` | Select a locally installed chat model and endpoint. Default endpoint is `http://127.0.0.1:11434`. |
| `AI_GATEWAY_API_KEY`, `AI_MODEL` | Optional enabled Gateway credentials and model ID. A configured Gateway takes priority over Ollama. |

## API

| Method | Path | Input / behavior |
| --- | --- | --- |
| POST | `/api/session` | `{}` opens a workspace. Pass `{"role":"Reviewer"}` or `{"role":"Creator"}` to switch. |
| GET | `/api/requests` | Returns the caller's visible requests, newest update first. |
| POST | `/api/requests` | `{"title":"…","description":"…"}` creates a draft and returns 201. |
| PATCH | `/api/requests/{id}` | `{"action":"submit","version":1}` applies a permitted transition. Reject and cancel also accept an optional `reason` (up to 500 characters). |
| POST | `/api/extract` | Optional server inference with `{"note":"…"}`. The default UI uses the browser worker. |

Success responses use `{"data":…}`. Errors use `{"error":{"code":"…","message":"…"}}`. A validation error also includes `fields`. Failure cases include malformed JSON (400), missing session (401), forbidden role or ownership (403), unknown request (404), stale version or invalid transition (409), and invalid fields (422).

## Verify

Run the full local verification with `npm run verify` after installing Chromium, or run the checks individually below.

```sh
npm test
npm run build
npm run typecheck
npx playwright install chromium
npm run test:browser
# With the app running in another terminal
node scripts/smoke.mjs http://localhost:3000
```

The browser suite starts the production build against an isolated, in-memory PostgreSQL workspace. It exercises the same review on desktop and mobile, including an intentionally unavailable model, recovery from the source note, a reviewer’s written rejection, and history after reload.

The unit and database suite covers all 40 role × state × action combinations, owner checks, input limits, model grounding, workspace isolation and concurrent reviewer decisions against PostgreSQL. The HTTP smoke check opens a fresh workspace and verifies validation, forbidden actions, version conflicts, approval and history after rereading the request. It also races an approval against a rejection over HTTP and verifies that exactly one decision survives.

## Walkthrough discussion

Trace one submission from the client action through the route, transition matrix and SQL transaction. Then compare a reviewer who approves first with a second reviewer holding an older version. For an organizational deployment, the first changes would be identity-provider integration, trusted role assignment and a managed PostgreSQL connection.

Development and verification used AI coding assistance.
