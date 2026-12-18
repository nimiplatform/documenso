import {
  Copy,
  FilePlus2,
  FolderKanban,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { createId } from '../documenso/engine';
import type { ContractClause, ContractTemplate } from '../documenso/types';

export interface TemplatesViewProps {
  readonly templates: readonly ContractTemplate[];
  readonly onUseTemplate: (templateId: string) => void;
  readonly onSaveTemplate: (template: ContractTemplate) => void;
  readonly onDuplicateTemplate: (templateId: string) => void;
  readonly onDeleteTemplate: (templateId: string) => void;
}

interface TemplateEditorDraft {
  readonly id: string | null;
  readonly name: string;
  readonly category: string;
  readonly description: string;
  readonly governingLaw: string;
  readonly clauses: readonly ContractClause[];
  readonly builtIn: boolean;
}

function createEmptyTemplateDraft(): TemplateEditorDraft {
  return {
    id: null,
    name: '',
    category: 'Commercial Agreement',
    description: '',
    governingLaw: 'State of Delaware, United States',
    builtIn: false,
    clauses: [
      {
        id: createId('cls'),
        heading: '1. Scope & Obligations',
        body: 'Describe the core deliverables, timelines, and mutual responsibilities of the parties.',
      },
      {
        id: createId('cls'),
        heading: '2. Confidentiality & Term',
        body: 'Specify confidentiality obligations, effective term, and written notice requirements.',
      },
    ],
  };
}

export function TemplatesView({
  templates,
  onUseTemplate,
  onSaveTemplate,
  onDuplicateTemplate,
  onDeleteTemplate,
}: TemplatesViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [editing, setEditing] = useState<TemplateEditorDraft | null>(null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return templates;
    return templates.filter((tpl) =>
      `${tpl.name} ${tpl.category} ${tpl.description}`.toLowerCase().includes(q),
    );
  }, [templates, searchQuery]);

  const openEditModal = (tpl: ContractTemplate) => {
    setEditing({
      id: tpl.id,
      name: tpl.name,
      category: tpl.category,
      description: tpl.description,
      governingLaw: tpl.governingLaw,
      clauses: tpl.clauses.map((c) => ({ ...c })),
      builtIn: tpl.builtIn,
    });
  };

  const handleSaveEditor = () => {
    if (!editing || !editing.name.trim()) return;
    const now = new Date().toISOString();
    const existing = editing.id ? templates.find((t) => t.id === editing.id) : null;

    const nextTemplate: ContractTemplate = existing
      ? {
          ...existing,
          name: editing.name.trim(),
          category: editing.category.trim() || 'Commercial Agreement',
          description: editing.description.trim() || 'Reusable local contract template.',
          governingLaw: editing.governingLaw.trim() || 'State of Delaware, United States',
          clauses: editing.clauses.filter((c) => c.heading.trim() || c.body.trim()),
          updatedAt: now,
        }
      : {
          id: createId('tpl'),
          name: editing.name.trim(),
          category: editing.category.trim() || 'Commercial Agreement',
          description: editing.description.trim() || 'Custom reusable local contract template.',
          governingLaw: editing.governingLaw.trim() || 'State of Delaware, United States',
          clauses: editing.clauses.filter((c) => c.heading.trim() || c.body.trim()),
          defaultRecipients: [
            {
              role: 'Party A',
              defaultName: 'Authorized Signatory A',
              defaultEmail: 'partya@company.example',
              defaultTitle: 'Managing Director',
              defaultCompany: 'Party A Organization',
              color: 'emerald',
            },
            {
              role: 'Party B',
              defaultName: 'Authorized Signatory B',
              defaultEmail: 'partyb@partner.example',
              defaultTitle: 'Authorized Officer',
              defaultCompany: 'Party B Organization',
              color: 'blue',
            },
          ],
          defaultFields: [
            { type: 'signature', label: 'Party A Signature', recipientIndex: 0, required: true, x: 4, y: 12 },
            { type: 'name', label: 'Party A Full Name', recipientIndex: 0, required: true, x: 4, y: 54 },
            { type: 'date', label: 'Party A Date', recipientIndex: 0, required: true, x: 26, y: 54 },
            { type: 'signature', label: 'Party B Signature', recipientIndex: 1, required: true, x: 52, y: 12 },
            { type: 'name', label: 'Party B Full Name', recipientIndex: 1, required: true, x: 52, y: 54 },
            { type: 'date', label: 'Party B Date', recipientIndex: 1, required: true, x: 74, y: 54 },
          ],
          builtIn: false,
          createdAt: now,
          updatedAt: now,
        };

    onSaveTemplate(nextTemplate);
    setEditing(null);
  };

  return (
    <main
      data-testid="documenso-templates-view"
      className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--dm-text)]">
            Contract Templates
          </h1>
          <p className="mt-1 text-sm text-[var(--dm-muted)]">
            Clone vetted agreements with pre-placed recipient roles and signature fields in one click, or maintain your own custom library.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--dm-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search templates..."
              aria-label="Search templates"
              className="w-full rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface)] py-2 pr-3 pl-8 text-xs text-[var(--dm-text)] placeholder:text-[var(--dm-muted)] focus:border-[var(--dm-emerald)] focus:outline-none"
            />
          </div>
          <button
            type="button"
            data-testid="documenso-new-template-btn"
            onClick={() => setEditing(createEmptyTemplateDraft())}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--dm-emerald)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--dm-emerald-hover)]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New Template</span>
          </button>
        </div>
      </div>

      {/* Templates Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {filtered.map((tpl) => (
          <article
            key={tpl.id}
            data-testid={`documenso-template-card-${tpl.id}`}
            className="flex flex-col justify-between rounded-2xl border border-[var(--dm-border)] bg-[var(--dm-surface)] p-5 shadow-xs transition-colors hover:border-[var(--dm-emerald)]/50"
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--dm-emerald-soft)] text-[var(--dm-emerald)]">
                    <FolderKanban className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <span className="inline-block rounded-full bg-[var(--dm-surface-subtle)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--dm-muted)]">
                      {tpl.category}
                    </span>
                    <h2 className="mt-0.5 text-sm font-bold text-[var(--dm-text)]">{tpl.name}</h2>
                  </div>
                </div>
                {tpl.builtIn && (
                  <span className="shrink-0 rounded-md border border-[var(--dm-border)] px-2 py-0.5 text-[10px] font-semibold text-[var(--dm-muted)]">
                    Starter
                  </span>
                )}
              </div>

              <p className="text-xs leading-relaxed text-[var(--dm-muted)]">{tpl.description}</p>

              <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-[var(--dm-text-secondary)]">
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5 text-[var(--dm-muted)]" aria-hidden="true" />
                  {tpl.defaultRecipients.length} recipients
                </span>
                <span>•</span>
                <span>{tpl.clauses.length} structured clauses</span>
                <span>•</span>
                <span>{tpl.defaultFields.length} pre-placed fields</span>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between gap-2 border-t border-[var(--dm-border)] pt-3.5">
              <button
                type="button"
                data-testid={`documenso-use-template-${tpl.id}`}
                onClick={() => onUseTemplate(tpl.id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--dm-emerald)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--dm-emerald-hover)]"
              >
                <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Use Template</span>
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label={`Edit ${tpl.name}`}
                  title="Edit template"
                  onClick={() => openEditModal(tpl)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--dm-border)] text-[var(--dm-muted)] hover:bg-[var(--dm-surface-subtle)] hover:text-[var(--dm-text)]"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`Duplicate ${tpl.name}`}
                  title="Duplicate template"
                  onClick={() => onDuplicateTemplate(tpl.id)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--dm-border)] text-[var(--dm-muted)] hover:bg-[var(--dm-surface-subtle)] hover:text-[var(--dm-text)]"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${tpl.name}`}
                  title="Delete template"
                  onClick={() => onDeleteTemplate(tpl.id)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--dm-border)] text-[var(--dm-muted)] hover:border-red-400/50 hover:bg-[var(--dm-red-soft)] hover:text-[var(--dm-red)]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      {/* Create/Edit Template Modal */}
      {editing && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="tpl-editor-title"
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--dm-border-strong)] bg-[var(--dm-surface)] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--dm-border)] px-5 py-3.5">
              <h2 id="tpl-editor-title" className="text-sm font-bold text-[var(--dm-text)]">
                {editing.id ? 'Edit Contract Template' : 'Create Reusable Template'}
              </h2>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="Close template editor"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--dm-muted)] hover:bg-[var(--dm-surface-subtle)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-[var(--dm-muted)]">
                    Template Name
                  </label>
                  <input
                    type="text"
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    placeholder="e.g. Mutual Software Pilot NDA"
                    className="w-full rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface-subtle)] px-3 py-2 text-xs text-[var(--dm-text)] focus:border-[var(--dm-emerald)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[var(--dm-muted)]">
                    Category
                  </label>
                  <input
                    type="text"
                    value={editing.category}
                    onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                    className="w-full rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface-subtle)] px-3 py-2 text-xs text-[var(--dm-text)] focus:border-[var(--dm-emerald)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-[var(--dm-muted)]">
                    Description
                  </label>
                  <input
                    type="text"
                    value={editing.description}
                    onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                    placeholder="Brief summary of when to use this template"
                    className="w-full rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface-subtle)] px-3 py-2 text-xs text-[var(--dm-text)] focus:border-[var(--dm-emerald)] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[var(--dm-muted)]">
                    Default Governing Law
                  </label>
                  <input
                    type="text"
                    value={editing.governingLaw}
                    onChange={(e) => setEditing({ ...editing, governingLaw: e.target.value })}
                    className="w-full rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface-subtle)] px-3 py-2 text-xs text-[var(--dm-text)] focus:border-[var(--dm-emerald)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--dm-muted)]">
                    Template Clauses ({editing.clauses.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditing({
                        ...editing,
                        clauses: [
                          ...editing.clauses,
                          {
                            id: createId('cls'),
                            heading: `${editing.clauses.length + 1}. New Clause`,
                            body: '',
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--dm-border)] px-2.5 py-1 text-[11px] font-semibold text-[var(--dm-emerald)] hover:bg-[var(--dm-emerald-soft)]"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    <span>Add Clause</span>
                  </button>
                </div>

                {editing.clauses.map((clause, idx) => (
                  <div
                    key={clause.id}
                    className="space-y-2 rounded-xl border border-[var(--dm-border)] bg-[var(--dm-surface-subtle)] p-3"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={clause.heading}
                        onChange={(e) => {
                          const next = editing.clauses.map((c, i) =>
                            i === idx ? { ...c, heading: e.target.value } : c,
                          );
                          setEditing({ ...editing, clauses: next });
                        }}
                        className="flex-1 rounded-md border border-[var(--dm-border-strong)] bg-[var(--dm-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--dm-text)]"
                      />
                      <button
                        type="button"
                        aria-label="Remove clause"
                        onClick={() =>
                          setEditing({
                            ...editing,
                            clauses: editing.clauses.filter((_, i) => i !== idx),
                          })
                        }
                        className="rounded-md p-1.5 text-[var(--dm-muted)] hover:bg-[var(--dm-red-soft)] hover:text-[var(--dm-red)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <textarea
                      rows={3}
                      value={clause.body}
                      onChange={(e) => {
                        const next = editing.clauses.map((c, i) =>
                          i === idx ? { ...c, body: e.target.value } : c,
                        );
                        setEditing({ ...editing, clauses: next });
                      }}
                      className="w-full rounded-md border border-[var(--dm-border-strong)] bg-[var(--dm-surface)] p-2.5 text-xs leading-relaxed text-[var(--dm-text)]"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[var(--dm-border)] bg-[var(--dm-surface-subtle)] px-5 py-3">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg border border-[var(--dm-border-strong)] bg-[var(--dm-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--dm-text-secondary)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!editing.name.trim()}
                onClick={handleSaveEditor}
                className="rounded-lg bg-[var(--dm-emerald)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--dm-emerald-hover)] disabled:opacity-45"
              >
                Save Template
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
