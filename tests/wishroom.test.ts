import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { inspectScene } from '../src/cards/glb.ts';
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
  const tpl = getTemplate('love-letter')!;
  const seq = new AnimationSequencer(built.root, built.clips, tpl.variants.standard.sequenceRules);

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
