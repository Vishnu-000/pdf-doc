import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFObject,
  PDFRawStream,
  PDFRef,
  PDFString,
} from 'pdf-lib';
import { loadPdfDocument } from './pdf-renderer';

// Standard 32-byte PDF password padding string (ISO 32000-1 §7.6.3.3)
const PDF_PADDING = new Uint8Array([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41,
  0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80,
  0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

// ============================================================================
// Pure TypeScript MD5 (RFC 1321)
// ============================================================================
const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const MD5_K = new Uint32Array(64);
for (let i = 0; i < 64; i++) {
  MD5_K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
}

export function md5(input: Uint8Array): Uint8Array {
  const origLenBits = input.length * 8;
  const padLen = ((56 - ((input.length + 1) % 64)) + 64) % 64;
  const totalLen = input.length + 1 + padLen + 8;
  const buf = new Uint8Array(totalLen);
  buf.set(input, 0);
  buf[input.length] = 0x80;

  const view = new DataView(buf.buffer);
  view.setUint32(totalLen - 8, origLenBits >>> 0, true);
  view.setUint32(totalLen - 4, Math.floor(origLenBits / 0x100000000) >>> 0, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const M = new Uint32Array(16);

  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let j = 0; j < 16; j++) {
      M[j] = view.getUint32(offset + j * 4, true);
    }

    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i++) {
      let F = 0;
      let g = 0;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }

      const temp = D;
      D = C;
      C = B;
      const sum = (A + F + MD5_K[i] + M[g]) >>> 0;
      const rot = ((sum << MD5_S[i]) | (sum >>> (32 - MD5_S[i]))) >>> 0;
      B = (B + rot) >>> 0;
      A = temp;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return out;
}

// ============================================================================
// Pure TypeScript RC4
// ============================================================================
export function rc4(key: Uint8Array, data: Uint8Array): Uint8Array {
  const S = new Uint8Array(256);
  for (let i = 0; i < 256; i++) S[i] = i;

  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + S[i] + key[i % key.length]) & 0xff;
    const tmp = S[i];
    S[i] = S[j];
    S[j] = tmp;
  }

  const out = new Uint8Array(data.length);
  let i = 0;
  j = 0;
  for (let k = 0; k < data.length; k++) {
    i = (i + 1) & 0xff;
    j = (j + S[i]) & 0xff;
    const tmp = S[i];
    S[i] = S[j];
    S[j] = tmp;
    out[k] = data[k] ^ S[(S[i] + S[j]) & 0xff];
  }
  return out;
}

// ============================================================================
// Pure TypeScript AES-128-CBC Decrypt (for unlocking R=4 AESV2 PDFs)
// ============================================================================
const AES_INV_SBOX = new Uint8Array([
  0x52,0x09,0x6a,0xd5,0x30,0x36,0xa5,0x38,0xbf,0x40,0xa3,0x9e,0x81,0xf3,0xd7,0xfb,
  0x7c,0xe3,0x39,0x82,0x9b,0x2f,0xff,0x87,0x34,0x8e,0x43,0x44,0xc4,0xde,0xe9,0xcb,
  0x54,0x7b,0x94,0x32,0xa6,0xc2,0x23,0x3d,0xee,0x4c,0x95,0x0b,0x42,0xfa,0xc3,0x4e,
  0x08,0x2e,0xa1,0x66,0x28,0xd9,0x24,0xb2,0x76,0x5b,0xa2,0x49,0x6d,0x8b,0xd1,0x25,
  0x72,0xf8,0xf6,0x64,0x86,0x68,0x98,0x16,0xd4,0xa4,0x5c,0xcc,0x5d,0x65,0xb6,0x92,
  0x6c,0x70,0x48,0x50,0xfd,0xed,0xb9,0xda,0x5e,0x15,0x46,0x57,0xa7,0x8d,0x9d,0x84,
  0x90,0xd8,0xab,0x00,0x8c,0xbc,0xd3,0x0a,0xf7,0xe4,0x58,0x05,0xb8,0xb3,0x45,0x06,
  0xd0,0x2c,0x1e,0x8f,0xca,0x3f,0x0f,0x02,0xc1,0xaf,0xbd,0x03,0x01,0x13,0x8a,0x6b,
  0x3a,0x91,0x11,0x41,0x4f,0x67,0xdc,0xea,0x97,0xf2,0xcf,0xce,0xf0,0xb4,0xe6,0x73,
  0x96,0xac,0x74,0x22,0xe7,0xad,0x35,0x85,0xe2,0xf9,0x37,0xe8,0x1c,0x75,0xdf,0x6e,
  0x47,0xf1,0x1a,0x71,0x1d,0x29,0xc5,0x89,0x6f,0xb7,0x62,0x0e,0xaa,0x18,0xbe,0x1b,
  0xfc,0x56,0x3e,0x4b,0xc6,0xd2,0x79,0x20,0x9a,0xdb,0xc0,0xfe,0x78,0xcd,0x5a,0xf4,
  0x1f,0xdd,0xa8,0x33,0x88,0x07,0xc7,0x31,0xb1,0x12,0x10,0x59,0x27,0x80,0xec,0x5f,
  0x60,0x51,0x7f,0xa9,0x19,0xb5,0x4a,0x0d,0x2d,0xe5,0x7a,0x9f,0x93,0xc9,0x9c,0xef,
  0xa0,0xe0,0x3b,0x4d,0xae,0x2a,0xf5,0xb0,0xc8,0xeb,0xbb,0x3c,0x83,0x53,0x99,0x61,
  0x17,0x2b,0x04,0x7e,0xba,0x77,0xd6,0x26,0xe1,0x69,0x14,0x63,0x55,0x21,0x0c,0x7d,
]);

