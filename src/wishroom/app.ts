import './wishroom.css';
import { CARD_TEXT_LIMITS, sanitizeCardText, type CardText } from '../cards/textTexture';
import { mountWishroomScene, type WishroomViewerHandle } from './engine';
import {
  buildRecipientUrl,
  buildSharePageUrl,
  decodeCardShare,
  generateCardSlug,
  loadLocalCardShare,
  saveLocalCardShare,
  type SharedCardPayload,
} from './share';
import { getTemplate, listTemplates, resolveVariant } from './templates/registry';
import type { CardTemplate, SceneVariantId } from './templates/types';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function baseUrl(): string {
  const u = new URL(window.location.href);
  u.search = '';
  u.hash = '';
  return u.toString();
}

function routeUrl(query: string): string {
  const u = new URL(baseUrl());
  u.search = query;
  return u.toString();
}

function buildShell(activeNav: 'home' | 'collection' | 'personalize'): { shell: HTMLElement; main: HTMLElement } {
  const shell = el('div', 'wr-shell');

  const nav = el('header', 'wr-nav');
  const navInner = el('div', 'wr-nav-inner');
  const brand = el('a', 'wr-brand');
  brand.href = baseUrl();
  brand.append(el('span', 'wr-seal', 'W'), el('span', 'wr-brand-name', 'Wishroom'));

  const links = el('nav', 'wr-nav-links');
  links.setAttribute('aria-label', 'Primary');
  const colLink = el('a', 'wr-nav-link', 'Valentine’s');
  colLink.href = routeUrl('?collection=valentines');
  if (activeNav === 'collection') colLink.setAttribute('aria-current', 'page');

  const createLink = el('a', 'wr-btn wr-btn-primary', 'Personalize');
  createLink.href = routeUrl('?personalize=love-letter');
  createLink.style.minHeight = '38px';
  createLink.style.padding = '0.45rem 1.05rem';
  links.append(colLink, createLink);

  navInner.append(brand, links);
  nav.append(navInner);

  const main = el('main', 'wr-main');

  const footer = el('footer', 'wr-footer');
  const footerInner = el('div', 'wr-footer-inner');
  footerInner.append(el('span', undefined, 'Wishroom · Paper Magic Collection · Valentine’s 2027 Preview'));
  const fLinks = el('div', 'wr-footer-links');
  const lCol = el('a', undefined, 'Collection');
  lCol.href = routeUrl('?collection=valentines');
  const lVideo = el('a', undefined, 'Video Greetings');
  lVideo.href = routeUrl('?create');
  const lStudio = el('a', undefined, 'Studio Gallery');
  lStudio.href = routeUrl('?studio');
  fLinks.append(lCol, lVideo, lStudio);
  footerInner.append(fLinks);
  footer.append(footerInner);

  shell.append(nav, main, footer);
  return { shell, main };
}

