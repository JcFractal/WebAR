import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ArPlacement, isArSupported } from '../xr/ar';
import { applyStageFlag, createXrRenderer, overlayRootFor, readXrTestFlags } from '../xr/options';
import { exportSceneToGlb, findTextSurfaceMeshes, inspectScene, loadGlbFile, type SceneReport } from './glb';
import { buildPlaceholderLoveLetter, PLACEHOLDER_FPS, TEXT_SURFACE_NAMES } from './placeholder';
import { CARD_TEXT_LIMITS, createCardTextTexture, DEFAULT_CARD_TEXT, sanitizeCardText, type CardText, type CardTextHandle } from './textTexture';
import { detectQuickLookSupport, exportAnimatedUsdz, QUICK_LOOK_PIXEL, uploadUsdzToHttpsRelay } from './usdz';

const FOV = 45;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KiB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MiB`;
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
        if (std.emissiveMap) std.emissiveMap.dispose();
        m.dispose();
      }
    }
  });
}

/**
 * Standalone `?card-spike` technical prototype (independent of Supabase):
 * - Desktop orbit preview + Android WebXR placement + iPhone Quick Look (Blob + HTTPS fallback)
 * - Hierarchical rigid animations (envelope, rose, origami butterfly wings + flight path, particles)
 * - Live personalized CanvasTexture text
 * - Local .glb/.gltf file picker + diagnostics
 */
export function showCardSpike(app: HTMLElement): () => void {
  document.title = 'Card Spike · JC Fractal WebAR';

  const params = new URLSearchParams(window.location.search);
  const flags = readXrTestFlags(params);

  const rootEl = el('div', 'player card-spike');
  const overlay = el('header', 'overlay');
  const h1 = el('h1', 'player-title', 'Card Spike — Love Letter Prototype');
  const back = el('a', 'back-link', '← Gallery');
  back.href = `${window.location.origin}${window.location.pathname}`;
  overlay.append(h1, back);
  rootEl.append(overlay);
  app.replaceChildren(rootEl);

  const renderer = createXrRenderer({ antialias: true, powerPreference: 'high-performance', alpha: true }, flags);
  renderer.setClearColor(0x0b0a12, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.domElement.className = 'stage';
  rootEl.prepend(renderer.domElement);

  const overlayRoot = overlayRootFor(rootEl, flags);
  const removeStageFlag = applyStageFlag(flags);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 50);
  camera.position.set(0.28, 0.28, 0.56);

  // Studio environment for metallic gold + warm paper PBR shading (no external HDRI fetch)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;

  const hemi = new THREE.HemisphereLight(0xfff6ea, 0x2c2030, 0.85);
  const keyLight = new THREE.DirectionalLight(0xfff3df, 1.35);
  keyLight.position.set(1.2, 2.0, 1.4);
  const rimLight = new THREE.DirectionalLight(0xffcad4, 0.55);
  rimLight.position.set(-1.1, 1.0, -1.2);
  scene.add(hemi, keyLight, rimLight);

  const floor = new THREE.GridHelper(1.2, 12, 0xc59b43, 0x2a2638);
  scene.add(floor);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.target.set(0, 0.14, 0);
  controls.minDistance = 0.18;
  controls.maxDistance = 3.0;
  controls.update();

  // Placement anchor: identity in preview, placed world transform in Android WebXR
  const anchor = new THREE.Group();
  anchor.name = 'CardAnchor';
  scene.add(anchor);

  const ar = new ArPlacement(renderer, scene, anchor, overlayRoot, 0, {
    noun: 'card',
    fallback: '3D browser preview',
  });

  // State
  let cardText: CardText = { ...DEFAULT_CARD_TEXT };
  let textHandle: CardTextHandle = createCardTextTexture(cardText, true);
  let activeContent: THREE.Group | null = null;
  let activeClips: THREE.AnimationClip[] = [];
  let activeAssetName = 'placeholder-love-letter';
  let activeIsCustomGlb = false;
  let showFallbackCard = true;
  let fallbackCardMesh: THREE.Mesh | null = null;
  let mixer: THREE.AnimationMixer | null = null;
  let actions: THREE.AnimationAction[] = [];
  let playing = true;
  let looping = true;
  let currentReport: SceneReport | null = null;
  let arSupported = false;
  const quickLook = detectQuickLookSupport();

  let currentBlobUrl: string | null = null;
  let currentUsdzBlob: Blob | null = null;
  let lastUsdzMeta = { bytes: 0, ms: 0, status: 'not exported yet' };
  let lastHttpsMeta = { url: '', bytes: 0, ms: 0, status: 'not uploaded yet' };

  const stats = { frames: 0, xrFrames: 0, renderErrors: 0, lastError: '' };

  // Build HUD
  const hud = el('div', 'spike-hud');
  const statusBar = el('p', 'spike-status', 'Loading prototype…');
  hud.append(statusBar);

  // Transport + AR row
  const bar = el('div', 'spike-bar');
  const playBtn = el('button', 'button', 'Pause');
  const replayBtn = el('button', 'button', 'Replay');
  const enterArBtn = el('button', 'button button-primary', 'Enter AR (Android)');
  const resetArBtn = el('button', 'button', 'Reset placement');
  const exitArBtn = el('button', 'button', 'Exit AR');
  resetArBtn.hidden = true;
  exitArBtn.hidden = true;

  // Genuine `<a rel="ar">` anchors for iPhone Quick Look (Blob primary + HTTPS fallback)
  const makeArAnchor = (label: string, extraClass: string): { anchor: HTMLAnchorElement; span: HTMLSpanElement } => {
    const a = el('a', `button ${extraClass}`);
    a.setAttribute('rel', 'ar');
    a.href = '#';
    const img = document.createElement('img');
    img.src = QUICK_LOOK_PIXEL;
    img.alt = '';
    img.className = 'ar-pixel';
    const span = el('span', undefined, label);
    a.append(img, span);
    return { anchor: a, span };
  };

  const qlBlob = makeArAnchor('iPhone AR (Blob)', 'button-gold');
  const qlHttps = makeArAnchor('iPhone AR (HTTPS)', '');
  qlHttps.anchor.hidden = true;

  const prepHttpsBtn = el('button', 'button', 'Prepare HTTPS USDZ');
  const dlUsdzLink = el('a', 'button', 'Download .usdz');
  dlUsdzLink.download = 'love-letter-spike.usdz';
  dlUsdzLink.hidden = true;

  const timeBadge = el('span', 'spike-time', '0.0 / 12.0 s');
  bar.append(playBtn, replayBtn, enterArBtn, resetArBtn, exitArBtn, qlBlob.anchor, prepHttpsBtn, qlHttps.anchor, dlUsdzLink, timeBadge);
  hud.append(bar);

  // Collapsible Controls Drawer (Personalization + Local GLB + Diagnostics)
  const drawerWrap = el('details', 'spike-drawer');
  drawerWrap.open = window.innerWidth >= 860;
  const drawerSummary = el('summary', 'spike-drawer-summary', 'Personalize text · Substitute .glb · Diagnostics');
  drawerWrap.append(drawerSummary);

  const drawerBody = el('div', 'spike-drawer-body');

  // Section 1: Personalized CanvasTexture text
  const textSec = el('section', 'spike-section');
  textSec.append(el('h2', 'spike-heading', 'Personalized Text (CanvasTexture)'));

  const recipientInput = document.createElement('input');
  recipientInput.type = 'text';
  recipientInput.maxLength = CARD_TEXT_LIMITS.recipient;
  recipientInput.value = cardText.recipient;
  recipientInput.placeholder = 'Recipient name';

  const messageInput = document.createElement('textarea');
  messageInput.rows = 3;
  messageInput.maxLength = CARD_TEXT_LIMITS.message;
  messageInput.value = cardText.message;
  messageInput.placeholder = 'Greeting message';

  const senderInput = document.createElement('input');
  senderInput.type = 'text';
  senderInput.maxLength = CARD_TEXT_LIMITS.sender;
  senderInput.value = cardText.sender;
  senderInput.placeholder = 'Sender name';

  const field = (labelText: string, input: HTMLElement): HTMLLabelElement => {
    const l = el('label', 'spike-field');
    l.append(el('span', undefined, labelText), input);
    return l;
  };
  textSec.append(
    field('To', recipientInput),
    field('Message', messageInput),
    field('From', senderInput),
  );
  drawerBody.append(textSec);

  // Section 2: Local GLB Substitution
  const assetSec = el('section', 'spike-section');
  assetSec.append(el('h2', 'spike-heading', 'Test Your Own Blender .glb'));

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.glb,model/gltf-binary';
  fileInput.className = 'spike-file';

  const glbActions = el('div', 'spike-row');
  const resetPlaceholderBtn = el('button', 'button', 'Reset to placeholder');
  const dlGlbBtn = el('button', 'button', 'Download placeholder .glb');
  glbActions.append(resetPlaceholderBtn, dlGlbBtn);

  const fallbackToggleLabel = el('label', 'spike-check');
  const fallbackCheck = document.createElement('input');
  fallbackCheck.type = 'checkbox';
  fallbackCheck.checked = showFallbackCard;
  fallbackToggleLabel.append(fallbackCheck, el('span', undefined, 'Show floating text card if .glb has no LetterTextSurface'));

  const assetNote = el('p', 'spike-note', `Stays local on this device. Name a mesh "${TEXT_SURFACE_NAMES[0]}" in Blender to receive the text texture directly.`);
  assetSec.append(fileInput, glbActions, fallbackToggleLabel, assetNote);
  drawerBody.append(assetSec);

  // Section 3: Diagnostics
  const diagSec = el('section', 'spike-section');
  const diagHeader = el('div', 'spike-row');
  diagHeader.append(el('h2', 'spike-heading', 'Diagnostics'));
  const copyDiagBtn = el('button', 'button', 'Copy diagnostics');
  diagHeader.append(copyDiagBtn);
  const diagPre = el('pre', 'spike-diag', '');
  diagSec.append(diagHeader, diagPre);
  drawerBody.append(diagSec);

  drawerWrap.append(drawerBody);
  hud.append(drawerWrap);
  overlayRoot.append(hud);

  const setStatus = (msg: string) => {
    statusBar.textContent = msg;
  };

  const frameCameraOn = (obj: THREE.Object3D) => {
    if (renderer.xr.isPresenting) return;
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) return;
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const maxDim = Math.max(size.x, size.y, size.z, 0.15);
    const dist = (maxDim * 1.45) / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    controls.target.copy(center);
    camera.position.set(center.x + dist * 0.35, center.y + dist * 0.32, center.z + dist * 0.95);
    controls.update();
  };

  const revokeBlob = () => {
    if (currentBlobUrl) {
      URL.revokeObjectURL(currentBlobUrl);
      currentBlobUrl = null;
    }
  };

  let usdzJobSeq = 0;
  const rebuildUsdzBlob = async () => {
    if (!activeContent) return;
    const seq = ++usdzJobSeq;
    qlBlob.span.textContent = 'Preparing USDZ…';
    qlBlob.anchor.setAttribute('aria-disabled', 'true');
    qlHttps.anchor.hidden = true;
    lastHttpsMeta = { url: '', bytes: 0, ms: 0, status: 'stale (re-prepare if needed)' };

    // Export from rest pose (t = 0) so static channels are clean while timeSamples carry full animation
    const prevTime = actions[0]?.time ?? 0;
    if (mixer) {
      mixer.setTime(0);
      activeContent.updateMatrixWorld(true);
    }

    try {
      const res = await exportAnimatedUsdz(activeContent, activeClips, PLACEHOLDER_FPS);
      if (seq !== usdzJobSeq) {
        URL.revokeObjectURL(res.blobUrl);
        return;
      }
      revokeBlob();
      currentBlobUrl = res.blobUrl;
      currentUsdzBlob = res.blob;
      lastUsdzMeta = { bytes: res.bytes, ms: res.ms, status: 'ready (Blob URL)' };
      const safeBase = activeAssetName.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40) || 'card-spike';
      qlBlob.anchor.href = res.blobUrl;
      qlBlob.anchor.download = `${safeBase}.usdz`;
      qlBlob.anchor.removeAttribute('aria-disabled');
      qlBlob.span.textContent = `iPhone AR (Blob · ${formatBytes(res.bytes)})`;

      dlUsdzLink.href = res.blobUrl;
      dlUsdzLink.download = `${safeBase}.usdz`;
      dlUsdzLink.hidden = false;

      if (quickLook.inAppBrowser) {
        setStatus(`Opened in ${quickLook.inAppBrowser}. Open this link in Safari for iPhone AR Quick Look.`);
      } else {
        setStatus(`Ready: ${activeAssetName} · USDZ ${formatBytes(res.bytes)} (${res.ms} ms).`);
      }
    } catch (err) {
      if (seq !== usdzJobSeq) return;
      const msg = err instanceof Error ? err.message : String(err);
      lastUsdzMeta = { bytes: 0, ms: 0, status: `error: ${msg}` };
      qlBlob.span.textContent = 'USDZ export failed';
      setStatus(`USDZ export error: ${msg}`);
    } finally {
      if (mixer) {
        mixer.setTime(prevTime);
        activeContent.updateMatrixWorld(true);
      }
      refreshDiagnostics();
    }
  };

  const attachFallbackTextCard = (parent: THREE.Group, report: SceneReport) => {
    if (fallbackCardMesh) {
      fallbackCardMesh.parent?.remove(fallbackCardMesh);
      fallbackCardMesh.geometry.dispose();
      (fallbackCardMesh.material as THREE.Material).dispose();
      fallbackCardMesh = null;
    }
    if (!activeIsCustomGlb || report.textSurfaceMesh || !showFallbackCard) return;

    const scale = Math.max(0.14, Math.min(0.32, Math.max(report.bounds.width, report.bounds.height, 0.2)));
    const mat = new THREE.MeshStandardMaterial({ map: textHandle.texture, roughness: 0.82, metalness: 0.02 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(scale, scale), mat);
    mesh.name = 'FallbackLetterTextCard';
    mesh.position.set(report.bounds.width * 0.65 + scale * 0.55, scale * 0.55, 0);
    parent.add(mesh);
    fallbackCardMesh = mesh;
  };

  const mountContent = (nextRoot: THREE.Group, clips: THREE.AnimationClip[], name: string, isCustomGlb: boolean) => {
    if (activeContent) {
      anchor.remove(activeContent);
      disposeObjectTree(activeContent, textHandle.texture);
    }
    if (mixer) {
      mixer.stopAllAction();
      mixer = null;
    }
    actions = [];
    fallbackCardMesh = null;

    activeContent = nextRoot;
    activeClips = clips;
    activeAssetName = name;
    activeIsCustomGlb = isCustomGlb;

    // Match flipY to glTF V-down UVs for imported GLBs vs V-up for procedural Three.js PlaneGeometry
    const matchedTextMeshes = findTextSurfaceMeshes(nextRoot);
    textHandle.texture.flipY = !(isCustomGlb && matchedTextMeshes.length > 0);
    textHandle.texture.needsUpdate = true;

    if (matchedTextMeshes.length > 0) {
      const mat = new THREE.MeshStandardMaterial({ map: textHandle.texture, roughness: 0.82, metalness: 0.02 });
      for (const mesh of matchedTextMeshes) mesh.material = mat;
    }

    anchor.add(nextRoot);
    currentReport = inspectScene(nextRoot, clips);
    attachFallbackTextCard(nextRoot, currentReport);

    if (clips.length > 0) {
      mixer = new THREE.AnimationMixer(nextRoot);
      for (const clip of clips) {
        const action = mixer.clipAction(clip);
        action.setLoop(looping ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
        action.clampWhenFinished = !looping;
        action.play();
        actions.push(action);
      }
      playing = true;
      playBtn.textContent = 'Pause';
    } else {
      playing = false;
      playBtn.textContent = 'Play';
    }

    frameCameraOn(nextRoot);
    refreshDiagnostics();
    void rebuildUsdzBlob();
  };

  const loadPlaceholder = () => {
    const built = buildPlaceholderLoveLetter(textHandle.texture);
    mountContent(built.root, built.clips, 'placeholder-love-letter', false);
  };

  const buildDiagnosticsText = (): string => {
    const r = currentReport;
    const lines = [
      `asset: ${activeAssetName} (${activeIsCustomGlb ? 'local GLB' : 'built-in placeholder'})`,
      `platform: iOS=${quickLook.isIos ? 'yes' : 'no'} rel="ar"=${quickLook.supportsRelAr ? 'yes' : 'no'} inApp=${quickLook.inAppBrowser ?? 'no'}`,
      `webxr: supported=${arSupported ? 'yes' : 'no'} state=${ar.state}`,
      r
        ? `scene: nodes=${r.nodeCount} meshes=${r.meshCount} tris=${r.triangleCount} bounds=${r.bounds.width}x${r.bounds.height}x${r.bounds.depth}m`
        : 'scene: -',
      r
        ? `anim: clips=${r.clipCount} (${r.clipNames.join(', ') || 'none'}) dur=${r.clipDuration.toFixed(2)}s tracks=${r.supportedTracks}/${r.trackCount} TRS`
        : 'anim: -',
      r
        ? `textMesh: ${r.textSurfaceMesh ?? (fallbackCardMesh ? 'FallbackLetterTextCard (auto)' : 'none')}`
        : 'textMesh: -',
      `usdz(blob): ${lastUsdzMeta.status}${lastUsdzMeta.bytes ? ` · ${formatBytes(lastUsdzMeta.bytes)} · ${lastUsdzMeta.ms}ms` : ''}`,
      `usdz(https): ${lastHttpsMeta.status}${lastHttpsMeta.url ? ` · ${lastHttpsMeta.ms}ms` : ''}`,
      `render: frames=${stats.frames} xrFrames=${stats.xrFrames} errs=${stats.renderErrors}${stats.lastError ? ` (${stats.lastError})` : ''}`,
    ];
    if (r && r.warnings.length > 0) {
      lines.push('warnings:');
      for (const w of r.warnings) lines.push(`  - ${w}`);
    } else {
      lines.push('warnings: none (Blender / USDZ checklist clean)');
    }
    return lines.join('\n');
  };

  const refreshDiagnostics = () => {
    diagPre.textContent = buildDiagnosticsText();
  };

  // Wire UI handlers
  playBtn.addEventListener('click', () => {
    if (!mixer || actions.length === 0) return;
    playing = !playing;
    for (const a of actions) a.paused = !playing;
    playBtn.textContent = playing ? 'Pause' : 'Play';
  });

  replayBtn.addEventListener('click', () => {
    if (!mixer || actions.length === 0) return;
    for (const a of actions) {
      a.reset();
      a.paused = false;
      a.play();
    }
    playing = true;
    playBtn.textContent = 'Pause';
  });

  enterArBtn.addEventListener('click', () => {
    if (!arSupported) {
      setStatus('WebXR AR is not available here. On iPhone use "iPhone AR (Blob)" or "iPhone AR (HTTPS)".');
      return;
    }
    void ar.enter();
  });
  resetArBtn.addEventListener('click', () => ar.reset());
  exitArBtn.addEventListener('click', () => ar.exit());

  prepHttpsBtn.addEventListener('click', async () => {
    if (!currentUsdzBlob) {
      setStatus('Wait for USDZ export to finish before preparing HTTPS fallback.');
      return;
    }
    prepHttpsBtn.disabled = true;
    prepHttpsBtn.textContent = 'Uploading USDZ…';
    lastHttpsMeta = { url: '', bytes: 0, ms: 0, status: 'uploading…' };
    refreshDiagnostics();
    try {
      const safeBase = activeAssetName.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40) || 'card-spike';
      const relay = await uploadUsdzToHttpsRelay(currentUsdzBlob, `${safeBase}.usdz`);
      lastHttpsMeta = { url: relay.url, bytes: relay.bytes, ms: relay.ms, status: `ready (${formatBytes(relay.bytes)})` };
      qlHttps.anchor.href = relay.url;
      qlHttps.anchor.hidden = false;
      qlHttps.span.textContent = `iPhone AR (HTTPS · ${formatBytes(relay.bytes)})`;
      setStatus(`HTTPS fallback ready (${relay.ms} ms). Tap "iPhone AR (HTTPS)" to test Quick Look over HTTPS.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      lastHttpsMeta = { url: '', bytes: 0, ms: 0, status: `error: ${msg}` };
      setStatus(`HTTPS USDZ fallback error: ${msg}`);
    } finally {
      prepHttpsBtn.disabled = false;
      prepHttpsBtn.textContent = 'Prepare HTTPS USDZ';
      refreshDiagnostics();
    }
  });

  let textDebounce: number | null = null;
  const onTextChange = () => {
    cardText = sanitizeCardText({
      recipient: recipientInput.value,
      message: messageInput.value,
      sender: senderInput.value,
    });
    textHandle.update(cardText);
    if (textDebounce !== null) window.clearTimeout(textDebounce);
    textDebounce = window.setTimeout(() => {
      textDebounce = null;
      void rebuildUsdzBlob();
    }, 450);
  };
  recipientInput.addEventListener('input', onTextChange);
  messageInput.addEventListener('input', onTextChange);
  senderInput.addEventListener('input', onTextChange);

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    setStatus(`Loading ${file.name}…`);
    try {
      const loaded = await loadGlbFile(file);
      mountContent(loaded.root, loaded.clips, loaded.name, true);
    } catch (err) {
      setStatus(`Could not load ${file.name}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      fileInput.value = '';
    }
  });

  resetPlaceholderBtn.addEventListener('click', () => loadPlaceholder());

  dlGlbBtn.addEventListener('click', async () => {
    dlGlbBtn.disabled = true;
    const exportText = createCardTextTexture(cardText, true);
    const sample = buildPlaceholderLoveLetter(exportText.texture);
    try {
      const blob = await exportSceneToGlb(sample.root, sample.clips);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'placeholder-love-letter.glb';
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      setStatus(`GLB export failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      disposeObjectTree(sample.root);
      exportText.dispose();
      dlGlbBtn.disabled = false;
    }
  });

  fallbackCheck.addEventListener('change', () => {
    showFallbackCard = fallbackCheck.checked;
    if (activeContent && currentReport) {
      attachFallbackTextCard(activeContent, currentReport);
      refreshDiagnostics();
      void rebuildUsdzBlob();
    }
  });

  copyDiagBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(buildDiagnosticsText());
      copyDiagBtn.textContent = 'Copied';
      window.setTimeout(() => {
        copyDiagBtn.textContent = 'Copy diagnostics';
      }, 1500);
    } catch {
      setStatus('Clipboard unavailable; select and copy from the Diagnostics box.');
    }
  });

  // WebXR lifecycle
  ar.onChange = (state, message) => {
    document.documentElement.classList.toggle('ar-active', ar.active);
    floor.visible = !ar.active;
    controls.enabled = !ar.active;
    drawerWrap.hidden = ar.active;
    enterArBtn.hidden = ar.active;
    resetArBtn.hidden = !ar.active;
    exitArBtn.hidden = !ar.active;
    if (message) setStatus(message);
    if (state === 'placed' && mixer) {
      for (const a of actions) {
        a.reset();
        a.paused = false;
        a.play();
      }
      playing = true;
      playBtn.textContent = 'Pause';
    }
    if (state === 'off') {
      resize();
    }
    refreshDiagnostics();
  };

  void isArSupported().then((ok) => {
    arSupported = ok;
    if (!ok) {
      enterArBtn.textContent = 'Android AR (unavailable)';
      enterArBtn.setAttribute('aria-disabled', 'true');
    }
    refreshDiagnostics();
  });

  const blockXrSelect = (e: Event) => {
    if ((e.target as Element | null)?.closest('button, a, input, textarea, select, label, details, summary')) {
      e.preventDefault();
    }
  };
  rootEl.addEventListener('beforexrselect', blockXrSelect);

  const resize = () => {
    if (renderer.xr.isPresenting) return;
    const w = rootEl.clientWidth || window.innerWidth;
    const h = rootEl.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  loadPlaceholder();

  let lastFrameTime = performance.now();
  let lastUiTick = 0;
  renderer.setAnimationLoop((now, frame) => {
    stats.frames++;
    if (frame) stats.xrFrames++;
    const dt = Math.min(0.1, Math.max(0, (now - lastFrameTime) / 1000));
    lastFrameTime = now;
    try {
      ar.update(frame);
      if (mixer && playing) mixer.update(dt);
      if (!renderer.xr.isPresenting) controls.update();
      renderer.render(scene, camera);
    } catch (err) {
      stats.renderErrors++;
      stats.lastError = err instanceof Error ? err.message : String(err);
    }
    if (now - lastUiTick > 200) {
      lastUiTick = now;
      const dur = currentReport?.clipDuration ?? 0;
      const t = actions[0]?.time ?? 0;
      timeBadge.textContent = dur > 0 ? `${t.toFixed(1)} / ${dur.toFixed(1)} s` : 'static';
    }
  });

  // Expose lightweight debug hook for headless smoke testing
  (window as unknown as Record<string, unknown>).__cardSpike = {
    report: () => currentReport,
    usdz: () => lastUsdzMeta,
    https: () => lastHttpsMeta,
    frames: () => stats.frames,
    errors: () => stats.renderErrors,
    asset: () => activeAssetName,
  };

  return () => {
    if (textDebounce !== null) window.clearTimeout(textDebounce);
    revokeBlob();
    rootEl.removeEventListener('beforexrselect', blockXrSelect);
    window.removeEventListener('resize', resize);
    ar.dispose();
    document.documentElement.classList.remove('ar-active');
    removeStageFlag();
    renderer.setAnimationLoop(null);
    controls.dispose();
    if (activeContent) disposeObjectTree(activeContent, textHandle.texture);
    textHandle.dispose();
    envTex.dispose();
    pmrem.dispose();
    floor.dispose();
    renderer.dispose();
    renderer.domElement.remove();
    if (overlayRoot !== rootEl) overlayRoot.remove();
    delete (window as unknown as Record<string, unknown>).__cardSpike;
  };
}
