import type {
  AuditCertificate,
  AuditEvent,
  CertificateSignerRecord,
  SigningDocument,
} from './types';

/**
 * Pure TypeScript FIPS 180-4 SHA-256 fallback used only if `crypto.subtle`
 * is unavailable (e.g. restricted non-secure browser context).
 */
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256FallbackHex(bytes: Uint8Array): string {
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;

  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 =
        ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^
        ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^
        (w[i - 15] >>> 3);
      const s1 =
        ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^
        ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^
        (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((word) => word.toString(16).padStart(8, '0'))
    .join('');
}

function bytesToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

/**
 * Synchronous FIPS 180-4 SHA-256 helper used to seal initial synchronous starter fixtures
 * with identical output to Web Crypto `crypto.subtle.digest('SHA-256', ...)`.
 */
export function computeSha256HexSync(input: string): string {
  return sha256FallbackHex(new TextEncoder().encode(input));
}

/**
 * Computes a lowercase 64-character SHA-256 hex digest using the Web Crypto API.
 */
export async function computeSha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
    return bytesToHex(digest);
  }
  return sha256FallbackHex(encoded);
}

/**
 * Builds the deterministic canonical JSON string sealed into the SHA-256 digest.
 * Any post-sealing edit to title, clauses, recipients, signature values, or audit events
 * immediately alters this canonical string and invalidates the certificate hash.
 */
export function buildCanonicalCertificatePayload(
  doc: SigningDocument,
  completedAt: string,
  auditTrailOverride?: readonly AuditEvent[],
): string {
  const auditEvents = auditTrailOverride ?? doc.auditLog;
  const canonical = {
    schema: 'documenso.certificate.v1',
    documentId: doc.id,
    refCode: doc.refCode,
    title: doc.title,
    effectiveDate: doc.effectiveDate,
    governingLaw: doc.governingLaw,
    completedAt,
    clauses: doc.clauses.map((c, idx) => ({
      index: idx + 1,
      heading: c.heading,
      body: c.body,
    })),
    recipients: doc.recipients.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      role: r.role,
      title: r.title,
      company: r.company,
    })),
    fields: doc.fields.map((f) => ({
      id: f.id,
      type: f.type,
      label: f.label,
      recipientId: f.recipientId,
      value: f.value
        ? {
            mode: f.value.mode,
            text: f.value.text,
            dataUrl: f.value.dataUrl ?? '',
            svgPath: f.value.svgPath ?? '',
            signedAt: f.value.signedAt,
            signedByName: f.value.signedByName,
            signedByEmail: f.value.signedByEmail,
          }
        : null,
    })),
    auditLog: auditEvents.map((evt) => ({
      timestamp: evt.timestamp,
      actor: evt.actor,
      action: evt.action,
      detail: evt.detail,
    })),
  };

  return JSON.stringify(canonical);
}

export function buildCertificateId(refCode: string, sha256: string): string {
  const cleanRef = refCode.replace(/[^A-Z0-9-]/gi, '').slice(0, 16) || 'DOC';
  return `CERT-${cleanRef}-${sha256.slice(0, 8).toUpperCase()}`;
}

export async function sealDocumentWithCertificate(
  doc: SigningDocument,
  actor: string,
  nowIso: string = new Date().toISOString(),
): Promise<SigningDocument> {
  const sealEvent: AuditEvent = {
    id: `aud_${Math.random().toString(36).slice(2, 10)}`,
    timestamp: nowIso,
    actor,
    action: 'document_sealed',
    detail: `Document sealed with SHA-256 Certificate of Completion by ${actor}.`,
  };

  const nextRecipients = doc.recipients.map((r) => {
    const hasSignedField = doc.fields.some((f) => f.recipientId === r.id && f.value !== null);
    return {
      ...r,
      signedAt: r.signedAt ?? (hasSignedField ? nowIso : nowIso),
    };
  });

  const nextAuditLog = [...doc.auditLog, sealEvent];
  const candidateDoc: SigningDocument = {
    ...doc,
    status: 'completed',
    recipients: nextRecipients,
    auditLog: nextAuditLog,
    updatedAt: nowIso,
  };

  const canonicalPayload = buildCanonicalCertificatePayload(candidateDoc, nowIso, nextAuditLog);
  const sha256 = await computeSha256Hex(canonicalPayload);
  const canonicalPayloadBytes = new TextEncoder().encode(canonicalPayload).byteLength;

  const signers: CertificateSignerRecord[] = nextRecipients.map((recipient) => {
    const sigField = doc.fields.find(
      (f) => f.recipientId === recipient.id && f.type === 'signature' && f.value,
    );
    return {
      recipientId: recipient.id,
      name: recipient.name,
      email: recipient.email,
      role: recipient.role,
      signedAt: recipient.signedAt ?? nowIso,
      signatureDataUrl: sigField?.value?.dataUrl,
      signatureText: sigField?.value?.text,
    };
  });

  const certificate: AuditCertificate = {
    certificateId: buildCertificateId(doc.refCode, sha256),
    sha256,
    canonicalPayloadBytes,
    completedAt: nowIso,
    documentRef: doc.refCode,
    documentTitle: doc.title,
    signers,
  };

  return {
    ...candidateDoc,
    certificate,
  };
}

export interface CertificateVerificationResult {
  readonly valid: boolean;
  readonly expectedHash: string | null;
  readonly computedHash: string | null;
  readonly reason: string;
}

export async function verifyDocumentCertificate(
  doc: SigningDocument,
): Promise<CertificateVerificationResult> {
  if (!doc.certificate) {
    return {
      valid: false,
      expectedHash: null,
      computedHash: null,
      reason: 'Document has not been sealed with a Certificate of Completion yet.',
    };
  }

  const canonicalPayload = buildCanonicalCertificatePayload(
    doc,
    doc.certificate.completedAt,
    doc.auditLog,
  );
  const computedHash = await computeSha256Hex(canonicalPayload);
  const valid = computedHash === doc.certificate.sha256;

  return {
    valid,
    expectedHash: doc.certificate.sha256,
    computedHash,
    reason: valid
      ? 'Cryptographic SHA-256 digest matches the sealed document clauses, signatures, and audit trail.'
      : 'Tamper alert: Document content or audit trail no longer matches the sealed SHA-256 digest.',
  };
}
