import type { NimiAppIntegrationProvider } from '@nimiplatform/sdk/app';
import { describe, expect, it, vi } from 'vitest';
import { createStarterWorkspace } from '../../documenso/starterData';
import {
  dispatchDocumensoOperation,
  DOCUMENSO_INTEGRATION_DISPLAY_NAME,
  DOCUMENSO_INTEGRATION_ID,
  DOCUMENSO_INTEGRATION_OPERATIONS,
  DOCUMENSO_OP_DOCUMENTS_GET_STATUS,
  DOCUMENSO_OP_DOCUMENTS_LIST,
  resolveIntegrationProviderOnDemand,
  selectDocumentsListSnapshot,
  selectDocumentStatusSnapshot,
  serveDocumensoScope,
} from '../documents-provider';
import type { RequireRuntimeFn } from '../runtime';

describe('Documenso cross-app integration provider (io.github.nimiplatform.documenso.documents.v1)', () => {
  it('declares documents.list and documents.get_status with retryPolicy none and supportsCancel false', () => {
    expect(DOCUMENSO_INTEGRATION_ID).toBe('io.github.nimiplatform.documenso.documents.v1');
    expect(DOCUMENSO_INTEGRATION_DISPLAY_NAME).toBe('Documenso · Documents & Signatures');
    expect(DOCUMENSO_INTEGRATION_OPERATIONS).toHaveLength(2);

    expect(DOCUMENSO_INTEGRATION_OPERATIONS[0]).toMatchObject({
      name: DOCUMENSO_OP_DOCUMENTS_LIST,
      effect: 'read',
      retryPolicy: 'none',
      supportsCancel: false,
    });
    expect(DOCUMENSO_INTEGRATION_OPERATIONS[1]).toMatchObject({
      name: DOCUMENSO_OP_DOCUMENTS_GET_STATUS,
      effect: 'read',
      retryPolicy: 'none',
      supportsCancel: false,
    });
  });

  it('lists documents with status/query filters and fetches single-document status with SHA-256 digest', () => {
    const ws = createStarterWorkspace();

    const all = selectDocumentsListSnapshot(ws, {}, '2026-06-01T12:00:00.000Z');
    expect(all.totalDocuments).toBe(3);
    expect(all.draftCount).toBe(1);
    expect(all.pendingCount).toBe(1);
    expect(all.completedCount).toBe(1);

    const completedOnly = selectDocumentsListSnapshot(ws, { status: 'completed' });
    expect(completedOnly.totalDocuments).toBe(1);
    expect(completedOnly.documents[0].documentId).toBe('doc_completed_nda');
    expect(completedOnly.documents[0].auditSha256).toMatch(/^[0-9a-f]{64}$/);

    const queryMatch = selectDocumentsListSnapshot(ws, { query: 'Acme' });
    expect(queryMatch.totalDocuments).toBe(1);
    expect(queryMatch.documents[0].status).toBe('pending');

    const status = selectDocumentStatusSnapshot(ws, { documentId: 'doc_completed_nda' });
    expect(status.found).toBe(true);
    expect(status.status).toBe('completed');
    expect(status.completionPercent).toBe(100);
    expect(status.recipients.every((r) => r.signed)).toBe(true);
    expect(status.auditSha256).toMatch(/^[0-9a-f]{64}$/);

    const missing = selectDocumentStatusSnapshot(ws, { documentId: 'doc_does_not_exist' });
    expect(missing.found).toBe(false);
    expect(missing.status).toBeNull();
  });

  it('registers, dispatches documents.list and documents.get_status, reports errors, and unregisters on abort', async () => {
    const ws = createStarterWorkspace();
    const controller = new AbortController();
    let pollCount = 0;

    const completedCalls: Array<{ callId: string; resultJson: string; errorCode: string }> = [];

    const provider: NimiAppIntegrationProvider = {
      registerProvider: vi.fn(async () => ({ targetRef: 'target-documenso-1' }) as never),
      unregisterProvider: vi.fn(async () => ({}) as never),
      pollProvider: vi.fn(async () => {
        pollCount += 1;
        if (pollCount === 1) {
          return {
            calls: [
              {
                callId: 'call-list',
                targetRef: 'target-documenso-1',
                operation: DOCUMENSO_OP_DOCUMENTS_LIST,
                inputJson: JSON.stringify({ status: 'pending' }),
                consumerDisplayName: 'Partner App',
                consumerRef: 'consumer-1',
                inputAssets: [],
              },
              {
                callId: 'call-status',
                targetRef: 'target-documenso-1',
                operation: DOCUMENSO_OP_DOCUMENTS_GET_STATUS,
                inputJson: JSON.stringify({ documentId: 'doc_pending_freelance' }),
                consumerDisplayName: 'Partner App',
                consumerRef: 'consumer-1',
                inputAssets: [],
              },
              {
                callId: 'call-bad',
                targetRef: 'target-documenso-1',
                operation: 'documents.delete_all',
                inputJson: '{}',
                consumerDisplayName: 'Partner App',
                consumerRef: 'consumer-1',
                inputAssets: [],
              },
            ],
            canceledCallIds: [],
          };
        }
        controller.abort();
        return { calls: [], canceledCallIds: [] };
      }),
      completeProvider: vi.fn(async (req) => {
        completedCalls.push(req);
        return {} as never;
      }),
    };

    await serveDocumensoScope(provider, () => ws, controller.signal, {
      nowIso: () => '2026-06-10T08:00:00.000Z',
    });

    expect(provider.registerProvider).toHaveBeenCalledWith(
      expect.objectContaining({
        integrationId: DOCUMENSO_INTEGRATION_ID,
        displayName: DOCUMENSO_INTEGRATION_DISPLAY_NAME,
      }),
    );

    expect(completedCalls).toHaveLength(3);
    expect(completedCalls[0].errorCode).toBe('');
    expect(JSON.parse(completedCalls[0].resultJson).totalDocuments).toBe(1);

    expect(completedCalls[1].errorCode).toBe('');
    expect(JSON.parse(completedCalls[1].resultJson)).toMatchObject({
      found: true,
      documentId: 'doc_pending_freelance',
      status: 'pending',
    });

    expect(completedCalls[2].errorCode).toBe('DOCUMENSO_UNSUPPORTED_OPERATION');
    expect(provider.unregisterProvider).toHaveBeenCalledWith({ targetRef: 'target-documenso-1' });
  });

  it('rejects missing documentId on documents.get_status and omits action in requireNimiRuntime for integration calls', async () => {
    const ws = createStarterWorkspace();
    expect(() =>
      dispatchDocumensoOperation(() => ws, DOCUMENSO_OP_DOCUMENTS_GET_STATUS, '{}'),
    ).toThrow('DOCUMENSO_INVALID_INPUT');

    const mockProvider: NimiAppIntegrationProvider = {
      registerProvider: vi.fn(),
      unregisterProvider: vi.fn(),
      pollProvider: vi.fn(),
      completeProvider: vi.fn(),
    };

    const requireRuntimeFn: RequireRuntimeFn = vi.fn(async (opts) => {
      // Integration calls MUST omit `action`
      expect(opts).not.toHaveProperty('action');
      return {
        ok: true as const,
        scope: {
          client: { integration: mockProvider } as never,
          features: {} as never,
          signal: new AbortController().signal,
          viewKey: 'vk-int',
        },
      };
    });

    const resolved = await resolveIntegrationProviderOnDemand({
      silent: true,
      requireRuntimeFn,
    });
    expect(resolved).toBe(mockProvider);
  });
});
