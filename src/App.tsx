import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ChevronDown,
  ChevronUp,
  FileText,
  FolderOpen,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import {
  DEFAULT_TYPOGRAPHY,
  EMPTY_COMMENT_FILTER,
  TOOL_META,
  TOOL_ORDER,
  createInitialToolStyles,
  type Annotation,
  type CommentFilter,
  type InteractionMode,
  type MarkStyle,
  type MarkTool,
  type OutlineItem,
  type RecentFileRecord,
  type RichRunStyle,
  type SearchMatch,
  type ViewLayout,
} from './types/margin';
import {
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
  type HistoryState,
} from './utils/pdfGeometry';
import {
  applyAlignmentToRange,
  applyStyleToAll,
  getAnnotationRichText,
  richTextToPlainText,
} from './utils/richText';
import { exportAnnotatedPdf, generateSamplePdf } from './utils/pdfExport';
import { loadPdfDocument, PdfLoadError, searchPdfDocument } from './utils/pdfLoader';
import {
  clearAllDocumentsFromDb,
  deleteDocumentFromDb,
  listRecentDocuments,
  loadDocumentFromDb,
  loadPreferences,
  saveDocumentToDb,
  savePreferences,
  type MarginPreferences,
} from './utils/storage';
import { WelcomeView } from './components/WelcomeView';
import { TopNavBar } from './components/TopNavBar';
import { MarkupBar } from './components/MarkupBar';
import { NavigationSidebar } from './components/NavigationSidebar';
import { StyleInspector } from './components/StyleInspector';
import { CommentsPanel } from './components/CommentsPanel';
import { PdfPageView } from './components/PdfPageView';
import { LockDialog } from './components/LockDialog';
import { SettingsModal } from './components/SettingsModal';
import { MarginIcon } from './components/MarginIcon';

interface DocumentTab {
  id: string;
  docId: string;
  name: string;
  sizeBytes: number;
  isSample?: boolean;
  pdfData: ArrayBuffer;
  pdfDoc: PDFDocumentProxy | null;
  pageCount: number;
  outline: OutlineItem[];
  locked: boolean;
  lockError?: string;
  currentPage: number;
  zoom: number;
  atFitWidth: boolean;
  layout: ViewLayout;
  bookmarks: number[];
  history: HistoryState;
  selectedAnnotationId: string | null;
  editingAnnotationId: string | null;
}

const WELCOME_TAB_ID = '__welcome__';

