import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ArPlacement, isArSupported } from '../xr/ar';
import { createXrRenderer, overlayRootFor, readXrTestFlags } from '../xr/options';
import { findTextSurfaceMeshes } from '../cards/glb';
import { createCardTextTexture, sanitizeCardText, type CardText, type CardTextHandle } from '../cards/textTexture';
import {
  compactClipsForUsdz,
  detectQuickLookSupport,
  exportAnimatedUsdz,
  extendClipReadingHold,
  QUICK_LOOK_PIXEL,
  uploadUsdzToHttpsRelay,
  USDZ_HTTPS_RELAY_MAX_BYTES,
} from '../cards/usdz';
import { buildSequencedLoveLetter } from './sequencedPlaceholder';
import { AnimationSequencer } from './sequencer';
import type { CardTemplate, SceneVariantId } from './templates/types';

export interface WishroomTimelineCue {
  id: string;
  act: string;
  time_sec: number;
  end_sec: number;
  frame: number;
  description: string;
  suggested_audio_cue?: string;
}

export interface WishroomMetrics {
  variant: SceneVariantId;
  phase: 'cinematic' | 'ambient';
  loadMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  textSurfaceFound: boolean;
  firedCues: string[];
}

export interface WishroomViewerOptions {
  template: CardTemplate;
  variant: SceneVariantId;
  initialText: CardText;
  /** 'editorial' = warm ivory inline preview; 'immersive' = full recipient experience with AR & scaling */
  mode: 'editorial' | 'immersive';
  /** Show AR controls (default true in immersive mode, false in compact inline showcase). */
  showArControls?: boolean;
  /** Start playback immediately on load (default true; set false when waiting behind an invitation overlay). */
  autoStart?: boolean;
  /** 'cinematic' starts at t=0 of the 28s reveal; 'ambient' opens directly on the readable living garden (ideal while typing). */
  initialPhase?: 'cinematic' | 'ambient';
  /** Optional callback whenever status text changes. */
  onStatus?: (message: string) => void;
  /** Optional callback whenever a named storytelling cue fires (for future audio/narration hooks). */
  onCue?: (cue: WishroomTimelineCue) => void;
}

export interface WishroomViewerHandle {
  updateText: (next: CardText) => void;
  setVariant: (next: SceneVariantId) => Promise<void>;
  startExperience: () => void;
  enterAr: () => Promise<void>;
  replay: () => void;
  getMetrics: () => WishroomMetrics;
  dispose: () => void;
}

const MIN_AR_SCALE = 0.4;
const MAX_AR_SCALE = 2.5;
const SCALE_STEP = 0.15;

// Portrait 0.64 aspect ratio matches Batch 07 LetterTextSurface (0.149 m x 0.2333 m).
const BATCH07_TEXT_CANVAS = { width: 768, height: 1200 };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function disposeObjectTree(root: THREE.Object3D, keepTexture?: THREE.Texture): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        const std = m as THREE.MeshStandardMaterial;
        if (std.map && std.map !== keepTexture) std.map.dispose();
        if (std.normalMap) std.normalMap.dispose();
        if (std.roughnessMap) std.roughnessMap.dispose();
        if (std.metalnessMap) std.metalnessMap.dispose();
        m.dispose();
      }
    }
  });
}

function applyAlphaMode(root: THREE.Object3D, mode?: 'opaque' | 'cutout' | 'blend', alphaTest = 0.5): void {
  if (!mode) return;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m) continue;
      if (mode === 'cutout') {
        m.transparent = false;
        m.alphaTest = alphaTest;
        m.depthWrite = true;
      } else if (mode === 'blend') {
        m.transparent = true;
        m.alphaTest = 0;
      } else {
        m.transparent = false;
        m.alphaTest = 0;
      }
      m.needsUpdate = true;
    }
  });
}

function bindLetterTextSurface(root: THREE.Object3D, texture: THREE.Texture, isExternalGlb: boolean): boolean {
  const matched = findTextSurfaceMeshes(root);
  if (matched.length === 0) return false;
  // glTF 2.0 TEXCOORD_0 uses top-left (0,0) so external GLBs require flipY=false.
  texture.flipY = !isExternalGlb;
  texture.needsUpdate = true;
  if (isExternalGlb) {
    const mat = new THREE.MeshStandardMaterial({
      name: 'Mat_LetterTextSurface',
      map: texture,
      roughness: 0.98,
      metalness: 0,
      envMapIntensity: 0.22,
    });
    for (const m of matched) m.material = mat;
  }
  return true;
}

