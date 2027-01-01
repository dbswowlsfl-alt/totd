import { CHEERS, type Cheer } from "@/lib/cheers";

const META_KEY = "totd-cheer-library-v1";
const DB_NAME = "totd-cheers";
const STORE = "images";
export const CHEER_LIBRARY_EVENT = "totd-cheer-library";

export type CustomCheerMeta = {
  id: string;
  kind: "person" | "other";
  caption: string;
};

type LibraryMeta = {
  /** 기본 번들에서 뺀 id */
  removedBuiltinIds: string[];
  custom: CustomCheerMeta[];
};

function defaultMeta(): LibraryMeta {
  return { removedBuiltinIds: [], custom: [] };
}

function readMeta(): LibraryMeta {
  if (typeof window === "undefined") return defaultMeta();
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return defaultMeta();
    const parsed = JSON.parse(raw) as Partial<LibraryMeta>;
    return {
      removedBuiltinIds: Array.isArray(parsed.removedBuiltinIds)
        ? parsed.removedBuiltinIds.map(String)
        : [],
      custom: Array.isArray(parsed.custom)
        ? parsed.custom.filter(
            (c): c is CustomCheerMeta =>
              !!c &&
              typeof c.id === "string" &&
              (c.kind === "person" || c.kind === "other") &&
              typeof c.caption === "string",
          )
        : [],
    };
  } catch {
    return defaultMeta();
  }
}

function writeMeta(meta: LibraryMeta): void {
  localStorage.setItem(META_KEY, JSON.stringify(meta));
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("idb open failed"));
  });
}

async function idbPut(id: string, blob: Blob): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(blob, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("idb put failed"));
  });
  db.close();
}

async function idbGet(id: string): Promise<Blob | null> {
  const db = await openDb();
  const blob = await new Promise<Blob | null>((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).get(id);
    req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error("idb get failed"));
  });
  db.close();
  return blob;
}

async function idbDelete(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("idb delete failed"));
  });
  db.close();
}

const captionFor = (kind: "person" | "other") =>
  kind === "person" ? "얘보고힘내세요누나.." : "아좌잣!!!!!!";

/** 업로드 이미지를 작게 줄여 JPEG blob으로 */
export async function compressImageFile(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const max = 960;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas 없음");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/jpeg", 0.82),
  );
  if (!blob) throw new Error("이미지 변환 실패");
  return blob;
}

export type LibraryCheer = Cheer & {
  builtin: boolean;
};

/** 현재 풀에 있는 사진 (표시용 src — 커스텀은 blob URL) */
export async function listLibraryCheers(): Promise<LibraryCheer[]> {
  const meta = readMeta();
  const removed = new Set(meta.removedBuiltinIds);
  const builtins: LibraryCheer[] = CHEERS.filter((c) => !removed.has(c.id)).map(
    (c) => ({ ...c, builtin: true }),
  );

  const customs: LibraryCheer[] = [];
  for (const item of meta.custom) {
    const blob = await idbGet(item.id);
    if (!blob) continue;
    customs.push({
      id: item.id,
      src: URL.createObjectURL(blob),
      kind: item.kind,
      caption: item.caption || captionFor(item.kind),
      builtin: false,
    });
  }
  return [...builtins, ...customs];
}

/** pickCheer용 동기 스냅샷 — 커스텀 src는 dataURL 캐시 또는 builtin만 */
let cachedPool: Cheer[] | null = null;
const objectUrlById = new Map<string, string>();

export function getCachedCheerPool(): Cheer[] | null {
  return cachedPool;
}

export async function refreshCheerPoolCache(): Promise<Cheer[]> {
  // 이전 object URL 정리
  for (const url of objectUrlById.values()) URL.revokeObjectURL(url);
  objectUrlById.clear();

  const list = await listLibraryCheers();
  for (const item of list) {
    if (!item.builtin && item.src) objectUrlById.set(item.id, item.src);
  }
  cachedPool = list.map(({ id, src, kind, caption, isWonpil }) => ({
    id,
    src,
    kind,
    caption,
    ...(isWonpil === true ? { isWonpil: true } : {}),
  }));
  if (cachedPool.length === 0) {
    cachedPool = CHEERS.map((c) => ({ ...c }));
  }
  return cachedPool;
}

export function pickFromLibrary(excludeId?: string | null): Cheer {
  const pool0 = cachedPool?.length
    ? cachedPool
    : CHEERS.filter((c) => !readMeta().removedBuiltinIds.includes(c.id));
  let pool = pool0.length > 0 ? pool0 : CHEERS;
  if (excludeId && pool.length > 1) {
    pool = pool.filter((c) => c.id !== excludeId);
  }
  return pool[Math.floor(Math.random() * pool.length)] ?? CHEERS[0]!;
}

export async function removeCheerFromLibrary(id: string): Promise<void> {
  const meta = readMeta();
  const builtin = CHEERS.some((c) => c.id === id);
  if (builtin) {
    if (!meta.removedBuiltinIds.includes(id)) {
      meta.removedBuiltinIds.push(id);
    }
    // 전부 빼면 안 됨 — 커스텀도 없고 기본만 남으면 최소 1장
    const remainingBuiltin = CHEERS.filter(
      (c) => !meta.removedBuiltinIds.includes(c.id),
    ).length;
    if (remainingBuiltin === 0 && meta.custom.length === 0) {
      meta.removedBuiltinIds = meta.removedBuiltinIds.filter((x) => x !== id);
      throw new Error("사진은 최소 1장은 남겨 주세요.");
    }
    writeMeta(meta);
  } else {
    meta.custom = meta.custom.filter((c) => c.id !== id);
    writeMeta(meta);
    await idbDelete(id);
    const url = objectUrlById.get(id);
    if (url) {
      URL.revokeObjectURL(url);
      objectUrlById.delete(id);
    }
  }
  await refreshCheerPoolCache();
  window.dispatchEvent(new Event(CHEER_LIBRARY_EVENT));
}

export async function addCheerToLibrary(
  file: File,
  kind: "person" | "other",
): Promise<void> {
  const blob = await compressImageFile(file);
  const id = `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  await idbPut(id, blob);
  const meta = readMeta();
  meta.custom.push({
    id,
    kind,
    caption: captionFor(kind),
  });
  writeMeta(meta);
  await refreshCheerPoolCache();
  window.dispatchEvent(new Event(CHEER_LIBRARY_EVENT));
}

/** 기본 번들 사진 전부 다시 넣기 (커스텀은 유지) */
export async function restoreBuiltinCheers(): Promise<void> {
  const meta = readMeta();
  meta.removedBuiltinIds = [];
  writeMeta(meta);
  await refreshCheerPoolCache();
  window.dispatchEvent(new Event(CHEER_LIBRARY_EVENT));
}

export function libraryCounts(): {
  active: number;
  removedBuiltin: number;
  custom: number;
} {
  const meta = readMeta();
  const builtins = CHEERS.length - meta.removedBuiltinIds.length;
  return {
    active: Math.max(0, builtins) + meta.custom.length,
    removedBuiltin: meta.removedBuiltinIds.length,
    custom: meta.custom.length,
  };
}
