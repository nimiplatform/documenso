# Documenso

Prepare agreements, place signature fields, sign with a freehand or calligraphic signature pad, and seal completed contracts with a client-side SHA-256 tamper-evident Certificate of Completion—entirely local-first with zero account wall.

## What you can do today

- **Manage documents and reusable templates**: Filter documents across `All`, `Draft`, `Pending`, and `Completed` states with recipient badges and signing progress bars, or clone from four built-in contract templates (Mutual NDA, Freelance Services Agreement, Consulting Statement of Work, and Lease Addendum) and create your own templates.
- **Edit clauses and place draggable signature fields**: Open any document in the Signing Studio to edit structured contract clauses, manage recipients, and place or drag Signature, Initials, Full Name, Date Signed, and Title/Company fields directly onto the document canvas.
- **Sign with the interactive Signature Pad**: Draw freehand ink signatures on an HTML5 canvas (with ink color controls and stroke undo) or type a signature in three offline calligraphic fonts, then stamp it onto signature and initials fields.
- **Seal with a SHA-256 Certificate of Completion & export PDF**: Complete signing to compute a Web Crypto API `SHA-256` digest over the document clauses, signers, field values, and audit trail; inspect or re-verify the digest at any time; print cleanly to PDF; or back up and restore your full workspace as JSON.
- **Use Nimi AI on demand**:
  - **Deal Terms to Contract Draft**: Describe parties, deliverables, fees, term, and confidentiality to generate a structured contract draft with numbered clauses, recipients, and signature field placements, then create a draft document in one click.
  - **Plain-English Clause & Risk Reviewer**: Review any active document to surface key obligations, renewal or termination traps, liability caps, and suggested redlines. AI outputs are informational drafting aids only and do not constitute legal advice.
- **Share document status with other Nimi Apps**: When connected to Nimi PC, Documenso passively provides read-only document summaries and signing status (`io.github.nimiplatform.documenso.documents.v1` with `documents.list` and `documents.get_status`) to authorized partner apps.

## Setup and sign-in

- No sign-in, database, S3 bucket, email server, or Nimi PC connection is required to create documents, clone templates, place fields, sign documents, compute SHA-256 audit certificates, print/export PDFs, or export/import JSON backups.
- Connecting to Nimi PC is requested only on demand when you run **AI Contract Drafter & Risk Reviewer** (`legal_assistant` text generation slot). Model selection is managed in Nimi Center, and cross-app provider permissions are managed in Nimi Home Integrations.

## Data and storage

- All documents, contract templates, drawn/typed signatures, audit logs, and SHA-256 certificates are stored locally in your browser's `localStorage` so sensitive agreements remain on your device and work offline.
- No remote database, cloud storage, telemetry, or external font/analytics service is contacted.
- When you run the AI Contract Drafter or Clause & Risk Reviewer, only the deal terms or active contract clauses you choose to send are transmitted to your selected Nimi Runtime model.

## Limits and help

- Client-side SHA-256 Certificates of Completion provide cryptographic tamper-evidence for local records and printable archives; they are not backed by a third-party Certificate Authority (CA) or eIDAS Qualified Trust Service Provider.
- AI contract drafting and risk review are informational helpers and are not legal advice—consult qualified legal counsel before executing binding agreements.
- Export workspace JSON to move contracts and templates across browsers or devices.
- Adapted from the AGPL-3.0-licensed [Documenso](https://github.com/documenso/documenso) project. Report Nimi adaptation issues at [nimiplatform/documenso](https://github.com/nimiplatform/documenso/issues).
