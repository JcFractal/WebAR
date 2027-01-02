import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { unzipSync } from 'three/examples/jsm/libs/fflate.module.js';
import { buildPlaceholderLoveLetter } from './placeholder';
import { findTextSurfaceMeshes } from './glb';
import { createCardTextTexture } from './textTexture';
import {
  compactClipsForUsdz,
  detectQuickLookSupport,
  exportAnimatedUsdz,
  inspectUsdaText,
  QUICK_LOOK_PIXEL,
  uploadUsdzToHttpsRelay,
  USDZ_HTTPS_RELAY_MAX_BYTES,
} from './usdz';

interface DiagCase {
  id: string;
  title: string;
  subtitle: string;
  build: () => Promise<{ root: THREE.Object3D; clips: THREE.AnimationClip[]; fps: number; filename: string }>;
}

const SAMPLE_TEXT = {
  recipient: 'Luis',
  message: 'iPhone Quick Look transform & Blender isolation check — Happy Valentine’s Day!',
  sender: 'Juan',
};

function fmtSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(2)} MB` : `${Math.round(bytes / 1024)} KB`;
}

function makeArLink(label: string, bg = '#661d31'): HTMLAnchorElement {
  const a = document.createElement('a');
  a.rel = 'ar';
  a.style.cssText = `display:inline-flex;align-items:center;gap:6px;padding:10px 14px;border-radius:999px;background:${bg};color:#fff9f2;text-decoration:none;font-weight:600;font-size:14px;`;
  const img = document.createElement('img');
  img.src = QUICK_LOOK_PIXEL;
  img.alt = '';
  img.width = 1;
  img.height = 1;
  img.style.cssText = 'position:absolute;opacity:0;pointer-events:none;';
  const span = document.createElement('span');
  span.textContent = label;
  a.append(img, span);
  return a;
}

function evalRestPose(root: THREE.Object3D, clips: THREE.AnimationClip[]): void {
  if (clips.length === 0) return;
  const mixer = new THREE.AnimationMixer(root);
  for (const clip of clips) mixer.clipAction(clip).play();
  mixer.setTime(0);
  root.updateMatrixWorld(true);
  mixer.stopAllAction();
  mixer.uncacheRoot(root);
}

function buildMinimalCube(mode: 'translate' | 'rotate' | 'scale'): {
  root: THREE.Object3D;
  clips: THREE.AnimationClip[];
} {
  const root = new THREE.Group();
  root.name = `CubeRoot_${mode}`;
  const mat = new THREE.MeshStandardMaterial({
    color: mode === 'translate' ? 0x7b1e36 : mode === 'rotate' ? 0xc5a059 : 0x2e5b4e,
    roughness: 0.4,
    metalness: 0.15,
  });
  const cube = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), mat);
  cube.name = 'AnimatedCube';
  cube.position.set(0, 0.1, 0);
  root.add(cube);

  const duration = 4;
  const steps = 40;
  const times: number[] = [];
  const values: number[] = [];
  const q = new THREE.Quaternion();
  const axis = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * duration;
    const u = (i / steps) * Math.PI * 2;
    times.push(t);
    if (mode === 'translate') {
      values.push(0.08 * Math.sin(u), 0.1 + 0.08 * (0.5 - 0.5 * Math.cos(u)), 0);
    } else if (mode === 'rotate') {
      q.setFromAxisAngle(axis, u);
      values.push(q.x, q.y, q.z, q.w);
    } else {
      const s = 0.65 + 0.65 * (0.5 - 0.5 * Math.cos(u));
      values.push(s, s, s);
    }
  }

  const track =
    mode === 'translate'
      ? new THREE.VectorKeyframeTrack('AnimatedCube.position', times, values)
      : mode === 'rotate'
        ? new THREE.QuaternionKeyframeTrack('AnimatedCube.quaternion', times, values)
        : new THREE.VectorKeyframeTrack('AnimatedCube.scale', times, values);

  return { root, clips: [new THREE.AnimationClip(`Cube_${mode}`, duration, [track])] };
}

function attachBatch07Text(root: THREE.Object3D): void {
  const handle = createCardTextTexture(SAMPLE_TEXT, false, { width: 768, height: 1200 });
  const mat = new THREE.MeshStandardMaterial({
    name: 'Mat_LetterTextSurface',
    map: handle.texture,
    roughness: 0.98,
    metalness: 0,
    envMapIntensity: 0.22,
  });
  for (const m of findTextSurfaceMeshes(root)) m.material = mat;
}