/** 1. Landing Page */
export function showWishroomLanding(app: HTMLElement): () => void {
  document.title = 'Wishroom — Make love appear';
  const { shell, main } = buildShell('home');
  const flagship = getTemplate('love-letter')!;

  const hero = el('section', 'wr-hero');
  const copy = el('div');
  copy.append(
    el('p', 'wr-eyebrow', 'Paper Magic · Valentine’s 2027 Preview'),
    el('h1', 'wr-h1', 'Make love appear.'),
    el(
      'p',
      'wr-lead',
      'Handcrafted paper-art greeting cards that unfold right on their table—complete with your personal note, blooming origami roses, and fluttering monarchs. No app required.',
    ),
  );
  const actions = el('div', 'wr-actions');
  const ctaPrimary = el('a', 'wr-btn wr-btn-primary', 'Personalize The Love Letter');
  ctaPrimary.href = routeUrl('?personalize=love-letter&variant=grand');
  const ctaSecondary = el('a', 'wr-btn wr-btn-secondary', 'Explore Collection');
  ctaSecondary.href = routeUrl('?collection=valentines');
  actions.append(ctaPrimary, ctaSecondary);
  copy.append(actions);

  const heroStage = el('div', 'wr-hero-stage');
  hero.append(copy, heroStage);
  main.append(hero);

  // Two distinct editions showcase (Standard vs Grand using approved V2 renders)
  const editionsSec = el('section', 'wr-section');
  editionsSec.append(
    el('p', 'wr-eyebrow', 'Two Editions of The Love Letter'),
    el('h2', 'wr-h2', 'Intimate tabletop garden or room-scale floral sanctuary'),
  );
  const edGrid = el('div', 'wr-editions');
  for (const id of ['standard', 'grand'] as const) {
    const v = flagship.variants[id];
    const card = el('article', 'wr-edition-card');
    if (v.previewImage) {
      const img = el('img', 'wr-edition-img');
      img.src = v.previewImage;
      img.alt = `${flagship.name} — ${v.label} Edition`;
      img.loading = 'lazy';
      card.append(img);
    }
    const body = el('div', 'wr-edition-body');
    const tagRow = el('div', 'wr-edition-tags');
    tagRow.append(el('span', 'wr-badge', `${v.label} Edition`));
    if (v.editionMeta) {
      tagRow.append(el('span', 'wr-badge wr-badge-muted', v.editionMeta.rosesLabel));
    }
    const h3 = el('h3', 'wr-card-title', `${flagship.name} · ${v.label}`);
    const p = el('p', 'wr-card-sub', v.summary);
    const metaNote = v.editionMeta ? el('p', 'wr-note', `${v.editionMeta.footprintLabel} · ${v.editionMeta.highlight}`) : null;
    const row = el('div', 'wr-actions');
    const pBtn = el('a', 'wr-btn wr-btn-primary', `Personalize ${v.label}`);
    pBtn.href = routeUrl(`?personalize=${encodeURIComponent(flagship.id)}&variant=${id}`);
    const dBtn = el('a', 'wr-btn wr-btn-secondary', `Preview ${v.label}`);
    dBtn.href = routeUrl(`?card=${encodeURIComponent(flagship.id)}&variant=${id}`);
    row.append(pBtn, dBtn);
    body.append(tagRow, h3, p);
    if (metaNote) body.append(metaNote);
    body.append(row);
    card.append(body);
    edGrid.append(card);
  }
  editionsSec.append(edGrid);
  main.append(editionsSec);

  // How it works
  const howSec = el('section', 'wr-section');
  howSec.append(el('p', 'wr-eyebrow', 'Effortless Gifting'), el('h2', 'wr-h2', 'From your words to their space in moments'));
  const steps = el('div', 'wr-steps');
  const stepData = [
    ['01', 'Choose your edition', 'Select Standard for an intimate 12-rose tabletop bloom or Grand for an expansive 18-rose spatial sanctuary.'],
    ['02', 'Write your personal note', 'Add their name, your message, and your signature—watching your stationery update live in 3D as you write.'],
    ['03', 'Share by link or QR', 'Send a private link or print the QR code. Recipients open it directly in their browser with no account required.'],
  ];
  for (const [num, title, desc] of stepData) {
    const card = el('div', 'wr-step-card');
    card.append(el('p', 'wr-step-num', num), el('h3', undefined, title), el('p', undefined, desc));
    steps.append(card);
  }
  howSec.append(steps);
  main.append(howSec);

  // Featured Valentine's teaser
  const colSec = el('section', 'wr-section');
  colSec.append(el('p', 'wr-eyebrow', 'The Paper Magic Collection'), el('h2', 'wr-h2', 'Valentine’s Atelier'));
  colSec.append(renderCollectionGrid(listTemplates({ occasion: 'valentines' })));
  main.append(colSec);

  app.replaceChildren(shell);

  // Feature the Grand cinematic experience live on the landing page.
  const viewer = mountWishroomScene(heroStage, {
    template: flagship,
    variant: 'grand',
    initialText: flagship.defaultText,
    mode: 'editorial',
    showArControls: false,
  });

  return () => viewer.dispose();
}

