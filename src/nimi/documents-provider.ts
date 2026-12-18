import {
  getNimiShell,
  waitForNimiShell,
  type NimiAppScope,
  type NimiShellElement,
} from '@nimiplatform/app-shell';
import type {
  NimiAppIntegrationProvider,
  NimiIntegrationProviderOperation,
} from '@nimiplatform/sdk/app';
import { computeFieldProgress } from '../documenso/engine';
import { loadWorkspace } from '../documenso/storage';
import type { DocumentStatus, DocumensoWorkspace } from '../documenso/types';
import { guardNimiIntegrationRuntime, type RequireRuntimeFn } from './runtime';

export const DOCUMENSO_INTEGRATION_ID = 'io.github.nimiplatform.documenso.documents.v1';
export const DOCUMENSO_INTEGRATION_DISPLAY_NAME = 'Documenso · Documents & Signatures';
export const DOCUMENSO_OP_DOCUMENTS_LIST = 'documents.list';
export const DOCUMENSO_OP_DOCUMENTS_GET_STATUS = 'documents.get_status';

export interface DocumentsListInput {
  readonly status?: DocumentStatus | 'all';
  readonly query?: string;
  readonly limit?: number;
}

export interface DocumentListItemSummary {
  readonly documentId: string;
  readonly refCode: string;
  readonly title: string;
  readonly category: string;
  readonly status: DocumentStatus;
  readonly effectiveDate: string;
  readonly recipientCount: number;
  readonly signedRecipientCount: number;
  readonly fieldCount: number;
  readonly signedFieldCount: number;
  readonly completionPercent: number;
  readonly completedAt: string | null;
  readonly certificateId: string | null;
  readonly auditSha256: string | null;
  readonly updatedAt: string;
}

export interface DocumentsListOutput {
  readonly asOf: string;
  readonly totalDocuments: number;
  readonly draftCount: number;
  readonly pendingCount: number;
  readonly completedCount: number;
  readonly documents: readonly DocumentListItemSummary[];
}

export interface DocumentGetStatusInput {
  readonly documentId: string;
}

export interface DocumentRecipientStatusItem {
  readonly recipientId: string;
  readonly name: string;
  readonly email: string;
  readonly role: string;
  readonly signed: boolean;
  readonly signedAt: string | null;
}

export interface DocumentGetStatusOutput {
  readonly asOf: string;
  readonly found: boolean;
  readonly documentId: string;
  readonly refCode: string | null;
  readonly title: string | null;
  readonly status: DocumentStatus | null;
  readonly completionPercent: number;
  readonly fieldCount: number;
  readonly signedFieldCount: number;
  readonly completedAt: string | null;
  readonly certificateId: string | null;
  readonly auditSha256: string | null;
  readonly auditEventCount: number;
  readonly recipients: readonly DocumentRecipientStatusItem[];
}

const DOCUMENTS_LIST_INPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    status: { type: 'string', enum: ['draft', 'pending', 'completed', 'all'] },
    query: { type: 'string', maxLength: 120 },
    limit: { type: 'integer', minimum: 1, maximum: 50 },
  },
});

const DOCUMENTS_LIST_OUTPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    asOf: { type: 'string' },
    totalDocuments: { type: 'integer' },
    draftCount: { type: 'integer' },
    pendingCount: { type: 'integer' },
    completedCount: { type: 'integer' },
    documents: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          documentId: { type: 'string' },
          refCode: { type: 'string' },
          title: { type: 'string' },
          category: { type: 'string' },
          status: { type: 'string', enum: ['draft', 'pending', 'completed'] },
          effectiveDate: { type: 'string' },
          recipientCount: { type: 'integer' },
          signedRecipientCount: { type: 'integer' },
          fieldCount: { type: 'integer' },
          signedFieldCount: { type: 'integer' },
          completionPercent: { type: 'integer' },
          completedAt: { type: ['string', 'null'] },
          certificateId: { type: ['string', 'null'] },
          auditSha256: { type: ['string', 'null'] },
          updatedAt: { type: 'string' },
        },
        required: [
          'documentId',
          'refCode',
          'title',
          'category',
          'status',
          'effectiveDate',
          'recipientCount',
          'signedRecipientCount',
          'fieldCount',
          'signedFieldCount',
          'completionPercent',
          'completedAt',
          'certificateId',
          'auditSha256',
          'updatedAt',
        ],
      },
    },
  },
  required: ['asOf', 'totalDocuments', 'draftCount', 'pendingCount', 'completedCount', 'documents'],
});

const DOCUMENTS_GET_STATUS_INPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    documentId: { type: 'string', minLength: 1, maxLength: 96 },
  },
  required: ['documentId'],
});

