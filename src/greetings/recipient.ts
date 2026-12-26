import { mountVideo } from '../video/mount';
import { isValidSlug, playerConfig } from './format';
import { GreetingUnavailable, describeError, loadForPlayback } from './service';

/** Recipient route `?g=<link id>`: no account needed; plays in the existing video player. */
export async function showGreeting(
  app: HTMLElement,
  slug: string,
  showError: (title: string, message: string) => void,
): Promise<void> {
  if (!isValidSlug(slug)) return showError('This link did not open', 'This greeting link is incomplete or mistyped.');
  let found;
  try {
    found = await loadForPlayback(slug);
  } catch (err) {
    return showError('Greeting unavailable', err instanceof GreetingUnavailable ? err.message : describeError(err, 'The greeting could not be loaded.'));
  }
  if (found.greeting.greeting_type === 'animated_card') {
    const [{ showWishroomRecipient }, { sanitizeCardText }] = await Promise.all([
      import('../wishroom/app'),
      import('../cards/textTexture'),
    ]);
    const dispose = showWishroomRecipient(app, {
      slug: found.greeting.slug,
      templateId: found.greeting.template_id ?? 'love-letter',
      variant: found.greeting.scene_variant === 'grand' ? 'grand' : 'standard',
      text: sanitizeCardText(found.greeting.card_payload ?? {}),
      createdAt: new Date().toISOString(),
    });
    window.addEventListener('pagehide', dispose, { once: true });
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) window.location.reload();
    });
    return;
  }

  const url = found.videoUrl;
  const config = playerConfig(found.greeting, url);
  if (found.draft) config.settings.sourceNote = 'Draft preview: only you can see this until it is published.';
  document.title = `${config.title} · JC Fractal WebAR`;

  const root = document.createElement('div');
  root.className = 'player';
  const overlay = document.createElement('header');
  overlay.className = 'overlay';
  const h1 = document.createElement('h1');
  h1.className = 'player-title';
  h1.textContent = config.title;
  overlay.append(h1);
  root.append(overlay);
  app.replaceChildren(root);
  const dispose = mountVideo(root, config);
  window.addEventListener('pagehide', dispose, { once: true });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) window.location.reload();
  });
}
