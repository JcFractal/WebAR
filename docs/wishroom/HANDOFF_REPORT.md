# Wishroom V1 — Technical Handoff Report & Launch Checklist

## What Was Built (Branch `devin/1798265929-wishroom-v1`)

1. **Protected Existing Platform (Phase 1)**
   - Preserved all existing routes (`?g=` video greetings, `?exp=` particle sculptures, `?create` video creator, `?card-spike` technical GLB/USDZ spike, and `?studio` legacy gallery).
   - Paid fal processing remains disabled; no production database migrations or merges were performed.

2. **Responsive Luxury Stationery Frontend (Phases 2, 5 & 7)**
   - Warm ivory (`#FAF6F0`), deep burgundy (`#6B162E`), dusty blush (`#E6C6C8`), champagne gold (`#C5A059`), `Cormorant Garamond` serif + `Plus Jakarta Sans` typography, zero developer jargon in customer-facing views.
   - 6 complete responsive pages:
     1. **Landing page** (`/`) — *"Make love appear."* + live 3D *The Love Letter* showcase
     2. **Valentine's Collection Browser** (`?collection=valentines`) — *The Love Letter* (free interactive preview) + upcoming Paper Magic designs clearly marked *In Atelier · Coming Soon* (non-purchasable)
     3. **Greeting Detail Page** (`?card=love-letter`) — Standard vs Grand live 3D toggle
     4. **Personalization Editor** (`?personalize=love-letter`) — Choose → Personalize → Preview → Share with live 3D `LetterTextSurface` `CanvasTexture` preview, multiline auto-scaling, and character limits
     5. **Sharing Page** (`?share=<slug>&d=...`) — Copyable cross-device link, SVG QR code, downloadable 768×768 PNG QR code
     6. **Recipient Experience** (`?open=<slug>&d=...`) — Zero account required, immersive 3D + Android WebXR + iPhone Quick Look

3. **Modular Template System & Antigravity Import Contract (Phase 3)**
   - `src/wishroom/templates/types.ts` & `src/wishroom/templates/registry.ts` supporting `self-contained` GLBs, `modular` assembled scenes, and `placeholder` fallback, plus per-variant pricing metadata (`purchasable: false` for V1).
   - Example validated manifest: `public/wishroom/templates/love-letter.manifest.json`.
   - Import guide: `docs/wishroom/ASSET_IMPORT_CONTRACT.md`.

4. **Animation Sequencing, Android Scaling & iPhone Quick Look (Phase 4)**
   - `src/wishroom/sequencer.ts`: One-shot `EnvelopeReveal` & `RoseBloom` clamp on final pose so the personalized letter stays completely stable and readable while `ButterflyFlight` & `GoldShimmer` loop continuously. `Replay` resets from `t = 0`.
   - `src/wishroom/engine.ts`: Android WebXR placement + 2-finger pinch-to-scale & accessible `− / 100% / +` controls (`0.4×–2.5×`); iPhone Quick Look baked single-loop USDZ export with transparent `/api/usdz-relay` HTTPS fallback; loading progress bar & error retry.
   - Compatibility matrix: `docs/wishroom/IPHONE_COMPATIBILITY_CHECKLIST.md`.

5. **Publishing Integration Preparation (Phase 6)**
   - Proposed (unapplied) additive SQL migration: `supabase/migrations/20261226000000_animated_cards_proposed.sql`.
   - Backward-compatible `api/greeting.ts` (supports `greeting_type = 'animated_card'` and falls back cleanly on unmigrated DBs) + `src/greetings/recipient.ts` dispatch.
   - Stateless URL-encoded share links (`?open=<slug>&d=...`) allow full desktop → Android/iPhone QR sharing right now while hosted Supabase (`webar-greetings`) is paused.

## Remaining Launch Checklist (Before Valentine's 2027 Production)

1. **Restore Supabase (`webar-greetings`)** in the Supabase Dashboard, then review & merge PR #12 → PR #13 → PR #14 → Wishroom V1 PR in order.
2. **Apply proposed migration** (`20261226000000_animated_cards_proposed.sql`) after review so `?g=<12-hex>` serves persisted `animated_card` rows cleanly.
3. **Drop in Antigravity production assets** under `public/wishroom/assets/love-letter/` and studio preview imagery under `public/wishroom/previews/`, switching `assemblyMode` in `src/wishroom/templates/registry.ts`.
4. **Physical device QA** on Android S24 (placement, pinch + `− / +` scaling, animation sequencing) and physical iPhone Safari (Quick Look Blob + HTTPS fallback, transparent PNG cutouts, readable hold duration).
5. **Commercial checkout (future phase)** when ready to flip `pricing.purchasable` and connect Stripe/payments.
