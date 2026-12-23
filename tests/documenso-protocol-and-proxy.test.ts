// @vitest-environment node
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DOCUMENSO_CONFIRM_ACTION_HEADER,
  DOCUMENSO_USER_CONFIRMED_HEADER,
  DocumensoConnectionStore,
  DocumensoOriginAllowlist,
  downloadSignedDocumensoPdf,
  encodeDocumensoProxyBaseUrl,
  handleDocumensoProxyRequest,
  testDocumensoConnection,
  type DocumensoSecretCipher,
} from '../src-electron/documenso-proxy';
import {
  createDraftDocument,
  deleteRemoteDocument,
  fetchDocumensoDocumentDetail,
  fetchDocumensoLiveSnapshot,
  sendDocumentForSigning,
} from '../src/documenso/api';
import { startDocumensoTestServer, type DocumensoTestServerHandle } from './documenso-test-server';

const RENDERER_ORIGIN = 'https://documenso.invalid';

function createMockCipher(available = true): DocumensoSecretCipher {
  return {
    isAvailable: () => available,
    encrypt: (plaintext) => `ENC:${Buffer.from(plaintext, 'utf8').toString('base64')}`,
    decrypt: (ciphertext) => {
      if (!ciphertext.startsWith('ENC:')) throw new Error('Invalid ciphertext');
      return Buffer.from(ciphertext.slice(4), 'base64').toString('utf8');
    },
  };
}

