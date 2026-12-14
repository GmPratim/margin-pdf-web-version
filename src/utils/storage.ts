import type {
  MarkStyle,
  MarkTool,
  RecentFileRecord,
  StoredDocumentState,
} from '../types/margin';

const DB_NAME = 'margin-pdf-workspace';
const DB_VERSION = 1;
const STORE_NAME = 'documents';

const PREFS_KEY = 'margin_preferences_v1';

export interface MarginPreferences {
  authorName: string;
  includeAuthor: boolean;
  strokeAssist: boolean;
  theme: 'light' | 'dark';
  customColors: string[];
  savedStyles: MarkStyle[];
  toolStyles?: Partial<Record<MarkTool, MarkStyle>>;
}

export const DEFAULT_PREFERENCES: MarginPreferences = {
  authorName: 'Reviewer',
  includeAuthor: true,
  strokeAssist: true,
  theme: 'light',
  customColors: [],
  savedStyles: [],
};

export function loadPreferences(): MarginPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      customColors: Array.isArray(parsed.customColors) ? parsed.customColors : [],
      savedStyles: Array.isArray(parsed.savedStyles) ? parsed.savedStyles : [],
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: MarginPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota errors
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveDocumentToDb(doc: StoredDocumentState): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(doc);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Gracefully skip persistence if browser blocks IndexedDB
  }
}

export async function loadDocumentFromDb(id: string): Promise<StoredDocumentState | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as StoredDocumentState) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function listRecentDocuments(): Promise<RecentFileRecord[]> {
  try {
    const db = await openDb();
    const docs = await new Promise<StoredDocumentState[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredDocumentState[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    return docs
      .map((d) => ({
        id: d.id,
        name: d.name,
        sizeBytes: d.sizeBytes,
        pageCount: d.pageCount,
        annotationCount: d.annotations?.length ?? 0,
        lastOpened: d.lastOpened,
        isSample: d.isSample,
      }))
      .sort((a, b) => b.lastOpened.localeCompare(a.lastOpened))
      .slice(0, 12);
  } catch {
    return [];
  }
}

export async function deleteDocumentFromDb(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function clearAllDocumentsFromDb(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatRelativeDate(iso: string): string {
  try {
    const date = new Date(iso);
    const diffMs = Date.now() - date.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}
