import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import {
  deleteProductReview,
  fetchAllReviewsForAdmin,
  updateProductReview,
} from '../lib/catalogService';
import type { ProductReview } from '../types/store';

interface AdminReviewsTabProps {
  onReviewsChanged: () => Promise<void>;
}

const REVIEWS_PER_PAGE = 9;

export function AdminReviewsTab({ onReviewsChanged }: AdminReviewsTabProps) {
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const loadReviews = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchAllReviewsForAdmin();
      setReviews(list);
    } catch {
      setFeedback({
        type: 'error',
        text: 'Could not load customer reviews right now.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  const handleUpdate = async (
    review: ProductReview,
    next: { status: 'pending' | 'approved'; verified: boolean },
    message: string
  ) => {
    setFeedback(null);
    try {
      await updateProductReview(review.id, next);
      await loadReviews();
      await onReviewsChanged();
      setFeedback({ type: 'success', text: message });
    } catch {
      setFeedback({
        type: 'error',
        text: 'Could not update this review right now.',
      });
    }
  };

  const handleDelete = async (review: ProductReview) => {
    setFeedback(null);
    try {
      await deleteProductReview(review.id);
      setConfirmDeleteId(null);
      await loadReviews();
      await onReviewsChanged();
      setFeedback({
        type: 'success',
        text: `Deleted review by ${review.authorName}.`,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: 'Could not delete this review right now.',
      });
    }
  };

  const pendingCount = useMemo(
    () => reviews.filter((r) => r.status === 'pending').length,
    [reviews]
  );
  const approvedCount = reviews.length - pendingCount;

  const filteredReviews = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reviews.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.productName.toLowerCase().includes(q) ||
        r.authorName.toLowerCase().includes(q) ||
        r.comment.toLowerCase().includes(q) ||
        (r.orderRef ?? '').toLowerCase().includes(q)
      );
    });
  }, [reviews, statusFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredReviews.length / REVIEWS_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const pagedReviews = useMemo(() => {
    const start = (currentPage - 1) * REVIEWS_PER_PAGE;
    return filteredReviews.slice(start, start + REVIEWS_PER_PAGE);
  }, [filteredReviews, currentPage]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, searchQuery]);

  return (
    <div className="mt-8 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-frame pb-4">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-fg">
            Customer Reviews ({reviews.length})
          </h2>
          <p className="mt-1 text-xs text-fg-muted">
            New reviews stay hidden until you approve them. Mark real buyers as{' '}
            <strong className="text-fg">Verified Buyer</strong> to boost trust.
          </p>
        </div>
        {pendingCount > 0 && (
          <span className="rounded-md border border-accent-gold/60 bg-accent-gold/10 px-3 py-1 text-xs font-semibold text-accent-gold tabular-nums">
            {pendingCount} waiting for approval
          </span>
        )}
      </div>

      {reviews.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All (${reviews.length})` },
                { id: 'pending', label: `Pending (${pendingCount})` },
                { id: 'approved', label: `Live (${approvedCount})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  statusFilter === opt.id
                    ? 'bg-cta text-cta-ink'
                    : 'border border-frame bg-panel text-fg-muted hover:text-fg'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, product, or ref..."
              className="min-h-[36px] w-full rounded-md border border-frame bg-canvas pl-8 pr-3 py-1.5 text-xs text-fg focus:border-accent-gold focus:outline-none"
            />
          </div>
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-2 rounded-md border px-4 py-3 text-xs ${
            feedback.type === 'error'
              ? 'border-red-400/50 bg-red-500/10 text-fg'
              : 'border-accent-gold/50 bg-accent-gold/10 text-fg'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-accent-gold" aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-frame bg-panel p-8 text-center text-sm text-fg-muted">
          Loading reviews...
        </div>
      ) : reviews.length === 0 ? (
        <div className="rounded-lg border border-frame bg-panel p-10 text-center">
          <Star className="mx-auto h-7 w-7 text-accent-gold" aria-hidden="true" />
          <p className="mt-3 font-serif text-xl font-semibold text-fg">
            No reviews submitted yet
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-fg-muted">
            When customers submit a rating from any product page, it will appear
            here for your approval before going live.
          </p>
        </div>
      ) : filteredReviews.length === 0 ? (
        <div className="rounded-lg border border-frame bg-panel p-8 text-center text-xs text-fg-muted">
          No reviews match your current filter or search.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {pagedReviews.map((review) => {
              const confirming = confirmDeleteId === review.id;
              const isExpanded = Boolean(expandedIds[review.id]);
              const isLong = review.comment.length > 130;
              return (
                <article
                  key={review.id}
                  className="flex flex-col justify-between rounded-lg border border-frame bg-panel p-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-0.5 text-accent-gold">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star
                            key={n}
                            className={`h-3 w-3 ${n <= review.rating ? 'fill-current' : 'opacity-25'}`}
                            aria-hidden="true"
                          />
                        ))}
                      </span>
                      {review.status === 'approved' ? (
                        <span className="rounded border border-accent-gold/50 bg-accent-gold/10 px-1.5 py-0.5 text-[10px] font-semibold text-accent-gold">
                          Live
                        </span>
                      ) : (
                        <span className="rounded border border-amber-500/50 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                          Pending
                        </span>
                      )}
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-fg">
                        {review.authorName}
                      </span>
                      {review.verified && (
                        <span className="inline-flex items-center gap-0.5 rounded border border-accent-blue/50 bg-accent-blue/10 px-1.5 py-0.5 text-[10px] font-semibold text-accent-blue">
                          <BadgeCheck className="h-2.5 w-2.5" aria-hidden="true" />
                          Verified
                        </span>
                      )}
                    </div>

                    <p className="mt-1 truncate text-[11px] text-fg-muted">
                      On: <strong className="text-fg">{review.productName}</strong>
                    </p>
                    {(review.orderRef || review.createdAt) && (
                      <p className="mt-0.5 truncate text-[10px] text-fg-muted">
                        {review.orderRef ? (
                          <span className="font-mono text-accent-gold">
                            {review.orderRef}
                          </span>
                        ) : null}
                        {review.orderRef && review.createdAt ? ' · ' : ''}
                        {review.createdAt ?? ''}
                      </p>
                    )}

                    <p
                      className={`mt-2 text-xs leading-relaxed text-fg ${
                        isExpanded ? '' : 'line-clamp-3'
                      }`}
                    >
                      {review.comment}
                    </p>
                    {isLong && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedIds((prev) => ({
                            ...prev,
                            [review.id]: !prev[review.id],
                          }))
                        }
                        className="mt-1 text-[11px] font-semibold text-accent-gold hover:underline cursor-pointer"
                      >
                        {isExpanded ? 'Show less' : 'Read more'}
                      </button>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-frame/70 pt-3">
                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdate(
                          review,
                          {
                            status: review.status === 'approved' ? 'pending' : 'approved',
                            verified: review.verified,
                          },
                          review.status === 'approved'
                            ? `Hidden review by ${review.authorName}.`
                            : `Approved review by ${review.authorName}. It is now live.`
                        )
                      }
                      className="inline-flex min-h-[32px] flex-1 items-center justify-center gap-1 rounded-md border border-frame bg-canvas px-2.5 py-1 text-[11px] font-semibold text-fg hover:border-accent-gold cursor-pointer"
                    >
                      {review.status === 'approved' ? (
                        <>
                          <EyeOff className="h-3 w-3" aria-hidden="true" />
                          <span>Hide</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-3 w-3 text-accent-gold" aria-hidden="true" />
                          <span>Approve</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void handleUpdate(
                          review,
                          {
                            status: review.status,
                            verified: !review.verified,
                          },
                          !review.verified
                            ? `Marked ${review.authorName} as a Verified Buyer.`
                            : `Removed Verified Buyer badge from ${review.authorName}.`
                        )
                      }
                      className="inline-flex min-h-[32px] flex-1 items-center justify-center gap-1 rounded-md border border-frame bg-canvas px-2.5 py-1 text-[11px] font-medium text-fg-muted hover:border-accent-blue hover:text-fg cursor-pointer"
                    >
                      <BadgeCheck className="h-3 w-3 text-accent-blue" aria-hidden="true" />
                      <span>{review.verified ? 'Unverify' : 'Verify'}</span>
                    </button>

                    {confirming ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleDelete(review)}
                          className="min-h-[32px] rounded-md bg-red-700 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          Yes
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[32px] rounded-md border border-frame bg-panel-alt px-2.5 py-1 text-[11px] text-fg cursor-pointer"
                        >
                          No
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(review.id)}
                        aria-label={`Delete review by ${review.authorName}`}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-frame bg-canvas text-fg-muted hover:border-red-400 hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between gap-3 border-t border-frame pt-4 text-xs text-fg-muted">
              <span className="tabular-nums">
                Showing {(currentPage - 1) * REVIEWS_PER_PAGE + 1}–
                {Math.min(currentPage * REVIEWS_PER_PAGE, filteredReviews.length)} of{' '}
                {filteredReviews.length}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-frame bg-panel px-3 py-1 font-semibold text-fg hover:border-accent-gold disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Prev</span>
                </button>
                <span className="px-2 font-mono text-[11px] text-fg tabular-nums">
                  {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-frame bg-panel px-3 py-1 font-semibold text-fg hover:border-accent-gold disabled:opacity-40 cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
