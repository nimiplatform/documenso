import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { DOCUMENSO_STORAGE_KEY } from '../../documenso/storage';
import {
  getActiveNimiOperationCount,
  registerActiveNimiOperation,
  setRequireRuntimeOverride,
} from '../runtime';

describe('Documenso App UI — Dashboard, Templates, Signing Studio, SHA-256 Certificate, AI Drawer & Transient-Disconnect Retention', () => {
  let shellEl: HTMLElement | null = null;

  beforeEach(() => {
    window.localStorage.clear();
    setRequireRuntimeOverride(null);
    shellEl = document.createElement('nimi-shell');
    shellEl.setAttribute('app-id', 'io.github.nimiplatform.documenso');
    document.body.appendChild(shellEl);
  });

  afterEach(() => {
    setRequireRuntimeOverride(null);
    if (shellEl && shellEl.parentNode) {
      shellEl.parentNode.removeChild(shellEl);
    }
    shellEl = null;
  });

  it('opens immediately on Documents Dashboard with zero login wall and mounts <nimi-model-pill> ONLY inside the AI drawer', () => {
    render(<App />);

    expect(screen.getByTestId('documenso-documents-dashboard')).toBeInTheDocument();
    expect(screen.getByTestId('documenso-doc-count')).toHaveTextContent('3');
    expect(screen.getByTestId('documenso-doc-row-doc_pending_freelance')).toBeInTheDocument();
    expect(screen.getByTestId('documenso-doc-row-doc_completed_nda')).toBeInTheDocument();
    expect(screen.getByTestId('documenso-doc-row-doc_draft_sow')).toBeInTheDocument();

    // Filter to Completed only
    fireEvent.click(screen.getByTestId('documenso-filter-completed'));
    expect(screen.getByTestId('documenso-doc-row-doc_completed_nda')).toBeInTheDocument();
    expect(screen.queryByTestId('documenso-doc-row-doc_draft_sow')).not.toBeInTheDocument();

    // ZERO permanent <nimi-model-pill> outside the AI drawer
    expect(document.querySelector('nimi-model-pill')).toBeNull();

    // Open AI drawer -> single <nimi-model-pill slot-id="legal_assistant"> + disclaimer
    fireEvent.click(screen.getByTestId('documenso-open-ai-btn'));
    expect(screen.getByTestId('documenso-ai-drawer')).toBeInTheDocument();
    expect(screen.getByTestId('documenso-ai-disclaimer')).toHaveTextContent(/not legal advice/i);
    const pill = document.querySelector('nimi-model-pill');
    expect(pill).not.toBeNull();
    expect(pill?.getAttribute('slot-id')).toBe('legal_assistant');

    // Close drawer -> unmounts pill
    fireEvent.click(screen.getByTestId('documenso-ai-close-btn'));
    expect(document.querySelector('nimi-model-pill')).toBeNull();
  });

  it('clones a template, stamps a signature via Signature Pad Modal, seals with real SHA-256 hash, and verifies integrity', async () => {
    render(<App />);

    // Navigate to Templates and verify all 4 starter templates
    fireEvent.click(screen.getByTestId('documenso-nav-templates'));
    expect(screen.getByTestId('documenso-templates-view')).toBeInTheDocument();
    expect(screen.getByTestId('documenso-template-card-tpl_mutual_nda')).toBeInTheDocument();
    expect(screen.getByTestId('documenso-template-card-tpl_freelance_services')).toBeInTheDocument();
    expect(screen.getByTestId('documenso-template-card-tpl_consulting_sow')).toBeInTheDocument();
    expect(screen.getByTestId('documenso-template-card-tpl_lease_addendum')).toBeInTheDocument();

    // Clone Lease Addendum into a new draft document -> count becomes 4 and Studio opens
    fireEvent.click(screen.getByTestId('documenso-use-template-tpl_lease_addendum'));
    expect(screen.getByTestId('documenso-signing-studio')).toBeInTheDocument();
    expect(screen.getByTestId('documenso-doc-count')).toHaveTextContent('4');

    // Switch to Sign Mode and open Signature Pad Modal on first Signature field
    fireEvent.click(screen.getByTestId('documenso-mode-sign'));
    const storedAfterClone = JSON.parse(window.localStorage.getItem(DOCUMENSO_STORAGE_KEY) || '{}');
    const newestDoc = storedAfterClone.documents[0];
    const firstSigField = newestDoc.fields.find((f: { type: string }) => f.type === 'signature');
    fireEvent.click(screen.getByTestId(`documenso-field-${firstSigField.id}`));

    expect(screen.getByTestId('documenso-signature-pad-modal')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('documenso-sig-font-editorial'));
    fireEvent.click(screen.getByTestId('documenso-sig-apply-btn'));

    // Now Sign & Seal Document -> computes SHA-256 Certificate of Completion
    fireEvent.click(screen.getByTestId('documenso-sign-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('documenso-audit-hash')).toBeInTheDocument();
    });

    const hashText = screen.getByTestId('documenso-audit-hash').textContent?.trim() ?? '';
    expect(hashText).toMatch(/^[0-9a-f]{64}$/);
    expect(screen.getByTestId('documenso-studio-status')).toHaveTextContent(/completed/i);

    // Click Verify Integrity -> confirms SHA-256 matches sealed clauses & audit trail
    fireEvent.click(screen.getByTestId('documenso-verify-hash-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('documenso-verify-result')).toHaveTextContent(/matches/i);
    });
  });

  it('drafts a structured contract from sample deal terms in the AI drawer, shows errors on empty input, and creates the draft in 1 click', async () => {
    const aiDraftJson = JSON.stringify({
      title: 'Harborline Robotics × Cobalt Consulting Agreement',
      summary: '8-week Rust SDK and telemetry firmware audit.',
      category: 'Independent Contractor',
      effectiveDate: '2026-07-01',
      governingLaw: 'State of Delaware',
      recipients: [
        { name: 'Maya Patel', email: 'maya@harborline.example', role: 'Client', title: 'CTO', company: 'Harborline' },
        { name: 'Liam Torres', email: 'liam@cobaltsystems.example', role: 'Consultant', title: 'Lead', company: 'Cobalt' },
      ],
      clauses: [
        { heading: '1. Deliverables', body: 'Embedded firmware audit and Rust SDK wrapper.' },
        { heading: '2. Payment', body: '$18,000 fixed fee paid 50% upfront and 50% on acceptance.' },
      ],
      fields: [
        { type: 'signature', label: 'Client Signature', recipientIndex: 0, x: 4, y: 12 },
        { type: 'signature', label: 'Consultant Signature', recipientIndex: 1, x: 52, y: 12 },
      ],
    });

    setRequireRuntimeOverride(async () => ({
      ok: true,
      scope: {
        client: {
          ai: {
            text: {
              streamTurn: vi.fn(async () => ({
                cancel: vi.fn(),
                async *[Symbol.asyncIterator]() {
                  yield { type: 'delta' as const, text: aiDraftJson };
                  yield { type: 'completed' as const };
                },
              })),
            },
          },
        } as never,
        features: {} as never,
        signal: new AbortController().signal,
        viewKey: 'vk-ui-ai',
      },
    }));

    render(<App />);
    fireEvent.click(screen.getByTestId('documenso-open-ai-btn'));

    // Submitting empty deal terms surfaces documenso-ai-error cleanly
    fireEvent.click(screen.getByTestId('documenso-ai-draft-btn'));
    expect(screen.getByTestId('documenso-ai-error')).toBeInTheDocument();

    // Load sample deal terms and generate contract draft
    fireEvent.click(screen.getByTestId('documenso-ai-sample-btn'));
    expect((screen.getByTestId('documenso-ai-input') as HTMLTextAreaElement).value).toContain(
      'Harborline Robotics',
    );

    fireEvent.click(screen.getByTestId('documenso-ai-draft-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('documenso-ai-create-btn')).toBeInTheDocument();
    });

    // 1-click Create Draft Document into Signing Studio
    fireEvent.click(screen.getByTestId('documenso-ai-create-btn'));
    expect(screen.getByTestId('documenso-signing-studio')).toBeInTheDocument();
    expect(screen.getByTestId('documenso-doc-count')).toHaveTextContent('4');
  });

  it('retains all local documents, templates, and edits on transient nimi:scope-change disconnect while aborting active AI ops', () => {
    render(<App />);

    // Create a 4th blank document locally
    fireEvent.click(screen.getByTestId('documenso-new-doc-btn'));
    expect(screen.getByTestId('documenso-signing-studio')).toBeInTheDocument();
    expect(screen.getByTestId('documenso-doc-count')).toHaveTextContent('4');

    const cancelSpy = vi.fn();
    registerActiveNimiOperation(cancelSpy);
    expect(getActiveNimiOperationCount()).toBe(1);

    // Fire transient disconnect from sibling <nimi-shell>
    shellEl!.dispatchEvent(
      new CustomEvent('nimi:scope-change', {
        detail: { scope: null, retained: true, reason: 'transient-disconnect' },
      }),
    );

    // Active AI operation aborted, but local documents & Signing Studio state remain 100% intact!
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(getActiveNimiOperationCount()).toBe(0);
    expect(screen.getByTestId('documenso-signing-studio')).toBeInTheDocument();
    expect(screen.getByTestId('documenso-doc-count')).toHaveTextContent('4');

    const persisted = JSON.parse(window.localStorage.getItem(DOCUMENSO_STORAGE_KEY) || '{}');
    expect(persisted.documents).toHaveLength(4);
  });
});
