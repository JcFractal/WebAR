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

export interface CardTextCanvasOptions {
  width?: number;
  height?: number;
}

/**
 * Renders personalized greeting text onto a parchment card canvas.
 * Shared by Three.js (browser + Android WebXR) and USDZExporter (iPhone Quick Look).
 * Defaults to 1024x1024; pass portrait dimensions (e.g. 768x1200) for Wishroom's 0.149x0.2333m letter surface.
 */
export function renderCardTextCanvas(
  text: CardText,
  canvas?: HTMLCanvasElement,
  options?: CardTextCanvasOptions,
): HTMLCanvasElement {
  const el = canvas ?? document.createElement('canvas');
  const width = options?.width ?? (canvas ? canvas.width || 1024 : 1024);
  const height = options?.height ?? (canvas ? canvas.height || 1024 : 1024);
  if (el.width !== width) el.width = width;
  if (el.height !== height) el.height = height;
  const ctx = el.getContext('2d');
  if (!ctx) return el;

  const minSide = Math.min(width, height);
  const padX = Math.round(width * 0.115);
  const textMaxW = width - padX * 2;
  const borderOuter = Math.round(minSide * 0.042);
  const borderInner = Math.round(minSide * 0.06);

  // Warm handmade ivory paper base (tuned so studio lighting never washes out dark ink)
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, '#f5ebdc');
  grad.addColorStop(0.5, '#efe2ce');
  grad.addColorStop(1, '#e5d3b8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle paper grain speckles (deterministic)
  ctx.fillStyle = 'rgba(130, 95, 65, 0.03)';
  for (let i = 0; i < 420; i++) {
    const x = (i * 197 + 43) % width;
    const y = (i * 313 + 71) % height;
    const r = (i % 3) + 1;
    ctx.fillRect(x, y, r, r);
  }

  // Outer & inner champagne-gold border
  ctx.strokeStyle = '#c59b43';
  ctx.lineWidth = Math.max(4, Math.round(minSide * 0.006));
  ctx.strokeRect(borderOuter, borderOuter, width - borderOuter * 2, height - borderOuter * 2);
  ctx.strokeStyle = 'rgba(197, 155, 67, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(borderInner, borderInner, width - borderInner * 2, height - borderInner * 2);

  // Header ornament
  ctx.fillStyle = '#5c0f24';
  const headerFontPx = Math.round(minSide * 0.03);
  ctx.font = `700 ${headerFontPx}px "Cormorant Garamond", Georgia, "Times New Roman", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const headerY = Math.round(height * 0.115);
  ctx.fillText('THE LOVE LETTER', width / 2, headerY);

  ctx.strokeStyle = '#c59b43';
  ctx.lineWidth = 2;
  const ruleHalf = Math.round(width * 0.16);
  const ruleY = headerY + Math.round(height * 0.032);
  ctx.beginPath();
  ctx.moveTo(width / 2 - ruleHalf, ruleY);
  ctx.lineTo(width / 2 + ruleHalf, ruleY);
  ctx.stroke();

  // Recipient salutation (deep burgundy, high readability)
  ctx.fillStyle = '#2d0411';
  let recFontPx = Math.round(minSide * 0.076);
  const recipientLine = `Dearest ${text.recipient},`;
  let recLines: string[] = [];
  while (recFontPx >= 28) {
    ctx.font = `italic 700 ${recFontPx}px "Cormorant Garamond", Georgia, "Times New Roman", serif`;
    recLines = wrapLines(ctx, recipientLine, textMaxW);
    if (recLines.length <= 2) break;
    recFontPx -= 3;
  }
  recLines = recLines.slice(0, 2);
  const recLineH = Math.round(recFontPx * 1.18);
  let y = Math.round(height * 0.22);
  for (const line of recLines) {
    ctx.fillText(line, width / 2, y);
    y += recLineH;
  }

  // Message body: deep burgundy-charcoal ink, bold weight, auto-sized to fill cleanly
  ctx.fillStyle = '#18040a';
  const bodyTop = Math.max(y + Math.round(height * 0.035), Math.round(height * 0.33));
  const bodyBottom = Math.round(height * 0.8);
  const availableHeight = bodyBottom - bodyTop;
  let fontSize = Math.round(minSide * 0.066);
  let lineHeight = Math.round(fontSize * 1.34);
  let bodyLines: string[] = [];
  while (fontSize >= 18) {
    ctx.font = `600 ${fontSize}px Georgia, "Times New Roman", serif`;
    lineHeight = Math.round(fontSize * 1.36);
    bodyLines = wrapLines(ctx, text.message, textMaxW);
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
  const blockH = visibleLines.length * lineHeight;
  const startY = bodyTop + Math.max(0, Math.round((availableHeight - blockH) * 0.35)) + Math.round(lineHeight * 0.45);
  visibleLines.forEach((line, idx) => {
    ctx.fillText(line, width / 2, startY + idx * lineHeight);
  });

  // Sender sign-off (dark burgundy)
  ctx.fillStyle = '#520d22';
  let sndFontPx = Math.round(minSide * 0.054);
  let senderLines: string[] = [];
  while (sndFontPx >= 24) {
    ctx.font = `italic 700 ${sndFontPx}px "Cormorant Garamond", Georgia, "Times New Roman", serif`;
    senderLines = wrapLines(ctx, `— ${text.sender}`, textMaxW);
    if (senderLines.length <= 2) break;
    sndFontPx -= 3;
  }
  senderLines = senderLines.slice(0, 2);
  const footerY = Math.round(height * 0.86);
  const sndLineH = Math.round(sndFontPx * 1.18);
  senderLines.forEach((line, idx) => {
    ctx.fillText(line, width / 2, footerY + idx * sndLineH);
  });

  return el;
}

export interface CardTextHandle {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  update: (next: CardText) => void;
  dispose: () => void;
}

export function createCardTextTexture(
  initial: CardText,
  flipY = true,
  options?: CardTextCanvasOptions,
): CardTextHandle {
  const canvas = renderCardTextCanvas(initial, undefined, options);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = flipY;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return {
    canvas,
    texture,
    update(next: CardText) {
      renderCardTextCanvas(next, canvas, options);
      texture.needsUpdate = true;
    },
    dispose() {
      texture.dispose();
    },
  };
}
