import {
  buildCanonicalCertificatePayload,
  buildCertificateId,
  computeSha256HexSync,
} from './crypto';
import { renderTypedSignatureSvgDataUrl } from './engine';
import type {
  ContractTemplate,
  DocumensoWorkspace,
  SigningDocument,
} from './types';

export function createStarterTemplates(): readonly ContractTemplate[] {
  const created = '2026-01-15T09:00:00.000Z';

  return [
    {
      id: 'tpl_mutual_nda',
      name: 'Mutual Non-Disclosure Agreement (NDA)',
      category: 'Confidentiality',
      description:
        'Bilateral confidentiality agreement protecting technical designs, pricing, customer data, and product roadmaps during partnership discussions.',
      governingLaw: 'State of Delaware, United States',
      builtIn: true,
      createdAt: created,
      updatedAt: created,
      clauses: [
        {
          id: 'cls_nda_1',
          heading: '1. Definition of Confidential Information',
          body: 'Confidential Information means all non-public business, technical, financial, product, source code, customer, or strategic information disclosed orally, visually, or in writing by either party ("Disclosing Party") to the other ("Receiving Party") that is marked confidential or reasonably understood to be confidential.',
        },
        {
          id: 'cls_nda_2',
          heading: '2. Mutual Non-Use & Care Obligations',
          body: 'Each Receiving Party shall use the Disclosing Party’s Confidential Information solely to evaluate or perform the contemplated commercial relationship, restrict access to personnel with a strict need to know under comparable written confidentiality duties, and apply at least reasonable care to prevent unauthorized disclosure.',
        },
        {
          id: 'cls_nda_3',
          heading: '3. Standard Exclusions',
          body: 'Confidential Information excludes information that: (a) becomes publicly available without breach of this Agreement; (b) was lawfully known to Receiving Party prior to disclosure; (c) is independently developed without reference to Confidential Information; or (d) is rightfully obtained from a third party without confidentiality restrictions.',
        },
        {
          id: 'cls_nda_4',
          heading: '4. Term & Survival',
          body: 'This Agreement remains in effect for two (2) years from the Effective Date unless terminated earlier on thirty (30) days’ written notice. Confidentiality obligations survive for three (3) years after disclosure, and indefinitely for qualifying trade secrets.',
        },
        {
          id: 'cls_nda_5',
          heading: '5. Return or Destruction & No License',
          body: 'Upon written request, Receiving Party shall promptly return or securely destroy all Confidential Information and certify compliance. Nothing herein grants any patent, copyright, or trademark license except the limited right to evaluate the transaction.',
        },
        {
          id: 'cls_nda_6',
          heading: '6. Equitable Relief & Governing Law',
          body: 'Unauthorized disclosure may cause irreparable harm for which monetary damages are inadequate, entitling the Disclosing Party to seek injunctive relief. This Agreement is governed by the laws specified in the header without conflict-of-law principles.',
        },
      ],
      defaultRecipients: [
        {
          role: 'Party A (Disclosing / Receiving)',
          defaultName: 'Elena Vance',
          defaultEmail: 'elena@northstarlabs.example',
          defaultTitle: 'VP of Engineering',
          defaultCompany: 'Northstar Labs Inc.',
          color: 'emerald',
        },
        {
          role: 'Party B (Disclosing / Receiving)',
          defaultName: 'Marcus Sterling',
          defaultEmail: 'marcus@meridian-ai.example',
          defaultTitle: 'Chief Operating Officer',
          defaultCompany: 'Meridian Systems LLC',
          color: 'blue',
        },
      ],
      defaultFields: [
        { type: 'signature', label: 'Party A Signature', recipientIndex: 0, required: true, x: 4, y: 10 },
        { type: 'name', label: 'Party A Full Name', recipientIndex: 0, required: true, x: 4, y: 48 },
        { type: 'title', label: 'Party A Title & Company', recipientIndex: 0, required: false, x: 4, y: 69 },
        { type: 'date', label: 'Party A Date Signed', recipientIndex: 0, required: true, x: 26, y: 48 },
        { type: 'signature', label: 'Party B Signature', recipientIndex: 1, required: true, x: 52, y: 10 },
        { type: 'name', label: 'Party B Full Name', recipientIndex: 1, required: true, x: 52, y: 48 },
        { type: 'title', label: 'Party B Title & Company', recipientIndex: 1, required: false, x: 52, y: 69 },
        { type: 'date', label: 'Party B Date Signed', recipientIndex: 1, required: true, x: 74, y: 48 },
      ],
    },
    {
      id: 'tpl_freelance_services',
      name: 'Freelance Services Agreement',
      category: 'Independent Contractor',
      description:
        'Independent contractor services contract covering scope, milestone fees, net-15 invoicing, intellectual property assignment upon payment, and termination.',
      governingLaw: 'State of California, United States',
      builtIn: true,
      createdAt: created,
      updatedAt: created,
      clauses: [
        {
          id: 'cls_fsa_1',
          heading: '1. Scope of Services & Deliverables',
          body: 'Contractor agrees to perform the design, engineering, or advisory services described in the project schedule in a professional, workmanlike manner consistent with prevailing industry standards.',
        },
        {
          id: 'cls_fsa_2',
          heading: '2. Compensation & Payment Schedule',
          body: 'Client shall pay Contractor the agreed project fee or hourly rate upon submission of itemized invoices. Undisputed invoices are payable within fifteen (15) calendar days (Net-15). Late balances accrue interest at 1.0% per month or the maximum permitted by law.',
        },
        {
          id: 'cls_fsa_3',
          heading: '3. Intellectual Property Ownership',
          body: 'Subject to Contractor’s receipt of full payment for the applicable deliverables, Contractor hereby assigns to Client all right, title, and interest in custom Work Product created specifically for Client. Contractor retains ownership of pre-existing tools, libraries, and general know-how, granting Client a perpetual license to any components embedded in the deliverables.',
        },
        {
          id: 'cls_fsa_4',
          heading: '4. Independent Contractor Relationship',
          body: 'Contractor is an independent contractor and not an employee, partner, or agent of Client. Contractor retains sole control over methods, tools, working hours, and tax obligations.',
        },
        {
          id: 'cls_fsa_5',
          heading: '5. Confidentiality & Portfolio Credit',
          body: 'Contractor will safeguard Client’s non-public materials and source files. Following public launch, Contractor may display non-confidential excerpts in a personal portfolio unless Client requests otherwise in writing.',
        },
        {
          id: 'cls_fsa_6',
          heading: '6. Termination & Liability Cap',
          body: 'Either party may terminate this Agreement upon fourteen (14) days’ written notice, with Client paying for all completed milestones and documented work through the effective termination date. Each party’s aggregate liability is capped at total fees paid or payable under this Agreement in the preceding six (6) months.',
        },
      ],
      defaultRecipients: [
        {
          role: 'Client',
          defaultName: 'Claire Bennett',
          defaultEmail: 'claire@acmeproduct.example',
          defaultTitle: 'Head of Product',
          defaultCompany: 'Acme Product Co.',
          color: 'emerald',
        },
        {
          role: 'Independent Contractor',
          defaultName: 'Devon Sato',
          defaultEmail: 'devon@satodesign.example',
          defaultTitle: 'Principal Designer',
          defaultCompany: 'Sato Independent Studio',
          color: 'blue',
        },
      ],
      defaultFields: [
        { type: 'signature', label: 'Client Signature', recipientIndex: 0, required: true, x: 4, y: 12 },
        { type: 'name', label: 'Client Full Name', recipientIndex: 0, required: true, x: 4, y: 52 },
        { type: 'date', label: 'Client Date Signed', recipientIndex: 0, required: true, x: 26, y: 52 },
        { type: 'signature', label: 'Contractor Signature', recipientIndex: 1, required: true, x: 52, y: 12 },
        { type: 'initials', label: 'Contractor IP Initials', recipientIndex: 1, required: true, x: 76, y: 14 },
        { type: 'name', label: 'Contractor Full Name', recipientIndex: 1, required: true, x: 52, y: 52 },
        { type: 'date', label: 'Contractor Date Signed', recipientIndex: 1, required: true, x: 74, y: 52 },
      ],
    },
    {
      id: 'tpl_consulting_sow',
      name: 'Consulting Statement of Work (SOW)',
      category: 'Statement of Work',
      description:
        'Structured Statement of Work detailing engagement objectives, phased milestones, fee caps, acceptance review windows, and change control procedures.',
      governingLaw: 'State of New York, United States',
      builtIn: true,
      createdAt: created,
      updatedAt: created,
      clauses: [
        {
          id: 'cls_sow_1',
          heading: '1. Engagement Objectives',
          body: 'Consultant will lead a technical architecture review, observability hardening, and migration blueprint covering core platform APIs, data storage resilience, and deployment automation.',
        },
        {
          id: 'cls_sow_2',
          heading: '2. Milestones & Deliverable Schedule',
          body: 'Phase 1 (Weeks 1–2): System Discovery Report & Risk Matrix. Phase 2 (Weeks 3–5): Reference Implementation & Automated Load Benchmarks. Phase 3 (Week 6): Executive Handover Workshop and Runbook Documentation.',
        },
        {
          id: 'cls_sow_3',
          heading: '3. Fees, Expense Cap & Billing',
          body: 'Fixed milestone fee of $24,000 USD payable 40% upon SOW execution, 30% upon Phase 2 acceptance, and 30% upon final handover. Pre-approved travel or software expenses are capped at $1,500 USD with itemized receipts.',
        },
        {
          id: 'cls_sow_4',
          heading: '4. Acceptance & Feedback Window',
          body: 'Client shall review each submitted deliverable within seven (7) business days and either confirm written acceptance or provide specific, actionable defect notes. Deliverables without written objection after seven business days are deemed accepted.',
        },
        {
          id: 'cls_sow_5',
          heading: '5. Change Control Process',
          body: 'Material adjustments to scope, timeline, or staffing require a mutually signed Change Order specifying updated deliverables and fees prior to work commencing.',
        },
        {
          id: 'cls_sow_6',
          heading: '6. Warranties & Non-Solicitation',
          body: 'Consultant warrants services will be performed in accordance with industry best practices. Neither party shall directly solicit key personnel assigned to this SOW during the engagement and for twelve (12) months thereafter.',
        },
      ],
      defaultRecipients: [
        {
          role: 'Client Sponsor',
          defaultName: 'Priya Nair',
          defaultEmail: 'priya@veridiancloud.example',
          defaultTitle: 'CTO',
          defaultCompany: 'Veridian Cloud Inc.',
          color: 'emerald',
        },
        {
          role: 'Lead Consultant',
          defaultName: 'Henrik Lindholm',
          defaultEmail: 'henrik@archcraft.example',
          defaultTitle: 'Principal Architect',
          defaultCompany: 'ArchCraft Advisory',
          color: 'purple',
        },
      ],
      defaultFields: [
        { type: 'signature', label: 'Client Sponsor Signature', recipientIndex: 0, required: true, x: 4, y: 12 },
        { type: 'title', label: 'Sponsor Title / Company', recipientIndex: 0, required: true, x: 4, y: 54 },
        { type: 'date', label: 'Sponsor Date', recipientIndex: 0, required: true, x: 28, y: 54 },
        { type: 'signature', label: 'Consultant Signature', recipientIndex: 1, required: true, x: 52, y: 12 },
        { type: 'title', label: 'Consultant Title / Company', recipientIndex: 1, required: true, x: 52, y: 54 },
        { type: 'date', label: 'Consultant Date', recipientIndex: 1, required: true, x: 76, y: 54 },
      ],
    },
    {
      id: 'tpl_lease_addendum',
      name: 'Lease Addendum Agreement',
      category: 'Real Estate',
      description:
        'Clean written addendum modifying an existing residential or studio lease—covering occupancy, utilities, maintenance responsibilities, and renewal terms.',
      governingLaw: 'State of Washington, United States',
      builtIn: true,
      createdAt: created,
      updatedAt: created,
      clauses: [
        {
          id: 'cls_lse_1',
          heading: '1. Reference to Master Lease & Premises',
          body: 'This Lease Addendum amends and forms an integral part of the Master Lease Agreement for the premises located at Suite 4B, 742 Evergreen Terrace. Where terms conflict, the provisions of this Addendum control.',
        },
        {
          id: 'cls_lse_2',
          heading: '2. Amended Terms & Permitted Use',
          body: 'Landlord authorizes Tenant to operate quiet studio workstations and install non-structural acoustic panels, provided all fixtures are removed and walls restored to original paint condition upon surrender.',
        },
        {
          id: 'cls_lse_3',
          heading: '3. Utilities, Internet & Maintenance',
          body: 'Landlord provides structural maintenance, water, and refuse service. Tenant is responsible for dedicated fiber internet and interior janitorial upkeep within the leased suite.',
        },
        {
          id: 'cls_lse_4',
          heading: '4. Rent Schedule & Renewal Notice',
          body: 'Monthly base rent remains unchanged through the current lease term. Either party intending not to renew must deliver written notice at least sixty (60) days before expiration.',
        },
        {
          id: 'cls_lse_5',
          heading: '5. Full Force & Severability',
          body: 'All unmodified provisions of the Master Lease remain in full force and effect. If any provision of this Addendum is held unenforceable, the remaining terms continue intact.',
        },
      ],
      defaultRecipients: [
        {
          role: 'Landlord / Lessor',
          defaultName: 'Hannah Brooks',
          defaultEmail: 'hannah@pacificproperties.example',
          defaultTitle: 'Property Manager',
          defaultCompany: 'Pacific Loft Properties LLC',
          color: 'emerald',
        },
        {
          role: 'Tenant / Lessee',
          defaultName: 'Owen Gallagher',
          defaultEmail: 'owen@gallagherstudio.example',
          defaultTitle: 'Lessee',
          defaultCompany: 'Gallagher Creative',
          color: 'amber',
        },
      ],
      defaultFields: [
        { type: 'signature', label: 'Landlord Signature', recipientIndex: 0, required: true, x: 4, y: 12 },
        { type: 'name', label: 'Landlord Full Name', recipientIndex: 0, required: true, x: 4, y: 52 },
        { type: 'date', label: 'Landlord Date', recipientIndex: 0, required: true, x: 26, y: 52 },
        { type: 'signature', label: 'Tenant Signature', recipientIndex: 1, required: true, x: 52, y: 12 },
        { type: 'initials', label: 'Tenant Addendum Initials', recipientIndex: 1, required: true, x: 76, y: 14 },
        { type: 'name', label: 'Tenant Full Name', recipientIndex: 1, required: true, x: 52, y: 52 },
        { type: 'date', label: 'Tenant Date', recipientIndex: 1, required: true, x: 74, y: 52 },
      ],
    },
  ];
}

