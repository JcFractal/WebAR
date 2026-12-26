import type { CardTemplate, SceneVariantId, TemplateManifest } from './types.ts';

/**
 * Modular Wishroom template registry.
 *
 * Supports:
 * - Self-contained animated scene GLBs (assemblyMode: 'self-contained')
 * - Dynamically assembled modular Antigravity scenes (assemblyMode: 'modular')
 * - Built-in procedural placeholder scenes (assemblyMode: 'placeholder') while production art is finalized
 */
export const WISHROOM_TEMPLATES: readonly CardTemplate[] = [
  {
    id: 'love-letter',
    name: 'The Love Letter',
    subtitle: 'Handcrafted paper envelope, blooming origami rose & burgundy monarch',
    description:
      'A dimensional burgundy stationery envelope sealed in champagne gold unfolds in your space to reveal your personal note, a blooming paper rose, and a fluttering monarch butterfly.',
    occasion: 'valentines',
    collection: 'Paper Magic',
    status: 'preview-ready',
    previewImage: '/wishroom/previews/love-letter.svg',
    previewAccent: '#6b162e',
    textSurfaceName: 'LetterTextSurface',
    defaultText: {
      recipient: 'My Love',
      message: 'Every moment with you blooms brighter than the last. Happy Valentine’s Day.',
      sender: 'Forever yours',
    },
    highlights: [
      'Dimensional burgundy envelope with champagne-gold wax seal',
      'One-shot opening & blooming rose that settles into a steady, readable letter',
      'Independently fluttering origami butterfly & shimmering gold accents',
      'Works on desktop, Android AR, and iPhone AR with no app required',
    ],
    variants: {
      standard: {
        id: 'standard',
        label: 'Standard',
        summary: 'Intimate tabletop composition: envelope, personalized letter, blooming rose, and solo monarch butterfly.',
        rootScale: 1.0,
        assemblyMode: 'placeholder',
        sequenceRules: [
          { clipName: 'EnvelopeReveal', startDelaySec: 0, mode: 'once-hold' },
          { clipName: 'RoseBloom', startDelaySec: 0.9, mode: 'once-hold' },
          { clipName: 'ButterflyFlight', startDelaySec: 1.5, mode: 'loop' },
          { clipName: 'GoldShimmer', startDelaySec: 1.8, mode: 'loop' },
        ],
        pricing: {
          tier: 'free-preview',
          currency: 'USD',
          amountCents: 0,
          purchasable: false,
          displayBadge: 'Free Interactive Preview',
        },
      },
      grand: {
        id: 'grand',
        label: 'Grand',
        summary: 'Expanded bouquet arrangement with twin fluttering monarchs, richer gold shimmer, and larger tabletop presence.',
        rootScale: 1.22,
        assemblyMode: 'placeholder',
        sequenceRules: [
          { clipName: 'EnvelopeReveal', startDelaySec: 0, mode: 'once-hold' },
          { clipName: 'RoseBloom', startDelaySec: 0.8, mode: 'once-hold' },
          { clipName: 'ButterflyFlight', startDelaySec: 1.3, mode: 'loop' },
          { clipName: 'GoldShimmer', startDelaySec: 1.5, mode: 'loop' },
        ],
        pricing: {
          tier: 'grand',
          currency: 'USD',
          amountCents: 0,
          purchasable: false,
          displayBadge: 'Free Preview · Grand Scale',
        },
      },
    },
  },
  {
    id: 'midnight-bloom',
    name: 'Midnight Origami Rose',
    subtitle: 'Sculpted velvet-crimson paper petals unfurling from a gilded keepsake box',
    description:
      'A dramatic single-stem origami rose unfolds petal by petal beside your handwritten note card in warm candlelit gold.',
    occasion: 'valentines',
    collection: 'Paper Magic',
    status: 'coming-soon',
    previewImage: '/wishroom/previews/midnight-bloom.svg',
    previewAccent: '#521023',
    textSurfaceName: 'LetterTextSurface',
    defaultText: {
      recipient: 'Dearest',
      message: 'A rose that never fades, folded just for you.',
      sender: 'With all my heart',
    },
    highlights: [
      'Layered origami petals with subtle gilded edges',
      'Keepsake stationery card with custom typography',
      'Currently in studio production with the Paper Magic asset team',
    ],
    variants: {
      standard: {
        id: 'standard',
        label: 'Standard',
        summary: 'Single blooming origami rose with keepsake note card.',
        rootScale: 1.0,
        assemblyMode: 'placeholder',
        sequenceRules: [{ clipName: '*', startDelaySec: 0, mode: 'once-hold' }],
        pricing: {
          tier: 'standard',
          currency: 'USD',
          amountCents: 0,
          purchasable: false,
          displayBadge: 'In Atelier · Coming Soon',
        },
      },
      grand: {
        id: 'grand',
        label: 'Grand',
        summary: 'Trio of blooming origami roses with floating botanical cutouts.',
        rootScale: 1.2,
        assemblyMode: 'placeholder',
        sequenceRules: [{ clipName: '*', startDelaySec: 0, mode: 'once-hold' }],
        pricing: {
          tier: 'grand',
          currency: 'USD',
          amountCents: 0,
          purchasable: false,
          displayBadge: 'In Atelier · Coming Soon',
        },
      },
    },
  },
  {
    id: 'monarch-sonnet',
    name: 'The Monarch Sonnet',
    subtitle: 'A pair of burgundy paper monarchs circling a folded botanical stationery folio',
    description:
      'Two handcrafted paper monarchs rise from a pressed-ivory folio and trace graceful figure-eight arcs around your personal dedication.',
    occasion: 'valentines',
    collection: 'Paper Magic',
    status: 'coming-soon',
    previewImage: '/wishroom/previews/monarch-sonnet.svg',
    previewAccent: '#86223d',
    textSurfaceName: 'LetterTextSurface',
    defaultText: {
      recipient: 'My Valentine',
      message: 'May our story always take flight.',
      sender: 'Yours always',
    },
    highlights: [
      'Synchronized twin monarch flight paths',
      'Folded botanical stationery folio',
      'Currently in studio production with the Paper Magic asset team',
    ],
    variants: {
      standard: {
        id: 'standard',
        label: 'Standard',
        summary: 'Folded ivory folio with twin circling paper monarchs.',
        rootScale: 1.0,
        assemblyMode: 'placeholder',
        sequenceRules: [{ clipName: '*', startDelaySec: 0, mode: 'loop' }],
        pricing: {
          tier: 'standard',
          currency: 'USD',
          amountCents: 0,
          purchasable: false,
          displayBadge: 'In Atelier · Coming Soon',
        },
      },
      grand: {
        id: 'grand',
        label: 'Grand',
        summary: 'Full botanical arch with four monarchs and champagne dust.',
        rootScale: 1.2,
        assemblyMode: 'placeholder',
        sequenceRules: [{ clipName: '*', startDelaySec: 0, mode: 'loop' }],
        pricing: {
          tier: 'grand',
          currency: 'USD',
          amountCents: 0,
          purchasable: false,
          displayBadge: 'In Atelier · Coming Soon',
        },
      },
    },
  },
];

