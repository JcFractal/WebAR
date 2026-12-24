/// <reference types="node" />
import { randomBytes } from 'node:crypto';

const MAX_BYTES = 4 * 1024 * 1024; // 4 MiB (safely under Vercel's 4.5 MB body limit)
const MAX_TOTAL_BYTES = 24 * 1024 * 1024;
const TTL_MS = 10 * 60 * 1000;
const ID_RE = /^[a-f0-9]{16,32}$/;

interface RelayEntry {
  bytes: Uint8Array;
  name: string;
  expiresAt: number;
}

// Ephemeral per-instance cache for the ?card-spike HTTPS USDZ fallback (no database or paid storage).
const store = new Map<string, RelayEntry>();

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function prune(now: number): void {
  let total = 0;
  for (const [key, entry] of store) {
    if (entry.expiresAt <= now) {
      store.delete(key);
    } else {
      total += entry.bytes.byteLength;
    }
  }
  if (total <= MAX_TOTAL_BYTES) return;
  for (const [key, entry] of store) {
    store.delete(key);
    total -= entry.bytes.byteLength;
    if (total <= MAX_TOTAL_BYTES) break;
  }
}

function safeFilename(raw: string | null): string {
  const cleaned = (raw ?? 'card-spike.usdz').replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 64);
  if (!cleaned) return 'card-spike.usdz';
  return cleaned.toLowerCase().endsWith('.usdz') ? cleaned : `${cleaned}.usdz`;
}

function isZipHeader(bytes: Uint8Array): boolean {
  return bytes.byteLength >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

/**
 * Ephemeral HTTPS fallback for iOS Quick Look USDZ delivery during `?card-spike` testing.
 * POST raw USDZ bytes -> returns a short-lived GET URL serving `model/vnd.usdz+zip`.
 */
export async function POST(request: Request): Promise<Response> {
  const now = Date.now();
  prune(now);

  const lengthHeader = Number(request.headers.get('content-length') ?? 0);
  if (lengthHeader > MAX_BYTES) {
    return json(413, { error: 'too-large', message: `USDZ exceeds the ${MAX_BYTES} byte HTTPS relay limit.` });
  }

  let buf: ArrayBuffer;
  try {
    buf = await request.arrayBuffer();
  } catch {
    return json(400, { error: 'read-failed', message: 'Could not read USDZ upload body.' });
  }
  const bytes = new Uint8Array(buf);
  if (bytes.byteLength === 0) {
    return json(400, { error: 'empty-body', message: 'Empty USDZ payload.' });
  }
  if (bytes.byteLength > MAX_BYTES) {
    return json(413, { error: 'too-large', message: `USDZ exceeds the ${MAX_BYTES} byte HTTPS relay limit.` });
  }
  if (!isZipHeader(bytes)) {
    return json(400, { error: 'invalid-usdz', message: 'Payload is not a valid USDZ archive (missing ZIP header).' });
  }

  const reqUrl = new URL(request.url);
  const name = safeFilename(reqUrl.searchParams.get('name'));
  const id = randomBytes(12).toString('hex');
  store.set(id, { bytes, name, expiresAt: now + TTL_MS });

  return json(200, {
    id,
    name,
    bytes: bytes.byteLength,
    expiresInSeconds: Math.round(TTL_MS / 1000),
    url: `/api/usdz-relay?id=${id}&name=${encodeURIComponent(name)}`,
  });
}

export async function GET(request: Request): Promise<Response> {
  const now = Date.now();
  prune(now);

  const reqUrl = new URL(request.url);
  const id = reqUrl.searchParams.get('id') ?? '';
  if (!ID_RE.test(id)) {
    return json(400, { error: 'invalid-id', message: 'Missing or malformed USDZ relay id.' });
  }
  const entry = store.get(id);
  if (!entry || entry.expiresAt <= now) {
    store.delete(id);
    return json(404, {
      error: 'usdz-expired',
      message: 'Temporary HTTPS USDZ expired or hit a cold serverless instance. Tap "Prepare HTTPS USDZ" again.',
    });
  }

  const body = entry.bytes.buffer.slice(entry.bytes.byteOffset, entry.bytes.byteOffset + entry.bytes.byteLength) as ArrayBuffer;
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': 'model/vnd.usdz+zip',
      'Content-Disposition': `inline; filename="${entry.name}"`,
      'Content-Length': String(entry.bytes.byteLength),
      'Cache-Control': 'private, max-age=300',
      'X-USDZ-Relay': 'hit',
    },
  });
}