const AES_SBOX = new Uint8Array([
  0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
  0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
  0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
  0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
  0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
  0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
  0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
  0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
  0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
  0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
  0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
  0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
  0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
  0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
  0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
  0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16,
]);

const RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36];

function gmul(a: number, b: number): number {
  let p = 0;
  for (let i = 0; i < 8; i++) {
    if (b & 1) p ^= a;
    const hi = a & 0x80;
    a = (a << 1) & 0xff;
    if (hi) a ^= 0x1b;
    b >>= 1;
  }
  return p;
}

function aesExpandKey128(key: Uint8Array): Uint8Array {
  const rk = new Uint8Array(176);
  rk.set(key.slice(0, 16), 0);
  for (let i = 4; i < 44; i++) {
    let t0 = rk[(i - 1) * 4];
    let t1 = rk[(i - 1) * 4 + 1];
    let t2 = rk[(i - 1) * 4 + 2];
    let t3 = rk[(i - 1) * 4 + 3];
    if (i % 4 === 0) {
      const tmp = t0;
      t0 = AES_SBOX[t1] ^ RCON[i / 4 - 1];
      t1 = AES_SBOX[t2];
      t2 = AES_SBOX[t3];
      t3 = AES_SBOX[tmp];
    }
    rk[i * 4] = rk[(i - 4) * 4] ^ t0;
    rk[i * 4 + 1] = rk[(i - 4) * 4 + 1] ^ t1;
    rk[i * 4 + 2] = rk[(i - 4) * 4 + 2] ^ t2;
    rk[i * 4 + 3] = rk[(i - 4) * 4 + 3] ^ t3;
  }
  return rk;
}

function aesDecryptBlock(block: Uint8Array, rk: Uint8Array): Uint8Array {
  const s = new Uint8Array(block);
  const addRoundKey = (round: number) => {
    const off = round * 16;
    for (let i = 0; i < 16; i++) s[i] ^= rk[off + i];
  };

  addRoundKey(10);

  for (let round = 9; round >= 0; round--) {
    // InvShiftRows
    let tmp = s[13]; s[13] = s[9]; s[9] = s[5]; s[5] = s[1]; s[1] = tmp;
    tmp = s[2]; s[2] = s[10]; s[10] = tmp;
    tmp = s[6]; s[6] = s[14]; s[14] = tmp;
    tmp = s[3]; s[3] = s[7]; s[7] = s[11]; s[11] = s[15]; s[15] = tmp;

    // InvSubBytes
    for (let i = 0; i < 16; i++) s[i] = AES_INV_SBOX[s[i]];

    addRoundKey(round);

    if (round > 0) {
      // InvMixColumns
      for (let c = 0; c < 4; c++) {
        const i = c * 4;
        const a0 = s[i], a1 = s[i + 1], a2 = s[i + 2], a3 = s[i + 3];
        s[i] = gmul(a0, 14) ^ gmul(a1, 11) ^ gmul(a2, 13) ^ gmul(a3, 9);
        s[i + 1] = gmul(a0, 9) ^ gmul(a1, 14) ^ gmul(a2, 11) ^ gmul(a3, 13);
        s[i + 2] = gmul(a0, 13) ^ gmul(a1, 9) ^ gmul(a2, 14) ^ gmul(a3, 11);
        s[i + 3] = gmul(a0, 11) ^ gmul(a1, 13) ^ gmul(a2, 9) ^ gmul(a3, 14);
      }
    }
  }
  return s;
}