function renderCollectionGrid(templates: CardTemplate[]): HTMLElement {
  const grid = el('div', 'wr-grid');
  for (const tpl of templates) {
    const card = el('article', 'wr-card');
    const img = el('img', 'wr-card-img');
    img.src = tpl.previewImage;
    img.alt = tpl.name;
    img.loading = 'lazy';

    const body = el('div', 'wr-card-body');
    const badge = el(
      'span',
      tpl.status === 'preview-ready' ? 'wr-badge' : 'wr-badge wr-badge-muted',
      tpl.status === 'preview-ready' ? 'Free Interactive Preview' : 'In Atelier · Coming Soon',
    );
    const title = el('h3', 'wr-card-title', tpl.name);
    const sub = el('p', 'wr-card-sub', tpl.subtitle);

    const row = el('div', 'wr-actions');
    if (tpl.status === 'preview-ready') {
      const detail = el('a', 'wr-btn wr-btn-secondary', 'Details');
      detail.href = routeUrl(`?card=${encodeURIComponent(tpl.id)}`);
      const edit = el('a', 'wr-btn wr-btn-primary', 'Personalize');
      edit.href = routeUrl(`?personalize=${encodeURIComponent(tpl.id)}`);
      row.append(edit, detail);
    } else {
      const soon = el('button', 'wr-btn wr-btn-secondary', 'Preview coming soon');
      soon.type = 'button';
      soon.disabled = true;
      row.append(soon);
    }

    body.append(badge, title, sub, row);
    card.append(img, body);
    grid.append(card);
  }
  return grid;
}

/** 2. Valentine's Collection Browser */
export function showWishroomCollection(app: HTMLElement): () => void {
  document.title = 'Valentine’s Collection · Wishroom';
  const { shell, main } = buildShell('collection');
  main.append(
    el('p', 'wr-eyebrow', 'Paper Magic Collection'),
    el('h1', 'wr-h1', 'Valentine’s Cards'),
    el(
      'p',
      'wr-lead',
      'Try our flagship interactive preview of The Love Letter for free—personalize it and share a live link today. Additional Paper Magic designs are currently in studio production and are not yet available for purchase.',
    ),
    renderCollectionGrid(listTemplates({ occasion: 'valentines' })),
  );
  app.replaceChildren(shell);
  return () => undefined;
}

