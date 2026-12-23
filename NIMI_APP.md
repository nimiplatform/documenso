# Documenso — Native E-Signature Companion

Connect directly to your real **Documenso Cloud** (`https://app.documenso.com`) or self-hosted **Documenso** server via its official REST API (`/api/v1/*`) to inspect real documents, multi-party recipients, field assignments, and signing statuses, safely download server-signed PKI PDFs, prepare drafts, and consult the on-demand **AI Document Review & Clause Assistant**.

## What you can do today

- **Authenticated Documenso REST API Connection**: Connect with your Documenso server URL and Personal or Team API token (`Authorization: Bearer <token>`), verified against `/api/v1/documents?page=1&perPage=1` and `/api/v1/me` through the Electron main-process proxy.
- **Inspect Real Documents, Recipients & Templates**: Browse real documents (`DRAFT`, `PENDING`, `COMPLETED`, `REJECTED`), inspect per-recipient `signingStatus`, `sendStatus`, and `readStatus`, and inspect reusable templates (`/api/v1/templates`).
- **Download Real Server-Signed PKI PDFs**: Request signed document downloads via `/api/v1/documents/:id/download`. Cross-origin presigned storage downloads (e.g., S3/R2) are fetched safely in the Electron main process with Documenso API tokens stripped before touching external storage hosts.
- **Fail-Closed Safety Guard for Irreversible Actions**: The companion boots in **Read-Only & Draft-Only Mode** (`externalDispatchUnlocked = false`). Irreversible external document dispatching (`POST /api/v1/documents/:id/send`, `POST .../resend`) and permanent deletion (`DELETE /api/v1/documents/:id`) are unconditionally blocked by the main-process proxy with HTTP `403` unless you explicitly unlock dispatch mode and confirm each action in a dedicated confirmation dialog.
- **Advisory AI Document Review & Clause Assistant**: Use Nimi's `legal_assistant` slot on demand to summarize clauses, flag missing recipients or unusual terms, and draft plain-language review notes. AI output is not legal advice and never signs or dispatches documents.

## Companion scope vs. full upstream server

- This app is a **lightweight native API companion**, not a local PDF PKI signing server. Cryptographic X.509 `.p12` / Cloud HSM PDF sealing, multi-party email signing links, and authoritative completion audit trails are performed exclusively by your real Documenso server.
- This companion **never** generates fake local SHA-256 signing certificates or seeded sample NDAs.

## Setup and sign-in

- No Nimi sign-in is required to connect to your Documenso server and inspect or download real documents.
- Connecting to Nimi PC is requested only on demand when invoking the **AI Document Review & Clause Assistant** (`legal_assistant` text slot).

## Data, credentials, and privacy

- **API Token Protection**: Your Documenso API token is encrypted via Electron `safeStorage` inside the Nimi Host profile (`documenso-companion/connection.json`, atomic `0600` writes) and attached solely by the origin-allowlisted main-process proxy. When OS encryption is unavailable, the token stays in session-only memory and is never persisted in plaintext.
- **Revocation & Session Isolation**: Remote documents and recipient records are never stored in browser `localStorage`. On disconnect, Nimi sign-out, access revocation (`snapshot.revoked`), or account switch (`view.viewKey` change), in-flight requests and AI streams abort immediately, external dispatch re-locks, and active credentials and remote data are cleared.

## Limits and help

- Direct in-app interactive PDF field drawing and cryptographic `.p12` signing remain in your Documenso server web UI.
- Adapted under the GNU Affero General Public License v3.0 (AGPL-3.0) from [Documenso](https://github.com/documenso/documenso). Report Nimi companion issues at [nimiplatform/documenso](https://github.com/nimiplatform/documenso/issues).