function buildSealedStarterNda(template: ContractTemplate): SigningDocument {
  const createdAt = '2026-04-10T14:00:00.000Z';
  const signedA = '2026-04-10T14:22:00.000Z';
  const signedB = '2026-04-11T09:45:00.000Z';
  const completedAt = '2026-04-11T09:46:00.000Z';

  const rAId = 'rcp_nda_elena';
  const rBId = 'rcp_nda_marcus';

  const sigAData = renderTypedSignatureSvgDataUrl('Elena Vance', 'caveat', '#065F46');
  const sigBData = renderTypedSignatureSvgDataUrl('Marcus Sterling', 'script', '#1E3A8A');

  const auditLog = [
    {
      id: 'aud_nda_1',
      timestamp: createdAt,
      actor: 'Elena Vance',
      action: 'template_cloned' as const,
      detail: 'Created from template "Mutual Non-Disclosure Agreement (NDA)".',
    },
    {
      id: 'aud_nda_2',
      timestamp: signedA,
      actor: 'Elena Vance',
      action: 'field_signed' as const,
      detail: 'Signed Party A Signature, Full Name, and Date Signed.',
    },
    {
      id: 'aud_nda_3',
      timestamp: signedB,
      actor: 'Marcus Sterling',
      action: 'field_signed' as const,
      detail: 'Signed Party B Signature, Full Name, and Date Signed.',
    },
    {
      id: 'aud_nda_4',
      timestamp: completedAt,
      actor: 'Elena Vance',
      action: 'document_sealed' as const,
      detail: 'Document sealed with SHA-256 Certificate of Completion by Elena Vance.',
    },
  ];

  const baseDoc: SigningDocument = {
    id: 'doc_completed_nda',
    refCode: 'DM-2026-NDA1',
    title: 'Northstar Labs × Meridian AI — Mutual NDA',
    summary:
      'Executed bilateral non-disclosure agreement for joint local-AI runtime benchmarking.',
    category: 'Confidentiality',
    status: 'completed',
    effectiveDate: '2026-04-10',
    governingLaw: 'State of Delaware, United States',
    clauses: template.clauses.map((c, idx) => ({ ...c, id: `cls_done_nda_${idx + 1}` })),
    recipients: [
      {
        id: rAId,
        name: 'Elena Vance',
        email: 'elena@northstarlabs.example',
        role: 'Party A',
        title: 'VP of Engineering',
        company: 'Northstar Labs Inc.',
        color: 'emerald',
        signedAt: signedA,
      },
      {
        id: rBId,
        name: 'Marcus Sterling',
        email: 'marcus@meridian-ai.example',
        role: 'Party B',
        title: 'Chief Operating Officer',
        company: 'Meridian Systems LLC',
        color: 'blue',
        signedAt: signedB,
      },
    ],
    fields: [
      {
        id: 'fld_done_1',
        type: 'signature',
        label: 'Party A Signature',
        recipientId: rAId,
        required: true,
        x: 4,
        y: 12,
        value: {
          mode: 'type',
          text: 'Elena Vance',
          dataUrl: sigAData,
          fontId: 'caveat',
          inkColor: '#065F46',
          signedAt: signedA,
          signedByName: 'Elena Vance',
          signedByEmail: 'elena@northstarlabs.example',
        },
      },
      {
        id: 'fld_done_2',
        type: 'name',
        label: 'Party A Full Name',
        recipientId: rAId,
        required: true,
        x: 4,
        y: 56,
        value: {
          mode: 'text',
          text: 'Elena Vance',
          signedAt: signedA,
          signedByName: 'Elena Vance',
          signedByEmail: 'elena@northstarlabs.example',
        },
      },
      {
        id: 'fld_done_3',
        type: 'date',
        label: 'Party A Date Signed',
        recipientId: rAId,
        required: true,
        x: 27,
        y: 56,
        value: {
          mode: 'text',
          text: '2026-04-10',
          signedAt: signedA,
          signedByName: 'Elena Vance',
          signedByEmail: 'elena@northstarlabs.example',
        },
      },
      {
        id: 'fld_done_4',
        type: 'signature',
        label: 'Party B Signature',
        recipientId: rBId,
        required: true,
        x: 52,
        y: 12,
        value: {
          mode: 'type',
          text: 'Marcus Sterling',
          dataUrl: sigBData,
          fontId: 'script',
          inkColor: '#1E3A8A',
          signedAt: signedB,
          signedByName: 'Marcus Sterling',
          signedByEmail: 'marcus@meridian-ai.example',
        },
      },
      {
        id: 'fld_done_5',
        type: 'name',
        label: 'Party B Full Name',
        recipientId: rBId,
        required: true,
        x: 52,
        y: 56,
        value: {
          mode: 'text',
          text: 'Marcus Sterling',
          signedAt: signedB,
          signedByName: 'Marcus Sterling',
          signedByEmail: 'marcus@meridian-ai.example',
        },
      },
      {
        id: 'fld_done_6',
        type: 'date',
        label: 'Party B Date Signed',
        recipientId: rBId,
        required: true,
        x: 75,
        y: 56,
        value: {
          mode: 'text',
          text: '2026-04-11',
          signedAt: signedB,
          signedByName: 'Marcus Sterling',
          signedByEmail: 'marcus@meridian-ai.example',
        },
      },
    ],
    auditLog,
    certificate: null,
    templateId: template.id,
    createdAt,
    updatedAt: completedAt,
  };

  const canonicalPayload = buildCanonicalCertificatePayload(baseDoc, completedAt, auditLog);
  const sha256 = computeSha256HexSync(canonicalPayload);
  const canonicalPayloadBytes = new TextEncoder().encode(canonicalPayload).byteLength;

  return {
    ...baseDoc,
    certificate: {
      certificateId: buildCertificateId(baseDoc.refCode, sha256),
      sha256,
      canonicalPayloadBytes,
      completedAt,
      documentRef: baseDoc.refCode,
      documentTitle: baseDoc.title,
      signers: [
        {
          recipientId: rAId,
          name: 'Elena Vance',
          email: 'elena@northstarlabs.example',
          role: 'Party A',
          signedAt: signedA,
          signatureDataUrl: sigAData,
          signatureText: 'Elena Vance',
        },
        {
          recipientId: rBId,
          name: 'Marcus Sterling',
          email: 'marcus@meridian-ai.example',
          role: 'Party B',
          signedAt: signedB,
          signatureDataUrl: sigBData,
          signatureText: 'Marcus Sterling',
        },
      ],
    },
  };
}

