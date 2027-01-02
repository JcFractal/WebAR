import * as THREE from 'three';
import { USDZExporter } from 'three/examples/jsm/exporters/USDZExporter.js';

export interface QuickLookSupport {
  supportsRelAr: boolean;
  isIos: boolean;
  inAppBrowser: string | null;
}

export interface UsdzExportResult {
  blob: Blob;
  blobUrl: string;
  bytes: number;
  ms: number;
}

export interface HttpsRelayResult {
  id: string;
  url: string;
  bytes: number;
  ms: number;
}

/** Detects iOS Safari Quick Look (`rel="ar"`) and common in-app webviews that block Quick Look. */
export function detectQuickLookSupport(ua = navigator.userAgent): QuickLookSupport {
  const anchor = document.createElement('a');
  const supportsRelAr = Boolean(anchor.relList && typeof anchor.relList.supports === 'function' && anchor.relList.supports('ar'));
  const isIos = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let inAppBrowser: string | null = null;
  if (/Instagram/i.test(ua)) inAppBrowser = 'Instagram';
  else if (/FBAN|FBAV/i.test(ua)) inAppBrowser = 'Facebook';
  else if (/WhatsApp/i.test(ua)) inAppBrowser = 'WhatsApp';
  else if (/TikTok|musical_ly/i.test(ua)) inAppBrowser = 'TikTok';
  else if (/Line\//i.test(ua)) inAppBrowser = 'LINE';
  return { supportsRelAr, isIos, inAppBrowser };
}

/**
 * Resamples cubic-spline (or otherwise non-1:1) KeyframeTracks into plain linear tracks before
 * passing them to USDZExporter, which assumes `values.length === times.length * stride`.
 */
export function normalizeClipsForUsdz(clips: THREE.AnimationClip[], fps = 30): THREE.AnimationClip[] {
  return clips.map((clip) => {
    const outTracks = clip.tracks.map((track) => {
      const binding = THREE.PropertyBinding.parseTrackName(track.name);
      const prop = binding.propertyName;
      if (prop !== 'position' && prop !== 'quaternion' && prop !== 'scale') return track;
      const stride = prop === 'quaternion' ? 4 : 3;
      const isLinear1To1 =
        track.values.length === track.times.length * stride &&
        track.getInterpolation() === THREE.InterpolateLinear;
      if (isLinear1To1) return track;

      const tStart = track.times[0] ?? 0;
      const tEnd = track.times[track.times.length - 1] ?? clip.duration;
      const steps = Math.max(2, Math.ceil(Math.max(0, tEnd - tStart) * fps));
      const times: number[] = [];
      const values: number[] = [];
      const interpolant = (
        track as THREE.KeyframeTrack & { createInterpolant(result?: Float32Array): THREE.Interpolant }
      ).createInterpolant(new Float32Array(stride));
      for (let i = 0; i <= steps; i++) {
        const t = i === steps ? tEnd : tStart + ((tEnd - tStart) * i) / steps;
        times.push(Number(t.toFixed(4)));
        const sample = interpolant.evaluate(t) as ArrayLike<number>;
        for (let j = 0; j < stride; j++) values.push(sample[j]);
      }
      return prop === 'quaternion'
        ? new THREE.QuaternionKeyframeTrack(track.name, times, values)
        : new THREE.VectorKeyframeTrack(track.name, times, values);
    });
    return new THREE.AnimationClip(clip.name, clip.duration, outTracks);
  });
}

/**
 * Extends an AnimationClip's final pose out to `targetDurationSec` so iPhone Quick Look
 * gives recipients extra serene reading time before the USDZ loops back to t = 0.
 */
export function extendClipReadingHold(clips: THREE.AnimationClip[], targetDurationSec: number): THREE.AnimationClip[] {
  return clips.map((clip) => {
    if (clip.duration >= targetDurationSec - 0.05) return clip;
    const outTracks = clip.tracks.map((track) => {
      const binding = THREE.PropertyBinding.parseTrackName(track.name);
      const prop = binding.propertyName;
      if (prop !== 'position' && prop !== 'quaternion' && prop !== 'scale') return track;
      const stride = prop === 'quaternion' ? 4 : 3;
      const lastTime = track.times[track.times.length - 1] ?? 0;
      if (lastTime >= targetDurationSec - 0.05 || track.values.length < stride) return track;

      const times = Array.from(track.times);
      const values = Array.from(track.values);
      times.push(targetDurationSec);
      const start = values.length - stride;
      for (let i = 0; i < stride; i++) values.push(values[start + i]);
      return prop === 'quaternion'
        ? new THREE.QuaternionKeyframeTrack(track.name, times, values)
        : new THREE.VectorKeyframeTrack(track.name, times, values);
    });
    return new THREE.AnimationClip(clip.name, targetDurationSec, outTracks);
  });
}

export interface CompactClipsOptions {
  /** Target timecode FPS to snap timestamps onto integer frames (default 30). */
  snapFps?: number;
  /** Maximum sampling density during continuous motion (default 15 fps). */
  motionFps?: number;
  /** Position tolerance in meters for skipping flat/redundant keyframes (default 0.0005). */
  posEps?: number;
  /** Quaternion component tolerance for skipping flat/redundant keyframes (default 0.001). */
  quatEps?: number;
  /** Scale tolerance for skipping flat/redundant keyframes (default 0.0005). */
  scaleEps?: number;
}

/**
 * Compacts dense per-frame baked GLB AnimationClips for Apple Quick Look USDZ:
 * - Drops completely static tracks so USDZ emits static `xformOp` instead of redundant `timeSamples`.
 * - Removes redundant flat-hold keyframes while preserving exact motion start/end corner frames.
 * - Snaps timestamps to integer `snapFps` frames so `USDZExporter` writes clean integer timecodes.
 */
export function compactClipsForUsdz(
  clips: THREE.AnimationClip[],
  opts: CompactClipsOptions = {},
): THREE.AnimationClip[] {
  const snapFps = opts.snapFps ?? 30;
  const motionFps = opts.motionFps ?? 15;
  const posEps = opts.posEps ?? 0.0005;
  const quatEps = opts.quatEps ?? 0.001;
  const scaleEps = opts.scaleEps ?? 0.0005;
  const minDt = motionFps > 0 ? 1 / motionFps : 0;

  return normalizeClipsForUsdz(clips, snapFps).map((clip) => {
    const outTracks: THREE.KeyframeTrack[] = [];
    for (const track of clip.tracks) {
      const binding = THREE.PropertyBinding.parseTrackName(track.name);
      const prop = binding.propertyName;
      if (prop !== 'position' && prop !== 'quaternion' && prop !== 'scale') continue;
      const stride = prop === 'quaternion' ? 4 : 3;
      const eps = prop === 'quaternion' ? quatEps : prop === 'scale' ? scaleEps : posEps;
      const n = track.times.length;
      if (n === 0 || track.values.length < n * stride) continue;

      let maxDelta = 0;
      for (let i = 1; i < n; i++) {
        for (let j = 0; j < stride; j++) {
          const d = Math.abs(track.values[i * stride + j] - track.values[j]);
          if (d > maxDelta) maxDelta = d;
        }
      }
      if (maxDelta <= eps) continue;

      const keep: number[] = [0];
      for (let i = 1; i < n - 1; i++) {
        const prevIdx = keep[keep.length - 1];
        let diffPrev = 0;
        let diffNext = 0;
        for (let j = 0; j < stride; j++) {
          diffPrev = Math.max(diffPrev, Math.abs(track.values[i * stride + j] - track.values[prevIdx * stride + j]));
          diffNext = Math.max(diffNext, Math.abs(track.values[(i + 1) * stride + j] - track.values[i * stride + j]));
        }
        if (diffPrev <= eps && diffNext <= eps) continue;
        if (diffPrev <= eps || diffNext <= eps) {
          keep.push(i);
          continue;
        }
        const sharpEps = prop === 'quaternion' ? 0.08 : eps * 200;
        if (diffPrev >= sharpEps || diffNext >= sharpEps || track.times[i] - track.times[prevIdx] >= minDt - 1e-4) {
          keep.push(i);
        }
      }
      if (n > 1) keep.push(n - 1);

      const times: number[] = [];
      const values: number[] = [];
      let lastFrame = -1;
      for (let k = 0; k < keep.length; k++) {
        const idx = keep[k];
        const frame = Math.round(track.times[idx] * snapFps);
        if (frame <= lastFrame) {
          if (k === keep.length - 1 && values.length >= stride) {
            const base = values.length - stride;
            for (let j = 0; j < stride; j++) values[base + j] = track.values[idx * stride + j];
          }
          continue;
        }
        lastFrame = frame;
        times.push(frame / snapFps);
        for (let j = 0; j < stride; j++) values.push(track.values[idx * stride + j]);
      }
      if (times.length < 2) continue;

      const outTrack =
        prop === 'quaternion'
          ? new THREE.QuaternionKeyframeTrack(track.name, times, values)
          : new THREE.VectorKeyframeTrack(track.name, times, values);
      // KeyframeTrack stores times as Float32Array by default, which causes (frame/30)*30
      // to drift (e.g. 994.0001) in USDZExporter. Keep Float64 precision for exact integer timecodes.
      outTrack.times = Float64Array.from(times) as unknown as Float32Array;
      outTracks.push(outTrack);
    }
    const snappedDuration = Math.round(clip.duration * snapFps) / snapFps;
    return new THREE.AnimationClip(clip.name, snappedDuration, outTracks);
  });
}

/** Max payload accepted by Vercel serverless `/api/usdz-relay` (4 MiB). */
export const USDZ_HTTPS_RELAY_MAX_BYTES = 4 * 1024 * 1024;

/**
 * Exports a Three.js Object3D + AnimationClips to a Quick Look-compatible animated USDZ Blob.
 * Runs 100% client-side in the browser.
 */
export async function exportAnimatedUsdz(
  root: THREE.Object3D,
  clips: THREE.AnimationClip[],
  fps = 30,
): Promise<UsdzExportResult> {
  const started = performance.now();
  root.updateMatrixWorld(true);
  // Ensure 2.5D cutout materials (alphaMode: MASK) stay opaque-cutout for Quick Look parity.
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (mat instanceof THREE.MeshStandardMaterial && mat.alphaTest > 0) {
        mat.transparent = false;
      }
    }
  });
  const normalizedClips = normalizeClipsForUsdz(clips, fps);
  const exporter = new USDZExporter();
  // GLTFLoader names the root Group "Scene", which causes USDZExporter to nest a duplicate
  // `def Xform "Scene"` inside `/Root/Scenes/Scene` (Quick Look's sceneLibrary root).
  const prevName = root.name;
  const needsRootRename = !('isScene' in root && root.isScene) && prevName === 'Scene';
  if (needsRootRename) {
    const used = new Set<string>();
    root.traverse((obj) => {
      if (obj !== root && obj.name) used.add(obj.name);
    });
    let candidate = 'CardSceneRoot';
    let suffix = 1;
    while (used.has(candidate)) candidate = `CardSceneRoot_${suffix++}`;
    root.name = candidate;
  }
  let arrayBuffer: Uint8Array<ArrayBuffer>;
  try {
    arrayBuffer = await exporter.parseAsync(root, {
      ar: {
        anchoring: { type: 'plane' },
        planeAnchoring: { alignment: 'horizontal' },
      },
      includeAnchoringProperties: true,
      onlyVisible: true,
      quickLookCompatible: true,
      maxTextureSize: 1024,
      animations: normalizedClips,
      animationFrameRate: fps,
    });
  } finally {
    if (needsRootRename) root.name = prevName;
  }
  const blob = new Blob([arrayBuffer], { type: 'model/vnd.usdz+zip' });
  const blobUrl = URL.createObjectURL(blob);
  const ms = Math.round(performance.now() - started);
  return { blob, blobUrl, bytes: blob.size, ms };
}

