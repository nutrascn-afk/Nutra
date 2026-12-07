const ROOT = 'nutrafs://documents/';
const CACHE = 'nutrafs://cache/';
const DB_NAME = 'nutra-web-files';
const STORE_NAME = 'files';

type FileInfo = { exists: boolean; uri: string; size?: number; isDirectory?: boolean; modificationTime?: number };
type ReadOptions = { encoding?: string };
type WriteOptions = { encoding?: string };

let database: Promise<IDBDatabase> | null = null;

function db() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('No se pudo abrir el almacenamiento del navegador.'));
    });
  }
  return database;
}

async function getValue(uri: string) {
  const database = await db();
  return new Promise<string | undefined>((resolve, reject) => {
    const request = database.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(uri);
    request.onsuccess = () => resolve(typeof request.result === 'string' ? request.result : undefined);
    request.onerror = () => reject(request.error);
  });
}

async function setValue(uri: string, value: string) {
  const database = await db();
  return new Promise<void>((resolve, reject) => {
    const request = database.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).put(value, uri);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

async function allKeys() {
  const database = await db();
  return new Promise<IDBValidKey[]>((resolve, reject) => {
    const request = database.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAllKeys();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function toBase64(bytes: Uint8Array) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function fromBase64(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function isVirtual(uri: string) { return uri.startsWith('nutrafs://'); }

export const documentDirectory = ROOT;
export const cacheDirectory = CACHE;
export const EncodingType = { UTF8: 'utf8', Base64: 'base64' } as const;

export async function makeDirectoryAsync(_uri: string, _options?: { intermediates?: boolean }) {}

export async function getInfoAsync(uri: string): Promise<FileInfo> {
  if (isVirtual(uri)) {
    const value = await getValue(uri);
    if (value !== undefined) {
      const base64 = value.match(/^data:[^,]*;base64,(.*)$/s)?.[1];
      const size = base64 ? Math.floor(base64.length * 3 / 4) : new Blob([value]).size;
      return { exists: true, uri, size, modificationTime: Date.now() };
    }
    const prefix = uri.endsWith('/') ? uri : `${uri}/`;
    const exists = (await allKeys()).some((key) => String(key).startsWith(prefix));
    return { exists, uri, isDirectory: exists, size: 0 };
  }
  try {
    const response = await fetch(uri);
    const blob = await response.blob();
    return { exists: response.ok, uri, size: blob.size, modificationTime: Date.now() };
  } catch { return { exists: false, uri, size: 0 }; }
}

export async function readAsStringAsync(uri: string, options?: ReadOptions) {
  const value = isVirtual(uri) ? await getValue(uri) : undefined;
  const text = value ?? (await (await fetch(uri)).text());
  const embeddedBase64 = text.match(/^data:[^,]*;base64,(.*)$/s)?.[1];
  if (options?.encoding === EncodingType.Base64) {
    if (embeddedBase64) return embeddedBase64;
    if (uri.startsWith('blob:') || uri.startsWith('data:')) return toBase64(new Uint8Array(await (await fetch(uri)).arrayBuffer()));
    return toBase64(new TextEncoder().encode(text));
  }
  return text;
}

export async function writeAsStringAsync(uri: string, contents: string, options?: WriteOptions) {
  const value = options?.encoding === EncodingType.Base64 ? fromBase64(contents) : contents;
  await setValue(uri, value);
}

export async function deleteAsync(uri: string, _options?: { idempotent?: boolean }) {
  const database = await db();
  const keys = uri.endsWith('/') ? (await allKeys()).filter((key) => String(key).startsWith(uri)) : [uri];
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite');
    const store = transaction.objectStore(STORE_NAME);
    keys.forEach((key) => store.delete(key));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

export async function copyAsync(options: { from: string; to: string }) {
  if (isVirtual(options.from)) {
    const value = await getValue(options.from);
    if (value === undefined) throw new Error('El archivo de origen no existe.');
    await setValue(options.to, value);
    return;
  }
  const response = await fetch(options.from);
  if (!response.ok) throw new Error('No se pudo leer el archivo de origen.');
  const bytes = new Uint8Array(await response.arrayBuffer());
  await setValue(options.to, `data:application/octet-stream;base64,${toBase64(bytes)}`);
}

export async function readDirectoryAsync(uri: string) {
  const prefix = uri.endsWith('/') ? uri : `${uri}/`;
  const children = new Set<string>();
  for (const key of await allKeys()) {
    const path = String(key);
    if (!path.startsWith(prefix)) continue;
    const name = path.slice(prefix.length).split('/')[0];
    if (name) children.add(name);
  }
  return [...children];
}

