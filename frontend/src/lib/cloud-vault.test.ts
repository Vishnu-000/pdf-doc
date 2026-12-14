import { describe, it, expect } from 'vitest';
import { chunkBytes, reassembleBase64Chunks, formatVaultError } from './cloud-vault';

describe('Cloud Vault Helpers', () => {
  it('chunks and reassembles binary PDF bytes losslessly', () => {
    const sample = new Uint8Array(1024 * 120);
    for (let i = 0; i < sample.length; i++) {
      sample[i] = i % 251;
    }

    const chunks = chunkBytes(sample, 32 * 1024);
    expect(chunks.length).toBe(4);

    const restored = reassembleBase64Chunks(chunks);
    expect(restored.length).toBe(sample.length);
    expect(restored[0]).toBe(sample[0]);
    expect(restored[50000]).toBe(sample[50000]);
    expect(restored[restored.length - 1]).toBe(sample[sample.length - 1]);
  });

  it('formats Firestore permission and API errors clearly', () => {
    expect(formatVaultError({ code: 'permission-denied' })).toContain('permissions denied');
    expect(formatVaultError({ message: 'Cloud Firestore API has not been used' })).toContain(
      'Cloud Firestore is not enabled'
    );
  });
});