const DOCUMENTS_GET_STATUS_OUTPUT_SCHEMA = JSON.stringify({
  type: 'object',
  additionalProperties: false,
  properties: {
    asOf: { type: 'string' },
    found: { type: 'boolean' },
    documentId: { type: 'string' },
    refCode: { type: ['string', 'null'] },
    title: { type: ['string', 'null'] },
    status: { type: ['string', 'null'] },
    completionPercent: { type: 'integer' },
    fieldCount: { type: 'integer' },
    signedFieldCount: { type: 'integer' },
    completedAt: { type: ['string', 'null'] },
    certificateId: { type: ['string', 'null'] },
    auditSha256: { type: ['string', 'null'] },
    auditEventCount: { type: 'integer' },
    recipients: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          recipientId: { type: 'string' },
          name: { type: 'string' },
          email: { type: 'string' },
          role: { type: 'string' },
          signed: { type: 'boolean' },
          signedAt: { type: ['string', 'null'] },
        },
        required: ['recipientId', 'name', 'email', 'role', 'signed', 'signedAt'],
      },
    },
  },
  required: [
    'asOf',
    'found',
    'documentId',
    'refCode',
    'title',
    'status',
    'completionPercent',
    'fieldCount',
    'signedFieldCount',
    'completedAt',
    'certificateId',
    'auditSha256',
    'auditEventCount',
    'recipients',
  ],
});

export const DOCUMENSO_INTEGRATION_OPERATIONS: readonly NimiIntegrationProviderOperation[] =
  Object.freeze([
    {
      name: DOCUMENSO_OP_DOCUMENTS_LIST,
      displayName: 'List signing documents',
      description:
        'List local Documenso contracts with signing status, recipient completion counts, and SHA-256 certificate digests.',
      inputSchemaJson: DOCUMENTS_LIST_INPUT_SCHEMA,
      outputSchemaJson: DOCUMENTS_LIST_OUTPUT_SCHEMA,
      effect: 'read',
      supportsCancel: false,
      retryPolicy: 'none',
    },
    {
      name: DOCUMENSO_OP_DOCUMENTS_GET_STATUS,
      displayName: 'Get document signing status',
      description:
        'Retrieve detailed signing status, recipient signatures, field progress, and SHA-256 audit certificate info for a single document.',
      inputSchemaJson: DOCUMENTS_GET_STATUS_INPUT_SCHEMA,
      outputSchemaJson: DOCUMENTS_GET_STATUS_OUTPUT_SCHEMA,
      effect: 'read',
      supportsCancel: false,
      retryPolicy: 'none',
    },
  ]);

