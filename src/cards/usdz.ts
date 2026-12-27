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
  const arrayBuffer = await exporter.parseAsync(root, {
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
  const blob = new Blob([arrayBuffer], { type: 'model/vnd.usdz+zip' });
  const blobUrl = URL.createObjectURL(blob);
  const ms = Math.round(performance.now() - started);
  return { blob, blobUrl, bytes: blob.size, ms };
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