function pruneToCenterpiece(root: THREE.Object3D): void {
  const keepNames = new Set(['LoveLetter_Centerpiece', 'Butterfly_Hero_01']);
  const rootScene = root.children[0] ?? root;
  for (const child of [...rootScene.children]) {
    if (!keepNames.has(child.name)) rootScene.remove(child);
  }
}

/**
 * Resamples active Batch 07 reveal window [8s..20s] into a uniform 12s / 10fps clip,
 * removes `__` from prim names, and strips normal/roughness/metallic maps to mirror Stage 1.
 */
function buildStage1ProfileBatch07(root: THREE.Object3D, clips: THREE.AnimationClip[]): THREE.AnimationClip[] {
  const renameMap = new Map<string, string>();
  root.traverse((obj) => {
    if (obj.name.includes('__')) {
      const clean = obj.name.replace(/__/g, '_');
      renameMap.set(obj.name, clean);
      obj.name = clean;
    }
    if (obj instanceof THREE.Mesh) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          m.normalMap = null;
          m.roughnessMap = null;
          m.metalnessMap = null;
        }
      }
    }
  });

  const tStart = 8;
  const duration = 12;
  const sampleFps = 10;
  const steps = duration * sampleFps;

  return clips.map((clip) => {
    const outTracks: THREE.KeyframeTrack[] = [];
    for (const track of clip.tracks) {
      const binding = THREE.PropertyBinding.parseTrackName(track.name);
      const prop = binding.propertyName;
      if (prop !== 'position' && prop !== 'quaternion' && prop !== 'scale') continue;
      const mappedNode = renameMap.get(binding.nodeName) ?? binding.nodeName;
      const target = THREE.PropertyBinding.findNode(root, mappedNode);
      if (!target) continue;
      const stride = prop === 'quaternion' ? 4 : 3;
      const interp = (
        track as THREE.KeyframeTrack & { createInterpolant(result?: Float32Array): THREE.Interpolant }
      ).createInterpolant(new Float32Array(stride));
      const times: number[] = [];
      const values: number[] = [];
      for (let i = 0; i <= steps; i++) {
        const localT = i / sampleFps;
        times.push(localT);
        const sample = interp.evaluate(tStart + localT) as ArrayLike<number>;
        for (let j = 0; j < stride; j++) values.push(sample[j]);
      }
      const newName = `${mappedNode}.${prop}`;
      const outTrack =
        prop === 'quaternion'
          ? new THREE.QuaternionKeyframeTrack(newName, times, values)
          : new THREE.VectorKeyframeTrack(newName, times, values);
      outTrack.times = Float64Array.from(times) as unknown as Float32Array;
      outTracks.push(outTrack);
    }
    return new THREE.AnimationClip(clip.name, duration, outTracks);
  });
}

