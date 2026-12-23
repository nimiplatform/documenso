export interface DocumensoConnectionInfo {
  readonly serverUrl: string;
  readonly serverOrigin: string;
  readonly label: string;
  readonly hasApiToken: true;
  readonly updatedAt: string;
  readonly sessionOnly: boolean;
  readonly proxyBaseUrl: string;
}

export interface DocumensoReconnectHint {
  readonly serverUrl: string;
  readonly label: string;
  readonly reason: 'legacy-plaintext-purged' | 'encryption-unavailable' | 'session-only-reconnect';
}

export interface DocumensoSafetyState {
  readonly externalDispatchUnlocked: boolean;
}

export interface DocumensoConnectionTestResult {
  readonly ok: boolean;
  readonly statusCode: number;
  readonly serverUrl?: string;
  readonly serverOrigin?: string;
  readonly accountName?: string | null;
  readonly documentCount?: number;
  readonly error?: string;
}

export interface DocumensoPdfDownloadResult {
  readonly ok: boolean;
  readonly base64Pdf?: string;
  readonly byteLength?: number;
  readonly error?: string;
}

export interface DocumensoHostBridge {
  readonly getConnection: () => Promise<DocumensoConnectionInfo | null>;
  readonly getReconnectHint: () => Promise<DocumensoReconnectHint | null>;
  readonly getSafetyState: () => Promise<DocumensoSafetyState>;
  readonly setExternalDispatchUnlocked: (unlocked: boolean) => Promise<DocumensoSafetyState>;
  readonly testConnection: (input: {
    serverUrl: string;
    apiToken: string;
  }) => Promise<DocumensoConnectionTestResult>;
  readonly saveConnection: (input: {
    serverUrl: string;
    apiToken: string;
    label?: string;
  }) => Promise<DocumensoConnectionInfo>;
  readonly downloadSignedPdf: (input: {
    documentId: number;
    downloadOriginal?: boolean;
  }) => Promise<DocumensoPdfDownloadResult>;
  readonly disconnect: () => Promise<{ ok: boolean }>;
}

export interface DocumensoRecipient {
  readonly id: number;
  readonly documentId?: number;
  readonly email: string;
  readonly name: string;
  readonly role: string;
  readonly signingStatus: string;
  readonly sendStatus: string;
  readonly readStatus: string;
  readonly signedAt?: string | null;
}

export interface DocumensoField {
  readonly id: number;
  readonly documentId?: number;
  readonly recipientId: number;
  readonly type: string;
  readonly page: number;
  readonly inserted?: boolean;
}

export interface DocumensoDocumentSummary {
  readonly id: number;
  readonly title: string;
  readonly status: 'DRAFT' | 'PENDING' | 'COMPLETED' | 'REJECTED' | string;
  readonly externalId?: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly completedAt?: string | null;
  readonly recipients?: readonly DocumensoRecipient[];
}

export interface DocumensoDocumentDetail extends DocumensoDocumentSummary {
  readonly recipients: readonly DocumensoRecipient[];
  readonly fields: readonly DocumensoField[];
}

export interface DocumensoTemplate {
  readonly id: number;
  readonly title: string;
  readonly type: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly recipients?: readonly { readonly id: number; readonly name: string; readonly email: string; readonly role: string }[];
}

export interface DocumensoLiveSnapshot {
  readonly fetchedAt: string;
  readonly documents: readonly DocumensoDocumentSummary[];
  readonly templates: readonly DocumensoTemplate[];
}
