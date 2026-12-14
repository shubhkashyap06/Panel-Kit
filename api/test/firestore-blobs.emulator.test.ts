/**
 * FirestoreBlobs against a real Firestore emulator. Skipped unless one is running:
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_PROJECT_ID=demo-panelkit npx vitest run test/firestore-blobs.emulator.test.ts
 */
import { getFirestore } from 'firebase-admin/firestore';
import { describe, expect, it } from 'vitest';
import { CHUNK_SIZE } from '../src/lib/files.js';
import { FirestoreBlobs, initFirebaseApp } from '../src/lib/firebase.js';

describe.skipIf(!process.env.FIRESTORE_EMULATOR_HOST)('FirestoreBlobs (emulator)', () => {
  it('stores a file in parts, in any order, and reads it back exactly', async () => {
    const blobs = new FirestoreBlobs(getFirestore(initFirebaseApp()), { publicApiUrl: 'http://localhost:4000' });
    const path = `tenants/blob-test/media/m${Date.now()}/photo.png`;
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(CHUNK_SIZE + 3000, 9)]);

    await blobs.writeChunk(path, 1, 2, png.subarray(CHUNK_SIZE));
    expect(await blobs.stat(path)).toBeNull(); // incomplete
    await blobs.writeChunk(path, 0, 2, png.subarray(0, CHUNK_SIZE));
    expect(await blobs.stat(path)).toEqual({ size: png.length, contentType: 'image/png' });

    const back = await blobs.read(path);
    expect(back?.contentType).toBe('image/png');
    expect(Buffer.compare(back!.data, png)).toBe(0);
    expect(blobs.publicUrl(path)).toMatch(/^http:\/\/localhost:4000\/v1\/sites\/blob-test\/files\/m\d+\/photo\.png$/);

    await blobs.delete(path);
    expect(await blobs.stat(path)).toBeNull();
  });
});
