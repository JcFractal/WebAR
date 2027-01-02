import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { inspectScene } from '../src/cards/glb.ts';
import { compactClipsForUsdz, extendClipReadingHold, inspectUsdaText } from '../src/cards/usdz.ts';
import { buildSequencedLoveLetter } from '../src/wishroom/sequencedPlaceholder.ts';
import { AnimationSequencer } from '../src/wishroom/sequencer.ts';
import { getTemplate, listTemplates, validateTemplateManifest } from '../src/wishroom/templates/registry.ts';
import { buildRecipientUrl, decodeCardShare, encodeCardShare, generateCardSlug } from '../src/wishroom/share.ts';

test('Wishroom template registry exposes The Love Letter as free preview and marks upcoming templates non-purchasable', () => {
  const all = listTemplates({ occasion: 'valentines' });
  assert.ok(all.length >= 3);
  const flagship = getTemplate('love-letter');
  assert.ok(flagship);
  assert.equal(flagship.status, 'preview-ready');
  assert.equal(flagship.collection, 'Paper Magic');
  for (const tpl of all) {
    assert.equal(tpl.variants.standard.pricing.purchasable, false);
    assert.equal(tpl.variants.grand.pricing.purchasable, false);
  }
});

test('public/wishroom/templates/love-letter.manifest.json validates against the template manifest schema', () => {
  const raw = JSON.parse(readFileSync(resolve('public/wishroom/templates/love-letter.manifest.json'), 'utf8'));
  const manifest = validateTemplateManifest(raw);
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.template.id, 'love-letter');
  assert.equal(manifest.template.variants.standard.assemblyMode, 'modular');
  assert.equal(manifest.template.variants.grand.assemblyMode, 'self-contained');
});

test('buildSequencedLoveLetter produces USDZ-safe Standard and Grand scenes with separate clips + Quick Look clip', () => {
  const tex = new THREE.Texture();
  for (const variant of ['standard', 'grand'] as const) {
    const built = buildSequencedLoveLetter(tex, variant);
    assert.equal(built.textMesh.name, 'LetterTextSurface');
    assert.equal(built.clips.length, 4);
    assert.equal(built.quickLookClip.name, 'LoveLetterQuickLook');
    const report = inspectScene(built.root, [...built.clips, built.quickLookClip]);
    assert.deepEqual(report.warnings, []);
    assert.equal(report.hasNegativeScale, false);
    assert.equal(report.hasZeroScale, false);
    assert.equal(Boolean(built.root.getObjectByName('ButterflyCompanion')), variant === 'grand');
  }
});

test('AnimationSequencer holds once-hold clips on final pose while keeping looping clips running and resets on replay', () => {
  const tex = new THREE.Texture();
  const built = buildSequencedLoveLetter(tex, 'standard');
  const seq = new AnimationSequencer(built.root, built.clips, [
    { clipName: 'EnvelopeReveal', startDelaySec: 0, mode: 'once-hold' },
    { clipName: 'RoseBloom', startDelaySec: 0.9, mode: 'once-hold' },
    { clipName: 'ButterflyFlight', startDelaySec: 1.5, mode: 'loop' },
    { clipName: 'GoldShimmer', startDelaySec: 1.8, mode: 'loop' },
  ]);

  assert.equal(seq.getPhase(), 'revealing');
  const letter = built.root.getObjectByName('LetterCard')!;
  const initialY = letter.position.y;

  // Step through 4.0 seconds (EnvelopeReveal 2.8s + RoseBloom 0.9+2.4=3.3s both complete)
  for (let i = 0; i < 80; i++) seq.update(0.05);
  assert.equal(seq.getPhase(), 'settled');
  const settledY = letter.position.y;
  assert.ok(settledY > initialY + 0.1, 'Letter rises during EnvelopeReveal');

  // Advance another 1.0s: letter must remain completely stationary while butterfly keeps orbiting
  const butterfly = built.root.getObjectByName('ButterflyPrimary')!;
  const bPos1 = butterfly.position.clone();
  for (let i = 0; i < 20; i++) seq.update(0.05);
  assert.equal(letter.position.y, settledY, 'Letter remains steady after one-shot reveal');
  assert.ok(butterfly.position.distanceTo(bPos1) > 0.01, 'Butterfly continues looping');

  // Replay resets elapsed time and returns to initial pose
  seq.replay();
  assert.equal(seq.elapsedSeconds, 0);
  assert.equal(seq.getPhase(), 'revealing');
  assert.ok(Math.abs(letter.position.y - initialY) < 0.005);
  seq.dispose();
});

