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
    animations: clips,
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
