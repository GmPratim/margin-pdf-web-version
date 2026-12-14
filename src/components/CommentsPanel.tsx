import React, { useMemo, useState } from 'react';
import {
  Filter,
  MessageSquare,
  Pencil,
  Reply,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  EMPTY_COMMENT_FILTER,
  TOOL_META,
  type Annotation,
  type CommentFilter,
  type MarkTool,
} from '../types/margin';
import { filterComments } from '../utils/pdfGeometry';
import { formatRelativeDate } from '../utils/storage';

interface CommentsPanelProps {
  annotations: Annotation[];
  selectedAnnotationId: string | null;
  filter: CommentFilter;
  onChangeFilter: (next: CommentFilter) => void;
  onJumpToAnnotation: (ann: Annotation) => void;
  onEditAnnotation: (ann: Annotation) => void;
  onDeleteAnnotation: (id: string) => void;
  onAddReply: (annotationId: string, text: string) => void;
  onDeleteReply: (annotationId: string, replyId: string) => void;
  onClose: () => void;
}

export const CommentsPanel: React.FC<CommentsPanelProps> = ({
  annotations,
  selectedAnnotationId,
  filter,
  onChangeFilter,
  onJumpToAnnotation,
  onEditAnnotation,
  onDeleteAnnotation,
  onAddReply,
  onDeleteReply,
  onClose,
}) => {
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');

  const filtered = useMemo(() => filterComments(annotations, filter), [annotations, filter]);

  const distinctTools = useMemo(
    () => Array.from(new Set(annotations.map((a) => a.tool))),
    [annotations]
  );
  const distinctPages = useMemo(
    () => Array.from(new Set(annotations.map((a) => a.page))).sort((a, b) => a - b),
    [annotations]
  );
  const distinctColors = useMemo(
    () => Array.from(new Set(annotations.map((a) => a.style.color.toLowerCase()))),
    [annotations]
  );
  const distinctAuthors = useMemo(() => {
    const set = new Set<string>();
    for (const a of annotations) {
      set.add(a.author);
      for (const r of a.replies) set.add(r.author);
    }
    return Array.from(set).sort();
  }, [annotations]);

  const hasActiveFilters =
    filter.tool !== 'all' ||
    filter.color !== 'all' ||
    filter.page !== 'all' ||
    filter.author !== 'all' ||
    filter.search.trim() !== '';

  const submitReply = (annId: string) => {
    const trimmed = replyDraft.trim();
    if (!trimmed) return;
    onAddReply(annId, trimmed);
    setReplyDraft('');
    setReplyingId(null);
  };

  return (
    <aside
      aria-label="Comments and review threads"
      className="flex h-full w-[296px] shrink-0 flex-col border-l border-slate-200 bg-[#FAFAFB] dark:border-white/[0.08] dark:bg-[#1A1D24]"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3 dark:border-white/[0.07]">
        <div className="flex items-baseline gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Comments</h2>
          <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
            {filtered.length}
            {filtered.length !== annotations.length ? ` / ${annotations.length}` : ''}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setFiltersExpanded((v) => !v)}
            aria-label="Toggle comment filters"
            aria-expanded={filtersExpanded}
            className={`rounded-md p-1.5 transition-colors ${
              filtersExpanded || hasActiveFilters
                ? 'bg-indigo-600/12 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
                : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10'
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comments panel"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Search & Filter Drawer */}
      <div className="border-b border-slate-200/80 p-3 dark:border-white/[0.07]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={filter.search}
            onChange={(e) => onChangeFilter({ ...filter, search: e.target.value })}
            placeholder="Search comments or replies..."
            aria-label="Search comments"
            className="h-8 w-full rounded-md border border-slate-200 bg-white pl-8 pr-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-white/10 dark:bg-[#232732] dark:text-slate-100"
          />
        </div>

        {filtersExpanded && (
          <div className="mt-2.5 space-y-2 pt-1 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Filter by tool"
                value={filter.tool}
                onChange={(e) =>
                  onChangeFilter({
                    ...filter,
                    tool: e.target.value as CommentFilter['tool'],
                  })
                }
                className="h-7 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 dark:border-white/10 dark:bg-[#232732] dark:text-slate-200"
              >
                <option value="all">All tools</option>
                {distinctTools.map((t) => (
                  <option key={t} value={t}>
                    {TOOL_META[t as MarkTool].label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by page"
                value={filter.page === 'all' ? 'all' : String(filter.page)}
                onChange={(e) =>
                  onChangeFilter({
                    ...filter,
                    page: e.target.value === 'all' ? 'all' : Number(e.target.value),
                  })
                }
                className="h-7 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 dark:border-white/10 dark:bg-[#232732] dark:text-slate-200"
              >
                <option value="all">All pages</option>
                {distinctPages.map((p) => (
                  <option key={p} value={p}>
                    Page {p}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Filter by author"
                value={filter.author}
                onChange={(e) => onChangeFilter({ ...filter, author: e.target.value })}
                className="h-7 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 dark:border-white/10 dark:bg-[#232732] dark:text-slate-200"
              >
                <option value="all">All authors</option>
                {distinctAuthors.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by color"
                value={filter.color}
                onChange={(e) => onChangeFilter({ ...filter, color: e.target.value })}
                className="h-7 rounded border border-slate-200 bg-white px-2 text-xs text-slate-700 dark:border-white/10 dark:bg-[#232732] dark:text-slate-200"
              >
                <option value="all">All colors</option>
                {distinctColors.map((c) => (
                  <option key={c} value={c}>
                    {c.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => onChangeFilter(EMPTY_COMMENT_FILTER)}
                className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              >
                Clear Filters
              </button>
            )}
          </div>
        )}
      </div>

      {/* Thread List */}
      <div className="flex-1 overflow-y-auto p-3">
        {filtered.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-4 text-center">
            <MessageSquare className="h-7 w-7 stroke-[1.5] text-slate-300 dark:text-slate-600" />
            <p className="mt-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              {annotations.length === 0 ? 'No annotations yet' : 'No matching comments'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {annotations.length === 0
                ? 'Highlight text, drop a sticky note, or draw on the page to start a review.'
                : 'Try adjusting your search or filter criteria.'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => onChangeFilter(EMPTY_COMMENT_FILTER)}
                className="mt-3 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
              >
                Clear Filters
              </button>
            )}
          </div>
        ) : (
          <ul className="space-y-2.5" aria-label="Annotation comments">
            {filtered.map((item) => {
              const isSelected = item.id === selectedAnnotationId;
              const meta = TOOL_META[item.tool];
              return (
                <li
                  key={item.id}
                  className={`rounded-lg border p-3 transition-colors ${
                    isSelected
                      ? 'border-indigo-400 bg-indigo-50/50 dark:border-indigo-500/60 dark:bg-indigo-500/10'
                      : 'border-slate-200/90 bg-white hover:border-slate-300 dark:border-white/[0.08] dark:bg-[#222630]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onJumpToAnnotation(item)}
                    className="block w-full text-left focus-visible:outline-none"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/15"
                          style={{ backgroundColor: item.style.color }}
                        />
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {meta.label}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        p. {item.page}
                      </span>
                    </div>

                    {item.quote && (
                      <p className="mt-2 line-clamp-3 rounded bg-slate-100/80 px-2 py-1 text-[11px] italic text-slate-600 dark:bg-white/[0.05] dark:text-slate-300">
                        “{item.quote}”
                      </p>
                    )}

                    {item.text && (
                      <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-800 dark:text-slate-100">
                        {item.text}
                      </p>
                    )}

                    <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="truncate">{item.author}</span>
                      <span>{formatRelativeDate(item.updatedAt)}</span>
                    </div>
                  </button>

                  {/* Replies */}
                  {item.replies.length > 0 && (
                    <div className="mt-2.5 space-y-2 border-t border-slate-100 pt-2.5 dark:border-white/[0.07]">
                      {item.replies.map((reply) => (
                        <div
                          key={reply.id}
                          className="group rounded bg-slate-50 px-2.5 py-1.5 text-xs dark:bg-white/[0.04]"
                        >
                          <div className="flex items-center justify-between gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              {reply.author}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span>{formatRelativeDate(reply.createdAt)}</span>
                              <button
                                type="button"
                                aria-label="Delete reply"
                                onClick={() => onDeleteReply(item.id, reply.id)}
                                className="opacity-0 transition-opacity hover:text-rose-600 group-hover:opacity-100 focus-visible:opacity-100"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                          <p className="mt-0.5 whitespace-pre-wrap text-xs text-slate-800 dark:text-slate-200">
                            {reply.text}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Reply Composer */}
                  {replyingId === item.id ? (
                    <div className="mt-2.5 space-y-1.5 border-t border-slate-100 pt-2.5 dark:border-white/[0.07]">
                      <input
                        autoFocus
                        type="text"
                        value={replyDraft}
                        onChange={(e) => setReplyDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') submitReply(item.id);
                          if (e.key === 'Escape') {
                            setReplyingId(null);
                            setReplyDraft('');
                          }
                        }}
                        placeholder="Write a reply..."
                        aria-label="Reply text"
                        className="h-7 w-full rounded border border-slate-200 bg-slate-50 px-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-white/15 dark:bg-slate-900 dark:text-slate-100"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setReplyingId(null);
                            setReplyDraft('');
                          }}
                          className="rounded px-2 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => submitReply(item.id)}
                          className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-indigo-700"
                        >
                          <Send className="h-2.5 w-2.5" />
                          Post
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] dark:border-white/[0.07]">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setReplyingId(item.id);
                            setReplyDraft('');
                          }}
                          className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-300"
                        >
                          <Reply className="h-3 w-3" />
                          Reply
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditAnnotation(item)}
                          className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-300"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </button>
                      </div>
                      <button
                        type="button"
                        aria-label={`Delete ${meta.label} on page ${item.page}`}
                        onClick={() => onDeleteAnnotation(item.id)}
                        className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
};