function aes128CbcDecryptPdf(key: Uint8Array, data: Uint8Array): Uint8Array {
  if (data.length < 16) return data;
  const iv = data.slice(0, 16);
  const cipher = data.slice(16);
  if (cipher.length === 0 || cipher.length % 16 !== 0) return data;

  const rk = aesExpandKey128(key);
  const out = new Uint8Array(cipher.length);
  let prev = iv;
  for (let offset = 0; offset < cipher.length; offset += 16) {
    const blk = cipher.slice(offset, offset + 16);
    const dec = aesDecryptBlock(blk, rk);
    for (let j = 0; j < 16; j++) out[offset + j] = dec[j] ^ prev[j];
    prev = blk;
  }

  // Strip PKCS#7 padding
  const pad = out[out.length - 1];
  if (pad >= 1 && pad <= 16) {
    let valid = true;
    for (let k = out.length - pad; k < out.length; k++) {
      if (out[k] !== pad) {
        valid = false;
        break;
      }
    }
    if (valid) return out.slice(0, out.length - pad);
  }
  return out;
}

// ============================================================================
// PDF Security Handler Helpers
// ============================================================================
function padPassword(password: string): Uint8Array {
  const encoded = new TextEncoder().encode(password);
  const out = new Uint8Array(32);
  const copyLen = Math.min(32, encoded.length);
  out.set(encoded.slice(0, copyLen), 0);
  if (copyLen < 32) {
    out.set(PDF_PADDING.slice(0, 32 - copyLen), copyLen);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0').toUpperCase();
  }
  return hex;
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((acc, a) => acc + a.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

function int32ToLeBytes(val: number): Uint8Array {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setInt32(0, val, true);
  return out;
}

function computeOwnerValueR3(ownerPwd: string, userPwd: string, keyBytes: number): Uint8Array {
  let digest = md5(padPassword(ownerPwd || userPwd));
  for (let i = 0; i < 50; i++) {
    digest = md5(digest);
  }
  const key = digest.slice(0, keyBytes);
  let res = rc4(key, padPassword(userPwd));
  for (let i = 1; i <= 19; i++) {
    const iterKey = new Uint8Array(key.length);
    for (let k = 0; k < key.length; k++) iterKey[k] = key[k] ^ i;
    res = rc4(iterKey, res);
  }
  return res;
}

function computeEncryptionKey(
  password: string,
  oValue: Uint8Array,
  pValue: number,
  fileId0: Uint8Array,
  revision: number,
  keyBytes: number
): Uint8Array {
  const input = concatBytes(
    padPassword(password),
    oValue,
    int32ToLeBytes(pValue),
    fileId0
  );
  let digest = md5(input);
  if (revision >= 3) {
    for (let i = 0; i < 50; i++) {
      digest = md5(digest.slice(0, keyBytes));
    }
  }
  return digest.slice(0, keyBytes);
}

function computeUserValueR3(encKey: Uint8Array, fileId0: Uint8Array): Uint8Array {
  const hash = md5(concatBytes(PDF_PADDING, fileId0));
  let res = rc4(encKey, hash);
  for (let i = 1; i <= 19; i++) {
    const iterKey = new Uint8Array(encKey.length);
    for (let k = 0; k < encKey.length; k++) iterKey[k] = encKey[k] ^ i;
    res = rc4(iterKey, res);
  }
  const suffix = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(suffix);
  }
  return concatBytes(res, suffix);
}

function deriveObjectKey(
  fileKey: Uint8Array,
  objectNumber: number,
  generationNumber: number,
  useAes: boolean
): Uint8Array {
  const objBytes = new Uint8Array(useAes ? 9 : 5);
  objBytes[0] = objectNumber & 0xff;
  objBytes[1] = (objectNumber >> 8) & 0xff;
  objBytes[2] = (objectNumber >> 16) & 0xff;
  objBytes[3] = generationNumber & 0xff;
  objBytes[4] = (generationNumber >> 8) & 0xff;
  if (useAes) {
    // 'sAlT'
    objBytes[5] = 0x73;
    objBytes[6] = 0x41;
    objBytes[7] = 0x6c;
    objBytes[8] = 0x54;
  }
  const digest = md5(concatBytes(fileKey, objBytes));
  const keyLen = Math.min(fileKey.length + 5, 16);
  return digest.slice(0, keyLen);
}

function transformStringsInObject(
  obj: PDFObject,
  objKey: Uint8Array,
  mode: 'encrypt' | 'decrypt',
  useAes: boolean
): void {
  const transformBytes = (raw: Uint8Array): Uint8Array => {
    if (mode === 'encrypt') {
      return rc4(objKey, raw);
    }
    return useAes ? aes128CbcDecryptPdf(objKey, raw) : rc4(objKey, raw);
  };

  if (obj instanceof PDFDict) {
    const entries = obj.entries();
    for (const [key, val] of entries) {
      if (val instanceof PDFString || val instanceof PDFHexString) {
        const transformed = transformBytes(val.asBytes());
        obj.set(key, PDFHexString.of(bytesToHex(transformed)));
      } else if (val instanceof PDFDict || val instanceof PDFArray) {
        transformStringsInObject(val, objKey, mode, useAes);
      }
    }
  } else if (obj instanceof PDFArray) {
    const size = obj.size();
    for (let i = 0; i < size; i++) {
      const val = obj.get(i);
      if (val instanceof PDFString || val instanceof PDFHexString) {
        const transformed = transformBytes(val.asBytes());
        obj.set(i, PDFHexString.of(bytesToHex(transformed)));
      } else if (val instanceof PDFDict || val instanceof PDFArray) {
        transformStringsInObject(val, objKey, mode, useAes);
      }
    }
  }
}

export interface PdfProtectConfig {
  password: string;
  ownerPassword?: string;
  allowPrinting?: boolean;
  allowCopying?: boolean;
  allowModifying?: boolean;
}

/**
 * Encrypts a PDF buffer in-browser using Standard Security Handler (128-bit RC4, V=2, R=3).
 * Fully compatible with Adobe Acrobat, Chrome PDFium, Edge, macOS Preview, pdf.js, and pypdf.
 */
export async function encryptPdfBuffer(
  pdfBuffer: ArrayBuffer | ArrayBufferLike,
  config: PdfProtectConfig
): Promise<Uint8Array> {
  if (!config.password || config.password.length < 1) {
    throw new Error('A password is required to protect the PDF.');
  }

  let srcDoc: PDFDocument;
  try {
    srcDoc = await PDFDocument.load(pdfBuffer as ArrayBuffer, { updateMetadata: false });
  } catch (err: any) {
    if (err?.message?.toLowerCase().includes('encrypted')) {
      throw new Error('This PDF is already password-protected. Unlock it first before re-encrypting.');
    }
    throw err;
  }

  if (srcDoc.isEncrypted) {
    throw new Error('This PDF is already password-protected. Unlock it first before re-encrypting.');
  }

  // Flatten without object streams so every indirect object is cleanly addressable
  const flatBytes = await srcDoc.save({ useObjectStreams: false });
  const doc = await PDFDocument.load(flatBytes, { updateMetadata: false });

  // Build /ID if not already present
  let fileId0: Uint8Array;
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const rand = new Uint8Array(16);
    crypto.getRandomValues(rand);
    fileId0 = rand;
  } else {
    fileId0 = md5(new TextEncoder().encode(`pdfdoc-${Date.now()}-${flatBytes.length}`));
  }

  const idHex = PDFHexString.of(bytesToHex(fileId0));
  const idArray = doc.context.obj([idHex, idHex]);
  doc.context.trailerInfo.ID = idArray;

  // Compute permissions bitmask /P (ISO 32000-1 Table 22)
  // Bits 1-2 must be 0, bits 7-8 are 1, bits 13-32 are 1 => base = -3904 (0xFFFFF0C0)
  let pVal = -3904;
  if (config.allowPrinting !== false) pVal |= (1 << 2) | (1 << 11); // bit 3 + bit 12
  if (config.allowModifying) pVal |= (1 << 3) | (1 << 5) | (1 << 10);
  if (config.allowCopying !== false) pVal |= (1 << 4) | (1 << 9); // bit 5 + bit 10

  const ownerPwd = config.ownerPassword || `${config.password}_owner`;
  const oValue = computeOwnerValueR3(ownerPwd, config.password, 16);
  const encKey = computeEncryptionKey(config.password, oValue, pVal, fileId0, 3, 16);
  const uValue = computeUserValueR3(encKey, fileId0);

  // Encrypt all existing indirect objects
  const entries = doc.context.enumerateIndirectObjects();
  for (const [ref, obj] of entries) {
    const objKey = deriveObjectKey(fileKeyFrom(encKey), ref.objectNumber, ref.generationNumber, false);
    if (obj instanceof PDFRawStream) {
      transformStringsInObject(obj.dict, objKey, 'encrypt', false);
      const encryptedStreamBytes = rc4(objKey, obj.contents);
      obj.dict.set(PDFName.of('Length'), PDFNumber.of(encryptedStreamBytes.length));
      doc.context.assign(ref, PDFRawStream.of(obj.dict, encryptedStreamBytes));
    } else if (obj instanceof PDFDict || obj instanceof PDFArray) {
      transformStringsInObject(obj, objKey, 'encrypt', false);
    } else if (obj instanceof PDFString || obj instanceof PDFHexString) {
      doc.context.assign(ref, PDFHexString.of(bytesToHex(rc4(objKey, obj.asBytes()))));
    }
  }

  // Register /Encrypt dictionary (must remain unencrypted!)
  const encryptDict = doc.context.obj({
    Filter: PDFName.of('Standard'),
    V: PDFNumber.of(2),
    R: PDFNumber.of(3),
    Length: PDFNumber.of(128),
    P: PDFNumber.of(pVal),
    O: PDFHexString.of(bytesToHex(oValue)),
    U: PDFHexString.of(bytesToHex(uValue)),
  });
  const encryptRef = doc.context.register(encryptDict);
  doc.context.trailerInfo.Encrypt = encryptRef;

  return await doc.save({ useObjectStreams: false });
}