/** 3. Individual Greeting Detail Page */
export function showWishroomDetail(app: HTMLElement, templateId: string, initialVariant?: string | null): () => void {
  const tpl = getTemplate(templateId) ?? getTemplate('love-letter')!;
  document.title = `${tpl.name} · Wishroom`;
  const { shell, main } = buildShell('collection');

  let selectedVariant: SceneVariantId = resolveVariant(tpl, initialVariant);

  const split = el('section', 'wr-split');
  const stagePanel = el('div', 'wr-stage-panel');

  const panel = el('div', 'wr-panel');
  const badge = el('span', 'wr-badge', tpl.variants[selectedVariant].pricing.displayBadge);
  const title = el('h1', 'wr-h1', tpl.name);
  title.style.fontSize = 'clamp(2.1rem, 4vw, 3rem)';
  title.style.marginTop = '0.75rem';
  const desc = el('p', 'wr-lead', tpl.description);
  desc.style.marginBottom = '1.25rem';

  const varLabel = el('p', 'wr-eyebrow', 'Choose Edition');
  varLabel.style.marginBottom = '0.35rem';
  const varRow = el('div', 'wr-variants');

  const list = el('ul', 'wr-list');
  for (const h of tpl.highlights) list.append(el('li', undefined, h));

  const actions = el('div', 'wr-actions');
  const personalizeBtn = el('a', 'wr-btn wr-btn-primary', 'Personalize this edition');
  const updateCta = () => {
    personalizeBtn.href = routeUrl(`?personalize=${encodeURIComponent(tpl.id)}&variant=${selectedVariant}`);
  };
  updateCta();
  const backBtn = el('a', 'wr-btn wr-btn-secondary', 'Back to collection');
  backBtn.href = routeUrl('?collection=valentines');
  actions.append(personalizeBtn, backBtn);

  const note = el('p', 'wr-note', 'Free prototype preview—no sign-up or payment required to personalize and share.');

  panel.append(badge, title, desc, varLabel, varRow, list, actions, note);
  split.append(stagePanel, panel);
  main.append(split);

  // Approved studio still gallery showcasing Standard & Grand visual composition
  if (tpl.id === 'love-letter') {
    const galSec = el('section', 'wr-section');
    galSec.append(
      el('p', 'wr-eyebrow', 'Atelier Views'),
      el('h2', 'wr-h2', 'Designed to be admired from every angle'),
    );
    const gal = el('div', 'wr-gallery');
    const stills: Array<[string, string]> = [
      ['/wishroom/renders/standard-hero.webp', 'Standard Edition · Intimate 12-rose garden'],
      ['/wishroom/renders/grand-hero.webp', 'Grand Edition · Expansive 18-rose sanctuary'],
      ['/wishroom/renders/grand-living-room.webp', 'Room-scale presence · Eye-level living room view'],
      ['/wishroom/renders/grand-closeup.webp', 'Handcrafted centerpiece · Foil-edged paper roses & letter'],
    ];
    for (const [src, caption] of stills) {
      const fig = el('figure', 'wr-gallery-item');
      const img = el('img');
      img.src = src;
      img.alt = caption;
      img.loading = 'lazy';
      fig.append(img, el('figcaption', undefined, caption));
      gal.append(fig);
    }
    galSec.append(gal);
    main.append(galSec);
  }

  app.replaceChildren(shell);

  const viewer = mountWishroomScene(stagePanel, {
    template: tpl,
    variant: selectedVariant,
    initialText: tpl.defaultText,
    mode: 'editorial',
    showArControls: false,
  });

  const variantButtons: HTMLButtonElement[] = [];
  for (const id of ['standard', 'grand'] as const) {
    const v = tpl.variants[id];
    const btn = el('button', 'wr-variant-btn');
    btn.type = 'button';
    btn.setAttribute('aria-pressed', String(id === selectedVariant));
    btn.append(
      el('strong', undefined, v.editionMeta ? `${v.label} · ${v.editionMeta.rosesLabel}` : v.label),
      el('span', undefined, v.summary),
    );
    btn.addEventListener('click', () => {
      selectedVariant = id;
      variantButtons.forEach((b, idx) => b.setAttribute('aria-pressed', String((idx === 0 ? 'standard' : 'grand') === id)));
      badge.textContent = v.pricing.displayBadge;
      updateCta();
      void viewer.setVariant(id);
    });
    variantButtons.push(btn);
    varRow.append(btn);
  }

  return () => viewer.dispose();
}