function buildPendingStarterFreelance(template: ContractTemplate): SigningDocument {
  const createdAt = '2026-05-02T10:15:00.000Z';
  const clientSignedAt = '2026-05-02T11:30:00.000Z';
  const rClientId = 'rcp_fsa_claire';
  const rContractorId = 'rcp_fsa_devon';

  const clientSigData = renderTypedSignatureSvgDataUrl('Claire Bennett', 'editorial', '#0F172A');

  return {
    id: 'doc_pending_freelance',
    refCode: 'DM-2026-FSA2',
    title: 'Acme Product Design — Freelance Services Agreement',
    summary:
      'Design system overhaul & interactive prototype engagement ($14,500 fixed milestone fee, Net-15). Awaiting contractor countersignature.',
    category: 'Independent Contractor',
    status: 'pending',
    effectiveDate: '2026-05-05',
    governingLaw: 'State of California, United States',
    clauses: template.clauses.map((c, idx) => ({ ...c, id: `cls_pend_fsa_${idx + 1}` })),
    recipients: [
      {
        id: rClientId,
        name: 'Claire Bennett',
        email: 'claire@acmeproduct.example',
        role: 'Client',
        title: 'Head of Product',
        company: 'Acme Product Co.',
        color: 'emerald',
        signedAt: clientSignedAt,
      },
      {
        id: rContractorId,
        name: 'Devon Sato',
        email: 'devon@satodesign.example',
        role: 'Contractor',
        title: 'Principal Designer',
        company: 'Sato Independent Studio',
        color: 'blue',
        signedAt: null,
      },
    ],
    fields: [
      {
        id: 'fld_pend_1',
        type: 'signature',
        label: 'Client Signature',
        recipientId: rClientId,
        required: true,
        x: 4,
        y: 12,
        value: {
          mode: 'type',
          text: 'Claire Bennett',
          dataUrl: clientSigData,
          fontId: 'editorial',
          inkColor: '#0F172A',
          signedAt: clientSignedAt,
          signedByName: 'Claire Bennett',
          signedByEmail: 'claire@acmeproduct.example',
        },
      },
      {
        id: 'fld_pend_2',
        type: 'name',
        label: 'Client Full Name',
        recipientId: rClientId,
        required: true,
        x: 4,
        y: 54,
        value: {
          mode: 'text',
          text: 'Claire Bennett',
          signedAt: clientSignedAt,
          signedByName: 'Claire Bennett',
          signedByEmail: 'claire@acmeproduct.example',
        },
      },
      {
        id: 'fld_pend_3',
        type: 'date',
        label: 'Client Date Signed',
        recipientId: rClientId,
        required: true,
        x: 27,
        y: 54,
        value: {
          mode: 'text',
          text: '2026-05-02',
          signedAt: clientSignedAt,
          signedByName: 'Claire Bennett',
          signedByEmail: 'claire@acmeproduct.example',
        },
      },
      {
        id: 'fld_pend_4',
        type: 'signature',
        label: 'Contractor Signature',
        recipientId: rContractorId,
        required: true,
        x: 52,
        y: 12,
        value: null,
      },
      {
        id: 'fld_pend_5',
        type: 'initials',
        label: 'Contractor IP Initials',
        recipientId: rContractorId,
        required: true,
        x: 78,
        y: 14,
        value: null,
      },
      {
        id: 'fld_pend_6',
        type: 'date',
        label: 'Contractor Date Signed',
        recipientId: rContractorId,
        required: true,
        x: 52,
        y: 54,
        value: null,
      },
    ],
    auditLog: [
      {
        id: 'aud_pend_1',
        timestamp: createdAt,
        actor: 'Claire Bennett',
        action: 'template_cloned',
        detail: 'Created from template "Freelance Services Agreement".',
      },
      {
        id: 'aud_pend_2',
        timestamp: clientSignedAt,
        actor: 'Claire Bennett',
        action: 'field_signed',
        detail: 'Signed Client Signature, Full Name, and Date Signed. Awaiting Contractor countersignature.',
      },
    ],
    certificate: null,
    templateId: template.id,
    createdAt,
    updatedAt: clientSignedAt,
  };
}

