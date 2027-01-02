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
  extendClipReadingHold,
  inspectUsdaText,
  QUICK_LOOK_PIXEL,
  uploadUsdzToHttpsRelay,
  USDZ_HTTPS_RELAY_MAX_BYTES,
} from './usdz';

interface DiagStage {
  id: string;
  title: string;
  subtitle: string;
  build: () => Promise<{ root: THREE.Object3D; clips: THREE.AnimationClip[]; fps: number; filename: string }>;
}

const SAMPLE_TEXT = {
  recipient: 'Luis',
  message: 'iPhone Quick Look progressive animation check — Happy Valentine’s Day!',
  sender: 'Juan',
};

function fmtSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(2)} MB` : `${Math.round(bytes / 1024)} KB`;
}

function attachBatch07Text(root: THREE.Object3D): THREE.Texture {
  const handle = createCardTextTexture(SAMPLE_TEXT, false, { width: 768, height: 1200 });
  const mat = new THREE.MeshStandardMaterial({
    name: 'Mat_LetterTextSurface',
    map: handle.texture,
    roughness: 0.98,
    metalness: 0,
    envMapIntensity: 0.22,
  });
  for (const m of findTextSurfaceMeshes(root)) m.material = mat;
  return handle.texture;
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

function pruneToCenterpiece(root: THREE.Object3D): void {
  const keepNames = new Set(['LoveLetter_Centerpiece', 'Butterfly_Hero_01']);
  const rootScene = root.children[0] ?? root;
  const toRemove: THREE.Object3D[] = [];
  for (const child of rootScene.children) {
    if (!keepNames.has(child.name)) toRemove.push(child);
  }
  for (const child of toRemove) rootScene.remove(child);
}

function makeArLink(label: string): HTMLAnchorElement {
  const a = document.createElement('a');
  a.rel = 'ar';
  a.hidden = true;
  a.style.cssText =
    'display:inline-flex;align-items:center;gap:6px;padding:10px 14px;border-radius:999px;background:#661d31;color:#fff9f2;text-decoration:none;font-weight:600;font-size:14px;';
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

export function showIosDiagnostics(app: HTMLElement): () => void {
  const ql = detectQuickLookSupport();
  const loader = new GLTFLoader();
  const stageBlobUrls = new Map<string, string>();
  const logEntries: Record<string, string> = {};

  const stages: DiagStage[] = [
    {
      id: 'stage1-baseline',
      title: 'Stage 1 — Working Baseline (?card-spike placeholder)',
      subtitle: '12 s · 40 tracks · 30 fps integer timecodes · ~1.3 MB (Blob + HTTPS)',
      async build() {
        const tex = createCardTextTexture(SAMPLE_TEXT, true);
        const built = buildPlaceholderLoveLetter(tex.texture);
        evalRestPose(built.root, built.clips);
        return { root: built.root, clips: built.clips, fps: 30, filename: 'diag-stage1-baseline.usdz' };
      },
    },
    {
      id: 'stage2-batch07-centerpiece',
      title: 'Stage 2 — Batch 07 Centerpiece + Hero Butterfly Only',
      subtitle: 'Actual Batch 07 V2 envelope, seal, letter & hero butterfly · 36 s · 30 fps compacted · ~1.5 MB (Blob + HTTPS)',
      async build() {
        const gltf = await loader.loadAsync('/wishroom/assets/batch07/Wishroom_Valentine_Standard_QuickLook_V2.glb');
        pruneToCenterpiece(gltf.scene);
        attachBatch07Text(gltf.scene);
        evalRestPose(gltf.scene, gltf.animations);
        const clips = compactClipsForUsdz(gltf.animations, { snapFps: 30, motionFps: 15 });
        return { root: gltf.scene, clips, fps: 30, filename: 'diag-stage2-centerpiece.usdz' };
      },
    },
    {
      id: 'stage3-std-compacted-30fps',
      title: 'Stage 3 — Batch 07 Standard Full (FIXED: Compacted 30 fps)',
      subtitle: 'Full 12-rose Standard QuickLook V2 · integer 30 fps timecodes · ~52k samples · ~7.5 MB',
      async build() {
        const gltf = await loader.loadAsync('/wishroom/assets/batch07/Wishroom_Valentine_Standard_QuickLook_V2.glb');
        attachBatch07Text(gltf.scene);
        evalRestPose(gltf.scene, gltf.animations);
        const clips = compactClipsForUsdz(gltf.animations, { snapFps: 30, motionFps: 15 });
        return { root: gltf.scene, clips, fps: 30, filename: 'diag-stage3-std-fixed.usdz' };
      },
    },
    {
      id: 'stage4-std-raw-24fps',
      title: 'Stage 4 — Batch 07 Standard Full (RAW PR #16: 24 fps dense)',
      subtitle: 'Uncompacted 315k samples · fractional 24 fps timecodes · ~24.3 MB (A/B repro of original failure)',
      async build() {
        const gltf = await loader.loadAsync('/wishroom/assets/batch07/Wishroom_Valentine_Standard_QuickLook_V2.glb');
        const wrap = new THREE.Group();
        wrap.add(gltf.scene);
        attachBatch07Text(wrap);
        return { root: wrap, clips: gltf.animations, fps: 24, filename: 'diag-stage4-std-raw24.usdz' };
      },
    },
    {
      id: 'stage5-grand-compacted-30fps',
      title: 'Stage 5 — Batch 07 Grand Full (FIXED: Compacted 30 fps, 36 s)',
      subtitle: 'Full 18-rose Grand edition extended to 36 s · integer 30 fps timecodes',
      async build() {
        const gltf = await loader.loadAsync('/wishroom/assets/batch07/Wishroom_Valentine_Grand_Cinematic_V2.glb');
        attachBatch07Text(gltf.scene);
        const held = extendClipReadingHold(gltf.animations, 36);
        evalRestPose(gltf.scene, held);
        const clips = compactClipsForUsdz(held, { snapFps: 30, motionFps: 15 });
        return { root: gltf.scene, clips, fps: 30, filename: 'diag-stage5-grand-fixed.usdz' };
      },
    },
  ];

  app.innerHTML = '';
  const shell = document.createElement('main');
  shell.style.cssText =
    'max-width:720px;margin:0 auto;padding:20px 16px 48px;font-family:system-ui,-apple-system,sans-serif;color:#2b1d20;background:#faf5ed;min-height:100vh;';

  const h1 = document.createElement('h1');
  h1.textContent = 'iPhone Quick Look Progressive Diagnostics';
  h1.style.cssText = 'font-size:22px;margin:0 0 6px;color:#4a1022;';

  const envLine = document.createElement('p');
  envLine.style.cssText = 'margin:0 0 18px;font-size:13px;color:#6b555a;line-height:1.45;';
  envLine.textContent = `Safari rel="ar": ${ql.supportsRelAr ? 'YES' : 'NO'} · iOS: ${ql.isIos ? 'YES' : 'NO'}${
    ql.inAppBrowser ? ` · In-App: ${ql.inAppBrowser} (open in Safari!)` : ''
  }. Tap Prepare on each stage in order, then tap Open in AR and note whether the butterfly & envelope animate.`;

  shell.append(h1, envLine);

  const list = document.createElement('div');
  list.style.cssText = 'display:flex;flex-direction:column;gap:14px;';
  shell.append(list);

  for (const stage of stages) {
    const card = document.createElement('section');
    card.style.cssText =
      'background:#fffdf9;border:1px solid #e4d5c3;border-radius:16px;padding:16px;box-shadow:0 6px 18px rgba(43,29,32,0.06);';

    const title = document.createElement('h2');
    title.textContent = stage.title;
    title.style.cssText = 'font-size:16px;margin:0 0 4px;color:#3d1020;';

    const sub = document.createElement('p');
    sub.textContent = stage.subtitle;
    sub.style.cssText = 'font-size:13px;margin:0 0 12px;color:#6b555a;';

    const row = document.createElement('div');
    row.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;';

    const prepBtn = document.createElement('button');
    prepBtn.type = 'button';
    prepBtn.textContent = 'Prepare USDZ';
    prepBtn.style.cssText =
      'padding:10px 14px;border-radius:999px;border:1px solid #661d31;background:#fff;color:#661d31;font-weight:600;font-size:14px;cursor:pointer;';

    const blobLink = makeArLink('Open in AR (Blob)');
    const httpsLink = makeArLink('Open in AR (HTTPS)');
    httpsLink.style.background = '#8a5a18';

    const meta = document.createElement('div');
    meta.style.cssText = 'margin-top:10px;font-size:12px;font-family:ui-monospace,monospace;color:#523e42;';

    prepBtn.addEventListener('click', async () => {
      prepBtn.disabled = true;
      prepBtn.textContent = 'Building…';
      meta.textContent = 'Loading GLB & exporting USDZ…';
      try {
        const { root, clips, fps, filename } = await stage.build();
        const res = await exportAnimatedUsdz(root, clips, fps);
        const prevBlobUrl = stageBlobUrls.get(stage.id);
        if (prevBlobUrl) URL.revokeObjectURL(prevBlobUrl);
        stageBlobUrls.set(stage.id, res.blobUrl);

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
        logEntries[stage.id] = summary;
        prepBtn.textContent = 'Rebuild';
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        meta.textContent = `Error: ${msg}`;
        logEntries[stage.id] = `ERROR: ${msg}`;
        prepBtn.textContent = 'Retry';
      } finally {
        prepBtn.disabled = false;
      }
    });

    row.append(prepBtn, blobLink, httpsLink);
    card.append(title, sub, row, meta);
    list.append(card);
  }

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