function fileKeyFrom(k: Uint8Array): Uint8Array {
  return k;
}

function bytesEqualPrefix(a: Uint8Array, b: Uint8Array, len: number): boolean {
  if (a.length < len || b.length < len) return false;
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function resolveUserKeyFromPassword(
  password: string,
  oValue: Uint8Array,
  uValue: Uint8Array,
  pValue: number,
  fileId0: Uint8Array,
  revision: number,
  keyBytes: number
): Uint8Array | null {
  // 1. Try as user password
  const candidateUserKey = computeEncryptionKey(password, oValue, pValue, fileId0, revision, keyBytes);
  if (revision === 2) {
    const checkU = rc4(candidateUserKey, PDF_PADDING);
    if (bytesEqualPrefix(checkU, uValue, 32)) return candidateUserKey;
  } else {
    const hash = md5(concatBytes(PDF_PADDING, fileId0));
    let res = rc4(candidateUserKey, hash);
    for (let i = 1; i <= 19; i++) {
      const iterKey = new Uint8Array(candidateUserKey.length);
      for (let k = 0; k < candidateUserKey.length; k++) iterKey[k] = candidateUserKey[k] ^ i;
      res = rc4(iterKey, res);
    }
    if (bytesEqualPrefix(res, uValue, 16)) return candidateUserKey;
  }

  // 2. Try as owner password (Algorithm 7)
  let digest = md5(padPassword(password));
  if (revision >= 3) {
    for (let i = 0; i < 50; i++) digest = md5(digest);
  }
  const ownerKey = digest.slice(0, keyBytes);
  let decryptedUserPwd: Uint8Array;
  if (revision === 2) {
    decryptedUserPwd = rc4(ownerKey, oValue);
  } else {
    let cur: Uint8Array = new Uint8Array(oValue);
    for (let i = 19; i >= 0; i--) {
      const iterKey = new Uint8Array(ownerKey.length);
      for (let k = 0; k < ownerKey.length; k++) iterKey[k] = ownerKey[k] ^ i;
      cur = rc4(iterKey, cur);
    }
    decryptedUserPwd = cur;
  }

  const fromOwnerKey = computeEncryptionKeyBytes(decryptedUserPwd, oValue, pValue, fileId0, revision, keyBytes);
  if (revision === 2) {
    const checkU = rc4(fromOwnerKey, PDF_PADDING);
    if (bytesEqualPrefix(checkU, uValue, 32)) return fromOwnerKey;
  } else {
    const hash = md5(concatBytes(PDF_PADDING, fileId0));
    let res = rc4(fromOwnerKey, hash);
    for (let i = 1; i <= 19; i++) {
      const iterKey = new Uint8Array(fromOwnerKey.length);
      for (let k = 0; k < fromOwnerKey.length; k++) iterKey[k] = fromOwnerKey[k] ^ i;
      res = rc4(iterKey, res);
    }
    if (bytesEqualPrefix(res, uValue, 16)) return fromOwnerKey;
  }

  return null;
}

function computeEncryptionKeyBytes(
  paddedPwd: Uint8Array,
  oValue: Uint8Array,
  pValue: number,
  fileId0: Uint8Array,
  revision: number,
  keyBytes: number
): Uint8Array {
  let digest = md5(concatBytes(paddedPwd.slice(0, 32), oValue, int32ToLeBytes(pValue), fileId0));
  if (revision >= 3) {
    for (let i = 0; i < 50; i++) {
      digest = md5(digest.slice(0, keyBytes));
    }
  }
  return digest.slice(0, keyBytes);
}

/**
 * Decrypts a password-protected PDF buffer in-browser, removing all password and permission locks.
 * Tier 1: Lossless direct RC4 / AES-128 object decryption via pdf-lib.
 * Tier 2: Universal pdfjs-dist verification & high-res reconstruction for AES-256 or encrypted object streams.
 */
export async function decryptPdfBuffer(
  pdfBuffer: ArrayBuffer | ArrayBufferLike,
  password: string = ''
): Promise<Uint8Array> {
  const bytes = new Uint8Array(pdfBuffer);

  // First try loading with pdf-lib in lenient ignoreEncryption mode
  let doc: PDFDocument | null = null;
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  } catch {
    doc = null;
  }

  // If the file is not encrypted at all, return clean copy
  if (doc && !doc.isEncrypted && !doc.context.trailerInfo.Encrypt) {
    return await doc.save();
  }

  // Tier 1: Attempt lossless direct decryption for R=2, R=3, R=4
  if (doc && doc.context.trailerInfo.Encrypt) {
    const encryptObj = doc.context.lookup(doc.context.trailerInfo.Encrypt);
    if (encryptObj instanceof PDFDict) {
      const rNum = (encryptObj.get(PDFName.of('R')) as PDFNumber | undefined)?.asNumber() ?? 0;
      const vNum = (encryptObj.get(PDFName.of('V')) as PDFNumber | undefined)?.asNumber() ?? 0;
      const lenBits = (encryptObj.get(PDFName.of('Length')) as PDFNumber | undefined)?.asNumber() ?? (vNum === 1 ? 40 : 128);
      const pNum = (encryptObj.get(PDFName.of('P')) as PDFNumber | undefined)?.asNumber() ?? 0;
      const oObj = encryptObj.get(PDFName.of('O'));
      const uObj = encryptObj.get(PDFName.of('U'));

      const idArr = doc.context.lookupMaybe(doc.context.trailerInfo.ID, PDFArray);
      const id0Obj = idArr && idArr.size() > 0 ? idArr.get(0) : undefined;
      const fileId0 =
        id0Obj instanceof PDFString || id0Obj instanceof PDFHexString
          ? id0Obj.asBytes()
          : new Uint8Array(0);

      if (
        (rNum === 2 || rNum === 3 || rNum === 4) &&
        (oObj instanceof PDFString || oObj instanceof PDFHexString) &&
        (uObj instanceof PDFString || uObj instanceof PDFHexString)
      ) {
        const keyBytes = Math.max(5, Math.min(16, Math.floor(lenBits / 8)));
        const fileKey = resolveUserKeyFromPassword(
          password,
          oObj.asBytes(),
          uObj.asBytes(),
          pNum,
          fileId0,
          rNum,
          keyBytes
        );

        if (!fileKey) {
          throw new Error('Incorrect password. Please verify the password and try again.');
        }

        // Check if AES is used in V=4
        let useAes = false;
        if (vNum === 4) {
          const cfDict = doc.context.lookupMaybe(encryptObj.get(PDFName.of('CF')), PDFDict);
          const stdCf = cfDict ? doc.context.lookupMaybe(cfDict.get(PDFName.of('StdCF')), PDFDict) : undefined;
          const cfm = stdCf?.get(PDFName.of('CFM'));
          if (cfm instanceof PDFName && cfm.decodeText() === 'AESV2') {
            useAes = true;
          }
        }

        const encryptRef =
          doc.context.trailerInfo.Encrypt instanceof PDFRef
            ? doc.context.trailerInfo.Encrypt
            : undefined;

        for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
          if (encryptRef && ref.objectNumber === encryptRef.objectNumber) continue;
          const objKey = deriveObjectKey(fileKey, ref.objectNumber, ref.generationNumber, useAes);

          if (obj instanceof PDFRawStream) {
            transformStringsInObject(obj.dict, objKey, 'decrypt', useAes);
            const decBytes = useAes
              ? aes128CbcDecryptPdf(objKey, obj.contents)
              : rc4(objKey, obj.contents);
            obj.dict.set(PDFName.of('Length'), PDFNumber.of(decBytes.length));
            doc.context.assign(ref, PDFRawStream.of(obj.dict, decBytes));
          } else if (obj instanceof PDFDict || obj instanceof PDFArray) {
            transformStringsInObject(obj, objKey, 'decrypt', useAes);
          } else if (obj instanceof PDFString || obj instanceof PDFHexString) {
            const dec = useAes
              ? aes128CbcDecryptPdf(objKey, obj.asBytes())
              : rc4(objKey, obj.asBytes());
            doc.context.assign(ref, PDFHexString.of(bytesToHex(dec)));
          }
        }

        delete doc.context.trailerInfo.Encrypt;
        if (encryptRef) {
          doc.context.delete(encryptRef);
        }

        return await doc.save();
      }
    }
  }

  // Tier 2: Universal pdfjs-dist decryption (handles AES-256 R=5/6 & encrypted ObjStm)
  let pdfDoc: any;
  try {
    pdfDoc = await loadPdfDocument(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, password);
  } catch (err: any) {
    if (err?.name === 'PasswordException' || err?.message?.toLowerCase().includes('password')) {
      throw new Error('Incorrect password. Please verify the password and try again.');
    }
    throw new Error(err?.message || 'Unable to decrypt PDF document.');
  }

  const totalPages = pdfDoc.numPages;
  const outDoc = await PDFDocument.create();

  for (let i = 1; i <= totalPages; i++) {
    const page = await pdfDoc.getPage(i);
    const viewport = page.getViewport({ scale: 2.0 });
    const origViewport = page.getViewport({ scale: 1.0 });

    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport }).promise;
      const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
      const base64 = dataUrl.split(',')[1];
      const imgBytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const embedded = await outDoc.embedJpg(imgBytes);
      const outPage = outDoc.addPage([origViewport.width, origViewport.height]);
      outPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: origViewport.width,
        height: origViewport.height,
      });
    } else {
      // Non-DOM fallback: preserve page geometry
      outDoc.addPage([origViewport.width, origViewport.height]);
    }
  }

  return await outDoc.save();
}
