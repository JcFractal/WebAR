# Wishroom — Batch 07 V2 Customer Demo Handoff

## What's Integrated
- **Approved Batch 07 V2 production assets** (`public/wishroom/assets/batch07/`):
  - `Wishroom_Valentine_Standard_Cinematic_V2.glb` (4.9 MB, 28 s)
  - `Wishroom_Valentine_Standard_Ambient_V2.glb` (2.2 MB, 8 s seamless loop)
  - `Wishroom_Valentine_Standard_QuickLook_V2.glb` (5.9 MB, 36 s with 8 s reading hold)
  - `Wishroom_Valentine_Grand_Cinematic_V2.glb` (6.6 MB, 28 s)
  - `Wishroom_Valentine_Grand_Ambient_V2.glb` (2.5 MB, 8 s seamless loop)
- **Timeline & Scene Manifests** (`public/wishroom/templates/`):
  - `Wishroom_Cinematic_Timeline_V2.json` (12 named storytelling cues wired to `wishroom:cue` events & `onCue` callback for future audio/narration sync)
  - `Wishroom_Scene_Manifest_V2.json`
- **Approved Atelier Renders** (`public/wishroom/renders/`): WebP-optimized V2 stills for Landing edition cards, Collection, and Detail gallery.
- **6-Page Responsive Experience:** Landing (Grand live cinematic + Standard vs Grand edition showcase), Valentine's Collection, Greeting Detail (Standard/Grand toggle + gallery), Personalization Editor (live portrait `LetterTextSurface` CanvasTexture), Sharing Page (copyable cross-device `#d=` link + downloadable QR PNG), and Recipient Invitation + AR/3D Experience.
- **Preserved Legacy Routes:** `?g=`, `?exp=`, `?create`, `?studio`, and `?card-spike` remain intact.

## Performance & Asset Measurements
| Asset / Page | Transfer Size | Cold Load (Local Preview) | Estimated Draw Calls (Batch 07 Handoff) | Simultaneous Edition Guard |
| --- | --- | --- | --- | --- |
| Standard Cinematic V2 | 4.86 MB | ~2.3 s | ~364 | Loads only Standard (never Grand) |
| Standard Ambient V2 | 2.15 MB | ~2.0 s (preloaded in background) | ~364 | Swaps in seamlessly at `t = 28 s` |
| Grand Cinematic V2 | 6.59 MB | ~1.9 s | ~506 | Loads only Grand (never Standard) |
| Grand Ambient V2 | 2.49 MB | ~0.85 s (preloaded in background) | ~506 | Swaps in seamlessly at `t = 28 s` |
| Collection Catalog | 0 MB GLB | <0.5 s | — | Uses WebP renders only |

## Physical Device Testing Checklist

### 1. Android (Juan — Chrome with WebXR)
- [ ] Open the **Sample Recipient Link** (or scan the QR from the Share page).
- [ ] Confirm the luxury **Recipient Invitation** appears (*"A Love Letter for Luis"*) without requiring login.
- [ ] Tap **Experience in your room** → confirm AR camera starts and reticle scans floor/table without starting the 28 s story prematurely.
- [ ] Tap to place → confirm the 28 s cinematic begins cleanly from `t = 0` (butterfly lands → wax seal lifts → envelope opens → letter rises → roses bloom).
- [ ] Wait past `t = 28 s` → confirm smooth transition into the looping ambient garden with **zero jumps, no disappearing flowers, and readable personalized text** staying upright indefinitely.
- [ ] Test **2-finger pinch scaling** and **`− / 100% / +`** size buttons, **Replay** (restarts 28 s reveal from `t = 0`), **Reset placement**, and **Exit AR**.
- [ ] Repeat once on **Standard (12 roses)** and once on **Grand (18 roses)**; note frame rate and visual differences.

### 2. iPhone (Luis — Safari, not an in-app browser)
- [ ] Open the **Standard test link** and **Sample Recipient Link (Grand)** in **iOS Safari**.
- [ ] First tap **Watch in 3D** to verify smooth 28 s → ambient playback and crisp personalized text on `LetterTextSurface`.
- [ ] Next tap **Place in your room** (iPhone Quick Look) on **Standard**:
  - [ ] Confirm Quick Look launches and renders the personalized letter text on `LetterTextSurface`.
  - [ ] Confirm 36 s playback (28 s reveal + 8 s reading hold) and cutout foliage/butterflies (`alphaTest` / `MASK`) render without black boxes or depth sorting artifacts.
- [ ] Tap **Place in your room** on **Grand**:
  - [ ] Confirm Quick Look launches from the dynamically extended 36 s Grand clip and check memory stability on iPhone.
- [ ] Report back whether Blob-URL Quick Look launched cleanly or if iOS Safari required an HTTPS URL (see Limitations below).

## Known Limitations & Pending Validations
1. **Physical iPhone Quick Look compatibility is NOT yet claimed** — pending Luis's real-device Safari test on Batch 07 V2 assets.
2. **Grand Quick Look asset:** No dedicated `Wishroom_Valentine_Grand_QuickLook_V2.glb` was supplied in Batch 07, so the viewer generates a 36 s Grand Quick Look USDZ on demand from `Grand_Cinematic_V2.glb` using `extendClipReadingHold(..., 36)`.
3. **USDZ HTTPS Relay size limit:** `/api/usdz-relay` is capped at 4 MiB (Vercel serverless payload limit). Because Batch 07 USDZ exports are ~19–27 MB uncompressed, the client automatically skips the relay and launches Quick Look via direct `blob:` URL. If Luis's iPhone requires HTTPS delivery for large USDZs, a future storage-backed upload (e.g. Supabase Storage once restored) will be needed.
4. **Supabase / Permanent Publishing:** The production Supabase project (`webar-greetings`) remains paused and untouched. Sharing currently uses synthetic cross-device URL-fragment links (`#d=`) with no account required; production DB, paid Fal processing, and payments remain untouched.