export interface UsdaInspection {
  usdaBytes: number;
  timeSampleBlocks: number;
  authoredSamples: number;
  startTimeCode: number | null;
  endTimeCode: number | null;
  fps: number | null;
  hasNestedScene: boolean;
}

/** Parses actual exported `model.usda` text for ground-truth USDZ animation diagnostics. */
export function inspectUsdaText(usda: string): UsdaInspection {
  let timeSampleBlocks = 0;
  let authoredSamples = 0;
  let inBlock = false;
  let sceneDefCount = 0;
  for (const rawLine of usda.split('\n')) {
    const line = rawLine.trim();
    if (/^def\s+Xform\s+"Scene"/.test(line)) sceneDefCount++;
    if (line.includes('.timeSamples = {')) {
      timeSampleBlocks++;
      inBlock = true;
      continue;
    }
    if (inBlock) {
      if (line === '}') {
        inBlock = false;
      } else if (line.length > 0) {
        authoredSamples++;
      }
    }
  }
  const num = (re: RegExp): number | null => {
    const m = usda.match(re);
    return m ? Number(m[1]) : null;
  };
  return {
    usdaBytes: new TextEncoder().encode(usda).byteLength,
    timeSampleBlocks,
    authoredSamples,
    startTimeCode: num(/startTimeCode\s*=\s*([0-9.]+)/),
    endTimeCode: num(/endTimeCode\s*=\s*([0-9.]+)/),
    fps: num(/timeCodesPerSecond\s*=\s*([0-9.]+)/),
    hasNestedScene: sceneDefCount > 1,
  };
}

/** Uploads a browser-generated USDZ Blob to `/api/usdz-relay` for HTTPS Quick Look delivery. */
export async function uploadUsdzToHttpsRelay(blob: Blob, filename = 'card-spike.usdz'): Promise<HttpsRelayResult> {
  const started = performance.now();
  const endpoint = `${import.meta.env.BASE_URL}api/usdz-relay?name=${encodeURIComponent(filename)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'model/vnd.usdz+zip' },
    body: blob,
  });
  const payload = (await res.json().catch(() => ({}))) as {
    id?: string;
    url?: string;
    bytes?: number;
    message?: string;
    error?: string;
  };
  if (!res.ok || !payload.url || !payload.id) {
    throw new Error(payload.message || payload.error || `HTTPS USDZ relay failed (HTTP ${res.status}).`);
  }
  const absoluteUrl = new URL(payload.url, window.location.origin).toString();
  return {
    id: payload.id,
    url: absoluteUrl,
    bytes: payload.bytes ?? blob.size,
    ms: Math.round(performance.now() - started),
  };
}

/** Minimal 1x1 transparent PNG so `<a rel="ar">` contains the `<img>` child required by iOS Quick Look. */
export const QUICK_LOOK_PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
