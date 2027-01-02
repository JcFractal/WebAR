import './style.css';
import { ExperienceLoadError, loadExperience, loadManifest } from './config';
import { publicExperienceUrl } from './site';
import { loadTemplate } from './templates';

const app = document.querySelector<HTMLDivElement>('#app')!;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function galleryUrl(): string {
  const url = new URL(window.location.href);
  url.search = '?studio';
  url.hash = '';
  return url.toString();
}

function galleryLink(label = 'Back to gallery'): HTMLAnchorElement {
  const a = el('a', 'button', label);
  a.href = galleryUrl();
  return a;
}

async function showEntry(): Promise<void> {
  document.title = 'JC Fractal WebAR';
  const page = el('main', 'page');
  page.append(el('p', 'eyebrow', 'JC Fractal'), el('h1', undefined, 'WebAR Voice Sculptures'));
  const create = el('a', 'qr-url', 'Create an AR greeting →');
  create.href = '?create';
  page.append(create);
  app.replaceChildren(page);

  try {
    const all = await loadManifest();
    const QRCode = (await import('qrcode')).default;
    const renderList = async (experiences: typeof all): Promise<HTMLUListElement> => {
      const list = el('ul', 'experience-list');
      for (const exp of experiences) {
        // Link and QR share one payload from the documented public base URL.
        const url = publicExperienceUrl(exp.id);
        const item = el('li', 'experience-card');
        const link = el('a', 'card', exp.title);
        link.href = url;
        const qr = el('div', 'qr');
        qr.dataset.payload = url;
        qr.setAttribute('role', 'img');
        qr.setAttribute('aria-label', `QR code for ${exp.title}`);
        qr.innerHTML = await QRCode.toString(url, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' });
        const urlText = el('a', 'qr-url', url);
        urlText.href = url;
        const download = el('a', 'qr-download', 'Download QR (PNG)');
        download.href = await QRCode.toDataURL(url, { width: 768, margin: 2, errorCorrectionLevel: 'M' });
        download.download = `${exp.id}-qr.png`;
        item.append(link, qr, urlText, download);
        list.append(item);
      }
      return list;
    };
    const demos = all.filter((e) => !e.test);
    const tests = all.filter((e) => e.test);
    if (demos.length === 0) page.append(el('p', 'muted', 'No experiences are published yet.'));
    page.append(await renderList(demos));
    if (tests.length > 0) {
      page.append(el('h2', 'gallery-section', 'Test fixtures (not demo content)'), await renderList(tests));
    }
  } catch (err) {
    page.append(el('p', 'error-text', err instanceof Error ? err.message : 'The experience list could not be loaded.'));
  }
}

function showError(message: string): void {
  document.title = 'Experience unavailable · JC Fractal WebAR';
  const page = el('main', 'page');
  page.setAttribute('role', 'alert');
  page.append(el('p', 'eyebrow', 'Experience unavailable'), el('h1', undefined, 'This link did not open'), el('p', 'error-text', message), galleryLink());
  app.replaceChildren(page);
}

async function showExperience(id: string): Promise<void> {
  const loading = el('main', 'page');
  loading.append(el('p', 'muted', 'Loading…'));
  app.replaceChildren(loading);

  try {
    const config = await loadExperience(id);
    document.title = `${config.title} · JC Fractal WebAR`;

    const root = el('div', 'player');
    const overlay = el('header', 'overlay');
    const back = el('a', 'back-link', '← Gallery');
    back.href = galleryUrl();
    overlay.append(el('h1', 'player-title', config.title), back);
    if (config.brand?.name) overlay.append(el('p', 'brand', config.brand.name));
    root.append(overlay);
    // `&probe`: temporary AR geometry isolation test (see src/xr/probe.ts); the config only names the page.
    const mount = new URLSearchParams(window.location.search).has('probe')
      ? ((m) => (root: HTMLElement) => m.mountXrProbe(root, config))(await import('./xr/probe'))
      : await loadTemplate(config);
    app.replaceChildren(root);

    const dispose = mount(root);
    window.addEventListener('pagehide', dispose, { once: true });
    // Restored from the back/forward cache after dispose: start fresh rather than show a dead canvas.
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) window.location.reload();
    });
  } catch (err) {
    if (err instanceof ExperienceLoadError) {
      console.warn(`[player] ${err.kind}: ${err.message}`);
      showError(err.message);
    } else {
      console.error(err);
      showError('Something went wrong while starting this experience.');
    }
  }
}

function showGreetingError(title: string, message: string): void {
  document.title = 'Greeting unavailable · JC Fractal WebAR';
  const page = el('main', 'page');
  page.setAttribute('role', 'alert');
  page.append(el('p', 'eyebrow', 'Greeting'), el('h1', undefined, title), el('p', 'error-text', message));
  app.replaceChildren(page);
}

function mountWithLifecycle(mount: () => () => void): void {
  const dispose = mount();
  window.addEventListener('pagehide', dispose, { once: true });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) window.location.reload();
  });
}

const params = new URLSearchParams(window.location.search);
const exp = params.get('exp');
const greeting = params.get('g');
if (greeting !== null) {
  app.replaceChildren(el('main', 'page', 'Loading greeting…'));
  void import('./greetings/recipient').then((m) => m.showGreeting(app, greeting.trim(), showGreetingError));
} else if (params.has('card-spike')) {
  void import('./cards/spike').then((m) => mountWithLifecycle(() => m.showCardSpike(app)));
} else if (params.has('ios-diag')) {
  void import('./cards/iosDiag').then((m) => mountWithLifecycle(() => m.showIosDiagnostics(app)));
} else if (params.has('ios-diag2')) {
  void import('./cards/iosDiag2').then((m) => mountWithLifecycle(() => m.showIosDiagnosticsV2(app)));
} else if (params.has('create')) {
  void import('./greetings/creator').then((m) => m.showCreator(app));
} else if (params.has('studio')) {
  void showEntry();
} else if (exp !== null) {
  void showExperience(exp.trim());
} else if (params.has('open')) {
  const slug = (params.get('open') ?? '').trim();
  const hashData = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('d');
  const data = hashData ?? params.get('d');
  void import('./wishroom/app').then((m) => mountWithLifecycle(() => m.showWishroomRecipientFromParams(app, slug, data)));
} else if (params.has('share')) {
  const slug = (params.get('share') ?? '').trim();
  const hashData = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('d');
  const data = hashData ?? params.get('d');
  void import('./wishroom/app').then((m) => void m.showWishroomShare(app, slug, data));
} else if (params.has('personalize')) {
  const id = (params.get('personalize') ?? 'love-letter').trim();
  const variant = params.get('variant');
  void import('./wishroom/app').then((m) => mountWithLifecycle(() => m.showWishroomPersonalize(app, id, variant)));
} else if (params.has('card')) {
  const id = (params.get('card') ?? 'love-letter').trim();
  const variant = params.get('variant');
  void import('./wishroom/app').then((m) => mountWithLifecycle(() => m.showWishroomDetail(app, id, variant)));
} else if (params.has('collection')) {
  void import('./wishroom/app').then((m) => mountWithLifecycle(() => m.showWishroomCollection(app)));
} else {
  void import('./wishroom/app').then((m) => mountWithLifecycle(() => m.showWishroomLanding(app)));
}