/** 4. Personalization Editor */
export function showWishroomPersonalize(app: HTMLElement, templateId: string, initialVariant?: string | null): () => void {
  const tpl = getTemplate(templateId) ?? getTemplate('love-letter')!;
  let variant: SceneVariantId = resolveVariant(tpl, initialVariant);
  document.title = `Personalize ${tpl.name} · Wishroom`;
  const { shell, main } = buildShell('personalize');

  const stepper = el('ol', 'wr-stepper');
  const stepLabels = ['1. Choose greeting', '2. Personalize', '3. Preview', '4. Share'];
  stepLabels.forEach((s, idx) => {
    const li = el('li', undefined, s);
    if (idx === 1 || idx === 2) li.dataset.active = 'true';
    stepper.append(li);
  });

  const split = el('section', 'wr-split');
  const stagePanel = el('div', 'wr-stage-panel');

  const panel = el('div', 'wr-panel');
  panel.append(
    el('p', 'wr-eyebrow', `${tpl.collection} · ${tpl.name}`),
    el('h2', 'wr-h2', 'Write your personal note'),
  );

  const form = el('form', 'wr-form');

  // Variant picker
  const varRow = el('div', 'wr-variants');
  const variantButtons: HTMLButtonElement[] = [];

  // Recipient
  const recField = el('label', 'wr-field');
  const recHead = el('span', 'wr-field-head');
  const recCount = el('span', 'wr-counter', `${tpl.defaultText.recipient.length}/${CARD_TEXT_LIMITS.recipient}`);
  recHead.append(el('span', undefined, 'Recipient name'), recCount);
  const recInput = el('input', 'wr-input');
  recInput.type = 'text';
  recInput.maxLength = CARD_TEXT_LIMITS.recipient;
  recInput.value = tpl.defaultText.recipient;
  recInput.placeholder = 'My Love';
  recField.append(recHead, recInput);

  // Message
  const msgField = el('label', 'wr-field');
  const msgHead = el('span', 'wr-field-head');
  const msgCount = el('span', 'wr-counter', `${tpl.defaultText.message.length}/${CARD_TEXT_LIMITS.message}`);
  msgHead.append(el('span', undefined, 'Your message'), msgCount);
  const msgInput = el('textarea', 'wr-textarea');
  msgInput.maxLength = CARD_TEXT_LIMITS.message;
  msgInput.value = tpl.defaultText.message;
  msgInput.placeholder = 'Write something heartfelt…';
  msgField.append(msgHead, msgInput);

  // Sender
  const sndField = el('label', 'wr-field');
  const sndHead = el('span', 'wr-field-head');
  const sndCount = el('span', 'wr-counter', `${tpl.defaultText.sender.length}/${CARD_TEXT_LIMITS.sender}`);
  sndHead.append(el('span', undefined, 'From'), sndCount);
  const sndInput = el('input', 'wr-input');
  sndInput.type = 'text';
  sndInput.maxLength = CARD_TEXT_LIMITS.sender;
  sndInput.value = tpl.defaultText.sender;
  sndInput.placeholder = 'Forever yours';
  sndField.append(sndHead, sndInput);

  const actions = el('div', 'wr-actions');
  const shareBtn = el('button', 'wr-btn wr-btn-primary', 'Create shareable link');
  shareBtn.type = 'submit';
  const replayBtn = el('button', 'wr-btn wr-btn-secondary', 'Watch 28s reveal');
  replayBtn.type = 'button';
  actions.append(shareBtn, replayBtn);

  const note = el('p', 'wr-note', 'Your stationery note updates live as you write and scales automatically to fit. Tap “Watch 28s reveal” anytime to preview the full opening story.');

  form.append(varRow, recField, msgField, sndField, actions, note);
  panel.append(form);
  split.append(stagePanel, panel);
  main.append(stepper, split);
  app.replaceChildren(shell);

  let viewer: WishroomViewerHandle = mountWishroomScene(stagePanel, {
    template: tpl,
    variant,
    initialText: tpl.defaultText,
    mode: 'editorial',
    showArControls: false,
    initialPhase: 'ambient',
  });

  for (const id of ['standard', 'grand'] as const) {
    const v = tpl.variants[id];
    const btn = el('button', 'wr-variant-btn');
    btn.type = 'button';
    btn.setAttribute('aria-pressed', String(id === variant));
    btn.append(
      el('strong', undefined, v.editionMeta ? `${v.label} · ${v.editionMeta.rosesLabel}` : v.label),
      el('span', undefined, v.summary),
    );
    btn.addEventListener('click', () => {
      variant = id;
      variantButtons.forEach((b, idx) => b.setAttribute('aria-pressed', String((idx === 0 ? 'standard' : 'grand') === id)));
      void viewer.setVariant(id);
    });
    variantButtons.push(btn);
    varRow.append(btn);
  }

  const readText = (): CardText =>
    sanitizeCardText({
      recipient: recInput.value,
      message: msgInput.value,
      sender: sndInput.value,
    });

  const syncText = () => {
    recCount.textContent = `${recInput.value.length}/${CARD_TEXT_LIMITS.recipient}`;
    msgCount.textContent = `${msgInput.value.length}/${CARD_TEXT_LIMITS.message}`;
    sndCount.textContent = `${sndInput.value.length}/${CARD_TEXT_LIMITS.sender}`;
    viewer.updateText(readText());
  };

  recInput.addEventListener('input', syncText);
  msgInput.addEventListener('input', syncText);
  sndInput.addEventListener('input', syncText);
  replayBtn.addEventListener('click', () => viewer.replay());

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const payload: SharedCardPayload = {
      slug: generateCardSlug(),
      templateId: tpl.id,
      variant,
      text: readText(),
      createdAt: new Date().toISOString(),
    };
    saveLocalCardShare(payload);
    window.location.href = buildSharePageUrl(baseUrl(), payload);
  });

  return () => viewer.dispose();
}