export function selectDocumentsListSnapshot(
  workspace: DocumensoWorkspace,
  input: DocumentsListInput = {},
  nowIso: string = new Date().toISOString(),
): DocumentsListOutput {
  const statusFilter = input.status ?? 'all';
  const query = input.query?.trim().toLowerCase() ?? '';
  const limit = Math.min(50, Math.max(1, Math.round(input.limit ?? 25)));

  const filtered = workspace.documents
    .filter((doc) => {
      if (statusFilter !== 'all' && doc.status !== statusFilter) return false;
      if (query) {
        const haystack = [
          doc.title,
          doc.refCode,
          doc.category,
          ...doc.recipients.map((r) => `${r.name} ${r.email}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    })
    .slice(0, limit);

  const documents: DocumentListItemSummary[] = filtered.map((doc) => {
    const progress = computeFieldProgress(doc);
    return {
      documentId: doc.id,
      refCode: doc.refCode,
      title: doc.title,
      category: doc.category,
      status: doc.status,
      effectiveDate: doc.effectiveDate,
      recipientCount: doc.recipients.length,
      signedRecipientCount: doc.recipients.filter((r) => r.signedAt !== null).length,
      fieldCount: progress.total,
      signedFieldCount: progress.signed,
      completionPercent: progress.percent,
      completedAt: doc.certificate?.completedAt ?? null,
      certificateId: doc.certificate?.certificateId ?? null,
      auditSha256: doc.certificate?.sha256 ?? null,
      updatedAt: doc.updatedAt,
    };
  });

  return {
    asOf: nowIso,
    totalDocuments: documents.length,
    draftCount: workspace.documents.filter((d) => d.status === 'draft').length,
    pendingCount: workspace.documents.filter((d) => d.status === 'pending').length,
    completedCount: workspace.documents.filter((d) => d.status === 'completed').length,
    documents,
  };
}

export function selectDocumentStatusSnapshot(
  workspace: DocumensoWorkspace,
  input: DocumentGetStatusInput,
  nowIso: string = new Date().toISOString(),
): DocumentGetStatusOutput {
  const doc = workspace.documents.find(
    (d) => d.id === input.documentId || d.refCode === input.documentId,
  );
  if (!doc) {
    return {
      asOf: nowIso,
      found: false,
      documentId: input.documentId,
      refCode: null,
      title: null,
      status: null,
      completionPercent: 0,
      fieldCount: 0,
      signedFieldCount: 0,
      completedAt: null,
      certificateId: null,
      auditSha256: null,
      auditEventCount: 0,
      recipients: [],
    };
  }

  const progress = computeFieldProgress(doc);
  return {
    asOf: nowIso,
    found: true,
    documentId: doc.id,
    refCode: doc.refCode,
    title: doc.title,
    status: doc.status,
    completionPercent: progress.percent,
    fieldCount: progress.total,
    signedFieldCount: progress.signed,
    completedAt: doc.certificate?.completedAt ?? null,
    certificateId: doc.certificate?.certificateId ?? null,
    auditSha256: doc.certificate?.sha256 ?? null,
    auditEventCount: doc.auditLog.length,
    recipients: doc.recipients.map((r) => ({
      recipientId: r.id,
      name: r.name,
      email: r.email,
      role: r.role,
      signed: r.signedAt !== null,
      signedAt: r.signedAt,
    })),
  };
}

export function dispatchDocumensoOperation(
  readWorkspace: () => DocumensoWorkspace,
  operation: string,
  inputJson: string,
  nowIso: string = new Date().toISOString(),
): unknown {
  const parsed = inputJson ? (JSON.parse(inputJson) as unknown) : {};
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('DOCUMENSO_INVALID_INPUT');
  }
  const obj = parsed as Record<string, unknown>;

  if (operation === DOCUMENSO_OP_DOCUMENTS_LIST) {
    const status =
      obj.status === 'draft' ||
      obj.status === 'pending' ||
      obj.status === 'completed' ||
      obj.status === 'all'
        ? obj.status
        : undefined;
    return selectDocumentsListSnapshot(
      readWorkspace(),
      {
        status,
        query: typeof obj.query === 'string' ? obj.query : undefined,
        limit: typeof obj.limit === 'number' && Number.isFinite(obj.limit) ? obj.limit : undefined,
      },
      nowIso,
    );
  }

  if (operation === DOCUMENSO_OP_DOCUMENTS_GET_STATUS) {
    if (typeof obj.documentId !== 'string' || !obj.documentId.trim()) {
      throw new Error('DOCUMENSO_INVALID_INPUT');
    }
    return selectDocumentStatusSnapshot(
      readWorkspace(),
      { documentId: obj.documentId.trim() },
      nowIso,
    );
  }

  throw new Error('DOCUMENSO_UNSUPPORTED_OPERATION');
}

/**
 * Resolves the integration provider methods directly from `scope.client.integration`
 * without importing runtime code from `@nimiplatform/sdk`.
 */
export function resolveIntegrationProviderFromScope(
  scope: NimiAppScope,
): NimiAppIntegrationProvider | null {
  const candidate = (
    scope.client as { integration?: Partial<NimiAppIntegrationProvider> }
  ).integration;
  if (
    candidate &&
    typeof candidate.registerProvider === 'function' &&
    typeof candidate.unregisterProvider === 'function' &&
    typeof candidate.pollProvider === 'function' &&
    typeof candidate.completeProvider === 'function'
  ) {
    return candidate as NimiAppIntegrationProvider;
  }
  return null;
}

/**
 * Optional helper for checking/ensuring an integration runtime scope on demand
 * while omitting `action` in `requireNimiRuntime`.
 */
export async function resolveIntegrationProviderOnDemand(
  options: {
    readonly silent?: boolean;
    readonly requireRuntimeFn?: RequireRuntimeFn;
  } = {},
): Promise<NimiAppIntegrationProvider | null> {
  const result = options.requireRuntimeFn
    ? await options.requireRuntimeFn({
        feature: 'Documenso Documents Provider',
        silent: options.silent ?? true,
      })
    : await guardNimiIntegrationRuntime({
        feature: 'Documenso Documents Provider',
        silent: options.silent ?? true,
      });
  if (!result.ok) return null;
  return resolveIntegrationProviderFromScope(result.scope);
}

export async function serveDocumensoScope(
  provider: NimiAppIntegrationProvider,
  readWorkspace: () => DocumensoWorkspace,
  signal: AbortSignal,
  options: { readonly nowIso?: () => string } = {},
): Promise<void> {
  const target = await provider.registerProvider({
    integrationId: DOCUMENSO_INTEGRATION_ID,
    displayName: DOCUMENSO_INTEGRATION_DISPLAY_NAME,
    skill:
      'List local Documenso contracts and query signing progress, recipients, and SHA-256 certificate status.',
    operations: [...DOCUMENSO_INTEGRATION_OPERATIONS],
  });

  try {
    while (!signal.aborted) {
      let batch;
      try {
        batch = await provider.pollProvider({ waitMs: 25000 });
      } catch {
        if (signal.aborted) break;
        await new Promise((resolve) => setTimeout(resolve, 1500));
        continue;
      }

      for (const call of batch.calls) {
        if (signal.aborted) return;
        let resultJson = '';
        let errorCode = '';
        try {
          if (call.targetRef !== target.targetRef) {
            throw new Error('DOCUMENSO_TARGET_MISMATCH');
          }
          const payload = dispatchDocumensoOperation(
            readWorkspace,
            call.operation,
            call.inputJson,
            options.nowIso?.() ?? new Date().toISOString(),
          );
          resultJson = JSON.stringify(payload);
        } catch (cause) {
          resultJson = '';
          errorCode =
            cause instanceof Error && /^DOCUMENSO_[A-Z_]+$/.test(cause.message)
              ? cause.message
              : 'DOCUMENSO_OPERATION_FAILED';
        }
        if (!signal.aborted) {
          await provider
            .completeProvider({
              callId: call.callId,
              resultJson,
              errorCode,
            })
            .catch(() => undefined);
        }
      }
    }
  } finally {
    await provider
      .unregisterProvider({ targetRef: target.targetRef })
      .catch(() => undefined);
  }
}

/**
 * Passively attaches to `<nimi-shell>` and registers `io.github.nimiplatform.documenso.documents.v1`
 * whenever a connected Runtime scope is active. Renders zero intrusive UI and never opens Nimi Center.
 */
export function attachDocumensoProvider(
  options: {
    readonly shell?: NimiShellElement | null;
    readonly readWorkspace?: () => DocumensoWorkspace;
  } = {},
): () => void {
  const readWorkspace = options.readWorkspace ?? loadWorkspace;
  let disposed = false;
  let activeController: AbortController | null = null;
  let activeScopeRef: NimiAppScope | null = null;
  let boundShell: NimiShellElement | null = null;

  const stopCurrent = (): void => {
    activeController?.abort();
    activeController = null;
    activeScopeRef = null;
  };

  const startForScope = (scope: NimiAppScope | null | undefined): void => {
    if (disposed) return;
    if (!scope || scope.signal.aborted) {
      stopCurrent();
      return;
    }
    if (activeScopeRef === scope) return;
    stopCurrent();

    const provider = resolveIntegrationProviderFromScope(scope);
    if (!provider) return;

    const controller = new AbortController();
    activeController = controller;
    activeScopeRef = scope;

    const onScopeAbort = () => controller.abort();
    scope.signal.addEventListener('abort', onScopeAbort, { once: true });

    void serveDocumensoScope(provider, readWorkspace, controller.signal)
      .catch(() => {
        // Provider unavailable or integration.provide not granted on this session.
      })
      .finally(() => {
        scope.signal.removeEventListener('abort', onScopeAbort);
        if (activeController === controller) {
          activeController = null;
          activeScopeRef = null;
        }
      });
  };

  const onScopeChange = (event: Event): void => {
    const detail = (event as CustomEvent<{ scope?: NimiAppScope | null }>).detail;
    startForScope(detail?.scope ?? null);
  };

  const onDisconnected = (): void => {
    stopCurrent();
  };

  const onRevoked = (): void => {
    stopCurrent();
  };

  const bind = (shell: NimiShellElement): void => {
    if (disposed || boundShell === shell) return;
    boundShell = shell;
    shell.addEventListener('nimi:scope-change', onScopeChange);
    shell.addEventListener('nimi:disconnected', onDisconnected);
    shell.addEventListener('nimi:revoked', onRevoked);
    startForScope(shell.scope);
  };

  const immediate = options.shell ?? getNimiShell();
  if (immediate) {
    bind(immediate);
  } else if (typeof document !== 'undefined') {
    void waitForNimiShell({ timeoutMs: 15_000 })
      .then((shell) => bind(shell))
      .catch(() => undefined);
  }

  return () => {
    disposed = true;
    stopCurrent();
    if (boundShell) {
      boundShell.removeEventListener('nimi:scope-change', onScopeChange);
      boundShell.removeEventListener('nimi:disconnected', onDisconnected);
      boundShell.removeEventListener('nimi:revoked', onRevoked);
      boundShell = null;
    }
  };
}
