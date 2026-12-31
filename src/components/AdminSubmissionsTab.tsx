import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  Clock,
  ExternalLink,
  Mail,
  MessageSquare,
  Phone,
  RefreshCw,
  Trash2,
  XCircle,
} from 'lucide-react';
import { formatNaira } from '../data/catalog';
import {
  approveAndPublishSubmission,
  deleteSellerSubmission,
  moderateSellerSubmission,
} from '../lib/marketplaceService';
import type { SellerSubmission, SellerSubmissionStatus } from '../types/store';

interface AdminSubmissionsTabProps {
  user: User;
  submissions: SellerSubmission[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onCatalogMutated: () => Promise<void>;
}

const STATUS_BADGES: Record<
  SellerSubmissionStatus,
  { label: string; className: string }
> = {
  pending: {
    label: 'Pending',
    className: 'border-amber-500/50 bg-amber-500/10 text-amber-300',
  },
  needs_changes: {
    label: 'Changes Requested',
    className: 'border-accent-blue/60 bg-accent-blue/10 text-accent-blue',
  },
  approved: {
    label: 'Approved & Live',
    className: 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300',
  },
  rejected: {
    label: 'Rejected',
    className: 'border-red-400/50 bg-red-500/10 text-red-300',
  },
};

export function AdminSubmissionsTab({
  user,
  submissions,
  loading,
  onRefresh,
  onCatalogMutated,
}: AdminSubmissionsTabProps) {
  const [filter, setFilter] = useState<'all' | SellerSubmissionStatus>('all');
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [commissionById, setCommissionById] = useState<Record<string, string>>(
    {}
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmApproveId, setConfirmApproveId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const counts = useMemo(() => {
    const out = {
      all: submissions.length,
      pending: 0,
      needs_changes: 0,
      approved: 0,
      rejected: 0,
    };
    for (const s of submissions) {
      out[s.status] += 1;
    }
    return out;
  }, [submissions]);

  const filtered = useMemo(
    () =>
      filter === 'all'
        ? submissions
        : submissions.filter((s) => s.status === filter),
    [submissions, filter]
  );

  const getNote = (sub: SellerSubmission) =>
    notesById[sub.id] !== undefined ? notesById[sub.id] : sub.adminNote;

  const getCommission = (sub: SellerSubmission) => {
    const raw =
      commissionById[sub.id] !== undefined
        ? commissionById[sub.id]
        : String(sub.commissionPercent);
    const num = Number(raw);
    if (!Number.isFinite(num)) return sub.commissionPercent;
    return Math.min(50, Math.max(0, Math.round(num)));
  };

  const handleApproveAndPublish = async (sub: SellerSubmission) => {
    setBusyId(sub.id);
    setFeedback(null);
    try {
      const commissionPercent = getCommission(sub);
      const adminNote = getNote(sub);
      const res = await approveAndPublishSubmission(sub, user, {
        commissionPercent,
        adminNote,
      });
      setConfirmApproveId(null);
      await onRefresh();
      await onCatalogMutated();
      setFeedback({
        type: 'success',
        text: `Approved & published "${sub.title}" (${res.accessionCode}) live to the storefront with ${commissionPercent}% platform fee.`,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: `Could not approve and publish "${sub.title}". Please verify the download link starts with https:// and try again.`,
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleSetStatus = async (
    sub: SellerSubmission,
    nextStatus: 'needs_changes' | 'rejected'
  ) => {
    setBusyId(sub.id);
    setFeedback(null);
    try {
      const adminNote = getNote(sub);
      const commissionPercent = getCommission(sub);
      await moderateSellerSubmission(sub.id, user.uid, {
        status: nextStatus,
        adminNote,
        commissionPercent,
        approvedProductId: sub.approvedProductId,
      });
      await onRefresh();
      setFeedback({
        type: 'success',
        text:
          nextStatus === 'needs_changes'
            ? `Requested changes on "${sub.title}". The creator will see your feedback note in their portal.`
            : `Marked "${sub.title}" as not approved.`,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: `Could not update status for "${sub.title}".`,
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (sub: SellerSubmission) => {
    setBusyId(sub.id);
    setFeedback(null);
    try {
      await deleteSellerSubmission(sub.id);
      setConfirmDeleteId(null);
      await onRefresh();
      setFeedback({
        type: 'success',
        text: `Deleted submission "${sub.title}".`,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: `Could not delete "${sub.title}".`,
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mt-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-y border-frame py-5">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <p className="text-xs text-fg-muted">Awaiting Review</p>
            <p className="mt-1 font-serif text-3xl font-semibold text-amber-400 tabular-nums">
              {counts.pending}
            </p>
          </div>
          <div>
            <p className="text-xs text-fg-muted">Changes Requested</p>
            <p className="mt-1 font-serif text-3xl font-semibold text-accent-blue tabular-nums">
              {counts.needs_changes}
            </p>
          </div>
          <div>
            <p className="text-xs text-fg-muted">Approved &amp; Live</p>
            <p className="mt-1 font-serif text-3xl font-semibold text-accent-gold tabular-nums">
              {counts.approved}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void onRefresh()}
          disabled={loading}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-frame bg-panel px-4 py-2 text-xs font-medium text-fg hover:border-accent-gold disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Refresh Queue</span>
        </button>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-4 rounded-md border px-4 py-3 text-xs ${
            feedback.type === 'error'
              ? 'border-red-400/50 bg-red-500/10 text-fg'
              : 'border-accent-gold/60 bg-accent-gold/10 text-fg'
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.type === 'error' ? (
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-400"
                aria-hidden="true"
              />
            ) : (
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-accent-gold"
                aria-hidden="true"
              />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="shrink-0 font-semibold underline underline-offset-2 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['all', `All (${counts.all})`],
            ['pending', `Pending (${counts.pending})`],
            ['needs_changes', `Needs Changes (${counts.needs_changes})`],
            ['approved', `Approved (${counts.approved})`],
            ['rejected', `Rejected (${counts.rejected})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`min-h-[34px] rounded-md border px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
              filter === id
                ? 'border-accent-gold bg-cta text-cta-ink'
                : 'border-frame bg-panel text-fg-muted hover:text-fg'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-lg border border-frame bg-panel px-6 py-12 text-center text-sm text-fg-muted">
          Loading creator submissions...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-lg border border-frame bg-panel px-6 py-12 text-center">
          <Clock
            className="mx-auto h-7 w-7 text-accent-gold/70"
            aria-hidden="true"
          />
          <h2 className="mt-3 font-serif text-xl font-semibold text-fg">
            No submissions in this view
          </h2>
          <p className="mt-1 text-xs text-fg-muted">
            When creators submit digital products on the Sell Digital page, they
            appear here for manual review (sellers are informed approval can
            take 7+ days).
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {filtered.map((sub) => {
            const badge = STATUS_BADGES[sub.status];
            const commission = getCommission(sub);
            const fee = Math.round((sub.price * commission) / 100);
            const net = sub.price - fee;
            const isBusy = busyId === sub.id;
            const isConfirmApprove = confirmApproveId === sub.id;
            const isConfirmDelete = confirmDeleteId === sub.id;

            return (
              <article
                key={sub.id}
                className="rounded-lg border border-frame bg-panel p-6 space-y-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-frame pb-4">
                  <div className="flex items-start gap-4">
                    {sub.imageUrl && (
                      <img
                        src={sub.imageUrl}
                        alt={sub.imageAlt || sub.title}
                        className="h-20 w-20 shrink-0 rounded border border-frame object-cover"
                      />
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex rounded border px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        <span className="text-[11px] text-fg-muted">
                          {sub.category} · Digital only
                        </span>
                      </div>
                      <h3 className="mt-1.5 font-serif text-2xl font-semibold text-fg">
                        {sub.title}
                      </h3>
                      <p className="mt-0.5 text-xs text-fg-muted">
                        By <strong className="text-fg">{sub.sellerName}</strong>{' '}
                        {sub.createdAt ? `· Submitted ${sub.createdAt}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="text-right">
                    <p className="font-serif text-2xl font-semibold text-fg tabular-nums">
                      {formatNaira(sub.price)}
                    </p>
                    <p className="text-[11px] text-accent-gold tabular-nums">
                      Platform earns {formatNaira(fee)} ({commission}%)
                    </p>
                    <p className="text-[11px] text-fg-muted tabular-nums">
                      Creator payout {formatNaira(net)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                  <div className="space-y-3 text-xs lg:col-span-7">
                    <div>
                      <p className="font-semibold text-fg">Summary</p>
                      <p className="mt-0.5 leading-relaxed text-fg-muted">
                        {sub.shortDescription}
                      </p>
                    </div>
                    <div>
                      <p className="font-semibold text-fg">Full Description</p>
                      <p className="mt-0.5 whitespace-pre-line leading-relaxed text-fg-muted">
                        {sub.fullDescription}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-frame pt-3 text-fg-muted">
                      <span>
                        <strong className="text-fg">Format:</strong>{' '}
                        {sub.format}
                      </span>
                      <span>
                        <strong className="text-fg">Scope:</strong> {sub.scope}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 border-t border-frame pt-3">
                      <a
                        href={sub.deliveryUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 font-semibold text-accent-blue hover:text-fg"
                      >
                        <span>Inspect Primary File ({sub.fileLabel})</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                      {sub.secondaryUrl && (
                        <a
                          href={sub.secondaryUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 font-semibold text-accent-blue hover:text-fg"
                        >
                          <span>
                            Bonus: {sub.secondaryLabel || 'Second File'}
                          </span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                      {sub.previewUrl && (
                        <a
                          href={sub.previewUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 font-medium text-fg-muted hover:text-fg"
                        >
                          <span>Public Preview</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                    {sub.deliveryNote && (
                      <p className="text-fg-muted">
                        <strong className="text-fg">Buyer Note:</strong>{' '}
                        {sub.deliveryNote}
                      </p>
                    )}
                  </div>

                  {/* Private seller contact & payout info */}
                  <div className="space-y-2.5 rounded-md border border-frame bg-canvas p-4 text-xs lg:col-span-5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-accent-gold">
                      Private Seller &amp; Payout Details
                    </p>
                    <p className="flex items-center gap-2 text-fg">
                      <Mail className="h-3.5 w-3.5 shrink-0 text-accent-gold" aria-hidden="true" />
                      <span className="break-all">{sub.sellerEmail}</span>
                    </p>
                    <p className="flex items-center gap-2 text-fg">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-accent-blue" aria-hidden="true" />
                      <span>{sub.sellerPhone}</span>
                    </p>
                    <div className="border-t border-frame pt-2.5 space-y-1">
                      <p className="flex items-center gap-1.5 font-semibold text-fg">
                        <Banknote className="h-3.5 w-3.5 text-accent-gold" aria-hidden="true" />
                        <span>{sub.payoutBankName}</span>
                      </p>
                      <p className="font-mono text-sm font-semibold text-fg">
                        {sub.payoutAccountNumber}
                      </p>
                      <p className="text-fg-muted">{sub.payoutAccountName}</p>
                    </div>
                    {sub.approvedProductId && (
                      <p className="border-t border-frame pt-2 font-mono text-[11px] text-emerald-300">
                        Live product ID: {sub.approvedProductId}
                      </p>
                    )}
                  </div>
                </div>

                {/* Moderation controls */}
                <div className="space-y-4 border-t border-frame pt-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                    <div className="sm:col-span-3">
                      <label
                        htmlFor={`comm-${sub.id}`}
                        className="block text-[11px] font-semibold uppercase tracking-wider text-fg"
                      >
                        Platform Fee (%)
                      </label>
                      <input
                        id={`comm-${sub.id}`}
                        type="number"
                        min={0}
                        max={50}
                        value={
                          commissionById[sub.id] !== undefined
                            ? commissionById[sub.id]
                            : String(sub.commissionPercent)
                        }
                        onChange={(e) =>
                          setCommissionById((prev) => ({
                            ...prev,
                            [sub.id]: e.target.value,
                          }))
                        }
                        className="mt-1 min-h-[38px] w-full rounded-md border border-frame bg-canvas px-3 py-1.5 text-sm text-fg tabular-nums focus:border-accent-gold focus:outline-none"
                      />
                    </div>
                    <div className="sm:col-span-9">
                      <label
                        htmlFor={`note-${sub.id}`}
                        className="block text-[11px] font-semibold uppercase tracking-wider text-fg"
                      >
                        Review Note (Visible to Creator)
                      </label>
                      <input
                        id={`note-${sub.id}`}
                        type="text"
                        maxLength={800}
                        value={getNote(sub)}
                        onChange={(e) =>
                          setNotesById((prev) => ({
                            ...prev,
                            [sub.id]: e.target.value,
                          }))
                        }
                        placeholder="e.g. Link works great, approved! Or explain what needs fixing."
                        className="mt-1 min-h-[38px] w-full rounded-md border border-frame bg-canvas px-3 py-1.5 text-xs text-fg focus:border-accent-gold focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {isConfirmApprove ? (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleApproveAndPublish(sub)}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {isBusy
                                ? 'Publishing...'
                                : `Confirm Publish (${commission}% fee)`}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmApproveId(null)}
                            className="min-h-[38px] rounded-md border border-frame bg-panel-alt px-3 py-1.5 text-xs text-fg cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmApproveId(sub.id)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-cta px-4 py-1.5 text-xs font-semibold text-cta-ink hover:bg-cta-hover disabled:opacity-50 cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {sub.approvedProductId
                              ? 'Re-Publish Updates'
                              : 'Approve & Publish to Store'}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleSetStatus(sub, 'needs_changes')
                        }
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-accent-blue/60 bg-canvas px-3.5 py-1.5 text-xs font-semibold text-accent-blue hover:bg-accent-blue/10 disabled:opacity-50 cursor-pointer"
                      >
                        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Request Changes</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSetStatus(sub, 'rejected')}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-frame bg-canvas px-3.5 py-1.5 text-xs font-medium text-fg-muted hover:border-red-400 hover:text-red-400 disabled:opacity-50 cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Reject</span>
                      </button>
                    </div>

                    {isConfirmDelete ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDelete(sub)}
                          className="min-h-[34px] rounded-md bg-red-700 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[34px] rounded-md border border-frame bg-panel-alt px-3 py-1 text-xs text-fg cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(sub.id)}
                        aria-label={`Delete submission ${sub.title}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-frame bg-canvas text-fg-muted hover:border-red-400 hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