/** 5. Sharing Page */
export async function showWishroomShare(app: HTMLElement, slug: string, encoded: string | null): Promise<() => void> {
  document.title = 'Share Your Card · Wishroom';
  const { shell, main } = buildShell('personalize');

  const payload = (encoded ? decodeCardShare(slug, encoded) : null) ?? loadLocalCardShare(slug);
  if (!payload) {
    const box = el('div', 'wr-panel');
    box.append(
      el('p', 'wr-eyebrow', 'Share link unavailable'),
      el('h1', 'wr-h2', 'We couldn’t find that card preview'),
      el('p', 'wr-lead', 'Personalize a fresh greeting card to create a new shareable link and QR code.'),
    );
    const cta = el('a', 'wr-btn wr-btn-primary', 'Personalize The Love Letter');
    cta.href = routeUrl('?personalize=love-letter');
    box.append(cta);
    main.append(box);
    app.replaceChildren(shell);
    return () => undefined;
  }

  const tpl = getTemplate(payload.templateId) ?? getTemplate('love-letter')!;
  const recipientLink = buildRecipientUrl(baseUrl(), payload);

  const card = el('section', 'wr-share-card');
  const left = el('div');
  left.append(
    el('p', 'wr-eyebrow', 'Ready to send'),
    el('h1', 'wr-h2', `Your card for ${payload.text.recipient} is ready`),
    el(
      'p',
      'wr-lead',
      `${tpl.name} (${payload.variant === 'grand' ? 'Grand' : 'Standard'}) — share this link or let them scan the QR code to open it immediately on desktop, Android, or iPhone.`,
    ),
  );

  const linkBox = el('div', 'wr-link-box');
  const linkInput = el('input', 'wr-link-input');
  linkInput.type = 'text';
  linkInput.readOnly = true;
  linkInput.value = recipientLink;
  const copyBtn = el('button', 'wr-btn wr-btn-primary', 'Copy link');
  copyBtn.type = 'button';
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(recipientLink);
      copyBtn.textContent = 'Copied!';
      window.setTimeout(() => {
        copyBtn.textContent = 'Copy link';
      }, 2000);
    } catch {
      linkInput.select();
    }
  });
  linkBox.append(linkInput, copyBtn);

  const actions = el('div', 'wr-actions');
  const openBtn = el('a', 'wr-btn wr-btn-secondary', 'Preview as recipient');
  openBtn.href = recipientLink;
  const anotherBtn = el('a', 'wr-btn wr-btn-secondary', 'Personalize another');
  anotherBtn.href = routeUrl(`?personalize=${encodeURIComponent(tpl.id)}`);
  actions.append(openBtn, anotherBtn);

  const note = el(
    'p',
    'wr-note',
    'Preview sharing mode: this link carries your personalized card directly so it works across devices right now while cloud publishing is in preview.',
  );

  left.append(linkBox, actions, note);

  const qrFrame = el('div', 'wr-qr-frame');
  const qrSvg = el('div', 'wr-qr-svg');
  const qrDownload = el('a', 'wr-btn wr-btn-secondary', 'Download QR (PNG)');
  qrDownload.style.width = '100%';
  qrDownload.download = `wishroom-${payload.slug}-qr.png`;
  qrFrame.append(qrSvg, qrDownload);

  card.append(left, qrFrame);
  main.append(card);
  app.replaceChildren(shell);

  try {
    const QRCode = (await import('qrcode')).default;
    qrSvg.innerHTML = await QRCode.toString(recipientLink, {
      type: 'svg',
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#521023', light: '#fffdf9' },
    });
    qrDownload.href = await QRCode.toDataURL(recipientLink, {
      width: 768,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#521023', light: '#fffdf9' },
    });
  } catch {
    qrSvg.textContent = 'QR code unavailable.';
  }

  return () => undefined;
}

