> **Independent Nimi adaptation** of [documenso/documenso](https://github.com/documenso/documenso)
>
> Nimi maintains this unofficial fork. No upstream endorsement is implied. [Report issues with this version to Nimi](https://github.com/nimiplatform/nimi/issues).
>
> Upstream maintainers are welcome to take over the integration. We honor requests to remove it even when the license allows continued use. [Adaptation policy](https://github.com/nimiplatform/nimi/blob/main/OPEN_SOURCE_ADAPTATIONS.md) · [ecosystem@nimi.ai](mailto:ecosystem@nimi.ai)

# Documenso (Nimi Edition)

Local-first open-source document signing studio adapted from [documenso/documenso](https://github.com/documenso/documenso) (upstream baseline commit `9ffe6f6`, AGPL-3.0) for Nimi (`managed-web` + `web`).

## Upstream Attribution & License

- **Upstream**: [Documenso](https://github.com/documenso/documenso) (`9ffe6f6`)
- **License**: GNU Affero General Public License v3.0 — see [`LICENSE`](./LICENSE).

## Architecture

- **Frontend**: Vite + React + TypeScript + Tailwind CSS v4 (strictly client-side local-first; heavy Remix/Prisma/Postgres/S3/Docker monorepo services removed).
- **Local persistence**: `localStorage` (`documenso.nimi.workspace.v1`) with full JSON export/import backup & restore.
- **Cryptographic sealing**: Web Crypto API `SHA-256` canonical digest over clauses, recipients, signed field values, and chronological audit trail, rendered in a printable Documenso Certificate of Completion (`@media print`).
- **Nimi v2 integration**:
  - `app_id`: `io.github.nimiplatform.documenso`, `public_slug`: `documenso`, `access_mode`: `guest-preview`, `carriers`: `[managed-web, web]`, dev port `4471`.
  - `<nimi-shell app-id="io.github.nimiplatform.documenso"></nimi-shell>` mounted as an empty sibling of `#root`.
  - On-demand AI slot `legal_assistant` (`text.generate`, `required: true`) with `<nimi-model-pill slot-id="legal_assistant">` mounted strictly inside the on-demand AI drawer.
  - Passive cross-app integration provider `io.github.nimiplatform.documenso.documents.v1` (`documents.list`, `documents.get_status`).

## Commands

```bash
pnpm install
pnpm run dev:renderer      # Vite dev server on http://127.0.0.1:4471
pnpm run typecheck         # tsc --noEmit
pnpm run test:app          # Vitest suite
pnpm run build             # Managed-web build -> dist/renderer
pnpm run build:web         # Web build -> dist-web
pnpm exec nimi-app sync
pnpm exec nimi-app check --json
pnpm exec nimi-app pack --target desktop-universal --json
```
