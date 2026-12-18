import { describe, expect, it } from 'vitest';
import {
  computeSha256Hex,
  computeSha256HexSync,
  sealDocumentWithCertificate,
  verifyDocumentCertificate,
} from '../crypto';
import {
  applyFieldValue,
  clearFieldValue,
  cloneTemplateToDocument,
  computeFieldProgress,
  deriveInitials,
  moveFieldPosition,
  placeNewField,
  renderTypedSignatureSvgDataUrl,
  transitionDocumentStatus,
} from '../engine';
import { createStarterTemplates, createStarterWorkspace } from '../starterData';
import { exportWorkspaceJson, parseWorkspaceBackupJson } from '../storage';

describe('Documenso SHA-256 Certificate Cryptography & Integrity Verification', () => {
  it('computes RFC/NIST-exact SHA-256 digests matching sync and Web Crypto APIs', async () => {
    const expectedAbc = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
    expect(await computeSha256Hex('abc')).toBe(expectedAbc);
    expect(computeSha256HexSync('abc')).toBe(expectedAbc);
  });

  it('seals a document with a real 64-hex SHA-256 Certificate of Completion and detects any tampering', async () => {
    const ws = createStarterWorkspace();
    const pendingDoc = ws.documents.find((d) => d.id === 'doc_pending_freelance')!;

    const sealed = await sealDocumentWithCertificate(
      pendingDoc,
      'Devon Sato',
      '2026-06-15T10:30:00.000Z',
    );

    expect(sealed.status).toBe('completed');
    expect(sealed.certificate).not.toBeNull();
    expect(sealed.certificate?.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(sealed.certificate?.certificateId).toContain('CERT-DM-2026-FSA2-');
    expect(sealed.certificate?.signers).toHaveLength(2);

    // Unmodified sealed document verifies cleanly
    const validResult = await verifyDocumentCertificate(sealed);
    expect(validResult.valid).toBe(true);
    expect(validResult.computedHash).toBe(sealed.certificate?.sha256);

    // Tampering with a single clause invalidates the SHA-256 digest
    const tamperedClause = {
      ...sealed,
      clauses: sealed.clauses.map((c, idx) =>
        idx === 0 ? { ...c, body: `${c.body} (altered)` } : c,
      ),
    };
    const tamperedResult = await verifyDocumentCertificate(tamperedClause);
    expect(tamperedResult.valid).toBe(false);
    expect(tamperedResult.computedHash).not.toBe(sealed.certificate?.sha256);
    expect(tamperedResult.reason).toMatch(/tamper/i);
  });

  it('ships a starter completed Mutual NDA whose SHA-256 certificate verifies live', async () => {
    const ws = createStarterWorkspace();
    const completedNda = ws.documents.find((d) => d.id === 'doc_completed_nda')!;
    expect(completedNda.status).toBe('completed');
    expect(completedNda.certificate?.sha256).toMatch(/^[0-9a-f]{64}$/);

    const check = await verifyDocumentCertificate(completedNda);
    expect(check.valid).toBe(true);
  });
});

describe('Documenso Template Cloning, Field Placement & Status Transitions', () => {
  it('provides 4 starter templates and clones each into a clean draft with remapped recipient IDs', () => {
    const templates = createStarterTemplates();
    expect(templates).toHaveLength(4);
    expect(templates.map((t) => t.id)).toEqual([
      'tpl_mutual_nda',
      'tpl_freelance_services',
      'tpl_consulting_sow',
      'tpl_lease_addendum',
    ]);

    for (const tpl of templates) {
      const cloned = cloneTemplateToDocument(tpl, {
        title: `Cloned ${tpl.name}`,
        nowIso: '2026-06-20T12:00:00.000Z',
      });
      expect(cloned.status).toBe('draft');
      expect(cloned.certificate).toBeNull();
      expect(cloned.recipients).toHaveLength(tpl.defaultRecipients.length);
      expect(cloned.clauses).toHaveLength(tpl.clauses.length);
      expect(cloned.fields).toHaveLength(tpl.defaultFields.length);
      expect(cloned.auditLog[0]?.action).toBe('template_cloned');

      const recipientIds = new Set(cloned.recipients.map((r) => r.id));
      for (const field of cloned.fields) {
        expect(recipientIds.has(field.recipientId)).toBe(true);
        expect(field.value).toBeNull();
      }
    }
  });

  it('tracks draft -> pending -> completed -> draft status transitions and clears seals on reopen', async () => {
    const ws = createStarterWorkspace();
    const draftSow = ws.documents.find((d) => d.id === 'doc_draft_sow')!;
    expect(draftSow.status).toBe('draft');

    // Explicit transition to pending
    const pending = transitionDocumentStatus(draftSow, 'pending', 'Priya Nair');
    expect(pending.status).toBe('pending');
    expect(pending.auditLog.at(-1)?.action).toBe('status_changed');

    // Seal to completed
    const sealed = await sealDocumentWithCertificate(pending, 'Priya Nair');
    expect(sealed.status).toBe('completed');
    expect(sealed.certificate).not.toBeNull();

    // Reopen back to draft clears certificate cleanly
    const reopened = transitionDocumentStatus(sealed, 'draft', 'Priya Nair');
    expect(reopened.status).toBe('draft');
    expect(reopened.certificate).toBeNull();
  });

  it('places, drags with clamped bounds, signs, auto-advances draft to pending, and clears fields', () => {
    const ws = createStarterWorkspace();
    const draftSow = ws.documents.find((d) => d.id === 'doc_draft_sow')!;
    const recipient = draftSow.recipients[0];

    const { doc: withNewField, field } = placeNewField(draftSow, 'initials', recipient.id);
    expect(withNewField.fields.length).toBe(draftSow.fields.length + 1);
    expect(field.type).toBe('initials');

    // Clamp out-of-bounds drag coordinates cleanly
    const dragged = moveFieldPosition(withNewField, field.id, 120, -10);
    const movedField = dragged.fields.find((f) => f.id === field.id)!;
    expect(movedField.x).toBe(74);
    expect(movedField.y).toBe(2);

    // Signing a field on a draft auto-advances status to pending
    const signed = applyFieldValue(dragged, field.id, {
      mode: 'type',
      text: deriveInitials(recipient.name),
      dataUrl: renderTypedSignatureSvgDataUrl('PN', 'caveat', '#065F46'),
      fontId: 'caveat',
      inkColor: '#065F46',
      signedAt: '2026-06-22T09:00:00.000Z',
      signedByName: recipient.name,
      signedByEmail: recipient.email,
    });
    expect(signed.status).toBe('pending');
    expect(computeFieldProgress(signed).signed).toBe(1);

    const cleared = clearFieldValue(signed, field.id);
    expect(computeFieldProgress(cleared).signed).toBe(0);
  });

  it('generates offline SVG signature data URLs for all 3 calligraphic fonts and round-trips workspace backups', () => {
    for (const fontId of ['caveat', 'script', 'editorial'] as const) {
      const url = renderTypedSignatureSvgDataUrl('Elena Vance', fontId, '#1E3A8A');
      expect(url.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
      expect(decodeURIComponent(url)).toContain('Elena Vance');
    }

    const ws = createStarterWorkspace();
    const json = exportWorkspaceJson(ws);
    const parsed = parseWorkspaceBackupJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.workspace.documents).toHaveLength(ws.documents.length);
      expect(parsed.workspace.templates).toHaveLength(ws.templates.length);
    }

    expect(parseWorkspaceBackupJson('not-json').ok).toBe(false);
    expect(parseWorkspaceBackupJson(JSON.stringify({ version: 99 })).ok).toBe(false);
  });
});
