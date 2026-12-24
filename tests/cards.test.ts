import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPlaceholderLoveLetter } from '../src/cards/placeholder.ts';
import { inspectScene, findTextSurfaceMesh, findTextSurfaceMeshes } from '../src/cards/glb.ts';
import { sanitizeCardText, DEFAULT_CARD_TEXT, CARD_TEXT_LIMITS } from '../src/cards/textTexture.ts';
import { normalizeClipsForUsdz } from '../src/cards/usdz.ts';
import { GET as relayGet, POST as relayPost } from '../api/usdz-relay.ts';
import * as THREE from 'three';

test('placeholder Love Letter builds rigid hierarchical animation with zero USDZ warnings', () => {
  const tex = new THREE.Texture();
  const { root, clips, textMesh } = buildPlaceholderLoveLetter(tex);

  assert.equal(clips.length, 1);
  assert.equal(clips[0].name, 'LoveLetterSequence');
  assert.equal(textMesh.name, 'LetterTextSurface');
  assert.equal(findTextSurfaceMesh(root), textMesh);

  // Verify butterfly parent-child hierarchy exists (flight parent + independent wing pivots)
  const butterfly = root.getObjectByName('ButterflyRoot');
  assert.ok(butterfly, 'ButterflyRoot exists');
  assert.ok(butterfly.getObjectByName('WingLeftPivot'), 'WingLeftPivot is a child of ButterflyRoot');
  assert.ok(butterfly.getObjectByName('WingRightPivot'), 'WingRightPivot is a child of ButterflyRoot');

  const report = inspectScene(root, clips);
  assert.equal(report.hasSkinnedMesh, false);
  assert.equal(report.hasMorphTargets, false);
  assert.equal(report.hasNegativeScale, false);
  assert.equal(report.hasZeroScale, false);
  assert.equal(report.unsupportedTracks.length, 0);
  assert.equal(report.supportedTracks, report.trackCount);
  assert.equal(report.textSurfaceMesh, 'LetterTextSurface');
  assert.deepEqual(report.warnings, []);
});

test('inspectScene flags negative scale, zero scale, and missing LetterTextSurface', () => {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial());
  mesh.name = 'BadMesh';
  mesh.scale.set(-1, 0, 1);
  group.add(mesh);

  const report = inspectScene(group, []);
  assert.equal(report.hasNegativeScale, true);
  assert.equal(report.hasZeroScale, true);
  assert.equal(report.textSurfaceMesh, null);
  assert.ok(report.nonStandardMaterials.includes('MeshBasicMaterial'));
  assert.ok(report.warnings.some((w) => w.includes('Negative scale')));
  assert.ok(report.warnings.some((w) => w.includes('Zero scale')));
  assert.ok(report.warnings.some((w) => w.includes('LetterTextSurface')));
});

test('sanitizeCardText trims, enforces max lengths, and falls back to defaults', () => {
  const empty = sanitizeCardText({ recipient: '   ', message: '', sender: '' });
  assert.deepEqual(empty, DEFAULT_CARD_TEXT);

  const long = sanitizeCardText({
    recipient: 'A'.repeat(200),
    message: 'B'.repeat(500),
    sender: 'C'.repeat(200),
  });
  assert.equal(long.recipient.length, CARD_TEXT_LIMITS.recipient);
  assert.equal(long.message.length, CARD_TEXT_LIMITS.message);
  assert.equal(long.sender.length, CARD_TEXT_LIMITS.sender);
});

test('api/usdz-relay stores and serves valid ZIP/USDZ payloads and rejects invalid ones', async () => {
  // Reject non-ZIP payload
  const bad = await relayPost(
    new Request('http://localhost/api/usdz-relay', {
      method: 'POST',
      headers: { 'Content-Type': 'model/vnd.usdz+zip' },
      body: new Uint8Array([1, 2, 3, 4]),
    }),
  );
  assert.equal(bad.status, 400);

  // Accept valid ZIP header (`PK\x03\x04`)
  const fakeUsdz = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
  const postRes = await relayPost(
    new Request('http://localhost/api/usdz-relay?name=butterfly.usdz', {
      method: 'POST',
      headers: { 'Content-Type': 'model/vnd.usdz+zip' },
      body: fakeUsdz,
    }),
  );
  assert.equal(postRes.status, 200);
  const meta = (await postRes.json()) as { id: string; url: string; bytes: number };
  assert.equal(meta.bytes, fakeUsdz.byteLength);
  assert.match(meta.url, /^\/api\/usdz-relay\?id=[a-f0-9]+&name=butterfly\.usdz$/);

  const getRes = await relayGet(new Request(`http://localhost${meta.url}`));
  assert.equal(getRes.status, 200);
  assert.equal(getRes.headers.get('content-type'), 'model/vnd.usdz+zip');
  assert.match(getRes.headers.get('content-disposition') ?? '', /butterfly\.usdz/);
  const returned = new Uint8Array(await getRes.arrayBuffer());
  assert.deepEqual(returned, fakeUsdz);

  // Unknown id returns 404
  const miss = await relayGet(new Request('http://localhost/api/usdz-relay?id=0123456789abcdef01234567'));
  assert.equal(miss.status, 404);
});

test('findTextSurfaceMeshes matches all primitives in a multi-material Group named LetterTextSurface', () => {
  const root = new THREE.Group();
  const group = new THREE.Group();
  group.name = 'LetterTextSurface';
  const child1 = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshStandardMaterial());
  child1.name = 'LetterTextSurface_1';
  const child2 = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshStandardMaterial());
  child2.name = 'LetterTextSurface_2';
  group.add(child1, child2);
  root.add(group);
  assert.deepEqual(findTextSurfaceMeshes(root), [child1, child2]);
  assert.equal(findTextSurfaceMesh(root), child1);
});

test('normalizeClipsForUsdz resamples non-linear tracks into 1:1 linear tracks', () => {
  const smooth = new THREE.VectorKeyframeTrack(
    'ButterflyRoot.position',
    [0, 1],
    [0, 0, 0, 1, 2, 3],
    THREE.InterpolateSmooth,
  );
  const [out] = normalizeClipsForUsdz([new THREE.AnimationClip('Test', 1, [smooth])], 10);
  const resampled = out.tracks[0];
  assert.equal(resampled.getInterpolation(), THREE.InterpolateLinear);
  assert.equal(resampled.values.length, resampled.times.length * 3);
  assert.ok(resampled.times.length >= 11);
});