/** 6. Recipient Experience (no account required) */
export function showWishroomRecipient(app: HTMLElement, payload: SharedCardPayload): () => void {
  const tpl = getTemplate(payload.templateId) ?? getTemplate('love-letter')!;
  const variantCfg = tpl.variants[payload.variant];
  document.title = `For ${payload.text.recipient} · Wishroom`;

  const shell = el('div', 'wr-recipient-shell');
  const top = el('header', 'wr-recipient-top');
  const meta = el('div');
  meta.append(
    el('p', 'wr-recipient-sub', `Wishroom · ${tpl.name} (${variantCfg.label})`),
    el('h1', 'wr-recipient-title', `For ${payload.text.recipient}`),
  );
  const createOwn = el('a', 'wr-pill', 'Create yours');
  createOwn.href = routeUrl('?personalize=love-letter');
  top.append(meta, createOwn);

  const stage = el('div', 'wr-recipient-stage');

  // Elegant invitation overlay: recipient chooses Room AR or 3D before the 28s story begins
  const invite = el('div', 'wr-invite-overlay');
  const inviteCard = el('div', 'wr-invite-card');
  inviteCard.append(
    el('span', 'wr-seal wr-invite-seal', 'W'),
    el('p', 'wr-eyebrow', `${tpl.collection} · ${variantCfg.label} Edition`),
    el('h2', 'wr-h2', `A Love Letter for ${payload.text.recipient}`),
    el('p', 'wr-invite-from', `Sent with love by ${payload.text.sender}`),
    el(
      'p',
      'wr-invite-desc',
      'Place this handcrafted paper garden in your room to watch it unfold around you, or open the interactive 3D version right here.',
    ),
  );
  const inviteActions = el('div', 'wr-invite-actions');
  const openArBtn = el('button', 'wr-btn wr-btn-primary', 'Experience in your room');
  openArBtn.type = 'button';
  const open3dBtn = el('button', 'wr-btn wr-btn-secondary', 'Watch in 3D');
  open3dBtn.type = 'button';
  inviteActions.append(openArBtn, open3dBtn);
  inviteCard.append(inviteActions, el('p', 'wr-note', 'No app or account needed.'));
  invite.append(inviteCard);

  shell.append(top, stage, invite);
  app.replaceChildren(shell);

  const viewer = mountWishroomScene(stage, {
    template: tpl,
    variant: payload.variant,
    initialText: payload.text,
    mode: 'immersive',
    showArControls: true,
    autoStart: false,
  });

  const dismissInvite = () => {
    invite.hidden = true;
  };

  open3dBtn.addEventListener('click', () => {
    dismissInvite();
    viewer.startExperience();
  });

  openArBtn.addEventListener('click', () => {
    dismissInvite();
    void viewer.enterAr();
  });

  return () => viewer.dispose();
}

export function showWishroomRecipientFromParams(app: HTMLElement, slug: string, encoded: string | null): () => void {
  const payload = (encoded ? decodeCardShare(slug, encoded) : null) ?? loadLocalCardShare(slug);
  if (!payload) {
    const { shell, main } = buildShell('home');
    const box = el('div', 'wr-panel');
    box.append(
      el('p', 'wr-eyebrow', 'Card unavailable'),
      el('h1', 'wr-h2', 'This greeting link could not be opened'),
      el('p', 'wr-lead', 'The link may be incomplete. You can preview or personalize The Love Letter right here.'),
    );
    const cta = el('a', 'wr-btn wr-btn-primary', 'Open The Love Letter');
    cta.href = routeUrl('?personalize=love-letter');
    box.append(cta);
    main.append(box);
    app.replaceChildren(shell);
    return () => undefined;
  }
  return showWishroomRecipient(app, payload);
}