export function showIosDiagnosticsV2(app: HTMLElement): () => void {
  const ql = detectQuickLookSupport();
  const loader = new GLTFLoader();
  const stageBlobUrls = new Map<string, string>();
  const logEntries: Record<string, string> = {};

  const cases: DiagCase[] = [
    {
      id: 'case1-baseline',
      title: '1. Original Working Procedural Card Spike',
      subtitle: 'Baseline (?card-spike) · 12 s · 30 fps · Blob + HTTPS',
      async build() {
        const tex = createCardTextTexture(SAMPLE_TEXT, true);
        const built = buildPlaceholderLoveLetter(tex.texture);
        evalRestPose(built.root, built.clips);
        return { root: built.root, clips: built.clips, fps: 30, filename: 'diag2-1-baseline.usdz' };
      },
    },
    {
      id: 'case2-cube-translate',
      title: '2. Minimal Cube — Translation Only',
      subtitle: '1 rigid track (`xformOp:translate.timeSamples`) · 4 s · 30 fps · Blob + HTTPS',
      async build() {
        const built = buildMinimalCube('translate');
        evalRestPose(built.root, built.clips);
        return { root: built.root, clips: built.clips, fps: 30, filename: 'diag2-2-translate.usdz' };
      },
    },
    {
      id: 'case3-cube-rotate',
      title: '3. Minimal Cube — Rotation Only',
      subtitle: '1 rigid track (`xformOp:orient.timeSamples`) · 4 s · 30 fps · Blob + HTTPS',
      async build() {
        const built = buildMinimalCube('rotate');
        evalRestPose(built.root, built.clips);
        return { root: built.root, clips: built.clips, fps: 30, filename: 'diag2-3-rotate.usdz' };
      },
    },
    {
      id: 'case4-cube-scale',
      title: '4. Minimal Cube — Positive Scale Only',
      subtitle: '1 rigid track (`xformOp:scale.timeSamples`, 0.65→1.3) · 4 s · 30 fps · Blob + HTTPS',
      async build() {
        const built = buildMinimalCube('scale');
        evalRestPose(built.root, built.clips);
        return { root: built.root, clips: built.clips, fps: 30, filename: 'diag2-4-scale.usdz' };
      },
    },
    {
      id: 'case5-batch07-fixed-root',
      title: '5. Batch 07 Centerpiece — Fixed Root (No Nested "Scene")',
      subtitle: 'Same Stage 2 Blender GLB with duplicate "Scene" prim eliminated · 36 s · 30 fps · Blob + HTTPS',
      async build() {
        const gltf = await loader.loadAsync('/wishroom/assets/batch07/Wishroom_Valentine_Standard_QuickLook_V2.glb');
        pruneToCenterpiece(gltf.scene);
        attachBatch07Text(gltf.scene);
        evalRestPose(gltf.scene, gltf.animations);
        const clips = compactClipsForUsdz(gltf.animations, { snapFps: 30, motionFps: 15 });
        return { root: gltf.scene, clips, fps: 30, filename: 'diag2-5-batch07-fixedroot.usdz' };
      },
    },
    {
      id: 'case6-batch07-stage1-profile',
      title: '6. Batch 07 Centerpiece — Stage-1 Profile (12 s Uniform, Immediate Open, No __ / No Normal Maps)',
      subtitle: 'Starts at t=8s reveal so flap opens immediately · uniform 10 fps · 0 OpenUSD warnings · Blob + HTTPS',
      async build() {
        const gltf = await loader.loadAsync('/wishroom/assets/batch07/Wishroom_Valentine_Standard_QuickLook_V2.glb');
        pruneToCenterpiece(gltf.scene);
        attachBatch07Text(gltf.scene);
        const clips = buildStage1ProfileBatch07(gltf.scene, gltf.animations);
        evalRestPose(gltf.scene, clips);
        return { root: gltf.scene, clips, fps: 30, filename: 'diag2-6-batch07-stage1profile.usdz' };
      },
    },
  ];

  app.innerHTML = '';
  const shell = document.createElement('main');
  shell.style.cssText =
    'max-width:740px;margin:0 auto;padding:20px 16px 56px;font-family:system-ui,-apple-system,sans-serif;color:#2b1d20;background:#faf5ed;min-height:100vh;';

  const h1 = document.createElement('h1');
  h1.textContent = 'iPhone Quick Look Isolation Suite v2 (?ios-diag2)';
  h1.style.cssText = 'font-size:22px;margin:0 0 6px;color:#4a1022;';

  const envLine = document.createElement('p');
  envLine.style.cssText = 'margin:0 0 18px;font-size:13px;color:#6b555a;line-height:1.45;';
  envLine.textContent = `Safari rel="ar": ${ql.supportsRelAr ? 'YES' : 'NO'} · iOS: ${ql.isIos ? 'YES' : 'NO'}${
    ql.inAppBrowser ? ` · In-App: ${ql.inAppBrowser} (open in Safari!)` : ''
  }. All metrics below are parsed directly from the exported model.usda inside each USDZ archive.`;

  shell.append(h1, envLine);

  const list = document.createElement('div');
  list.style.cssText = 'display:flex;flex-direction:column;gap:14px;';
  shell.append(list);

  for (const c of cases) {
    const card = document.createElement('section');
    card.style.cssText =
      'background:#fffdf9;border:1px solid #e4d5c3;border-radius:16px;padding:16px;box-shadow:0 6px 18px rgba(43,29,32,0.06);';

    const title = document.createElement('h2');
    title.textContent = c.title;
    title.style.cssText = 'font-size:16px;margin:0 0 4px;color:#3d1020;';

    const sub = document.createElement('p');
    sub.textContent = c.subtitle;
    sub.style.cssText = 'font-size:13px;margin:0 0 12px;color:#6b555a;';

    const row = document.createElement('div');
    row.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;';

    const prepBtn = document.createElement('button');
    prepBtn.type = 'button';
    prepBtn.textContent = 'Prepare USDZ';
    prepBtn.style.cssText =
      'padding:10px 14px;border-radius:999px;border:1px solid #661d31;background:#fff;color:#661d31;font-weight:600;font-size:14px;cursor:pointer;';

    const blobLink = makeArLink('Open in AR (Blob)');
    blobLink.hidden = true;
    const httpsLink = makeArLink('Open in AR (HTTPS)', '#8a5a18');
    httpsLink.hidden = true;

    const meta = document.createElement('div');
    meta.style.cssText = 'margin-top:10px;font-size:12px;font-family:ui-monospace,monospace;color:#523e42;';

    prepBtn.addEventListener('click', async () => {
      prepBtn.disabled = true;
      prepBtn.textContent = 'Building…';
      meta.textContent = 'Exporting USDZ & inspecting model.usda…';
      try {
        const { root, clips, fps, filename } = await c.build();
        const res = await exportAnimatedUsdz(root, clips, fps);
        const prev = stageBlobUrls.get(c.id);
        if (prev) URL.revokeObjectURL(prev);
        stageBlobUrls.set(c.id, res.blobUrl);

        const files = unzipSync(new Uint8Array(await res.blob.arrayBuffer()));
        const usdaText = files['model.usda'] ? new TextDecoder().decode(files['model.usda']) : '';
        const info = inspectUsdaText(usdaText);

        blobLink.href = res.blobUrl;
        blobLink.download = filename;
        blobLink.hidden = false;

        let httpsNote = 'HTTPS relay: skipped (>4 MB)';
        if (res.bytes <= USDZ_HTTPS_RELAY_MAX_BYTES) {
          try {
            const up = await uploadUsdzToHttpsRelay(res.blob, filename);
            httpsLink.href = up.url;
            httpsLink.download = filename;
            httpsLink.hidden = false;
            httpsNote = `HTTPS relay: ready (${Math.round(up.ms)} ms)`;
          } catch (err) {
            httpsNote = `HTTPS relay failed: ${err instanceof Error ? err.message : String(err)}`;
          }
        }

        const summary = `USDZ ${fmtSize(res.bytes)} | model.usda ${fmtSize(info.usdaBytes)} | ${info.timeSampleBlocks} exported tracks | ${info.authoredSamples.toLocaleString()} authored keys | ${info.startTimeCode ?? 0}..${info.endTimeCode ?? 0}@${info.fps ?? fps}fps | nestedScene:${info.hasNestedScene ? 'YES' : 'no'} | ${Math.round(res.ms)} ms | ${httpsNote}`;
        meta.textContent = summary;
        logEntries[c.id] = summary;
        prepBtn.textContent = 'Rebuild';
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        meta.textContent = `Error: ${msg}`;
        logEntries[c.id] = `ERROR: ${msg}`;
        prepBtn.textContent = 'Retry';
      } finally {
        prepBtn.disabled = false;
      }
    });

    row.append(prepBtn, blobLink, httpsLink);
    card.append(title, sub, row, meta);
    list.append(card);
  }

  // Independent Pixar OpenUSD Reference USDZs (ZERO Three.js USDZExporter)
  const staticRefs = [
    {
      title: '7. Independent Reference USDZ — Pixar OpenUSD Animated Cube (ZERO Three.js)',
      subtitle: 'Authored directly with Pixar OpenUSD 26.8 (`pxr.Usd` + `CreateNewUsdzPackage`) · ~10 KB · Direct HTTPS',
      href: '/wishroom/diag/openusd-ref-cube.usdz',
      label: 'Open Pixar OpenUSD Cube in AR (HTTPS)',
    },
    {
      title: '8. Independent Reference USDZ — Pixar OpenUSD Repacked Batch 07 Centerpiece',
      subtitle: 'Repacked via Pixar OpenUSD `CreateNewUsdzPackage` with duplicate "Scene" prim removed · 1.13 MB · Direct HTTPS',
      href: '/wishroom/diag/openusd-repacked-stage2.usdz',
      label: 'Open OpenUSD Repacked Batch 07 in AR (HTTPS)',
    },
  ];
  for (const ref of staticRefs) {
    const card = document.createElement('section');
    card.style.cssText =
      'background:#f4fbf7;border:1px solid #b6dac4;border-radius:16px;padding:16px;box-shadow:0 6px 18px rgba(43,29,32,0.06);';
    const title = document.createElement('h2');
    title.textContent = ref.title;
    title.style.cssText = 'font-size:16px;margin:0 0 4px;color:#1b4d33;';
    const sub = document.createElement('p');
    sub.textContent = ref.subtitle;
    sub.style.cssText = 'font-size:13px;margin:0 0 12px;color:#3d634f;';
    const link = makeArLink(ref.label, '#1b5e3c');
    link.href = ref.href;
    card.append(title, sub, link);
    list.append(card);
  }

  // 9. Local Blender GLB Picker (test Butterfly_Flapping.glb, Butterfly_Flight.glb, LoveLetter_Reveal.glb, Rose_Burgundy_Bloom.glb, etc.)
  const pickerCard = document.createElement('section');
  pickerCard.style.cssText =
    'background:#fffdf9;border:1px solid #d9c5a9;border-radius:16px;padding:16px;box-shadow:0 6px 18px rgba(43,29,32,0.06);';
  const pickerTitle = document.createElement('h2');
  pickerTitle.textContent = '9. Test Any Local Blender .glb (Original Working Pipeline)';
  pickerTitle.style.cssText = 'font-size:16px;margin:0 0 4px;color:#3d1020;';
  const pickerSub = document.createElement('p');
  pickerSub.textContent =
    'Pick Butterfly_Flapping.glb, Butterfly_Flight.glb, LoveLetter_Reveal.glb, Rose_Burgundy_Bloom.glb, Butterfly_Landing_Takeoff_V2.glb, or a minimal Blender cube .glb directly from Files.';
  pickerSub.style.cssText = 'font-size:13px;margin:0 0 12px;color:#6b555a;';

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.glb,model/gltf-binary';
  fileInput.style.cssText = 'display:block;margin-bottom:10px;font-size:14px;';

  const compactLabel = document.createElement('label');
  compactLabel.style.cssText = 'display:flex;align-items:center;gap:6px;font-size:13px;margin-bottom:10px;color:#523e42;';
  const compactCheckbox = document.createElement('input');
  compactCheckbox.type = 'checkbox';
  compactCheckbox.checked = false;
  compactLabel.append(compactCheckbox, document.createTextNode('Apply compactClipsForUsdz (unchecked = raw original ?card-spike pipeline)'));

  const pickerRow = document.createElement('div');
  pickerRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;';
  const pickerBlobLink = makeArLink('Open Local GLB in AR (Blob)');
  pickerBlobLink.hidden = true;
  const pickerHttpsBtn = document.createElement('button');
  pickerHttpsBtn.type = 'button';
  pickerHttpsBtn.textContent = 'Prepare HTTPS USDZ';
  pickerHttpsBtn.hidden = true;
  pickerHttpsBtn.style.cssText =
    'padding:10px 14px;border-radius:999px;border:1px solid #8a5a18;background:#fff;color:#8a5a18;font-weight:600;font-size:14px;cursor:pointer;';
  const pickerHttpsLink = makeArLink('Open Local GLB in AR (HTTPS)', '#8a5a18');
  pickerHttpsLink.hidden = true;
  pickerRow.append(pickerBlobLink, pickerHttpsBtn, pickerHttpsLink);

  const pickerMeta = document.createElement('div');
  pickerMeta.style.cssText = 'margin-top:10px;font-size:12px;font-family:ui-monospace,monospace;color:#523e42;';

  let lastLocalExport: { blob: Blob; filename: string; key: string; baseSummary: string } | null = null;

  pickerHttpsBtn.addEventListener('click', async () => {
    if (!lastLocalExport) return;
    pickerHttpsBtn.disabled = true;
    pickerHttpsBtn.textContent = 'Uploading…';
    try {
      const up = await uploadUsdzToHttpsRelay(lastLocalExport.blob, lastLocalExport.filename);
      pickerHttpsLink.href = up.url;
      pickerHttpsLink.download = lastLocalExport.filename;
      pickerHttpsLink.hidden = false;
      const summary = `${lastLocalExport.baseSummary} | HTTPS relay: ready (${Math.round(up.ms)} ms)`;
      pickerMeta.textContent = summary;
      logEntries[lastLocalExport.key] = summary;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const summary = `${lastLocalExport.baseSummary} | HTTPS relay failed: ${msg}`;
      pickerMeta.textContent = summary;
      logEntries[lastLocalExport.key] = summary;
    } finally {
      pickerHttpsBtn.disabled = false;
      pickerHttpsBtn.textContent = 'Prepare HTTPS USDZ';
    }
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    pickerMeta.textContent = `Loading ${file.name}…`;
    pickerBlobLink.hidden = true;
    pickerHttpsBtn.hidden = true;
    pickerHttpsLink.hidden = true;
    lastLocalExport = null;
    try {
      const buf = await file.arrayBuffer();
      const gltf = await loader.parseAsync(buf, '');
      evalRestPose(gltf.scene, gltf.animations);
      const clips = compactCheckbox.checked
        ? compactClipsForUsdz(gltf.animations, { snapFps: 30, motionFps: 15 })
        : gltf.animations;
      const res = await exportAnimatedUsdz(gltf.scene, clips, 30);
      const prev = stageBlobUrls.get('local-glb');
      if (prev) URL.revokeObjectURL(prev);
      stageBlobUrls.set('local-glb', res.blobUrl);

      const files = unzipSync(new Uint8Array(await res.blob.arrayBuffer()));
      const usdaText = files['model.usda'] ? new TextDecoder().decode(files['model.usda']) : '';
      const info = inspectUsdaText(usdaText);
      const outName = file.name.replace(/\.glb$/i, '.usdz');

      pickerBlobLink.href = res.blobUrl;
      pickerBlobLink.download = outName;
      pickerBlobLink.hidden = false;

      const baseSummary = `${file.name} -> USDZ ${fmtSize(res.bytes)} | model.usda ${fmtSize(info.usdaBytes)} | ${info.timeSampleBlocks} exported tracks | ${info.authoredSamples.toLocaleString()} authored keys | ${info.startTimeCode ?? 0}..${info.endTimeCode ?? 0}@${info.fps ?? 30}fps | nestedScene:${info.hasNestedScene ? 'YES' : 'no'} | ${Math.round(res.ms)} ms`;
      let httpsNote = 'HTTPS relay: skipped (>4 MB)';
      if (res.bytes <= USDZ_HTTPS_RELAY_MAX_BYTES) {
        pickerHttpsBtn.hidden = false;
        lastLocalExport = { blob: res.blob, filename: outName, key: `local:${file.name}`, baseSummary };
        httpsNote = 'HTTPS relay: opt-in (tap Prepare HTTPS USDZ)';
      }

      const summary = `${baseSummary} | ${httpsNote}`;
      pickerMeta.textContent = summary;
      logEntries[`local:${file.name}`] = summary;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      pickerMeta.textContent = `Error: ${msg}`;
      logEntries[`local:${file.name}`] = `ERROR: ${msg}`;
    }
  });

  pickerCard.append(pickerTitle, pickerSub, fileInput, compactLabel, pickerRow, pickerMeta);
  list.append(pickerCard);

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.textContent = 'Copy Diagnostic Metrics';
  copyBtn.style.cssText =
    'margin-top:20px;padding:11px 16px;border-radius:999px;border:none;background:#3d1020;color:#fff;font-weight:600;font-size:14px;cursor:pointer;';
  copyBtn.addEventListener('click', async () => {
    const report = [
      `UA: ${navigator.userAgent}`,
      `rel="ar": ${ql.supportsRelAr}, iOS: ${ql.isIos}, inApp: ${ql.inAppBrowser ?? 'none'}`,
      ...Object.entries(logEntries).map(([k, v]) => `${k}: ${v}`),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(report);
      copyBtn.textContent = 'Copied!';
      window.setTimeout(() => (copyBtn.textContent = 'Copy Diagnostic Metrics'), 2000);
    } catch {
      window.prompt('Copy diagnostic report:', report);
    }
  });
  shell.append(copyBtn);
  app.append(shell);

  return () => {
    for (const u of stageBlobUrls.values()) URL.revokeObjectURL(u);
    stageBlobUrls.clear();
  };
}
