/// <reference types="node" />
import { createClient } from '@supabase/supabase-js';

const SLUG = /^[a-f0-9]{12}$/;
const BUCKET = 'greeting-videos';
const URL_TTL_SECONDS = 6 * 3600;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

/**
 * Recipient lookup `GET /api/greeting?g=<link id>`: no account needed. Uses the service role on the
 * server so anonymous clients get no table or storage access at all (drafts and other greetings
 * cannot be listed); returns one published greeting with a short-lived signed video URL.
 */
export async function GET(request: Request): Promise<Response> {
  const slug = new URL(request.url).searchParams.get('g') ?? '';
  if (!SLUG.test(slug)) return json(400, { error: 'invalid-link' });
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return json(503, { error: 'not-configured' });
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  let row: {
    slug: string;
    title: string;
    greeting_type?: 'video' | 'animated_card' | null;
    template_id?: string | null;
    scene_variant?: 'standard' | 'grand' | null;
    card_payload?: { recipient?: string; message?: string; sender?: string } | null;
    video_path?: string | null;
    video_format?: string | null;
    video_mime?: string | null;
  } | null = null;

  const full = await db
    .from('greetings')
    .select('slug,title,greeting_type,template_id,scene_variant,card_payload,video_path,video_format,video_mime')
    .eq('slug', slug)
    .eq('status', 'published')
    .maybeSingle();

  if (full.error?.code === '42703') {
    // Proposed animated_card migration not yet applied on this database: fall back to video columns.
    const legacy = await db
      .from('greetings')
      .select('slug,title,video_path,video_format,video_mime')
      .eq('slug', slug)
      .eq('status', 'published')
      .maybeSingle();
    if (legacy.error) return json(502, { error: 'lookup-failed' });
    row = legacy.data;
  } else if (full.error) {
    return json(502, { error: 'lookup-failed' });
  } else {
    row = full.data;
  }

  if (!row) return json(404, { error: 'not-published' });

  if (row.greeting_type === 'animated_card') {
    return json(200, {
      slug: row.slug,
      title: row.title,
      greeting_type: 'animated_card',
      template_id: row.template_id ?? 'love-letter',
      scene_variant: row.scene_variant === 'grand' ? 'grand' : 'standard',
      card_payload: row.card_payload ?? {},
    });
  }

  if (!row.video_path) return json(502, { error: 'video-unavailable' });
  const signed = await db.storage.from(BUCKET).createSignedUrl(row.video_path, URL_TTL_SECONDS);
  if (signed.error) return json(502, { error: 'video-unavailable' });
  return json(200, {
    slug: row.slug,
    title: row.title,
    greeting_type: 'video',
    video_format: row.video_format,
    video_mime: row.video_mime,
    video_url: signed.data.signedUrl,
  });
}