export function listTemplates(filter?: { occasion?: CardTemplate['occasion']; onlyReady?: boolean }): CardTemplate[] {
  return WISHROOM_TEMPLATES.filter((t) => {
    if (filter?.occasion && t.occasion !== filter.occasion) return false;
    if (filter?.onlyReady && t.status !== 'preview-ready') return false;
    return true;
  });
}

export function getTemplate(id: string | null | undefined): CardTemplate | null {
  if (!id) return null;
  return WISHROOM_TEMPLATES.find((t) => t.id === id) ?? null;
}

export function resolveVariant(_template: CardTemplate, variant?: string | null): SceneVariantId {
  return variant === 'grand' ? 'grand' : 'standard';
}

export function validateTemplateManifest(raw: unknown): TemplateManifest {
  if (!raw || typeof raw !== 'object') throw new Error('Template manifest must be a JSON object.');
  const obj = raw as Partial<TemplateManifest>;
  if (obj.schemaVersion !== 1) throw new Error('Unsupported template manifest schemaVersion (expected 1).');
  const tpl = obj.template;
  if (!tpl || typeof tpl !== 'object') throw new Error('Template manifest is missing "template".');
  if (!tpl.id || typeof tpl.id !== 'string') throw new Error('Template id is required.');
  if (!tpl.name || typeof tpl.name !== 'string') throw new Error('Template name is required.');
  if (!tpl.textSurfaceName || typeof tpl.textSurfaceName !== 'string') {
    throw new Error('Template textSurfaceName is required.');
  }
  if (!tpl.variants?.standard || !tpl.variants?.grand) {
    throw new Error('Template must define both "standard" and "grand" scene variants.');
  }
  for (const key of ['standard', 'grand'] as const) {
    const v = tpl.variants[key];
    if (typeof v.rootScale !== 'number' || v.rootScale <= 0) {
      throw new Error(`Variant "${key}" must have a positive rootScale.`);
    }
    if (v.assemblyMode === 'self-contained' && !v.glbUrl) {
      throw new Error(`Variant "${key}" with assemblyMode "self-contained" must set glbUrl.`);
    }
    if (v.assemblyMode === 'modular' && (!Array.isArray(v.assets) || v.assets.length === 0)) {
      throw new Error(`Variant "${key}" with assemblyMode "modular" must list at least one asset.`);
    }
    if (!Array.isArray(v.sequenceRules)) {
      throw new Error(`Variant "${key}" must define sequenceRules.`);
    }
  }
  return obj as TemplateManifest;
}
