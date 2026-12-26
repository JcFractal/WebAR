import { sanitizeCardText, type CardText } from '../cards/textTexture.ts';
import type { SceneVariantId } from './templates/types.ts';

export interface SharedCardPayload {
  slug: string;
  templateId: string;
  variant: SceneVariantId;
  text: CardText;
  createdAt: string;
}

const STORAGE_PREFIX = 'wishroom:card:';

interface CompactWirePayload {
  t: string;
  v: 's' | 'g';
  r: string;
  m: string;
  s: string;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function generateCardSlug(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function encodeCardShare(payload: Pick<SharedCardPayload, 'templateId' | 'variant' | 'text'>): string {
  const clean = sanitizeCardText(payload.text);
  const wire: CompactWirePayload = {
    t: payload.templateId,
    v: payload.variant === 'grand' ? 'g' : 's',
    r: clean.recipient,
    m: clean.message,
    s: clean.sender,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(wire));
  return bytesToBase64Url(bytes);
}

export function decodeCardShare(
  slug: string,
  encoded: string,
): SharedCardPayload | null {
  try {
    const json = new TextDecoder().decode(base64UrlToBytes(encoded));
    const wire = JSON.parse(json) as Partial<CompactWirePayload>;
    if (!wire || typeof wire.t !== 'string') return null;
    return {
      slug,
      templateId: wire.t,
      variant: wire.v === 'g' ? 'grand' : 'standard',
      text: sanitizeCardText({ recipient: wire.r, message: wire.m, sender: wire.s }),
      createdAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveLocalCardShare(payload: SharedCardPayload): void {
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${payload.slug}`, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode restrictions; URL encoding carries the full card.
  }
}

export function loadLocalCardShare(slug: string): SharedCardPayload | null {
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${slug}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SharedCardPayload>;
    if (!parsed || typeof parsed.templateId !== 'string') return null;
    return {
      slug,
      templateId: parsed.templateId,
      variant: parsed.variant === 'grand' ? 'grand' : 'standard',
      text: sanitizeCardText(parsed.text ?? {}),
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function buildRecipientUrl(originAndPath: string, payload: SharedCardPayload): string {
  const url = new URL(originAndPath);
  url.search = '';
  url.searchParams.set('open', payload.slug);
  // Store personalized payload in URL fragment so it stays client-side and is never sent in HTTP requests/logs.
  url.hash = `d=${encodeCardShare(payload)}`;
  return url.toString();
}

export function buildSharePageUrl(originAndPath: string, payload: SharedCardPayload): string {
  const url = new URL(originAndPath);
  url.search = '';
  url.searchParams.set('share', payload.slug);
  url.hash = `d=${encodeCardShare(payload)}`;
  return url.toString();
}