function buildDraftStarterSow(template: ContractTemplate): SigningDocument {
  const createdAt = '2026-05-14T16:40:00.000Z';
  const rSponsorId = 'rcp_sow_priya';
  const rLeadId = 'rcp_sow_henrik';

  return {
    id: 'doc_draft_sow',
    refCode: 'DM-2026-SOW3',
    title: 'Q3 Platform Architecture — Consulting SOW',
    summary:
      'Six-week architecture hardening and zero-downtime migration blueprint ($24,000 fixed milestone cap).',
    category: 'Statement of Work',
    status: 'draft',
    effectiveDate: '2026-06-01',
    governingLaw: 'State of New York, United States',
    clauses: template.clauses.map((c, idx) => ({ ...c, id: `cls_draft_sow_${idx + 1}` })),
    recipients: [
      {
        id: rSponsorId,
        name: 'Priya Nair',
        email: 'priya@veridiancloud.example',
        role: 'Client Sponsor',
        title: 'CTO',
        company: 'Veridian Cloud Inc.',
        color: 'emerald',
        signedAt: null,
      },
      {
        id: rLeadId,
        name: 'Henrik Lindholm',
        email: 'henrik@archcraft.example',
        role: 'Lead Consultant',
        title: 'Principal Architect',
        company: 'ArchCraft Advisory',
        color: 'purple',
        signedAt: null,
      },
    ],
    fields: [
      {
        id: 'fld_draft_1',
        type: 'signature',
        label: 'Sponsor Signature',
        recipientId: rSponsorId,
        required: true,
        x: 4,
        y: 12,
        value: null,
      },
      {
        id: 'fld_draft_2',
        type: 'title',
        label: 'Sponsor Title / Company',
        recipientId: rSponsorId,
        required: true,
        x: 4,
        y: 54,
        value: null,
      },
      {
        id: 'fld_draft_3',
        type: 'signature',
        label: 'Consultant Signature',
        recipientId: rLeadId,
        required: true,
        x: 52,
        y: 12,
        value: null,
      },
      {
        id: 'fld_draft_4',
        type: 'date',
        label: 'Consultant Date Signed',
        recipientId: rLeadId,
        required: true,
        x: 52,
        y: 54,
        value: null,
      },
    ],
    auditLog: [
      {
        id: 'aud_draft_1',
        timestamp: createdAt,
        actor: 'Priya Nair',
        action: 'template_cloned',
        detail: 'Created draft from template "Consulting Statement of Work (SOW)".',
      },
    ],
    certificate: null,
    templateId: template.id,
    createdAt,
    updatedAt: createdAt,
  };
}

export function createStarterWorkspace(): DocumensoWorkspace {
  const templates = createStarterTemplates();
  const ndaTpl = templates[0];
  const fsaTpl = templates[1];
  const sowTpl = templates[2];

  const documents: readonly SigningDocument[] = [
    buildPendingStarterFreelance(fsaTpl),
    buildSealedStarterNda(ndaTpl),
    buildDraftStarterSow(sowTpl),
  ];

  return {
    version: 1,
    documents,
    templates,
    theme: 'auto',
    updatedAt: '2026-05-14T16:40:00.000Z',
  };
}