/**
 * Consumer-grade Wishroom 3D + AR viewer:
 * - Two-phase 28s cinematic reveal -> seamless 8s looping ambient garden (zero jump, zero duplicate geometry)
 * - Named timeline cue dispatcher for future audio & narration synchronization
 * - Android WebXR placement (starts story from t=0 after placement) + pinch-to-scale & accessible size controls
 * - iPhone Quick Look export using Standard QuickLook V2 (36s) and Grand extended reading hold (36s)
 */
export function mountWishroomScene(container: HTMLElement, options: WishroomViewerOptions): WishroomViewerHandle {
  const showAr = options.showArControls ?? options.mode === 'immersive';
  const autoStart = options.autoStart ?? true;
  const initialPhase = options.initialPhase ?? 'cinematic';
  const flags = readXrTestFlags(new URLSearchParams(window.location.search));

  const stageWrap = el('div', `wr-stage-wrap wr-stage-${options.mode}`);
  container.replaceChildren(stageWrap);

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = createXrRenderer({ antialias: true, powerPreference: 'high-performance', alpha: true }, flags);
  } catch {
    let fallbackText = sanitizeCardText(options.initialText);
    const fb = el('div', 'wr-stage-error');
    const recEl = el('p', 'wr-eyebrow', `Dearest ${fallbackText.recipient},`);
    const msgEl = el('p', undefined, fallbackText.message);
    const sndEl = el('p', 'wr-note', `— ${fallbackText.sender}`);
    const noteEl = el('p', 'wr-note', '3D preview is unavailable on this browser, so your stationery note is shown directly.');
    fb.append(recEl, msgEl, sndEl, noteEl);
    stageWrap.append(fb);
    return {
      updateText(next: CardText) {
        fallbackText = sanitizeCardText(next);
        recEl.textContent = `Dearest ${fallbackText.recipient},`;
        msgEl.textContent = fallbackText.message;
        sndEl.textContent = `— ${fallbackText.sender}`;
      },
      async setVariant() {},
      startExperience() {},
      async enterAr() {},
      replay() {},
      getMetrics() {
        return {
          variant: options.variant,
          phase: 'cinematic',
          loadMs: 0,
          drawCalls: 0,
          triangles: 0,
          geometries: 0,
          textures: 0,
          textSurfaceFound: false,
          firedCues: [],
        };
      },
      dispose() {},
    };
  }

  const bgHex = options.mode === 'immersive' ? 0x1a0b12 : 0xf5ede3;
  renderer.setClearColor(bgHex, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.domElement.className = 'wr-canvas';
  stageWrap.append(renderer.domElement);

  const progressBar = el('div', 'wr-progress');
  const progressFill = el('div', 'wr-progress-fill');
  progressBar.append(progressFill);
  const errorOverlay = el('div', 'wr-stage-error');
  errorOverlay.hidden = true;
  const errorMsg = el('p');
  const retryBtn = el('button', 'wr-btn wr-btn-primary', 'Try again');
  retryBtn.type = 'button';
  errorOverlay.append(errorMsg, retryBtn);
  stageWrap.append(progressBar, errorOverlay);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.02, 50);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;

  const hemi = new THREE.HemisphereLight(0xfff9f1, 0x3f242f, 0.96);
  const keyLight = new THREE.DirectionalLight(0xfff4e2, 1.35);
  keyLight.position.set(1.5, 2.4, 1.8);
  const rimLight = new THREE.DirectionalLight(0xf3ccd2, 0.55);
  rimLight.position.set(-1.4, 1.2, -1.4);
  scene.add(hemi, keyLight, rimLight);

  const plinth = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.428, 72).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: 0xc5a059,
      transparent: true,
      opacity: options.mode === 'immersive' ? 0.28 : 0.38,
    }),
  );
  plinth.position.y = 0.001;
  scene.add(plinth);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.target.set(0, 0.24, 0);
  controls.minDistance = 0.32;
  controls.maxDistance = 4.8;
  controls.maxPolarAngle = Math.PI * 0.49;

  // Anchor -> scaleGroup -> active edition scene roots
  const anchor = new THREE.Group();
  const scaleGroup = new THREE.Group();
  anchor.add(scaleGroup);
  scene.add(anchor);

  let cardText: CardText = sanitizeCardText(options.initialText);
  const usesPortraitText = options.template.variants[options.variant].assemblyMode === 'self-contained';
  const textHandle: CardTextHandle = createCardTextTexture(
    cardText,
    !usesPortraitText,
    usesPortraitText ? BATCH07_TEXT_CANVAS : undefined,
  );

  let currentVariant: SceneVariantId = options.variant;
  let loadSeq = 0;
  let userArScale = 1.0;
  let baseRootScale = options.template.variants[currentVariant].rootScale;
  let disposed = false;

  // Active edition state (strictly one edition loaded at a time)
  let cinematicRoot: THREE.Object3D | null = null;
  let cinematicMixer: THREE.AnimationMixer | null = null;
  let cinematicAction: THREE.AnimationAction | null = null;
  let cinematicDuration = 0;

  let ambientRoot: THREE.Object3D | null = null;
  let ambientMixer: THREE.AnimationMixer | null = null;
  let ambientAction: THREE.AnimationAction | null = null;
  let ambientLoading = false;

  // Legacy placeholder/modular sequencer fallback
  let sequencer: AnimationSequencer | null = null;
  let placeholderQuickLookClips: THREE.AnimationClip[] = [];

  let phase: 'cinematic' | 'ambient' = initialPhase;
  let playing = autoStart;
  let awaitingArPlacement = false;
  let lastLoadMs = 0;
  let textSurfaceFound = false;

  // Named storytelling cue tracking
  let timelineCues: WishroomTimelineCue[] = [];
  const firedCueIds = new Set<string>();

  // Controls overlay (100% consumer-friendly labels)
  const hud = el('div', 'wr-stage-hud');
  const statusPill = el('p', 'wr-stage-status');
  statusPill.hidden = true;
  const bar = el('div', 'wr-stage-bar');

  const playBtn = el('button', 'wr-pill', playing ? 'Pause' : 'Play');
  playBtn.type = 'button';
  const replayBtn = el('button', 'wr-pill', 'Replay');
  replayBtn.type = 'button';
  bar.append(playBtn, replayBtn);

  const arBtn = el('button', 'wr-pill wr-pill-accent', 'View in your room');
  arBtn.type = 'button';
  arBtn.hidden = true;
  const resetArBtn = el('button', 'wr-pill', 'Move card');
  resetArBtn.type = 'button';
  resetArBtn.hidden = true;
  const exitArBtn = el('button', 'wr-pill', 'Done');
  exitArBtn.type = 'button';
  exitArBtn.hidden = true;

  const scaleCluster = el('div', 'wr-scale-cluster');
  scaleCluster.setAttribute('role', 'group');
  scaleCluster.setAttribute('aria-label', 'Card size');
  scaleCluster.hidden = true;
  const smallerBtn = el('button', 'wr-pill wr-pill-icon', '−');
  smallerBtn.type = 'button';
  smallerBtn.setAttribute('aria-label', 'Make card smaller');
  const scaleLabelBtn = el('button', 'wr-pill wr-pill-scale', '100%');
  scaleLabelBtn.type = 'button';
  scaleLabelBtn.setAttribute('aria-label', 'Reset card size to 100 percent');
  const largerBtn = el('button', 'wr-pill wr-pill-icon', '+');
  largerBtn.type = 'button';
  largerBtn.setAttribute('aria-label', 'Make card larger');
  scaleCluster.append(smallerBtn, scaleLabelBtn, largerBtn);

  // iPhone Quick Look trigger (on-demand export so we never spike memory on initial load)
  const ql = detectQuickLookSupport();
  const iosPrepareBtn = el('button', 'wr-pill wr-pill-accent', 'View in your room');
  iosPrepareBtn.type = 'button';
  iosPrepareBtn.hidden = !(showAr && (ql.supportsRelAr || ql.isIos));

  const iosArLink = el('a', 'wr-pill wr-pill-accent') as HTMLAnchorElement;
  iosArLink.rel = 'ar';
  iosArLink.hidden = true;
  const iosThumb = document.createElement('img');
  iosThumb.src = QUICK_LOOK_PIXEL;
  iosThumb.alt = '';
  iosThumb.className = 'wr-ql-px';
  const iosArLabel = el('span', undefined, 'Open in AR');
  iosArLink.append(iosThumb, iosArLabel);

  if (showAr) {
    bar.append(arBtn, iosPrepareBtn, iosArLink, resetArBtn, scaleCluster, exitArBtn);
  }

  hud.append(statusPill, bar);
  hud.addEventListener('beforexrselect', (e) => e.preventDefault());
  stageWrap.append(hud);

  const setStatus = (msg: string) => {
    statusPill.textContent = msg;
    statusPill.hidden = !msg;
    options.onStatus?.(msg);
  };

  const applyScale = (nextUserScale: number) => {
    userArScale = Math.max(MIN_AR_SCALE, Math.min(MAX_AR_SCALE, Number(nextUserScale.toFixed(2))));
    scaleGroup.scale.setScalar(baseRootScale * userArScale);
    scaleLabelBtn.textContent = `${Math.round(userArScale * 100)}%`;
  };

  smallerBtn.addEventListener('click', () => applyScale(userArScale - SCALE_STEP));
  largerBtn.addEventListener('click', () => applyScale(userArScale + SCALE_STEP));
  scaleLabelBtn.addEventListener('click', () => applyScale(1.0));

  let pinchStartDist = 0;
  let pinchStartScale = 1;
  const touchDist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

  const overlayRoot = overlayRootFor(stageWrap, flags);
  const ar = new ArPlacement(renderer, scene, anchor, overlayRoot, 0, {
    noun: 'greeting',
    fallback: '3D preview',
  });

  const onTouchStart = (e: TouchEvent) => {
    if (ar.state !== 'placed' || e.touches.length !== 2) return;
    pinchStartDist = touchDist(e.touches);
    pinchStartScale = userArScale;
  };
  const onTouchMove = (e: TouchEvent) => {
    if (ar.state !== 'placed' || e.touches.length !== 2 || pinchStartDist <= 0) return;
    e.preventDefault();
    const ratio = touchDist(e.touches) / pinchStartDist;
    applyScale(pinchStartScale * ratio);
  };
  const onTouchEnd = () => {
    pinchStartDist = 0;
  };
  stageWrap.addEventListener('touchstart', onTouchStart, { passive: true });
  stageWrap.addEventListener('touchmove', onTouchMove, { passive: false });
  stageWrap.addEventListener('touchend', onTouchEnd);

  function frameCameraForVariant(variantId: SceneVariantId): void {
    if (ar.active) return;
    const w = Math.max(1, stageWrap.clientWidth);
    const h = Math.max(1, stageWrap.clientHeight);
    const aspect = w / h;
    const isSelfContained = options.template.variants[variantId].assemblyMode === 'self-contained';
    const pull = aspect < 0.85 ? Math.min(1.55, 0.85 / Math.max(aspect, 0.45)) : 1;

    if (!isSelfContained) {
      camera.position.set(0.24 * pull, 0.27 * pull, 0.58 * pull);
      controls.target.set(0, 0.15, 0);
    } else if (initialPhase === 'ambient') {
      // Personalization editor: closer intimate framing on the readable LetterTextSurface & centerpiece bouquet
      const z = variantId === 'grand' ? 0.92 : 0.82;
      camera.position.set(0, 0.34 * pull, z * pull);
      controls.target.set(0, 0.24, 0.02);
    } else if (variantId === 'grand') {
      // Grand edition: showcase the expansive 3.8 m garden & golden arches while keeping the letter clear
      camera.position.set(0.08 * pull, 0.62 * pull, 1.72 * pull);
      controls.target.set(0, 0.28, 0);
    } else {
      // Standard edition: intimate 2.28 m tabletop garden
      camera.position.set(0.06 * pull, 0.48 * pull, 1.28 * pull);
      controls.target.set(0, 0.24, 0);
    }
    controls.update();
  }

  function dispatchCue(cue: WishroomTimelineCue): void {
    if (firedCueIds.has(cue.id)) return;
    firedCueIds.add(cue.id);
    options.onCue?.(cue);
    stageWrap.dispatchEvent(new CustomEvent('wishroom:cue', { detail: cue }));
  }

  const HANDOFF_BLEND_SEC = 0.85;
  interface HandoffNode {
    node: THREE.Object3D;
    fromPos: THREE.Vector3;
    fromQuat: THREE.Quaternion;
  }
  let handoffNodes: HandoffNode[] = [];
  let handoffElapsed = 0;

  function switchToAmbientSeamless(): void {
    if (!ambientRoot || !ambientAction || !ambientMixer) return;
    const endPoses = new Map<string, { pos: THREE.Vector3; quat: THREE.Quaternion }>();
    if (cinematicRoot) {
      cinematicRoot.traverse((obj) => {
        if (obj.name) {
          endPoses.set(obj.name, { pos: obj.position.clone(), quat: obj.quaternion.clone() });
        }
      });
    }

    ambientAction.reset();
    ambientAction.play();
    ambientMixer.update(0);

    handoffNodes = [];
    handoffElapsed = 0;
    ambientRoot.traverse((obj) => {
      if (!obj.name) return;
      const from = endPoses.get(obj.name);
      if (!from) return;
      if (obj.position.distanceToSquared(from.pos) > 0.0002) {
        handoffNodes.push({ node: obj, fromPos: from.pos, fromQuat: from.quat });
        obj.position.copy(from.pos);
        obj.quaternion.copy(from.quat);
      }
    });

    ambientRoot.visible = true;
    if (cinematicRoot) cinematicRoot.visible = false;
    phase = 'ambient';
    const transitionCue = timelineCues.find((c) => c.id === 'ambient_loop_transition');
    if (transitionCue) dispatchCue(transitionCue);
  }

  function resetToCinematicStart(shouldPlay: boolean): void {
    firedCueIds.clear();
    handoffNodes = [];
    handoffElapsed = 0;
    playing = shouldPlay;
    playBtn.textContent = playing ? 'Pause' : 'Play';

    if (sequencer) {
      sequencer.replay();
      if (!shouldPlay) sequencer.pause();
      return;
    }

    if (ambientRoot) ambientRoot.visible = false;
    ambientAction?.stop();
    if (cinematicRoot) cinematicRoot.visible = true;
    if (cinematicAction && cinematicMixer) {
      cinematicAction.reset();
      cinematicAction.play();
      cinematicMixer.update(0);
    }
    phase = 'cinematic';
  }

  let blobUsdzUrl: string | null = null;
  let quickLookPreparing = false;

  async function prepareAndLaunchQuickLook(): Promise<void> {
    if (quickLookPreparing || disposed) return;
    if (ql.inAppBrowser) {
      setStatus(`Open this link in Safari (not ${ql.inAppBrowser}) to view your greeting in your room.`);
      return;
    }
    const cfg = options.template.variants[currentVariant];
    quickLookPreparing = true;
    iosPrepareBtn.disabled = true;
    iosPrepareBtn.textContent = 'Preparing your room…';
    setStatus('Preparing your personalized greeting for AR…');

    let tempRoot: THREE.Object3D | null = null;
    try {
      let exportRoot: THREE.Object3D;
      let exportClips: THREE.AnimationClip[];

      if (cfg.assemblyMode === 'self-contained' && (cfg.quickLookGlbUrl || cfg.glbUrl)) {
        const loader = new GLTFLoader();
        const url = cfg.quickLookGlbUrl ?? cfg.glbUrl!;
        const gltf = await loader.loadAsync(url);
        tempRoot = gltf.scene;
        bindLetterTextSurface(tempRoot, textHandle.texture, true);
        const rawClips = gltf.animations ?? [];
        const targetSec = cfg.quickLookDurationSec ?? 36;
        const heldClips = cfg.quickLookGlbUrl ? rawClips : extendClipReadingHold(rawClips, targetSec);
        // Evaluate rest pose at t = 0 before export (matches working ?card-spike pipeline).
        if (heldClips.length > 0) {
          const restMixer = new THREE.AnimationMixer(tempRoot);
          for (const clip of heldClips) restMixer.clipAction(clip).play();
          restMixer.setTime(0);
          tempRoot.updateMatrixWorld(true);
          restMixer.stopAllAction();
          restMixer.uncacheRoot(tempRoot);
        }
        exportClips = compactClipsForUsdz(heldClips, { snapFps: 30, motionFps: 15 });
        exportRoot = tempRoot;
      } else {
        exportRoot = scaleGroup;
        exportClips = placeholderQuickLookClips;
      }

      const result = await exportAnimatedUsdz(exportRoot, exportClips, 30);
      if (disposed) {
        URL.revokeObjectURL(result.blobUrl);
        return;
      }
      if (blobUsdzUrl) URL.revokeObjectURL(blobUsdzUrl);
      blobUsdzUrl = result.blobUrl;

      // Primary path: direct client-side Blob URL (<a rel="ar">).
      // Use HTTPS relay only when payload fits under serverless 4 MiB limit.
      let launchUrl = blobUsdzUrl;
      if (result.bytes <= USDZ_HTTPS_RELAY_MAX_BYTES) {
        try {
          const uploaded = await uploadUsdzToHttpsRelay(result.blob, `${options.template.id}-${currentVariant}.usdz`);
          launchUrl = uploaded.url;
        } catch {
          // Stay on client-side Blob URL if relay is unavailable.
        }
      }

      iosArLink.href = launchUrl;
      iosArLink.download = `${options.template.id}-${currentVariant}.usdz`;
      iosArLink.hidden = false;
      iosPrepareBtn.hidden = true;
      setStatus('Tap "Open in AR" to place this greeting in your room.');
      iosArLink.click();
    } catch {
      setStatus('AR could not be prepared on this device. You can enjoy the interactive 3D greeting here.');
    } finally {
      if (tempRoot) disposeObjectTree(tempRoot, textHandle.texture);
      quickLookPreparing = false;
      iosPrepareBtn.disabled = false;
      iosPrepareBtn.textContent = 'View in your room';
    }
  }

  iosPrepareBtn.addEventListener('click', () => void prepareAndLaunchQuickLook());

  if (showAr) {
    void isArSupported().then((supported) => {
      if (disposed) return;
      arBtn.hidden = !supported;
      if (supported) {
        iosPrepareBtn.hidden = true;
        iosArLink.hidden = true;
      } else if (ql.isIos && !ql.supportsRelAr) {
        iosPrepareBtn.hidden = true;
        setStatus('Open this link in Safari on iPhone to place this greeting in your room.');
      }
    });
  }

  ar.onChange = (state, msg) => {
    const inAr = state !== 'off';
    const placed = state === 'placed';
    plinth.visible = !inAr;
    controls.enabled = !inAr;
    renderer.setClearColor(bgHex, inAr ? 0 : 1);
    arBtn.hidden = inAr;
    if (inAr) {
      iosPrepareBtn.hidden = true;
      iosArLink.hidden = true;
    }
    resetArBtn.hidden = !placed;
    scaleCluster.hidden = !placed;
    exitArBtn.hidden = !inAr;

    if (inAr && !placed) {
      // Searching for surface: hold story at t=0 so the reveal starts only AFTER placement.
      awaitingArPlacement = true;
      resetToCinematicStart(false);
    } else if (placed) {
      awaitingArPlacement = false;
      resetToCinematicStart(true);
    } else {
      const exitedBeforePlacement = awaitingArPlacement;
      awaitingArPlacement = false;
      applyScale(1.0);
      frameCameraForVariant(currentVariant);
      if (exitedBeforePlacement) {
        resetToCinematicStart(true);
      }
    }
    setStatus(placed ? 'Placed. Pinch or use − / + to adjust size.' : msg);
  };

  arBtn.addEventListener('click', () => void ar.enter());
  resetArBtn.addEventListener('click', () => ar.reset());
  exitArBtn.addEventListener('click', () => ar.exit());

  playBtn.addEventListener('click', () => {
    if (sequencer) {
      playing = sequencer.toggle();
    } else {
      playing = !playing;
    }
    playBtn.textContent = playing ? 'Pause' : 'Play';
  });

  replayBtn.addEventListener('click', () => {
    resetToCinematicStart(true);
  });

  function clearActiveEdition(): void {
    sequencer?.dispose();
    sequencer = null;
    cinematicMixer?.stopAllAction();
    cinematicMixer = null;
    cinematicAction = null;
    cinematicDuration = 0;
    ambientMixer?.stopAllAction();
    ambientMixer = null;
    ambientAction = null;
    ambientLoading = false;

    if (cinematicRoot) {
      scaleGroup.remove(cinematicRoot);
      disposeObjectTree(cinematicRoot, textHandle.texture);
      cinematicRoot = null;
    }
    if (ambientRoot) {
      scaleGroup.remove(ambientRoot);
      disposeObjectTree(ambientRoot, textHandle.texture);
      ambientRoot = null;
    }
    if (blobUsdzUrl) {
      URL.revokeObjectURL(blobUsdzUrl);
      blobUsdzUrl = null;
    }
    iosArLink.hidden = true;
    if (showAr && (ql.supportsRelAr || ql.isIos) && arBtn.hidden) {
      iosPrepareBtn.hidden = false;
    }
  }

  async function preloadAmbientForEdition(seq: number, variantId: SceneVariantId): Promise<void> {
    const cfg = options.template.variants[variantId];
    if (!cfg.ambientGlbUrl || ambientLoading || ambientRoot) return;
    ambientLoading = true;
    try {
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync(cfg.ambientGlbUrl);
      if (disposed || seq !== loadSeq) {
        disposeObjectTree(gltf.scene, textHandle.texture);
        return;
      }
      const root = new THREE.Group();
      root.add(gltf.scene);
      bindLetterTextSurface(root, textHandle.texture, true);

      const clips = gltf.animations ?? [];
      const clip = (cfg.ambientClipName && clips.find((c) => c.name === cfg.ambientClipName)) || clips[0];
      const mixer = new THREE.AnimationMixer(root);
      let action: THREE.AnimationAction | null = null;
      if (clip) {
        action = mixer.clipAction(clip);
        action.setLoop(THREE.LoopRepeat, Infinity);
        action.reset().play();
        mixer.update(0);
      }

      root.visible = false;
      scaleGroup.add(root);
      ambientRoot = root;
      ambientMixer = mixer;
      ambientAction = action;

      // If cinematic already finished or editor requested ambient directly, swap cleanly now.
      const cinematicDone =
        cinematicAction && cinematicDuration > 0 && cinematicAction.time >= cinematicDuration - 0.02;
      if ((initialPhase === 'ambient' && phase === 'ambient') || cinematicDone) {
        switchToAmbientSeamless();
      }
    } catch {
      // If ambient fails to load, cinematic stays cleanly clamped on its final readable frame.
    } finally {
      ambientLoading = false;
    }
  }

  async function loadTimelineCues(timelineUrl?: string): Promise<void> {
    if (!timelineUrl) {
      timelineCues = [];
      return;
    }
    try {
      const res = await fetch(timelineUrl);
      if (!res.ok) return;
      const data = (await res.json()) as { cues?: WishroomTimelineCue[] };
      timelineCues = Array.isArray(data.cues) ? data.cues : [];
    } catch {
      timelineCues = [];
    }
  }

  async function loadVariant(variantId: SceneVariantId): Promise<void> {
    const seq = ++loadSeq;
    const started = performance.now();
    currentVariant = variantId;
    const cfg = options.template.variants[variantId];
    baseRootScale = cfg.rootScale;
    errorOverlay.hidden = true;
    progressBar.hidden = false;
    progressFill.style.width = '14%';

    clearActiveEdition();
    firedCueIds.clear();
    void loadTimelineCues(cfg.timelineUrl);

    try {
      if (cfg.assemblyMode === 'self-contained' && cfg.glbUrl) {
        const loader = new GLTFLoader();
        const gltf = await loader.loadAsync(cfg.glbUrl, (e) => {
          if (e.total > 0) progressFill.style.width = `${Math.min(92, Math.round((e.loaded / e.total) * 90))}%`;
        });
        if (disposed || seq !== loadSeq) {
          disposeObjectTree(gltf.scene, textHandle.texture);
          return;
        }
        const root = new THREE.Group();
        root.add(gltf.scene);
        textSurfaceFound = bindLetterTextSurface(root, textHandle.texture, true);

        const clips = gltf.animations ?? [];
        const clip = (cfg.cinematicClipName && clips.find((c) => c.name === cfg.cinematicClipName)) || clips[0];
        const mixer = new THREE.AnimationMixer(root);
        let action: THREE.AnimationAction | null = null;
        if (clip) {
          action = mixer.clipAction(clip);
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
          action.reset().play();
          // For personalization editor ('ambient' initial phase), jump immediately to readable end pose
          // while the seamless ambient GLB finishes loading.
          if (initialPhase === 'ambient') {
            mixer.setTime(clip.duration);
          } else {
            mixer.update(0);
          }
          cinematicDuration = clip.duration;
        }

        scaleGroup.add(root);
        cinematicRoot = root;
        cinematicMixer = mixer;
        cinematicAction = action;
        phase = initialPhase;
        applyScale(userArScale);
        frameCameraForVariant(variantId);

        // Preload ONLY the current edition's ambient GLB once cinematic is ready.
        if (cfg.ambientGlbUrl) {
          void preloadAmbientForEdition(seq, variantId);
        }
      } else if (cfg.assemblyMode === 'modular' && cfg.assets?.length) {
        const loader = new GLTFLoader();
        const root = new THREE.Group();
        const clips: THREE.AnimationClip[] = [];
        for (let i = 0; i < cfg.assets.length; i++) {
          const item = cfg.assets[i];
          const gltf = await loader.loadAsync(item.glbUrl);
          if (disposed || seq !== loadSeq) {
            disposeObjectTree(gltf.scene, textHandle.texture);
            disposeObjectTree(root, textHandle.texture);
            return;
          }
          const wrapper = new THREE.Group();
          wrapper.name = item.id;
          wrapper.position.set(...item.position);
          wrapper.rotation.set(
            THREE.MathUtils.degToRad(item.rotationDeg[0]),
            THREE.MathUtils.degToRad(item.rotationDeg[1]),
            THREE.MathUtils.degToRad(item.rotationDeg[2]),
          );
          wrapper.scale.set(...item.scale);
          applyAlphaMode(gltf.scene, item.alphaMode, item.alphaTest);
          wrapper.add(gltf.scene);
          root.add(wrapper);
          if (gltf.animations?.length) clips.push(...gltf.animations);
          progressFill.style.width = `${Math.round(((i + 1) / cfg.assets.length) * 90)}%`;
        }
        textSurfaceFound = bindLetterTextSurface(root, textHandle.texture, true);
        scaleGroup.add(root);
        cinematicRoot = root;
        placeholderQuickLookClips = clips;
        applyScale(userArScale);
        frameCameraForVariant(variantId);
        sequencer = new AnimationSequencer(root, clips, cfg.sequenceRules);
        if (!playing) sequencer.pause();
      } else {
        const built = buildSequencedLoveLetter(textHandle.texture, variantId);
        if (disposed || seq !== loadSeq) {
          disposeObjectTree(built.root, textHandle.texture);
          return;
        }
        textSurfaceFound = true;
        scaleGroup.add(built.root);
        cinematicRoot = built.root;
        placeholderQuickLookClips = [built.quickLookClip];
        applyScale(userArScale);
        frameCameraForVariant(variantId);
        sequencer = new AnimationSequencer(built.root, built.clips, cfg.sequenceRules);
        if (!playing) sequencer.pause();
      }

      lastLoadMs = Math.round(performance.now() - started);
      playBtn.textContent = playing ? 'Pause' : 'Play';
      progressFill.style.width = '100%';
      window.setTimeout(() => {
        if (!disposed) progressBar.hidden = true;
      }, 240);
    } catch {
      if (disposed || seq !== loadSeq) return;
      progressBar.hidden = true;
      errorMsg.textContent = 'This greeting scene could not be loaded right now. Please check your connection and try again.';
      errorOverlay.hidden = false;
    }
  }

  retryBtn.addEventListener('click', () => void loadVariant(currentVariant));

  let framedOnce = false;
  const resize = () => {
    const w = Math.max(1, stageWrap.clientWidth);
    const h = Math.max(1, stageWrap.clientHeight);
    camera.aspect = w / h;
    if (!framedOnce && !ar.active) {
      frameCameraForVariant(currentVariant);
      framedOnce = true;
    }
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };
  const ro = new ResizeObserver(resize);
  ro.observe(stageWrap);
  resize();

  const clock = new THREE.Clock();
  const handoffScratchQuat = new THREE.Quaternion();
  renderer.setAnimationLoop((_t, frame) => {
    if (disposed) return;
    const dt = Math.min(clock.getDelta(), 0.1);

    if (sequencer) {
      sequencer.update(dt);
    } else if (playing && !awaitingArPlacement) {
      if (phase === 'cinematic' && cinematicMixer && cinematicAction) {
        cinematicMixer.update(dt);
        const elapsed = cinematicAction.time;
        for (const cue of timelineCues) {
          if (cue.id !== 'ambient_loop_transition' && elapsed >= cue.time_sec) {
            dispatchCue(cue);
          }
        }
        if (cinematicDuration > 0 && elapsed >= cinematicDuration - 0.015 && ambientRoot) {
          switchToAmbientSeamless();
        }
      } else if (phase === 'ambient' && ambientMixer) {
        ambientMixer.update(dt);
        if (handoffNodes.length > 0) {
          handoffElapsed += dt;
          const u = Math.min(1, handoffElapsed / HANDOFF_BLEND_SEC);
          const ease = u * u * (3 - 2 * u);
          for (const h of handoffNodes) {
            h.node.position.lerpVectors(h.fromPos, h.node.position, ease);
            handoffScratchQuat.copy(h.node.quaternion);
            h.node.quaternion.slerpQuaternions(h.fromQuat, handoffScratchQuat, ease);
          }
          if (u >= 1) handoffNodes = [];
        }
      }
    }

    ar.update(frame);
    if (!ar.active) controls.update();
    renderer.render(scene, camera);
  });

  void loadVariant(currentVariant);

  return {
    updateText(next: CardText) {
      cardText = sanitizeCardText(next);
      textHandle.update(cardText);
      // Invalidate any previously exported Quick Look USDZ so next tap embeds updated note.
      if (blobUsdzUrl) {
        URL.revokeObjectURL(blobUsdzUrl);
        blobUsdzUrl = null;
        iosArLink.hidden = true;
        if (showAr && (ql.supportsRelAr || ql.isIos) && arBtn.hidden) {
          iosPrepareBtn.hidden = false;
        }
      }
    },
    async setVariant(next: SceneVariantId) {
      if (next === currentVariant) return;
      await loadVariant(next);
    },
    startExperience() {
      resetToCinematicStart(true);
    },
    async enterAr() {
      if (!arBtn.hidden) {
        await ar.enter();
        if (!ar.active) resetToCinematicStart(true);
      } else if (ql.supportsRelAr) {
        await prepareAndLaunchQuickLook();
        if (!playing) resetToCinematicStart(true);
      } else {
        if (ql.isIos && !ql.supportsRelAr) {
          setStatus('Open this link in Safari on iPhone to place this greeting in your room.');
        }
        resetToCinematicStart(true);
      }
    },
    replay() {
      resetToCinematicStart(true);
    },
    getMetrics(): WishroomMetrics {
      return {
        variant: currentVariant,
        phase,
        loadMs: lastLoadMs,
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        textSurfaceFound,
        firedCues: Array.from(firedCueIds),
      };
    },
    dispose() {
      disposed = true;
      renderer.setAnimationLoop(null);
      ro.disconnect();
      stageWrap.removeEventListener('touchstart', onTouchStart);
      stageWrap.removeEventListener('touchmove', onTouchMove);
      stageWrap.removeEventListener('touchend', onTouchEnd);
      ar.dispose();
      controls.dispose();
      clearActiveEdition();
      textHandle.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