describe('Documenso API v1 protocol, fail-closed safety guard, safe PDF download, and safeStorage', () => {
  const servers: DocumensoTestServerHandle[] = [];
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (servers.length > 0) await servers.pop()!.close();
    while (tempDirs.length > 0) await rm(tempDirs.pop()!, { recursive: true, force: true });
  });

  it('connects to real Documenso endpoints, inspects documents/templates, prepares drafts, and downloads signed PDF without leaking tokens to S3', async () => {
    const server = await startDocumensoTestServer();
    servers.push(server);

    const testOk = await testDocumensoConnection({ serverUrl: server.baseUrl, apiToken: server.apiToken });
    expect(testOk.ok).toBe(true);
    expect(testOk.accountName).toBe('Legal Ops Team');

    const testBad = await testDocumensoConnection({ serverUrl: server.baseUrl, apiToken: 'api_wrong' });
    expect(testBad.ok).toBe(false);
    expect(testBad.statusCode).toBe(401);

    const allowlist = new DocumensoOriginAllowlist(null, [server.baseUrl]);
    const store = new DocumensoConnectionStore(null, allowlist, createMockCipher(true));
    await store.save({ serverUrl: server.baseUrl, apiToken: server.apiToken });

    let externalUnlocked = false;
    const proxyBase = encodeDocumensoProxyBaseUrl(server.baseUrl, RENDERER_ORIGIN);
    const proxyFetch: typeof fetch = (input, init) => {
      const req = new Request(input, init);
      req.headers.set('origin', RENDERER_ORIGIN);
      return handleDocumensoProxyRequest(req, {
        allowlist,
        activeServerUrl: store.get()?.serverUrl ?? null,
        getActiveAuthHeaders: (origin) => store.getAuthHeadersForOrigin(origin),
        getActiveServerBasePath: (origin) => store.getBasePathnameForOrigin(origin),
        isExternalDispatchUnlocked: () => externalUnlocked,
        rendererOrigin: RENDERER_ORIGIN,
      });
    };

    const snap = await fetchDocumensoLiveSnapshot(proxyBase, { fetchImpl: proxyFetch });
    expect(snap.documents).toHaveLength(1);
    expect(snap.templates).toHaveLength(1);

    const detail = await fetchDocumensoDocumentDetail(proxyBase, 77, { fetchImpl: proxyFetch });
    expect(detail.recipients[0]?.name).toBe('Alex Counterparty');
    expect(detail.fields).toHaveLength(1);

    // Prepare draft via API v2 multipart works even in Read-Only & Draft Mode
    const draft = await createDraftDocument(
      proxyBase,
      { title: 'Vendor MSA Draft', recipients: [] },
      { fetchImpl: proxyFetch },
    );
    expect(draft.documentId).toBeGreaterThan(77);
    expect(draft.envelopeId).toMatch(/^envelope_test_/);

    // Unconfirmed API v2 draft creation MUST fail closed with 403
    const unconfirmedV2Create = await proxyFetch(`${proxyBase}/api/v2/document/create`, {
      method: 'POST',
      body: new FormData(),
    });
    expect(unconfirmedV2Create.status).toBe(403);

    // Direct PDF stream download via API v2 (database-storage self-hosted Documenso)
    const directPdf = await downloadSignedDocumensoPdf({
      documentId: 77,
      downloadOriginal: true,
      store,
      allowlist,
    });
    expect(directPdf.ok).toBe(true);
    if (directPdf.ok) {
      expect(Buffer.from(directPdf.base64Pdf, 'base64').toString('utf8')).toContain('%PDF-1.4');
    }

    // Safe PDF download via presigned S3 URL MUST strip Documenso Authorization & Cookie headers!
    const pdf = await downloadSignedDocumensoPdf({
      documentId: 77,
      store,
      allowlist,
    });
    expect(pdf.ok).toBe(true);
    if (pdf.ok) {
      expect(Buffer.from(pdf.base64Pdf, 'base64').toString('utf8')).toContain('%PDF-1.7');
    }
    expect(server.s3Requests).toHaveLength(1);
    expect(server.s3Requests[0]?.authorization).toBeUndefined();
    expect(server.s3Requests[0]?.cookie).toBeUndefined();

    // FAIL-CLOSED SAFETY GUARD: send & delete MUST return 403 while locked (default)!
    await expect(
      sendDocumentForSigning(proxyBase, 77, { sendEmail: true }, { fetchImpl: proxyFetch }),
    ).rejects.toMatchObject({ statusCode: 403 });
    await expect(deleteRemoteDocument(proxyBase, 77, { fetchImpl: proxyFetch })).rejects.toMatchObject({
      statusCode: 403,
    });

    // Even when unlocked, missing confirm-action header MUST fail closed with 403!
    externalUnlocked = true;
    const missingConfirmRes = await proxyFetch(`${proxyBase}/api/v1/documents/77/send`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [DOCUMENSO_USER_CONFIRMED_HEADER]: 'true' },
      body: JSON.stringify({ sendEmail: true }),
    });
    expect(missingConfirmRes.status).toBe(403);

    // Wrong confirm-action header MUST fail closed with 403!
    const wrongActionRes = await proxyFetch(`${proxyBase}/api/v1/documents/77/send`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [DOCUMENSO_USER_CONFIRMED_HEADER]: 'true',
        [DOCUMENSO_CONFIRM_ACTION_HEADER]: 'delete',
      },
      body: JSON.stringify({ sendEmail: true }),
    });
    expect(wrongActionRes.status).toBe(403);

    // Unlocked + exact double confirmation succeeds
    const sent = await sendDocumentForSigning(proxyBase, 77, { sendEmail: true }, { fetchImpl: proxyFetch });
    expect(sent.status).toBe('PENDING');

    const deleted = await deleteRemoteDocument(proxyBase, 77, { fetchImpl: proxyFetch });
    expect(deleted.id).toBe(77);
  });

  it('protects API tokens with safeStorage and purges legacy plaintext on load', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'documenso-store-'));
    tempDirs.push(dir);
    const connFile = path.join(dir, 'connection.json');
    const allowFile = path.join(dir, 'allowlist.json');

    const allowlist = new DocumensoOriginAllowlist(allowFile);
    const store = new DocumensoConnectionStore(connFile, allowlist, createMockCipher(true));
    await store.save({ serverUrl: 'https://app.documenso.com', apiToken: 'api_secret_doc_token' });

    const rawDisk = await readFile(connFile, 'utf8');
    expect(rawDisk).not.toContain('api_secret_doc_token');
    expect(rawDisk).toContain('apiTokenEncrypted');

    await writeFile(
      connFile,
      JSON.stringify({ serverUrl: 'https://app.documenso.com', apiToken: 'api_plaintext_old' }),
      'utf8',
    );
    const reloaded = new DocumensoConnectionStore(connFile, allowlist, createMockCipher(true));
    expect(await reloaded.load()).toBeNull();
    expect(reloaded.getReconnectHint()?.reason).toBe('legacy-plaintext-purged');
    expect(await readFile(connFile, 'utf8')).not.toContain('api_plaintext_old');
  });
});
