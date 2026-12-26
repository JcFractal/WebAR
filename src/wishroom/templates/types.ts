import type { CardText } from '../../cards/textTexture.ts';

export type SceneVariantId = 'standard' | 'grand';
export type PlaybackMode = 'once-hold' | 'loop';
export type TemplateStatus = 'preview-ready' | 'coming-soon';
export type SceneAssemblyMode = 'self-contained' | 'modular' | 'placeholder';

export interface AssetAnimationRule {
  /** Exact glTF AnimationClip name (or "*" to match all clips on the asset). */
  clipName: string;
  /** Delay in seconds from scene start (and Replay) before this clip begins playing. */
  startDelaySec: number;
  /** 'once-hold' plays once and freezes on its final frame; 'loop' repeats continuously. */
  mode: PlaybackMode;
  /** Optional playback speed multiplier (defaults to 1). */
  timeScale?: number;
}

export interface ModularAssetPlacement {
  id: string;
  label: string;
  /** Relative URL under /public, e.g. /wishroom/assets/love-letter/butterfly.glb */
  glbUrl: string;
  position: [number, number, number];
  /** Euler rotation in degrees [x, y, z]. */
  rotationDeg: [number, number, number];
  scale: [number, number, number];
  animations: AssetAnimationRule[];
  /** Transparent PNG material handling; 'cutout' (alphaTest) is preferred for Quick Look parity. */
  alphaMode?: 'opaque' | 'cutout' | 'blend';
  alphaTest?: number;
}

export interface TemplatePricingMeta {
  tier: 'free-preview' | 'standard' | 'grand';
  currency: 'USD';
  /** Future commercial price in cents (0 for free preview). Live checkout is disabled in V1. */
  amountCents: number;
  /** Explicitly false during V1 prototype; templates are not purchasable yet. */
  purchasable: false;
  displayBadge: string;
}

export interface SceneVariantConfig {
  id: SceneVariantId;
  label: string;
  summary: string;
  /** Uniform root scale applied to the entire scene before user AR scaling. */
  rootScale: number;
  assemblyMode: SceneAssemblyMode;
  /** Used when assemblyMode === 'self-contained'. */
  glbUrl?: string;
  /** Used when assemblyMode === 'modular' (Antigravity modular asset assembly). */
  assets?: ModularAssetPlacement[];
  /** Sequencing rules applied to clips on a self-contained or placeholder scene. */
  sequenceRules: AssetAnimationRule[];
  /** Optional browser-only ambient audio cue (never embedded into iPhone Quick Look USDZ). */
  audioUrl?: string;
  pricing: TemplatePricingMeta;
}

export interface CardTemplate {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  occasion: 'valentines' | 'anniversary' | 'celebration';
  collection: string;
  status: TemplateStatus;
  /** SVG or image path for collection/detail preview cards; easy to swap for studio photography. */
  previewImage: string;
  previewAccent: string;
  /** Named mesh receiving the personalized CanvasTexture. */
  textSurfaceName: string;
  defaultText: CardText;
  highlights: string[];
  variants: Record<SceneVariantId, SceneVariantConfig>;
}

export interface TemplateManifest {
  schemaVersion: 1;
  template: CardTemplate;
}
