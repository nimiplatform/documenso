export type DocumentStatus = 'draft' | 'pending' | 'completed';

export type FieldType = 'signature' | 'initials' | 'name' | 'date' | 'title';

export type SignatureMode = 'draw' | 'type';

export type SignatureFontId = 'caveat' | 'script' | 'editorial';

export type RecipientColor = 'emerald' | 'blue' | 'purple' | 'amber';

export type ThemePreference = 'auto' | 'light' | 'dark';

export interface FieldTypeMeta {
  readonly type: FieldType;
  readonly label: string;
  readonly shortLabel: string;
  readonly defaultWidth: number;
  readonly defaultHeight: number;
}

export const FIELD_TYPE_CATALOG: readonly FieldTypeMeta[] = [
  { type: 'signature', label: 'Signature', shortLabel: 'Sign', defaultWidth: 210, defaultHeight: 68 },
  { type: 'initials', label: 'Initials', shortLabel: 'Init', defaultWidth: 112, defaultHeight: 54 },
  { type: 'name', label: 'Full Name', shortLabel: 'Name', defaultWidth: 196, defaultHeight: 44 },
  { type: 'date', label: 'Date Signed', shortLabel: 'Date', defaultWidth: 152, defaultHeight: 44 },
  { type: 'title', label: 'Title / Company', shortLabel: 'Title', defaultWidth: 204, defaultHeight: 44 },
];

export const FIELD_TYPE_MAP: Readonly<Record<FieldType, FieldTypeMeta>> = {
  signature: FIELD_TYPE_CATALOG[0],
  initials: FIELD_TYPE_CATALOG[1],
  name: FIELD_TYPE_CATALOG[2],
  date: FIELD_TYPE_CATALOG[3],
  title: FIELD_TYPE_CATALOG[4],
};

export interface SignatureFontOption {
  readonly id: SignatureFontId;
  readonly label: string;
  readonly description: string;
  readonly fontFamily: string;
  readonly fontStyle: 'normal' | 'italic';
}

export const SIGNATURE_FONTS: readonly SignatureFontOption[] = [
  {
    id: 'caveat',
    label: 'Caveat Flow',
    description: 'Documenso signature hand',
    fontFamily: "'DocumensoCaveat', 'Segoe Script', 'Bradley Hand', cursive",
    fontStyle: 'normal',
  },
  {
    id: 'script',
    label: 'Executive Script',
    description: 'Formal calligraphic pen',
    fontFamily: "'Snell Roundhand', 'Brush Script MT', 'Segoe Script', 'Apple Chancery', cursive",
    fontStyle: 'italic',
  },
  {
    id: 'editorial',
    label: 'Editorial Italic',
    description: 'Refined legal serif',
    fontFamily: "'Palatino Linotype', 'Book Antiqua', Georgia, 'Times New Roman', serif",
    fontStyle: 'italic',
  },
];

export const RECIPIENT_COLOR_TOKENS: Readonly<
  Record<
    RecipientColor,
    {
      readonly border: string;
      readonly bg: string;
      readonly text: string;
      readonly badgeBg: string;
      readonly dot: string;
    }
  >
> = {
  emerald: {
    border: '#059669',
    bg: 'rgba(16, 185, 129, 0.09)',
    text: '#065F46',
    badgeBg: 'rgba(16, 185, 129, 0.14)',
    dot: '#10B981',
  },
  blue: {
    border: '#2563EB',
    bg: 'rgba(37, 99, 235, 0.08)',
    text: '#1E40AF',
    badgeBg: 'rgba(37, 99, 235, 0.13)',
    dot: '#3B82F6',
  },
  purple: {
    border: '#7C3AED',
    bg: 'rgba(124, 58, 237, 0.08)',
    text: '#5B21B6',
    badgeBg: 'rgba(124, 58, 237, 0.13)',
    dot: '#8B5CF6',
  },
  amber: {
    border: '#D97706',
    bg: 'rgba(217, 119, 6, 0.09)',
    text: '#92400E',
    badgeBg: 'rgba(217, 119, 6, 0.15)',
    dot: '#F59E0B',
  },
};

export const RECIPIENT_COLORS: readonly RecipientColor[] = ['emerald', 'blue', 'purple', 'amber'];

export interface Recipient {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: string;
  readonly title: string;
  readonly company: string;
  readonly color: RecipientColor;
  readonly signedAt: string | null;
}

export interface ContractClause {
  readonly id: string;
  readonly heading: string;
  readonly body: string;
}

export interface SignatureFieldValue {
  readonly mode: SignatureMode | 'text';
  readonly text: string;
  readonly dataUrl?: string;
  readonly svgPath?: string;
  readonly fontId?: SignatureFontId;
  readonly inkColor?: string;
  readonly signedAt: string;
  readonly signedByName: string;
  readonly signedByEmail: string;
}

export interface SignatureField {
  readonly id: string;
  readonly type: FieldType;
  readonly label: string;
  readonly recipientId: string;
  readonly required: boolean;
  /** Horizontal percentage offset (0..100) within the signature canvas */
  readonly x: number;
  /** Vertical percentage offset (0..100) within the signature canvas */
  readonly y: number;
  readonly value: SignatureFieldValue | null;
}

export interface AuditEvent {
  readonly id: string;
  readonly timestamp: string;
  readonly actor: string;
  readonly action:
    | 'document_created'
    | 'template_cloned'
    | 'ai_draft_created'
    | 'clause_updated'
    | 'field_placed'
    | 'field_signed'
    | 'field_cleared'
    | 'status_changed'
    | 'document_sealed';
  readonly detail: string;
}

export interface CertificateSignerRecord {
  readonly recipientId: string;
  readonly name: string;
  readonly email: string;
  readonly role: string;
  readonly signedAt: string;
  readonly signatureDataUrl?: string;
  readonly signatureText?: string;
}

export interface AuditCertificate {
  readonly certificateId: string;
  readonly sha256: string;
  readonly canonicalPayloadBytes: number;
  readonly completedAt: string;
  readonly documentRef: string;
  readonly documentTitle: string;
  readonly signers: readonly CertificateSignerRecord[];
}

export interface SigningDocument {
  readonly id: string;
  readonly refCode: string;
  readonly title: string;
  readonly summary: string;
  readonly category: string;
  readonly status: DocumentStatus;
  readonly effectiveDate: string;
  readonly governingLaw: string;
  readonly clauses: readonly ContractClause[];
  readonly recipients: readonly Recipient[];
  readonly fields: readonly SignatureField[];
  readonly auditLog: readonly AuditEvent[];
  readonly certificate: AuditCertificate | null;
  readonly templateId?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface TemplateRecipientSpec {
  readonly role: string;
  readonly defaultName: string;
  readonly defaultEmail: string;
  readonly defaultTitle: string;
  readonly defaultCompany: string;
  readonly color: RecipientColor;
}

export interface TemplateFieldSpec {
  readonly type: FieldType;
  readonly label: string;
  readonly recipientIndex: number;
  readonly required: boolean;
  readonly x: number;
  readonly y: number;
}

export interface ContractTemplate {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly description: string;
  readonly governingLaw: string;
  readonly clauses: readonly ContractClause[];
  readonly defaultRecipients: readonly TemplateRecipientSpec[];
  readonly defaultFields: readonly TemplateFieldSpec[];
  readonly builtIn: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface DocumensoWorkspace {
  readonly version: 1;
  readonly documents: readonly SigningDocument[];
  readonly templates: readonly ContractTemplate[];
  readonly theme: ThemePreference;
  readonly updatedAt: string;
}