test('Cross-device share link codec round-trips Unicode & multiline messages with 12-hex slugs', () => {
  const slug = generateCardSlug();
  assert.match(slug, /^[a-f0-9]{12}$/);
  const encoded = encodeCardShare({
    templateId: 'love-letter',
    variant: 'grand',
    text: {
      recipient: 'Sofía',
      message: 'Line one.\nLine two with love — Happy Valentine’s Day!',
      sender: 'Juan',
    },
  });
  const decoded = decodeCardShare(slug, encoded);
  assert.ok(decoded);
  assert.equal(decoded.slug, slug);
  assert.equal(decoded.templateId, 'love-letter');
  assert.equal(decoded.variant, 'grand');
  assert.equal(decoded.text.recipient, 'Sofía');
  assert.match(decoded.text.message, /Line two/);
  const url = buildRecipientUrl('https://wishroom.example/', decoded);
  assert.ok(url.includes(`open=${slug}`));
  assert.ok(url.includes('#d='));
  assert.equal(new URL(url).searchParams.get('d'), null, 'Note payload must stay in URL fragment, not HTTP query');
});

test('Batch 07 V2 production assets, renders, and 12-cue timeline manifest are wired and present on disk', () => {
  const tpl = getTemplate('love-letter')!;
  assert.equal(tpl.variants.standard.assemblyMode, 'self-contained');
  assert.equal(tpl.variants.grand.assemblyMode, 'self-contained');

  const requiredPublicPaths = [
    tpl.previewImage,
    tpl.variants.standard.previewImage,
    tpl.variants.standard.glbUrl,
    tpl.variants.standard.ambientGlbUrl,
    tpl.variants.standard.quickLookGlbUrl,
    tpl.variants.standard.timelineUrl,
    tpl.variants.grand.previewImage,
    tpl.variants.grand.glbUrl,
    tpl.variants.grand.ambientGlbUrl,
    tpl.variants.grand.timelineUrl,
  ];
  for (const rel of requiredPublicPaths) {
    assert.ok(rel, 'Asset path must be defined');
    const diskPath = resolve('public', rel!.replace(/^\//, ''));
    assert.equal(existsSync(diskPath), true, `Missing staged Batch 07 file: ${diskPath}`);
  }

  const timeline = JSON.parse(readFileSync(resolve('public/wishroom/templates/Wishroom_Cinematic_Timeline_V2.json'), 'utf8')) as {
    cinematic_duration_sec: number;
    ambient_loop_duration_sec: number;
    cues: Array<{ id: string; time_sec: number }>;
  };
  assert.equal(timeline.cinematic_duration_sec, 28);
  assert.equal(timeline.ambient_loop_duration_sec, 8);
  assert.equal(timeline.cues.length, 12);
  assert.equal(timeline.cues[0].id, 'butterfly_arrival');
  assert.equal(timeline.cues[timeline.cues.length - 1].id, 'ambient_loop_transition');
});

test('extendClipReadingHold stretches a 28s Grand clip to 36s while holding the final pose steady', () => {
  const track = new THREE.VectorKeyframeTrack('Letter.position', [0, 14, 28], [0, 0, 0, 0, 0.2, 0, 0, 0.23, 0.03]);
  const clip = new THREE.AnimationClip('Wishroom_Valentine_Cinematic_V2', 28, [track]);
  const [extended] = extendClipReadingHold([clip], 36);
  assert.equal(extended.duration, 36);
  const t = extended.tracks[0];
  assert.equal(t.times[t.times.length - 1], 36);
  assert.ok(Math.abs(t.values[t.values.length - 3] - 0) < 1e-5);
  assert.ok(Math.abs(t.values[t.values.length - 2] - 0.23) < 1e-5);
  assert.ok(Math.abs(t.values[t.values.length - 1] - 0.03) < 1e-5);
});

test('compactClipsForUsdz drops static tracks, strips redundant flat holds, and snaps timestamps to integer 30fps frames', () => {
  const times: number[] = [];
  const staticVals: number[] = [];
  const animVals: number[] = [];
  // 3 seconds at 30fps (91 frames): flat hold 0..1s, linear rise 1..2s, flat hold 2..3s
  for (let f = 0; f <= 90; f++) {
    times.push(f / 30);
    staticVals.push(1, 2, 3);
    const y = f <= 30 ? 0 : f >= 60 ? 1 : (f - 30) / 30;
    animVals.push(0, y, 0);
  }
  const clip = new THREE.AnimationClip('Test', 3, [
    new THREE.VectorKeyframeTrack('StaticNode.position', times, staticVals),
    new THREE.VectorKeyframeTrack('MovingNode.position', times, animVals),
  ]);
  const [compacted] = compactClipsForUsdz([clip], { snapFps: 30, motionFps: 15 });
  assert.equal(compacted.tracks.length, 1, 'Static track should be dropped');
  assert.equal(compacted.tracks[0].name, 'MovingNode.position');
  assert.ok(compacted.tracks[0].times.length < 25, 'Flat holds should be stripped');
  // Every snapped timestamp * 30 must be an exact integer frame
  for (const t of compacted.tracks[0].times) {
    assert.ok(Math.abs(t * 30 - Math.round(t * 30)) < 1e-5, `Expected integer frame for t=${t}`);
  }
});

test('compactClipsForUsdz preserves rapid single-frame quaternion turns', () => {
  const times = [8.4, 8.433333, 8.466667];
  const values = [
    0.3423, 0.234, 0.075, 0.9069,
    0.3501, 0.5352, -0.0769, 0.7649,
    0.1869, -0.6641, 0.3033, 0.6574,
  ];
  const clip = new THREE.AnimationClip('Turn', 8.5, [
    new THREE.QuaternionKeyframeTrack('Butterfly_Hero_01.quaternion', times, values),
  ]);
  const [compacted] = compactClipsForUsdz([clip], { snapFps: 30, motionFps: 15 });
  assert.equal(compacted.tracks[0].times.length, 3, 'Rapid turn keyframe at 8.43s must be preserved');
});

test('compactClipsForUsdz keeps Float64 timestamps so USDZExporter writes exact integer timecodes', () => {
  const clip = new THREE.AnimationClip('Long', 36, [
    new THREE.VectorKeyframeTrack('Node.position', [0, 994 / 30, 36], [0, 0, 0, 0, 1, 0, 0, 2, 0]),
  ]);
  const [compacted] = compactClipsForUsdz([clip], { snapFps: 30, motionFps: 15 });
  assert.equal((compacted.tracks[0].times[1] * 30).toPrecision(7), '994.0000');
});

test('compactClipsForUsdz preserves final pose when final step sample snaps to the same frame as the previous hold', () => {
  const stepTrack = new THREE.VectorKeyframeTrack(
    'Card.position',
    [0, 0.04],
    [0, 0, 0, 0, 1, 0],
    THREE.InterpolateDiscrete,
  );
  const clip = new THREE.AnimationClip('Step', 0.04, [stepTrack]);
  const [compacted] = compactClipsForUsdz([clip], { snapFps: 30, motionFps: 15 });
  assert.equal(compacted.tracks.length, 1);
  const out = compacted.tracks[0];
  assert.equal(out.values[out.values.length - 2], 1, 'Final Y pose must not be overwritten by the earlier hold sample');
});

test('inspectUsdaText accurately counts exported timeSamples blocks, authored keys, timing metadata, and nested Scene prims', () => {
  const sampleUsda = `#usda 1.0
(
  startTimeCode = 0
  endTimeCode = 120
  timeCodesPerSecond = 30
)
def Xform "Root" {
  def Xform "Scene" {
    def Xform "CardSceneRoot" {
      float3 xformOp:translate.timeSamples = {
        0: (0, 0, 0),
        60: (0, 1, 0),
        120: (0, 0, 0),
      }
    }
  }
}`;
  const info = inspectUsdaText(sampleUsda);
  assert.equal(info.timeSampleBlocks, 1);
  assert.equal(info.authoredSamples, 3);
  assert.equal(info.startTimeCode, 0);
  assert.equal(info.endTimeCode, 120);
  assert.equal(info.fps, 30);
  assert.equal(info.hasNestedScene, false);
});
