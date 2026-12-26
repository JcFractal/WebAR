import * as THREE from 'three';

export interface CardText {
  recipient: string;
  message: string;
  sender: string;
}

export const DEFAULT_CARD_TEXT: CardText = {
  recipient: 'My Love',
  message: 'Every moment with you blooms brighter than the last. Happy Valentine’s Day.',
  sender: 'Forever yours',
};

export const CARD_TEXT_LIMITS = {
  recipient: 60,
  message: 280,
  sender: 60,
} as const;

export function sanitizeCardText(input: Partial<CardText>): CardText {
  const clean = (v: unknown, max: number, fallback: string): string => {
    if (typeof v !== 'string') return fallback;
    const trimmed = v.replace(/\r\n?/g, '\n').trim();
    return trimmed ? trimmed.slice(0, max) : fallback;
  };
  return {
    recipient: clean(input.recipient, CARD_TEXT_LIMITS.recipient, DEFAULT_CARD_TEXT.recipient),
    message: clean(input.message, CARD_TEXT_LIMITS.message, DEFAULT_CARD_TEXT.message),
    sender: clean(input.sender, CARD_TEXT_LIMITS.sender, DEFAULT_CARD_TEXT.sender),
  };
}

const graphemeSegmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

function splitGraphemes(token: string): string[] {
  if (graphemeSegmenter) {
    return Array.from(graphemeSegmenter.segment(token), (s) => s.segment);
  }
  return Array.from(token);
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    const pushToken = (token: string, current: string): string => {
      const candidate = current ? `${current} ${token}` : token;
      if (ctx.measureText(candidate).width <= maxWidth) return candidate;
      if (current) lines.push(current);
      if (ctx.measureText(token).width <= maxWidth) return token;
      // Break unspaced/long tokens (e.g. CJK, Thai, emoji, or long strings) by grapheme cluster so combining marks never split.
      let chunk = '';
      for (const ch of splitGraphemes(token)) {
        const next = chunk + ch;
        if (chunk && ctx.measureText(next).width > maxWidth) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk = next;
        }
      }
      return chunk;
    };
    let current = '';
    for (const word of words) {
      current = pushToken(word, current);
    }
    if (current) lines.push(current);
  }
  return lines;
}

/**
 * Renders personalized greeting text onto a 1024x1024 parchment card canvas.
 * Shared by Three.js (browser + Android WebXR) and USDZExporter (iPhone Quick Look).
 */
export function renderCardTextCanvas(text: CardText, canvas?: HTMLCanvasElement): HTMLCanvasElement {
  const el = canvas ?? document.createElement('canvas');
  const size = 1024;
  if (el.width !== size) el.width = size;
  if (el.height !== size) el.height = size;
  const ctx = el.getContext('2d');
  if (!ctx) return el;

  // Warm handmade paper base
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#fcf7ee');
  grad.addColorStop(0.5, '#f6ecdc');
  grad.addColorStop(1, '#efe0c8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle paper grain speckles (deterministic)
  ctx.fillStyle = 'rgba(130, 95, 65, 0.035)';
  for (let i = 0; i < 420; i++) {
    const x = (i * 197 + 43) % size;
    const y = (i * 313 + 71) % size;
    const r = (i % 3) + 1;
    ctx.fillRect(x, y, r, r);
  }

  // Outer & inner foil-gold border
  ctx.strokeStyle = '#c59b43';
  ctx.lineWidth = 6;
  ctx.strokeRect(42, 42, size - 84, size - 84);
  ctx.strokeStyle = 'rgba(197, 155, 67, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(58, 58, size - 116, size - 116);

  // Header ornament
  ctx.fillStyle = '#8b1e3f';
  ctx.font = '600 28px Georgia, "Times New Roman", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('THE LOVE LETTER', size / 2, 118);

  ctx.strokeStyle = '#c59b43';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(size / 2 - 140, 148);
  ctx.lineTo(size / 2 + 140, 148);
  ctx.stroke();

  // Recipient salutation
  ctx.fillStyle = '#5c142a';
  ctx.font = 'italic 700 56px Georgia, "Times New Roman", serif';
  const recipientLine = `Dearest ${text.recipient},`;
  const recLines = wrapLines(ctx, recipientLine, size - 180).slice(0, 2);
  let y = 236;
  for (const line of recLines) {
    ctx.fillText(line, size / 2, y);
    y += 66;
  }

  // Message body: auto-step font size down so all lines fit cleanly above the signature
  ctx.fillStyle = '#2d1c1e';
  const bodyTop = Math.max(y + 32, 368);
  const bodyBottom = size - 210;
  const availableHeight = bodyBottom - bodyTop;
  let fontSize = 42;
  let lineHeight = 56;
  let bodyLines: string[] = [];
  while (fontSize >= 14) {
    ctx.font = `400 ${fontSize}px Georgia, "Times New Roman", serif`;
    lineHeight = Math.round(fontSize * 1.34);
    bodyLines = wrapLines(ctx, text.message, size - 190);
    if (bodyLines.length * lineHeight <= availableHeight) break;
    fontSize -= 2;
  }
  const maxLines = Math.max(1, Math.floor(availableHeight / lineHeight));
  const clipped = bodyLines.length > maxLines;
  const visibleLines = clipped ? bodyLines.slice(0, maxLines) : bodyLines;
  if (clipped) {
    const last = visibleLines[visibleLines.length - 1];
    visibleLines[visibleLines.length - 1] = last.endsWith('…') ? last : `${last.replace(/\s+$/, '')}…`;
  }
  visibleLines.forEach((line, idx) => {
    ctx.fillText(line, size / 2, bodyTop + idx * lineHeight);
  });

  // Sender sign-off
  ctx.fillStyle = '#8b1e3f';
  ctx.font = 'italic 600 46px Georgia, "Times New Roman", serif';
  const senderLines = wrapLines(ctx, `— ${text.sender}`, size - 200).slice(0, 2);
  const footerY = size - 155;
  senderLines.forEach((line, idx) => {
    ctx.fillText(line, size / 2, footerY + idx * 54);
  });

  return el;
}

export interface CardTextHandle {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  update: (next: CardText) => void;
  dispose: () => void;
}

export function createCardTextTexture(initial: CardText, flipY = true): CardTextHandle {
  const canvas = renderCardTextCanvas(initial);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = flipY;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return {
    canvas,
    texture,
    update(next: CardText) {
      renderCardTextCanvas(next, canvas);
      texture.needsUpdate = true;
    },
    dispose() {
      texture.dispose();
    },
  };
}
