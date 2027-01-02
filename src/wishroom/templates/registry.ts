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
    subtitle: 'A 28-second choreographed paper garden unfolding around your personal letter',
    description:
      'A monarch butterfly alights on a sealed burgundy envelope before the wax seal lifts, your handwritten note rises into view, and a handcrafted origami rose garden blooms into living motion around it.',
    occasion: 'valentines',
    collection: 'Paper Magic',
    status: 'preview-ready',
    previewImage: '/wishroom/renders/grand-hero.webp',
    previewAccent: '#6b162e',
    textSurfaceName: 'LetterTextSurface',
    defaultText: {
      recipient: 'My Love',
      message: 'Every moment with you blooms brighter than the last. Happy Valentine’s Day.',
      sender: 'Forever yours',
    },
    highlights: [
      '28-second choreographed reveal: curious butterfly landing, wax-seal release & startled takeoff',
      'Your personalized stationery note stays upright and readable inside a living ambient garden',
      'Two distinct editions: Standard (12 roses) and Grand (18 roses with tall floral arches)',
      'Works on desktop, Android AR, and iPhone AR with no app or account required',
    ],
    variants: {
      standard: {
        id: 'standard',
        label: 'Standard',
        summary: 'An intimate magical garden with 12 origami roses, fluttering monarchs, and your unfolding Love Letter.',
        editionMeta: {
          rosesLabel: '12 origami roses',
          footprintLabel: 'Intimate tabletop garden',
          highlight: '6 hero roses + 6 stemmed roses',
        },
        previewImage: '/wishroom/renders/standard-hero.webp',
        rootScale: 1.0,
        assemblyMode: 'self-contained',
        glbUrl: '/wishroom/assets/batch07/Wishroom_Valentine_Standard_Cinematic_V2.glb',
        ambientGlbUrl: '/wishroom/assets/batch07/Wishroom_Valentine_Standard_Ambient_V2.glb',
        quickLookGlbUrl: '/wishroom/assets/batch07/Wishroom_Valentine_Standard_QuickLook_V2.glb',
        timelineUrl: '/wishroom/templates/Wishroom_Cinematic_Timeline_V2.json',
        cinematicClipName: 'Wishroom_Valentine_Cinematic_V2',
        ambientClipName: 'Wishroom_Valentine_Ambient_V2',
        quickLookDurationSec: 36,
        sequenceRules: [{ clipName: 'Wishroom_Valentine_Cinematic_V2', startDelaySec: 0, mode: 'once-hold' }],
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
        summary:
          'An expansive spatial garden with 18 origami roses, taller floral arrangements, golden botanical arches, and richer surrounding decoration.',
        editionMeta: {
          rosesLabel: '18 origami roses',
          footprintLabel: 'Expansive room-scale garden',
          highlight: '7 hero roses + 11 tall stemmed roses & golden arches',
        },
        previewImage: '/wishroom/renders/grand-hero.webp',
        rootScale: 1.0,
        assemblyMode: 'self-contained',
        glbUrl: '/wishroom/assets/batch07/Wishroom_Valentine_Grand_Cinematic_V2.glb',
        ambientGlbUrl: '/wishroom/assets/batch07/Wishroom_Valentine_Grand_Ambient_V2.glb',
        timelineUrl: '/wishroom/templates/Wishroom_Cinematic_Timeline_V2.json',
        cinematicClipName: 'Wishroom_Valentine_Cinematic_V2',
        ambientClipName: 'Wishroom_Valentine_Ambient_V2',
        quickLookDurationSec: 36,
        sequenceRules: [{ clipName: 'Wishroom_Valentine_Cinematic_V2', startDelaySec: 0, mode: 'once-hold' }],
        pricing: {
          tier: 'grand',
          currency: 'USD',
          amountCents: 0,
          purchasable: false,
          displayBadge: 'Free Preview · Grand Edition',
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
