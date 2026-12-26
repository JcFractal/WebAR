import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ArPlacement, isArSupported } from '../xr/ar';
import { createXrRenderer, overlayRootFor, readXrTestFlags } from '../xr/options';
import { findTextSurfaceMeshes } from '../cards/glb';
import { createCardTextTexture, sanitizeCardText, type CardText, type CardTextHandle } from '../cards/textTexture';
import { detectQuickLookSupport, exportAnimatedUsdz, QUICK_LOOK_PIXEL, uploadUsdzToHttpsRelay } from '../cards/usdz';
import { buildSequencedLoveLetter } from './sequencedPlaceholder';
import { AnimationSequencer } from './sequencer';
import type { CardTemplate, SceneVariantId } from './templates/types';

export interface WishroomViewerOptions {
  template: CardTemplate;
  variant: SceneVariantId;
  initialText: CardText;
  /** 'editorial' = warm ivory inline preview; 'immersive' = full recipient experience with AR & scaling */
  mode: 'editorial' | 'immersive';
  /** Show AR controls (default true in immersive mode, false in compact inline showcase). */
  showArControls?: boolean;
  /** Optional callback whenever loading state changes. */
  onStatus?: (message: string) => void;
}

export interface WishroomViewerHandle {
  updateText: (next: CardText) => void;
  setVariant: (next: SceneVariantId) => Promise<void>;
  replay: () => void;
  dispose: () => void;
}

const MIN_AR_SCALE = 0.4;
const MAX_AR_SCALE = 2.5;
const SCALE_STEP = 0.15;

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

/**
 * Consumer-grade Wishroom 3D + AR viewer:
 * - Coordinated one-shot reveal (holds letter steady) + independent looping animations
 * - Android WebXR placement + pinch-to-scale & accessible size controls
 * - iPhone Quick Look export with automatic HTTPS fallback (zero technical jargon shown to user)
 * - Loading progress bar & clean retry recovery
 */