export default function App() {
  const [prefs, setPrefs] = useState<MarginPreferences>(() => loadPreferences());
  const [toolStyles, setToolStyles] = useState<Record<MarkTool, MarkStyle>>(() => {
    const base = createInitialToolStyles();
    const saved = loadPreferences().toolStyles;
    if (saved) {
      for (const k of TOOL_ORDER) {
        if (saved[k]) base[k] = { ...base[k], ...saved[k] };
      }
    }
    return base;
  });

  const [tabs, setTabs] = useState<DocumentTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>(WELCOME_TAB_ID);
  const [recentFiles, setRecentFiles] = useState<RecentFileRecord[]>([]);
  const [loadingSample, setLoadingSample] = useState(false);

  // Workspace chrome state
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [activeTool, setActiveTool] = useState<MarkTool | null>(null);
  const [interactionMode, setInteractionMode] = useState<InteractionMode>('select');
  const [spacePanning, setSpacePanning] = useState(false);
  const [commentFilter, setCommentFilter] = useState<CommentFilter>(EMPTY_COMMENT_FILTER);

  // Search state
  const [searchVisible, setSearchVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState<SearchMatch[]>([]);
  const [matchIndex, setMatchIndex] = useState(0);
  const [searching, setSearching] = useState(false);

  // Export & Settings & Toast
  const [exporting, setExporting] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const panDragRef = useRef<{ x: number; y: number; scrollLeft: number; scrollTop: number } | null>(
    null
  );

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? null,
    [tabs, activeTabId]
  );

  const showToast = useCallback((msg: string) => {
    setStatusMessage(msg);
  }, []);

  useEffect(() => {
    if (!statusMessage) return;
    const t = setTimeout(() => setStatusMessage(null), 3200);
    return () => clearTimeout(t);
  }, [statusMessage]);

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    savePreferences({ ...prefs, toolStyles });
  }, [prefs, toolStyles]);

  const updatePrefs = useCallback((patch: Partial<MarginPreferences>) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
  }, []);

  const refreshRecentFiles = useCallback(async () => {
    const list = await listRecentDocuments();
    setRecentFiles(list);
  }, []);

  useEffect(() => {
    refreshRecentFiles();
  }, [refreshRecentFiles]);

  // Helper to update the currently active tab
  const mutateActiveTab = useCallback(
    (updater: (tab: DocumentTab) => DocumentTab) => {
      setTabs((prev) => prev.map((t) => (t.id === activeTabId ? updater(t) : t)));
    },
    [activeTabId]
  );

  // Persist active document changes into IndexedDB (debounced)
  useEffect(() => {
    if (!activeTab || activeTab.locked || !activeTab.pdfDoc) return;
    const timer = setTimeout(async () => {
      await saveDocumentToDb({
        id: activeTab.docId,
        name: activeTab.name,
        sizeBytes: activeTab.sizeBytes,
        pageCount: activeTab.pageCount,
        lastOpened: new Date().toISOString(),
        isSample: activeTab.isSample,
        pdfData: activeTab.pdfData,
        annotations: activeTab.history.present.annotations,
        rotations: activeTab.history.present.rotations,
        bookmarks: activeTab.bookmarks,
      });
      refreshRecentFiles();
    }, 350);
    return () => clearTimeout(timer);
  }, [
    activeTab?.docId,
    activeTab?.history.present,
    activeTab?.bookmarks,
    activeTab?.pageCount,
    activeTab?.locked,
    refreshRecentFiles,
  ]);

  // Open raw PDF bytes into a new or existing tab
  const openPdfBuffer = useCallback(
    async (opts: {
      docId: string;
      name: string;
      sizeBytes: number;
      pdfData: ArrayBuffer;
      annotations?: Annotation[];
      rotations?: Record<number, number>;
      bookmarks?: number[];
      isSample?: boolean;
      password?: string;
    }) => {
      // If already open in a tab, focus it
      const existing = tabs.find((t) => t.docId === opts.docId);
      if (existing && !opts.password) {
        setActiveTabId(existing.id);
        return;
      }

      const tabId = existing?.id ?? `tab-${crypto.randomUUID().slice(0, 8)}`;
      const isNarrow = typeof window !== 'undefined' && window.innerWidth < 768;
      const defaultZoom = isNarrow
        ? Math.max(0.45, Math.min(0.85, +((window.innerWidth - 36) / 612).toFixed(2)))
        : 1.1;
      try {
        const loaded = await loadPdfDocument(opts.pdfData, opts.password);
        const newTab: DocumentTab = {
          id: tabId,
          docId: opts.docId,
          name: opts.name,
          sizeBytes: opts.sizeBytes,
          isSample: opts.isSample,
          pdfData: opts.pdfData,
          pdfDoc: loaded.pdfDoc,
          pageCount: loaded.pageCount,
          outline: loaded.outline,
          locked: false,
          currentPage: 1,
          zoom: defaultZoom,
          atFitWidth: isNarrow,
          layout: 'continuous',
          bookmarks: opts.bookmarks ?? [],
          history: createHistory({
            annotations: opts.annotations ?? [],
            rotations: opts.rotations ?? {},
          }),
          selectedAnnotationId: null,
          editingAnnotationId: null,
        };

        setTabs((prev) =>
          existing ? prev.map((t) => (t.id === existing.id ? newTab : t)) : [...prev, newTab]
        );
        setActiveTabId(tabId);
        setSearchVisible(false);
        setSearchQuery('');
        setSearchMatches([]);

        await saveDocumentToDb({
          id: opts.docId,
          name: opts.name,
          sizeBytes: opts.sizeBytes,
          pageCount: loaded.pageCount,
          lastOpened: new Date().toISOString(),
          isSample: opts.isSample,
          pdfData: opts.pdfData,
          annotations: opts.annotations ?? [],
          rotations: opts.rotations ?? {},
          bookmarks: opts.bookmarks ?? [],
        });
        refreshRecentFiles();
      } catch (err) {
        if (
          err instanceof PdfLoadError &&
          (err.code === 'PASSWORD_REQUIRED' || err.code === 'INVALID_PASSWORD')
        ) {
          const lockedTab: DocumentTab = {
            id: tabId,
            docId: opts.docId,
            name: opts.name,
            sizeBytes: opts.sizeBytes,
            pdfData: opts.pdfData,
            pdfDoc: null,
            pageCount: 0,
            outline: [],
            locked: true,
            lockError: err.code === 'INVALID_PASSWORD' ? err.message : undefined,
            currentPage: 1,
            zoom: 1.1,
            atFitWidth: false,
            layout: 'continuous',
            bookmarks: [],
            history: createHistory({ annotations: [], rotations: {} }),
            selectedAnnotationId: null,
            editingAnnotationId: null,
          };
          setTabs((prev) =>
            existing ? prev.map((t) => (t.id === existing.id ? lockedTab : t)) : [...prev, lockedTab]
          );
          setActiveTabId(tabId);
        } else {
          showToast('Could not open that PDF. Please verify the file is a valid PDF.');
        }
      }
    },
    [tabs, refreshRecentFiles, showToast]
  );

  const handleFilesSelected = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files).filter(
        (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
      );
      if (list.length === 0) {
        showToast('Choose a file ending in .pdf');
        return;
      }
      for (const file of list) {
        const buffer = await file.arrayBuffer();
        const docId = `file-${file.name}-${file.size}-${file.lastModified}`;
        const existingStored = await loadDocumentFromDb(docId);
        await openPdfBuffer({
          docId,
          name: file.name,
          sizeBytes: file.size,
          pdfData: buffer,
          annotations: existingStored?.annotations ?? [],
          rotations: existingStored?.rotations ?? {},
          bookmarks: existingStored?.bookmarks ?? [],
        });
      }
    },
    [openPdfBuffer, showToast]
  );

  const handleOpenSample = useCallback(async () => {
    setLoadingSample(true);
    try {
      const sampleId = 'sample-margin-editorial-guide-v2';
      const stored = await loadDocumentFromDb(sampleId);
      if (stored) {
        await openPdfBuffer({
          docId: stored.id,
          name: stored.name,
          sizeBytes: stored.sizeBytes,
          pdfData: stored.pdfData,
          annotations: stored.annotations,
          rotations: stored.rotations,
          bookmarks: stored.bookmarks,
          isSample: true,
        });
      } else {
        const bytes = await generateSamplePdf();
        await openPdfBuffer({
          docId: sampleId,
          name: 'Margin-Editorial-Guide.pdf',
          sizeBytes: bytes.byteLength,
          pdfData: bytes,
          isSample: true,
        });
      }
    } finally {
      setLoadingSample(false);
    }
  }, [openPdfBuffer]);

  const handleOpenRecent = useCallback(
    async (id: string) => {
      const stored = await loadDocumentFromDb(id);
      if (!stored) {
        showToast('That recent file is no longer cached.');
        refreshRecentFiles();
        return;
      }
      await openPdfBuffer({
        docId: stored.id,
        name: stored.name,
        sizeBytes: stored.sizeBytes,
        pdfData: stored.pdfData,
        annotations: stored.annotations,
        rotations: stored.rotations,
        bookmarks: stored.bookmarks,
        isSample: stored.isSample,
      });
    },
    [openPdfBuffer, refreshRecentFiles, showToast]
  );

  // Support ?autostart=1 to jump directly into the sample PDF workspace
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' && tabs.length === 0) {
      handleOpenSample();
    }
    // Run only once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const closeTab = useCallback(
    (tabId: string) => {
      setTabs((prev) => {
        const next = prev.filter((t) => t.id !== tabId);
        if (activeTabId === tabId) {
          setActiveTabId(next.length > 0 ? next[next.length - 1].id : WELCOME_TAB_ID);
        }
        return next;
      });
    },
    [activeTabId]
  );

  // Scroll to page in continuous mode or set page in single/spread mode
  const goToPage = useCallback(
    (pageNumber: number) => {
      if (!activeTab) return;
      const clamped = Math.max(1, Math.min(activeTab.pageCount, pageNumber));
      mutateActiveTab((t) => ({ ...t, currentPage: clamped }));
      if (activeTab.layout === 'continuous' && viewportRef.current) {
        const el = viewportRef.current.querySelector(`[data-page-number="${clamped}"]`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    },
    [activeTab, mutateActiveTab]
  );

  // Track visible page on scroll in continuous mode
  const handleViewportScroll = useCallback(() => {
    if (!activeTab || activeTab.layout !== 'continuous' || !viewportRef.current) return;
    const container = viewportRef.current;
    const containerTop = container.getBoundingClientRect().top;
    const pageEls = container.querySelectorAll<HTMLElement>('[data-page-number]');
    let bestPage = activeTab.currentPage;
    let bestDist = Infinity;
    pageEls.forEach((el) => {
      const rect = el.getBoundingClientRect();
      const dist = Math.abs(rect.top - containerTop - 24);
      if (dist < bestDist) {
        bestDist = dist;
        bestPage = Number(el.dataset.pageNumber);
      }
    });
    if (bestPage !== activeTab.currentPage) {
      mutateActiveTab((t) => ({ ...t, currentPage: bestPage }));
    }
  }, [activeTab, mutateActiveTab]);

  // Document Search effect
  useEffect(() => {
    if (!activeTab?.pdfDoc || !searchVisible) {
      setSearchMatches([]);
      setMatchIndex(0);
      setSearching(false);
      return;
    }
    const term = searchQuery.trim();
    if (!term) {
      setSearchMatches([]);
      setMatchIndex(0);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    setSearching(true);
    const timer = setTimeout(async () => {
      const matches = await searchPdfDocument(activeTab.pdfDoc!, term, controller.signal);
      if (controller.signal.aborted) return;
      setSearchMatches(matches);
      setMatchIndex(0);
      setSearching(false);
      if (matches.length > 0) {
        goToPage(matches[0].page);
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [activeTab?.pdfDoc, searchQuery, searchVisible]);

  const stepSearchMatch = useCallback(
    (delta: number) => {
      if (searchMatches.length === 0) return;
      const next = (matchIndex + delta + searchMatches.length) % searchMatches.length;
      setMatchIndex(next);
      goToPage(searchMatches[next].page);
    },
    [matchIndex, searchMatches, goToPage]
  );

  // Annotation mutations
  const selectedAnnotation = useMemo(() => {
    if (!activeTab?.selectedAnnotationId) return null;
    return (
      activeTab.history.present.annotations.find((a) => a.id === activeTab.selectedAnnotationId) ??
      null
    );
  }, [activeTab]);

  const inspectorTool: MarkTool | null = selectedAnnotation?.tool ?? activeTool;
  const activeStyle: MarkStyle = useMemo(() => {
    if (selectedAnnotation) return selectedAnnotation.style;
    if (activeTool) return toolStyles[activeTool];
    return toolStyles.highlight;
  }, [selectedAnnotation, activeTool, toolStyles]);

  const handleSelectTool = useCallback((tool: MarkTool) => {
    setActiveTool((prev) => {
      if (prev === tool) {
        setInspectorOpen(false);
        return null;
      }
      setInteractionMode('select');
      setInspectorOpen(true);
      return tool;
    });
  }, []);

  const handleSetInteractionMode = useCallback((mode: InteractionMode) => {
    setActiveTool(null);
    setInteractionMode(mode);
  }, []);

  const handleCreateAnnotation = useCallback(
    (ann: Annotation, openEditor = false) => {
      mutateActiveTab((t) => ({
        ...t,
        history: pushHistory(t.history, {
          annotations: [...t.history.present.annotations, ann],
          rotations: t.history.present.rotations,
        }),
        selectedAnnotationId: ann.id,
        editingAnnotationId: openEditor ? ann.id : null,
      }));
    },
    [mutateActiveTab]
  );

  const handleUpdateAnnotation = useCallback(
    (updated: Annotation, commitHistory = true) => {
      mutateActiveTab((t) => {
        const nextAnns = t.history.present.annotations.map((a) =>
          a.id === updated.id ? updated : a
        );
        const nextSnap = { annotations: nextAnns, rotations: t.history.present.rotations };
        return {
          ...t,
          history: commitHistory
            ? pushHistory(t.history, nextSnap)
            : { ...t.history, present: nextSnap },
        };
      });
    },
    [mutateActiveTab]
  );

  const handleDeleteAnnotations = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      const set = new Set(ids);
      mutateActiveTab((t) => ({
        ...t,
        history: pushHistory(t.history, {
          annotations: t.history.present.annotations.filter((a) => !set.has(a.id)),
          rotations: t.history.present.rotations,
        }),
        selectedAnnotationId:
          t.selectedAnnotationId && set.has(t.selectedAnnotationId)
            ? null
            : t.selectedAnnotationId,
        editingAnnotationId:
          t.editingAnnotationId && set.has(t.editingAnnotationId) ? null : t.editingAnnotationId,
      }));
    },
    [mutateActiveTab]
  );

  const handleStyleChange = useCallback(
    (nextStyle: MarkStyle) => {
      if (inspectorTool) {
        setToolStyles((prev) => ({ ...prev, [inspectorTool]: nextStyle }));
      }
      if (selectedAnnotation) {
        let nextRichText = selectedAnnotation.richText;
        let nextPlainText = selectedAnnotation.text;
        if (selectedAnnotation.tool === 'textBox') {
          const prevTypo = selectedAnnotation.style.typography ?? DEFAULT_TYPOGRAPHY;
          const nextTypo = nextStyle.typography ?? prevTypo;
          let doc = getAnnotationRichText(selectedAnnotation);
          const runPatch: Partial<RichRunStyle> = {};
          if (nextStyle.color !== selectedAnnotation.style.color) runPatch.color = nextStyle.color;
          if (nextStyle.opacity !== selectedAnnotation.style.opacity) runPatch.opacity = nextStyle.opacity;
          if (nextTypo.family !== prevTypo.family) runPatch.family = nextTypo.family;
          if (nextTypo.size !== prevTypo.size) runPatch.size = nextTypo.size;
          if (nextTypo.weight !== prevTypo.weight) runPatch.weight = nextTypo.weight;
          if (nextTypo.letterSpacing !== prevTypo.letterSpacing) {
            runPatch.letterSpacing = nextTypo.letterSpacing;
          }
          if (Object.keys(runPatch).length > 0) {
            doc = applyStyleToAll(doc, runPatch);
          }
          if (nextTypo.alignment !== prevTypo.alignment) {
            doc = applyAlignmentToRange(doc, 0, 0, nextTypo.alignment, true);
          }
          nextRichText = doc;
          nextPlainText = richTextToPlainText(doc);
        }

        handleUpdateAnnotation(
          {
            ...selectedAnnotation,
            style: nextStyle,
            text: nextPlainText,
            richText: nextRichText,
            updatedAt: new Date().toISOString(),
          },
          true
        );
      }
    },
    [inspectorTool, selectedAnnotation, handleUpdateAnnotation]
  );

  const handleRotateCurrentPage = useCallback(
    (clockwise: boolean) => {
      if (!activeTab) return;
      mutateActiveTab((t) => {
        const cur = t.history.present.rotations[t.currentPage] ?? 0;
        const nextAngle = (cur + (clockwise ? 90 : 270)) % 360;
        return {
          ...t,
          history: pushHistory(t.history, {
            annotations: t.history.present.annotations,
            rotations: { ...t.history.present.rotations, [t.currentPage]: nextAngle },
          }),
        };
      });
    },
    [activeTab, mutateActiveTab]
  );

  const handleToggleBookmark = useCallback(() => {
    if (!activeTab) return;
    mutateActiveTab((t) => {
      const exists = t.bookmarks.includes(t.currentPage);
      return {
        ...t,
        bookmarks: exists
          ? t.bookmarks.filter((p) => p !== t.currentPage)
          : [...t.bookmarks, t.currentPage].sort((a, b) => a - b),
      };
    });
  }, [activeTab, mutateActiveTab]);

  const handleUndo = useCallback(() => {
    mutateActiveTab((t) => ({ ...t, history: undoHistory(t.history), editingAnnotationId: null }));
  }, [mutateActiveTab]);

  const handleRedo = useCallback(() => {
    mutateActiveTab((t) => ({ ...t, history: redoHistory(t.history), editingAnnotationId: null }));
  }, [mutateActiveTab]);

  const handleToggleFit = useCallback(() => {
    if (!activeTab || !viewportRef.current) return;
    const containerW = viewportRef.current.clientWidth - 64;
    const targetScale = activeTab.atFitWidth
      ? 1.0
      : Math.min(2.2, Math.max(0.6, +(containerW / (activeTab.layout === 'spread' ? 1244 : 612)).toFixed(2)));
    mutateActiveTab((t) => ({
      ...t,
      zoom: targetScale,
      atFitWidth: !t.atFitWidth,
    }));
  }, [activeTab, mutateActiveTab]);

  const handleExportPdf = useCallback(async () => {
    if (!activeTab || activeTab.locked) return;
    setExporting(true);
    try {
      const bytes = await exportAnnotatedPdf(
        activeTab.pdfData,
        activeTab.history.present.annotations,
        activeTab.history.present.rotations
      );
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const baseName = activeTab.name.replace(/\.pdf$/i, '');
      a.href = url;
      a.download = `${baseName}-annotated.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`Saved ${baseName}-annotated.pdf`);
    } catch {
      showToast('Could not export PDF. Try saving a copy without encryption.');
    } finally {
      setExporting(false);
    }
  }, [activeTab, showToast]);

  const handleAddReply = useCallback(
    (annotationId: string, text: string) => {
      if (!activeTab) return;
      const target = activeTab.history.present.annotations.find((a) => a.id === annotationId);
      if (!target) return;
      const reply = {
        id: `reply-${crypto.randomUUID().slice(0, 8)}`,
        author: prefs.includeAuthor ? prefs.authorName.trim() || 'Reviewer' : 'Anonymous',
        text,
        createdAt: new Date().toISOString(),
      };
      handleUpdateAnnotation(
        {
          ...target,
          replies: [...target.replies, reply],
          updatedAt: new Date().toISOString(),
        },
        true
      );
    },
    [activeTab, prefs.authorName, prefs.includeAuthor, handleUpdateAnnotation]
  );

  const handleDeleteReply = useCallback(
    (annotationId: string, replyId: string) => {
      if (!activeTab) return;
      const target = activeTab.history.present.annotations.find((a) => a.id === annotationId);
      if (!target) return;
      handleUpdateAnnotation(
        {
          ...target,
          replies: target.replies.filter((r) => r.id !== replyId),
          updatedAt: new Date().toISOString(),
        },
        true
      );
    },
    [activeTab, handleUpdateAnnotation]
  );

  // Global keyboard shortcuts matching Margin README
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      const meta = e.metaKey || e.ctrlKey;

      if (meta && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        fileInputRef.current?.click();
        return;
      }

      if (!activeTab || activeTab.locked) return;

      if (meta && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSearchVisible(true);
        setTimeout(() => searchInputRef.current?.focus(), 40);
        return;
      }

      if (meta && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleExportPdf();
        return;
      }

      if (meta && e.key.toLowerCase() === 'z') {
        if (inInput) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (meta && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        mutateActiveTab((t) => ({ ...t, zoom: Math.min(3.5, +(t.zoom * 1.15).toFixed(2)) }));
        return;
      }
      if (meta && e.key === '-') {
        e.preventDefault();
        mutateActiveTab((t) => ({ ...t, zoom: Math.max(0.4, +(t.zoom / 1.15).toFixed(2)) }));
        return;
      }
      if (meta && e.key === '0') {
        e.preventDefault();
        handleToggleFit();
        return;
      }

      if (inInput || meta || e.altKey) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePanning(true);
        return;
      }

      if (e.key === 'Escape') {
        setActiveTool(null);
        setInteractionMode('select');
        mutateActiveTab((t) => ({ ...t, selectedAnnotationId: null, editingAnnotationId: null }));
        if (searchVisible) setSearchVisible(false);
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && activeTab.selectedAnnotationId) {
        e.preventDefault();
        handleDeleteAnnotations([activeTab.selectedAnnotationId]);
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'v') {
        handleSetInteractionMode('select');
        return;
      }
      if (key === 'a') {
        handleSetInteractionMode('move');
        return;
      }

      const matchedTool = TOOL_ORDER.find((t) => TOOL_META[t].shortcut.toLowerCase() === key);
      if (matchedTool) {
        e.preventDefault();
        handleSelectTool(matchedTool);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePanning(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    activeTab,
    searchVisible,
    handleExportPdf,
    handleUndo,
    handleRedo,
    handleToggleFit,
    handleDeleteAnnotations,
    handleSetInteractionMode,
    handleSelectTool,
    mutateActiveTab,
  ]);

  // Viewport drag-to-pan handlers
  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!spacePanning && interactionMode !== 'pan') return;
    if (!viewportRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    panDragRef.current = {
      x: e.clientX,
      y: e.clientY,
      scrollLeft: viewportRef.current.scrollLeft,
      scrollTop: viewportRef.current.scrollTop,
    };
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panDragRef.current || !viewportRef.current) return;
    viewportRef.current.scrollLeft = panDragRef.current.scrollLeft - (e.clientX - panDragRef.current.x);
    viewportRef.current.scrollTop = panDragRef.current.scrollTop - (e.clientY - panDragRef.current.y);
  };

  const handleViewportPointerUp = () => {
    panDragRef.current = null;
  };

  // Pages to display based on layout
  const visiblePages = useMemo(() => {
    if (!activeTab || !activeTab.pdfDoc) return [];
    if (activeTab.layout === 'continuous') {
      return Array.from({ length: activeTab.pageCount }, (_, i) => i + 1);
    }
    if (activeTab.layout === 'single') {
      return [activeTab.currentPage];
    }
    // Two-page spread
    const leftPage = activeTab.currentPage % 2 === 1 ? activeTab.currentPage : activeTab.currentPage - 1;
    const pages = [leftPage];
    if (leftPage + 1 <= activeTab.pageCount) pages.push(leftPage + 1);
    return pages;
  }, [activeTab?.pdfDoc, activeTab?.pageCount, activeTab?.layout, activeTab?.currentPage]);

  const effectiveAuthor = prefs.includeAuthor ? prefs.authorName.trim() || 'Reviewer' : 'Anonymous';

  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        if (activeTabId !== WELCOME_TAB_ID && e.dataTransfer.files?.length) {
          e.preventDefault();
          handleFilesSelected(e.dataTransfer.files);
        }
      }}
      className="flex h-screen w-screen flex-col overflow-hidden bg-[#F4F5F7] text-slate-900 dark:bg-[#14161A] dark:text-slate-100"
    >
      {/* Hidden native PDF file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        multiple
        aria-label="Upload PDF file"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleFilesSelected(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Top Window / Tab Chrome */}
      <header className="flex h-11 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-[#ECEDF1] px-3 dark:border-white/[0.08] dark:bg-[#16181E]">
        {/* Brand + Document Tabs */}
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTabId(WELCOME_TAB_ID)}
            className={`inline-flex h-8 shrink-0 items-center gap-2 rounded-md px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeTabId === WELCOME_TAB_ID
                ? 'bg-white text-slate-900 shadow-xs dark:bg-[#242834] dark:text-white'
                : 'text-slate-600 hover:bg-black/[0.05] hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/[0.06]'
            }`}
          >
            <MarginIcon size={18} />
            <span style={{ fontFamily: 'var(--font-display)' }}>Margin</span>
          </button>

          {tabs.map((tab) => {
            const active = tab.id === activeTabId;
            return (
              <div
                key={tab.id}
                className={`group flex h-8 max-w-[220px] shrink-0 items-center gap-1.5 rounded-md pl-2.5 pr-1.5 text-xs transition-colors ${
                  active
                    ? 'bg-white font-medium text-slate-900 shadow-xs dark:bg-[#242834] dark:text-white'
                    : 'text-slate-600 hover:bg-black/[0.05] dark:text-slate-400 dark:hover:bg-white/[0.06]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveTabId(tab.id)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-left"
                >
                  <FileText className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                  <span className="truncate">{tab.name}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Close ${tab.name}`}
                  onClick={() => closeTab(tab.id)}
                  className="rounded p-0.5 text-slate-400 hover:bg-slate-200/80 hover:text-slate-700 dark:hover:bg-white/15 dark:hover:text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Open another PDF"
            title="Open PDF (Cmd O)"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-black/[0.06] hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        {/* Right Utility Actions */}
        <div className="flex shrink-0 items-center gap-1.5">
          {activeTab && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="hidden h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-slate-600 hover:bg-black/[0.05] hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 sm:inline-flex whitespace-nowrap shrink-0"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Open PDF
            </button>
          )}
          <button
            type="button"
            onClick={() => updatePrefs({ theme: prefs.theme === 'dark' ? 'light' : 'dark' })}
            aria-label={prefs.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={prefs.theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-600 hover:bg-black/[0.06] hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10"
          >
            {prefs.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open Margin preferences"
            title="Preferences"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-600 hover:bg-black/[0.06] hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Content Area: Welcome Screen OR Active PDF Workspace */}
      {!activeTab ? (
        <WelcomeView
          recentFiles={recentFiles}
          loadingSample={loadingSample}
          onChooseFile={() => fileInputRef.current?.click()}
          onDropFiles={handleFilesSelected}
          onOpenSample={handleOpenSample}
          onOpenRecent={handleOpenRecent}
          onRemoveRecent={async (id) => {
            await deleteDocumentFromDb(id);
            refreshRecentFiles();
          }}
          onClearRecent={async () => {
            await clearAllDocumentsFromDb();
            refreshRecentFiles();
          }}
        />
      ) : activeTab.locked ? (
        <LockDialog
          fileName={activeTab.name}
          errorMessage={activeTab.lockError}
          onUnlock={(pw) =>
            openPdfBuffer({
              docId: activeTab.docId,
              name: activeTab.name,
              sizeBytes: activeTab.sizeBytes,
              pdfData: activeTab.pdfData,
              password: pw,
            })
          }
          onCancel={() => closeTab(activeTab.id)}
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Document Top Navigation Bar */}
          <TopNavBar
            sidebarOpen={sidebarOpen}
            inspectorOpen={inspectorOpen && Boolean(inspectorTool)}
            commentsOpen={commentsOpen}
            commentCount={activeTab.history.present.annotations.length}
            layout={activeTab.layout}
            zoom={activeTab.zoom}
            atFitWidth={activeTab.atFitWidth}
            page={activeTab.currentPage}
            pageCount={activeTab.pageCount}
            interactionMode={interactionMode}
            hasActiveTool={Boolean(activeTool)}
            spacePanning={spacePanning}
            searchVisible={searchVisible}
            isBookmarked={activeTab.bookmarks.includes(activeTab.currentPage)}
            canUndo={activeTab.history.past.length > 0}
            canRedo={activeTab.history.future.length > 0}
            exporting={exporting}
            onToggleSidebar={() => {
              if (inspectorOpen && inspectorTool) {
                setInspectorOpen(false);
                setSidebarOpen(true);
              } else {
                setSidebarOpen((v) => !v);
              }
            }}
            onChangeLayout={(layout) => mutateActiveTab((t) => ({ ...t, layout }))}
            onZoomChange={(zoom) => mutateActiveTab((t) => ({ ...t, zoom, atFitWidth: false }))}
            onToggleFit={handleToggleFit}
            onRotatePage={handleRotateCurrentPage}
            onGoToPage={goToPage}
            onSetInteractionMode={handleSetInteractionMode}
            onToggleSearch={() => {
              setSearchVisible((v) => {
                const next = !v;
                if (next) setTimeout(() => searchInputRef.current?.focus(), 40);
                else setSearchQuery('');
                return next;
              });
            }}
            onToggleBookmark={handleToggleBookmark}
            onToggleComments={() => setCommentsOpen((v) => !v)}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onExportPdf={handleExportPdf}
          />

          {/* Markup Toolstrip */}
          <MarkupBar
            activeTool={activeTool}
            inspectorOpen={inspectorOpen}
            toolStyles={toolStyles}
            onSelectTool={handleSelectTool}
            onToggleInspector={() => setInspectorOpen((v) => !v)}
          />

          {/* Conditional Find Bar */}
          {searchVisible && (
            <div className="flex items-center justify-end gap-2.5 border-b border-slate-200 bg-white px-4 py-1.5 text-xs dark:border-white/[0.08] dark:bg-[#1C1F26]">
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') stepSearchMatch(e.shiftKey ? -1 : 1);
                  if (e.key === 'Escape') {
                    setSearchVisible(false);
                    setSearchQuery('');
                  }
                }}
                placeholder="Find in document"
                aria-label="Find in document"
                className="h-7 w-56 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-white/15 dark:bg-slate-900 dark:text-slate-100"
              />
              {searchQuery.trim() !== '' && (
                <span className="min-w-[68px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {searching
                    ? 'Searching...'
                    : searchMatches.length === 0
                    ? 'No matches'
                    : `${matchIndex + 1} of ${searchMatches.length}`}
                </span>
              )}
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  disabled={searchMatches.length === 0}
                  onClick={() => stepSearchMatch(-1)}
                  aria-label="Previous match"
                  className="rounded p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-white/10"
                >
                  <ChevronUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={searchMatches.length === 0}
                  onClick={() => stepSearchMatch(1)}
                  aria-label="Next match"
                  className="rounded p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-white/10"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSearchVisible(false);
                  setSearchQuery('');
                }}
                className="rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/10"
              >
                Done
              </button>
            </div>
          )}

          {/* Workspace Body: Left Panel + Center PDF Canvas + Right Comments Panel */}
          <div className="relative flex min-h-0 flex-1 overflow-hidden">
            {/* Left Slot: Style Inspector OR Navigation Sidebar */}
            {inspectorOpen && inspectorTool ? (
              <div className="absolute inset-y-0 left-0 z-40 flex shadow-xl md:static md:z-auto md:shadow-none">
                <StyleInspector
                  tool={inspectorTool}
                  style={activeStyle}
                  selectedAnnotation={selectedAnnotation}
                  strokeAssist={prefs.strokeAssist}
                  customColors={prefs.customColors}
                  savedStyles={prefs.savedStyles}
                  onChangeStyle={handleStyleChange}
                  onToggleStrokeAssist={(enabled) => updatePrefs({ strokeAssist: enabled })}
                  onAddCustomColor={(hex) => {
                    if (!prefs.customColors.includes(hex)) {
                      updatePrefs({ customColors: [...prefs.customColors, hex] });
                    }
                  }}
                  onSaveStylePreset={(style) => {
                    updatePrefs({ savedStyles: [style, ...prefs.savedStyles].slice(0, 12) });
                    showToast('Style preset saved');
                  }}
                  onRemoveStylePreset={(idx) => {
                    updatePrefs({
                      savedStyles: prefs.savedStyles.filter((_, i) => i !== idx),
                    });
                  }}
                  onResetStyle={() => handleStyleChange({ ...TOOL_META[inspectorTool].initialStyle })}
                  onEditSelectedText={() => {
                    if (selectedAnnotation) {
                      mutateActiveTab((t) => ({ ...t, editingAnnotationId: selectedAnnotation.id }));
                    }
                  }}
                  onDeleteSelected={() => {
                    if (selectedAnnotation) handleDeleteAnnotations([selectedAnnotation.id]);
                  }}
                  onClose={() => setInspectorOpen(false)}
                />
              </div>
            ) : sidebarOpen && activeTab.pdfDoc ? (
              <div className="hidden md:flex">
                <NavigationSidebar
                  pdfDoc={activeTab.pdfDoc}
                  pageCount={activeTab.pageCount}
                  currentPage={activeTab.currentPage}
                  rotations={activeTab.history.present.rotations}
                  bookmarks={activeTab.bookmarks}
                  outline={activeTab.outline}
                  annotations={activeTab.history.present.annotations}
                  onGoToPage={goToPage}
                  onRemoveBookmark={(p) =>
                    mutateActiveTab((t) => ({
                      ...t,
                      bookmarks: t.bookmarks.filter((b) => b !== p),
                    }))
                  }
                />
              </div>
            ) : null}

            {/* Center PDF Canvas Viewport */}
            <main
              ref={viewportRef}
              onScroll={handleViewportScroll}
              onPointerDown={handleViewportPointerDown}
              onPointerMove={handleViewportPointerMove}
              onPointerUp={handleViewportPointerUp}
              onPointerCancel={handleViewportPointerUp}
              onClick={() => {
                if (activeTab.editingAnnotationId) {
                  const editing = activeTab.history.present.annotations.find(
                    (a) => a.id === activeTab.editingAnnotationId
                  );
                  if (editing?.tool === 'textBox') {
                    window.dispatchEvent(new CustomEvent('margin-commit-rich-text'));
                    return;
                  }
                }
                if (activeTab.selectedAnnotationId && !activeTab.editingAnnotationId) {
                  mutateActiveTab((t) => ({ ...t, selectedAnnotationId: null }));
                }
              }}
              className={`relative flex-1 overflow-auto bg-[#E9ECEF] px-3 py-5 dark:bg-[#111318] md:px-6 md:py-7 ${
                spacePanning || interactionMode === 'pan' ? 'cursor-grab active:cursor-grabbing' : ''
              }`}
            >
              {activeTab.pdfDoc && (
                <div
                  className={
                    activeTab.layout === 'spread'
                      ? 'mx-auto flex w-fit flex-row items-start justify-center gap-5'
                      : 'mx-auto flex w-fit flex-col items-center gap-6'
                  }
                >
                  {visiblePages.map((pageNum) => (
                    <PdfPageView
                      key={`${activeTab.id}-p-${pageNum}`}
                      pdfDoc={activeTab.pdfDoc!}
                      pageNumber={pageNum}
                      zoom={activeTab.zoom}
                      rotation={activeTab.history.present.rotations[pageNum] ?? 0}
                      activeTool={activeTool}
                      interactionMode={interactionMode}
                      spacePanning={spacePanning}
                      currentStyle={activeStyle}
                      strokeAssist={prefs.strokeAssist}
                      authorName={effectiveAuthor}
                      annotations={activeTab.history.present.annotations.filter(
                        (a) => a.page === pageNum
                      )}
                      selectedAnnotationId={activeTab.selectedAnnotationId}
                      editingAnnotationId={activeTab.editingAnnotationId}
                      searchMatches={searchMatches.filter((m) => m.page === pageNum)}
                      activeSearchMatchId={searchMatches[matchIndex]?.id ?? null}
                      onSelectAnnotation={(id) =>
                        mutateActiveTab((t) => ({ ...t, selectedAnnotationId: id }))
                      }
                      onStartEditAnnotation={(id) =>
                        mutateActiveTab((t) => ({ ...t, editingAnnotationId: id }))
                      }
                      onCreateAnnotation={handleCreateAnnotation}
                      onUpdateAnnotation={handleUpdateAnnotation}
                      onDeleteAnnotations={handleDeleteAnnotations}
                    />
                  ))}
                </div>
              )}
            </main>

            {/* Right Panel: Comments & Review Threads */}
            {commentsOpen && (
              <div className="absolute inset-y-0 right-0 z-40 flex shadow-xl md:static md:z-auto md:shadow-none">
                <CommentsPanel
                  annotations={activeTab.history.present.annotations}
                  selectedAnnotationId={activeTab.selectedAnnotationId}
                  filter={commentFilter}
                  onChangeFilter={setCommentFilter}
                  onJumpToAnnotation={(ann) => {
                    goToPage(ann.page);
                    mutateActiveTab((t) => ({ ...t, selectedAnnotationId: ann.id }));
                  }}
                  onEditAnnotation={(ann) => {
                    goToPage(ann.page);
                    mutateActiveTab((t) => ({
                      ...t,
                      selectedAnnotationId: ann.id,
                      editingAnnotationId: ann.id,
                    }));
                  }}
                  onDeleteAnnotation={(id) => handleDeleteAnnotations([id])}
                  onAddReply={handleAddReply}
                  onDeleteReply={handleDeleteReply}
                  onClose={() => setCommentsOpen(false)}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Transient Notification Banner */}
      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-slate-200 bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-lg dark:border-white/15 dark:bg-white dark:text-slate-900"
        >
          {statusMessage}
        </div>
      )}

      {/* Preferences Modal */}
      {settingsOpen && (
        <SettingsModal
          prefs={prefs}
          onUpdatePrefs={updatePrefs}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
