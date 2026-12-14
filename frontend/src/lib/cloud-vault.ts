import {
  collection,
  doc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  getDoc,
} from 'firebase/firestore';
import {
  ref,
  uploadBytes,
  getDownloadURL,
  deleteObject,
  getBytes,
} from 'firebase/storage';
import { db, storage } from './firebase';

export type VaultTag = 'Important' | 'Repeated' | 'Template' | 'General';

export interface VaultDocument {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  tag: VaultTag;
  starred: boolean;
  createdAt: number;
  storageMode: 'storage' | 'firestore';
  storagePath?: string;
  downloadUrl?: string;
  chunkCount?: number;
}

const FIRESTORE_CHUNK_SIZE = 450 * 1024; // ~450 KB raw bytes -> ~600 KB base64 (< 1 MB doc limit)
const MAX_FIRESTORE_FALLBACK_BYTES = 5 * 1024 * 1024; // 5 MB fallback cap when Storage is unavailable

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, Math.min(i + step, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function chunkBytes(bytes: Uint8Array, chunkSize: number = FIRESTORE_CHUNK_SIZE): string[] {
  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const slice = bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length));
    chunks.push(uint8ToBase64(slice));
  }
  return chunks.length > 0 ? chunks : [''];
}

export function reassembleBase64Chunks(chunks: string[]): Uint8Array {
  const parts = chunks.map(base64ToUint8);
  const total = parts.reduce((acc, p) => acc + p.length, 0);
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    merged.set(p, offset);
    offset += p.length;
  }
  return merged;
}

export function formatVaultError(err: any): string {
  const msg = String(err?.message || '');
  const code = String(err?.code || '');
  if (
    code.includes('permission-denied') ||
    msg.includes('Missing or insufficient permissions')
  ) {
    return 'Firestore permissions denied. Deploy firestore.rules or enable Firestore in Firebase Console.';
  }
  if (
    msg.includes('Cloud Firestore API has not been used') ||
    code.includes('unavailable') ||
    code.includes('not-found')
  ) {
    return 'Cloud Firestore is not enabled yet on project pdf-doc-8a5d7. Enable Firestore Database in Firebase Console to store files online.';
  }
  return msg || 'Failed to access your online PDF Vault.';
}

export async function listVaultDocuments(uid: string): Promise<VaultDocument[]> {
  try {
    const q = query(
      collection(db, 'users', uid, 'vault'),
      orderBy('createdAt', 'desc')
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as VaultDocument);
  } catch (err) {
    throw new Error(formatVaultError(err));
  }
}

export async function saveBlobToVault(
  uid: string,
  blob: Blob,
  filename: string,
  tag: VaultTag = 'Important',
  starred: boolean = true
): Promise<VaultDocument> {
  const docId = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const mimeType = blob.type || 'application/pdf';
  const createdAt = Date.now();

  let storageMode: 'storage' | 'firestore' = 'storage';
  let storagePath: string | undefined;
  let downloadUrl: string | undefined;
  let chunkCount: number | undefined;

  // Attempt Firebase Cloud Storage first
  try {
    storagePath = `users/${uid}/vault/${docId}/${filename}`;
    const storageRef = ref(storage, storagePath);
    await uploadBytes(storageRef, bytes, { contentType: mimeType });
    downloadUrl = await getDownloadURL(storageRef);
  } catch (storageErr) {
    // Fallback to chunked Firestore storage (works on free Spark plan without Storage billing)
    if (bytes.byteLength > MAX_FIRESTORE_FALLBACK_BYTES) {
      throw new Error(
        `File exceeds 5 MB Spark-plan Firestore limit and Firebase Storage is not enabled (${formatVaultError(
          storageErr
        )}).`
      );
    }
    storageMode = 'firestore';
    storagePath = undefined;
    const chunks = chunkBytes(bytes);
    chunkCount = chunks.length;

    try {
      for (let i = 0; i < chunks.length; i++) {
        await setDoc(doc(db, 'users', uid, 'vault', docId, 'chunks', String(i)), {
          index: i,
          data: chunks[i],
        });
      }
    } catch (fsErr) {
      throw new Error(formatVaultError(fsErr));
    }
  }

  const record: VaultDocument = {
    id: docId,
    name: filename,
    size: bytes.byteLength,
    mimeType,
    tag,
    starred,
    createdAt,
    storageMode,
    ...(storagePath ? { storagePath } : {}),
    ...(downloadUrl ? { downloadUrl } : {}),
    ...(chunkCount !== undefined ? { chunkCount } : {}),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'vault', docId), record);
    return record;
  } catch (err) {
    throw new Error(formatVaultError(err));
  }
}

export async function downloadVaultFileAsFile(
  uid: string,
  item: VaultDocument
): Promise<File> {
  if (item.storageMode === 'storage' && item.storagePath) {
    try {
      const storageRef = ref(storage, item.storagePath);
      const ab = await getBytes(storageRef);
      return new File([ab], item.name, { type: item.mimeType || 'application/pdf' });
    } catch {
      if (item.downloadUrl) {
        const res = await fetch(item.downloadUrl);
        if (!res.ok) throw new Error('Failed to fetch stored file from Cloud Storage');
        const blob = await res.blob();
        return new File([blob], item.name, { type: item.mimeType || 'application/pdf' });
      }
      throw new Error('Could not download file from Cloud Storage');
    }
  }

  // Reassemble chunked Firestore bytes
  const totalChunks = item.chunkCount || 1;
  const chunkStrings: string[] = [];
  for (let i = 0; i < totalChunks; i++) {
    const snap = await getDoc(doc(db, 'users', uid, 'vault', item.id, 'chunks', String(i)));
    if (!snap.exists()) {
      throw new Error(`Missing document chunk ${i + 1} of ${totalChunks}`);
    }
    chunkStrings.push(String(snap.data().data || ''));
  }
  const merged = reassembleBase64Chunks(chunkStrings);
  return new File([merged as BlobPart], item.name, {
    type: item.mimeType || 'application/pdf',
  });
}

export async function updateVaultDocumentMeta(
  uid: string,
  docId: string,
  patch: Partial<Pick<VaultDocument, 'starred' | 'tag' | 'name'>>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'vault', docId), patch);
  } catch (err) {
    throw new Error(formatVaultError(err));
  }
}

export async function deleteVaultDocument(uid: string, item: VaultDocument): Promise<void> {
  try {
    if (item.storageMode === 'storage' && item.storagePath) {
      await deleteObject(ref(storage, item.storagePath)).catch(() => {});
    } else if (item.chunkCount) {
      for (let i = 0; i < item.chunkCount; i++) {
        await deleteDoc(doc(db, 'users', uid, 'vault', item.id, 'chunks', String(i))).catch(
          () => {}
        );
      }
    }
    await deleteDoc(doc(db, 'users', uid, 'vault', item.id));
  } catch (err) {
    throw new Error(formatVaultError(err));
  }
}