export function mountWishroomScene(container: HTMLElement, options: WishroomViewerOptions): WishroomViewerHandle {
  const showAr = options.showArControls ?? options.mode === 'immersive';
  const flags = readXrTestFlags(new URLSearchParams(window.location.search));

  const stageWrap = el('div', `wr-stage-wrap wr-stage-${options.mode}`);
  container.replaceChildren(stageWrap);

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = createXrRenderer({ antialias: true, powerPreference: 'high-performance', alpha: true }, flags);
  } catch {
    // Graceful stationery fallback when WebGL is unavailable so recipients still read the note and editor works.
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
      async setVariant() {
        /* no-op without WebGL */
      },
      replay() {
        /* no-op without WebGL */
      },
      dispose() {
        /* no-op without WebGL */
      },
    };
  }
  const bgHex = options.mode === 'immersive' ? 0x1a0b12 : 0xf5ede3;
  renderer.setClearColor(bgHex, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.domElement.className = 'wr-canvas';
  stageWrap.append(renderer.domElement);

  // Loading progress & error banner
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
  const camera = new THREE.PerspectiveCamera(42, 1, 0.01, 40);
  camera.position.set(0.24, 0.27, 0.56);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;

  const hemi = new THREE.HemisphereLight(0xfff8ee, 0x3b222c, 0.92);
  const keyLight = new THREE.DirectionalLight(0xfff4e2, 1.3);
  keyLight.position.set(1.2, 2.0, 1.4);
  const rimLight = new THREE.DirectionalLight(0xf3ccd2, 0.5);
  rimLight.position.set(-1.1, 1.0, -1.1);
  scene.add(hemi, keyLight, rimLight);

  // Subtle stationery plinth ring for non-AR preview
  const plinth = new THREE.Mesh(
    new THREE.RingGeometry(0.19, 0.194, 64).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xc5a059, transparent: true, opacity: options.mode === 'immersive' ? 0.35 : 0.45 }),
  );
  plinth.position.y = 0.001;
  scene.add(plinth);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.target.set(0, 0.15, 0);
  controls.minDistance = 0.24;
  controls.maxDistance = 1.6;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.update();

  // Anchor -> scaleGroup -> activeRoot (so AR scaling uniformly scales around the grounded surface point)
  const anchor = new THREE.Group();
  const scaleGroup = new THREE.Group();
  anchor.add(scaleGroup);
  scene.add(anchor);

  let cardText: CardText = sanitizeCardText(options.initialText);
  const textHandle: CardTextHandle = createCardTextTexture(cardText, true);

  let currentVariant: SceneVariantId = options.variant;
  let activeRoot: THREE.Object3D | null = null;
  let activeQuickLookClips: THREE.AnimationClip[] = [];
  let sequencer: AnimationSequencer | null = null;
  let userArScale = 1.0;
  let baseRootScale = options.template.variants[currentVariant].rootScale;
  let disposed = false;

  // Controls overlay
  const hud = el('div', 'wr-stage-hud');
  const statusPill = el('p', 'wr-stage-status');
  statusPill.hidden = true;
  const bar = el('div', 'wr-stage-bar');

  const playBtn = el('button', 'wr-pill', 'Pause');
  playBtn.type = 'button';
  const replayBtn = el('button', 'wr-pill', 'Replay');
  replayBtn.type = 'button';
  bar.append(playBtn, replayBtn);

  // Android AR & Scaling controls
  const arBtn = el('button', 'wr-pill wr-pill-accent', 'View in your space');
  arBtn.type = 'button';
  arBtn.hidden = true;
  const resetArBtn = el('button', 'wr-pill', 'Move card');
  resetArBtn.type = 'button';
  resetArBtn.hidden = true;
  const exitArBtn = el('button', 'wr-pill', 'Done');
  exitArBtn.type = 'button';
  exitArBtn.hidden = true;

  // Accessible AR scale controls (shown when placed in Android AR)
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

  // iPhone Quick Look button (consumer-friendly label, zero technical terms)
  const ql = detectQuickLookSupport();
  const iosArLink = el('a', 'wr-pill wr-pill-accent') as HTMLAnchorElement;
  iosArLink.rel = 'ar';
  iosArLink.hidden = true;
  const iosThumb = document.createElement('img');
  iosThumb.src = QUICK_LOOK_PIXEL;
  iosThumb.alt = '';
  iosThumb.className = 'wr-ql-px';
  const iosArLabel = el('span', undefined, 'View in AR');
  iosArLink.append(iosThumb, iosArLabel);

  const iosFallbackBtn = el('button', 'wr-pill', 'Having trouble? Try alternate AR');
  iosFallbackBtn.type = 'button';
  iosFallbackBtn.hidden = true;

  if (showAr) {
    bar.append(arBtn, iosArLink, iosFallbackBtn, resetArBtn, scaleCluster, exitArBtn);
  }

  hud.append(statusPill, bar);
  // Prevent taps on HUD controls (Pause, Replay, scale buttons) from triggering WebXR placement select.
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

  // Two-finger pinch-to-scale gesture while placed in Android AR
  let pinchStartDist = 0;
  let pinchStartScale = 1;
  const touchDist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

  const overlayRoot = overlayRootFor(stageWrap, flags);
  const ar = new ArPlacement(renderer, scene, anchor, overlayRoot, 0, {
    noun: 'card',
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

  let blobUsdzUrl: string | null = null;
  let lastUsdzBlob: Blob | null = null;
  let usdzExportSeq = 0;

  async function refreshQuickLook(): Promise<void> {
    if (!showAr || !activeRoot || disposed) return;
    if (!ql.supportsRelAr && !ql.isIos) return;
    const seq = ++usdzExportSeq;
    iosArLabel.textContent = 'Preparing AR…';
    iosArLink.hidden = false;
    try {
      const result = await exportAnimatedUsdz(scaleGroup, activeQuickLookClips, 24);
      if (disposed || seq !== usdzExportSeq) {
        URL.revokeObjectURL(result.blobUrl);
        return;
      }
      if (blobUsdzUrl) URL.revokeObjectURL(blobUsdzUrl);
      lastUsdzBlob = result.blob;
      blobUsdzUrl = result.blobUrl;
      iosArLink.href = blobUsdzUrl;
      iosArLink.download = `${options.template.id}.usdz`;
      iosArLabel.textContent = 'View in AR';
      iosFallbackBtn.hidden = false;
    } catch {
      if (disposed || seq !== usdzExportSeq) return;
      iosArLink.hidden = true;
      setStatus('AR preview could not be prepared on this device. Interactive 3D preview is ready.');
    }
  }

  iosFallbackBtn.addEventListener('click', async () => {
    if (!lastUsdzBlob) return;
    iosFallbackBtn.disabled = true;
    iosFallbackBtn.textContent = 'Preparing link…';
    try {
      const uploaded = await uploadUsdzToHttpsRelay(lastUsdzBlob, `${options.template.id}.usdz`);
      iosArLink.href = uploaded.url;
      iosArLink.click();
      iosFallbackBtn.textContent = 'Alternate AR ready';
    } catch {
      setStatus('Alternate AR could not be prepared right now. Please try opening in Safari.');
      iosFallbackBtn.textContent = 'Having trouble? Try alternate AR';
    } finally {
      iosFallbackBtn.disabled = false;
    }
  });

  if (showAr) {
    void isArSupported().then((supported) => {
      if (disposed) return;
      arBtn.hidden = !supported;
      if (!supported && ql.isIos && !ql.supportsRelAr) {
        setStatus('Open this link in Safari on iPhone to view this card in your space.');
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
    iosArLink.hidden = inAr || (!ql.supportsRelAr && !ql.isIos);
    iosFallbackBtn.hidden = inAr || !lastUsdzBlob;
    resetArBtn.hidden = !placed;
    scaleCluster.hidden = !placed;
    exitArBtn.hidden = !inAr;
    if (placed) {
      sequencer?.replay();
      playBtn.textContent = 'Pause';
    }
    if (!inAr) {
      applyScale(1.0);
    }
    setStatus(placed ? 'Placed. Pinch or use − / + to adjust size.' : msg);
  };

  arBtn.addEventListener('click', () => void ar.enter());
  resetArBtn.addEventListener('click', () => ar.reset());
  exitArBtn.addEventListener('click', () => ar.exit());

  playBtn.addEventListener('click', () => {
    if (!sequencer) return;
    const isNowPlaying = sequencer.toggle();
    playBtn.textContent = isNowPlaying ? 'Pause' : 'Play';
  });

  replayBtn.addEventListener('click', () => {
    sequencer?.replay();
    playBtn.textContent = 'Pause';
  });

  async function loadVariant(variantId: SceneVariantId): Promise<void> {
    currentVariant = variantId;
    const cfg = options.template.variants[variantId];
    baseRootScale = cfg.rootScale;
    errorOverlay.hidden = true;
    progressBar.hidden = false;
    progressFill.style.width = '18%';

    try {
      if (sequencer) {
        sequencer.dispose();
        sequencer = null;
      }
      if (activeRoot) {
        scaleGroup.remove(activeRoot);
        disposeObjectTree(activeRoot, textHandle.texture);
        activeRoot = null;
      }

      let nextRoot: THREE.Group;
      let clips: THREE.AnimationClip[];
      let qlClips: THREE.AnimationClip[];
      let isExternalGlb = false;

      if (cfg.assemblyMode === 'self-contained' && cfg.glbUrl) {
        const loader = new GLTFLoader();
        const gltf = await loader.loadAsync(cfg.glbUrl, (e) => {
          if (e.total > 0) progressFill.style.width = `${Math.min(92, Math.round((e.loaded / e.total) * 90))}%`;
        });
        nextRoot = new THREE.Group();
        nextRoot.add(gltf.scene);
        clips = gltf.animations ?? [];
        qlClips = clips;
        isExternalGlb = true;
      } else if (cfg.assemblyMode === 'modular' && cfg.assets?.length) {
        const loader = new GLTFLoader();
        nextRoot = new THREE.Group();
        clips = [];
        for (let i = 0; i < cfg.assets.length; i++) {
          const item = cfg.assets[i];
          const gltf = await loader.loadAsync(item.glbUrl);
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
          nextRoot.add(wrapper);
          if (gltf.animations?.length) clips.push(...gltf.animations);
          progressFill.style.width = `${Math.round(((i + 1) / cfg.assets.length) * 90)}%`;
        }
        qlClips = clips;
        isExternalGlb = true;
      } else {
        const built = buildSequencedLoveLetter(textHandle.texture, variantId);
        nextRoot = built.root;
        clips = built.clips;
        qlClips = [built.quickLookClip];
      }

      if (disposed) {
        disposeObjectTree(nextRoot, textHandle.texture);
        return;
      }

      const matched = findTextSurfaceMeshes(nextRoot);
      textHandle.texture.flipY = !(isExternalGlb && matched.length > 0);
      textHandle.texture.needsUpdate = true;
      if (isExternalGlb && matched.length > 0) {
        const mat = new THREE.MeshStandardMaterial({ map: textHandle.texture, roughness: 0.84, metalness: 0.02 });
        for (const m of matched) m.material = mat;
      }

      activeRoot = nextRoot;
      activeQuickLookClips = qlClips;
      scaleGroup.add(nextRoot);
      applyScale(userArScale);

      sequencer = new AnimationSequencer(nextRoot, clips, cfg.sequenceRules);
      playBtn.textContent = 'Pause';
      progressFill.style.width = '100%';
      window.setTimeout(() => {
        if (!disposed) progressBar.hidden = true;
      }, 240);

      void refreshQuickLook();
    } catch {
      progressBar.hidden = true;
      errorMsg.textContent = 'This card scene could not be loaded right now. Please check your connection and try again.';
      errorOverlay.hidden = false;
    }
  }

  retryBtn.addEventListener('click', () => void loadVariant(currentVariant));

  // Responsive resize observer (backs camera off gently on portrait phones so full card frames cleanly)
  let framedOnce = false;
  const resize = () => {
    const w = Math.max(1, stageWrap.clientWidth);
    const h = Math.max(1, stageWrap.clientHeight);
    const aspect = w / h;
    camera.aspect = aspect;
    if (!framedOnce && !ar.active) {
      const pull = aspect < 0.85 ? Math.min(1.65, 0.85 / Math.max(aspect, 0.45)) : 1;
      camera.position.set(0.24 * pull, 0.27 * pull, 0.58 * pull);
      controls.update();
      framedOnce = true;
    }
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  };
  const ro = new ResizeObserver(resize);
  ro.observe(stageWrap);
  resize();

  const clock = new THREE.Clock();
  renderer.setAnimationLoop((_t, frame) => {
    if (disposed) return;
    const dt = clock.getDelta();
    sequencer?.update(dt);
    ar.update(frame);
    if (!ar.active) controls.update();
    renderer.render(scene, camera);
  });

  void loadVariant(currentVariant);

  let textDebounce: number | undefined;

  return {
    updateText(next: CardText) {
      cardText = sanitizeCardText(next);
      textHandle.update(cardText);
      if (textDebounce) window.clearTimeout(textDebounce);
      textDebounce = window.setTimeout(() => void refreshQuickLook(), 450);
    },
    async setVariant(next: SceneVariantId) {
      if (next === currentVariant) return;
      await loadVariant(next);
    },
    replay() {
      sequencer?.replay();
      playBtn.textContent = 'Pause';
    },
    dispose() {
      disposed = true;
      if (textDebounce) window.clearTimeout(textDebounce);
      renderer.setAnimationLoop(null);
      ro.disconnect();
      stageWrap.removeEventListener('touchstart', onTouchStart);
      stageWrap.removeEventListener('touchmove', onTouchMove);
      stageWrap.removeEventListener('touchend', onTouchEnd);
      ar.dispose();
      controls.dispose();
      sequencer?.dispose();
      if (activeRoot) disposeObjectTree(activeRoot, textHandle.texture);
      textHandle.dispose();
      envTex.dispose();
      pmrem.dispose();
      if (blobUsdzUrl) URL.revokeObjectURL(blobUsdzUrl);
      renderer.dispose();
    },
  };
}
