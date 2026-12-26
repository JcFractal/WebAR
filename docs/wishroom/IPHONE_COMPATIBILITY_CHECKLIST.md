# Wishroom — Android WebXR vs. iPhone Quick Look Compatibility Checklist

Wishroom targets **Android Chrome (WebXR)**, **iPhone Safari (Apple Quick Look)**, and **interactive 3D browser playback** from the same Blender asset library. Do not assume full rendering or animation parity between WebXR and Quick Look—use this checklist to validate every new template before launch.

## Platform Capability Matrix

| Capability | Interactive Browser & Android WebXR | iPhone Safari (Apple Quick Look) | Wishroom Engineering Mitigation |
| --- | --- | --- | --- |
| **Placement & Scaling** | Hit-test reticle, tap-to-place, 2-finger pinch + `− / + / 100%` buttons (`0.4×–2.5×`). | Native Apple Quick Look plane placement and native pinch-to-scale. | Both platforms scale the entire arrangement uniformly around its base. |
| **Animation Sequencing** | Separate clips: one-shot reveals (`EnvelopeReveal`, `RoseBloom`) clamp on final pose while butterflies & shimmer loop forever. | Single continuous looping timeline per USDZ. | Wishroom bakes a Quick Look clip that reveals once, holds the letter stationary for ~9 s, and loops butterflies/shimmer smoothly. |
| **Personalized Text (`LetterTextSurface`)** | Live `1024×1024` `CanvasTexture` with automatic font scaling & safe margins. | Embedded as PNG inside the client-generated `.usdz` (re-exported on text edits). | Identical text layout & margins across all platforms. |
| **Transparent PNG Cutouts (`alphaMode: 'cutout'`)** | Crisp alpha-tested cutouts (`alphaTest: 0.5`) with clean depth sorting. | Supported (`opacityThreshold`); renders cleanly when single-layer or solidified. | **Recommended** for origami filigree, lace edges, botanical leaves, and butterfly wings. |
| **Semi-Transparent Blending (`alphaMode: 'blend'`)** | Smooth alpha blending; occasional sort overlap if many layers stack. | Can exhibit depth-sorting pops or unexpected dark fringes across overlapping planes. | **Avoid** stacked semi-transparent meshes; prefer opaque paper with 0.5–1 mm thickness or `alphaMode: 'cutout'`. |
| **Audio** | Optional Web Audio playback after user tap. | Not supported in browser-generated USDZ. | Audio is browser/Android-only; Quick Look is visual-only AR. |
| **In-App Browsers (Instagram, WhatsApp, iMessage)** | May restrict WebXR camera permissions. | Cannot launch Apple Quick Look from `WKWebView`. | Wishroom displays a friendly "Open in Safari" hint while keeping 3D preview interactive. |

## Pre-Launch iPhone Verification Checklist (for Antigravity Production Assets)

- [ ] Test **The Love Letter** (Standard & Grand) on a physical iPhone in **Safari**.
- [ ] Verify client-side Quick Look launch via Blob URL; if iOS Safari blocks Blob launch on a given iOS version, verify automatic HTTPS fallback (`/api/usdz-relay`).
- [ ] Confirm personalized text on `LetterTextSurface` is right-side up, sharp, and stationary during the reading hold.
- [ ] Confirm burgundy monarch wing flaps and parent flight path play smoothly without snapping or drifting.
- [ ] Inspect all transparent PNG botanical/lace cutouts on iPhone Quick Look against light and dark real-world surfaces (check for white/dark edge fringes or sorting artifacts).
- [ ] Confirm exported `.usdz` stays under **4 MiB** and generates in **< 1.5 s** on iPhone.
