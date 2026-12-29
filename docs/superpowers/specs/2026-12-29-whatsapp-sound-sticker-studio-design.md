# WhatsApp Sound Sticker Studio — Design Document

**Date:** 2026-12-29  
**Project Path:** `C:\Users\irfan\.gemini\antigravity\scratch\whatsapp-sound-sticker-studio`  
**Target Hosting:** GitHub Pages (100% static browser-only site)

---

## 1. Intent & Why

The user and their friend want a private, lightweight website they can host on **GitHub Pages** to turn their own videos (and optionally photos + audio) into **WhatsApp Sound Stickers** (WhatsApp's animated/static stickers with tap-to-play audio), **without linking any WhatsApp account** or running a backend server.

WhatsApp's built-in mobile "Create Sticker" editor is limited for precise trimming, framing, replacing audio with a custom voiceover/sound clip, or adding clean meme captions. Meanwhile, WhatsApp intentionally blocks web browsers from directly injecting sticker packs into the mobile app's tray. This app bridges that gap cleanly: it runs a full-featured visual sticker studio directly in the browser and exports both a **WhatsApp-ready square video** (for WhatsApp's native *Stickers → Create → Original Sound* import in 3 taps, zero third-party apps needed) and an **official dual-stream Sound Sticker bundle** (`.webp` + `.opus` + `contents.json`).

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- **Zero login / zero WhatsApp account linking:** 100% client-side in the browser; media never leaves the user's device.
- **GitHub Pages ready out of the box:** Builds to static assets with relative paths (`base: './'`) and includes a ready-to-use GitHub Actions Pages deploy workflow (`.github/workflows/deploy.yml`).
- **Core Video-to-Sound-Sticker Editor:**
  - Upload local video files (MP4, WebM, MOV) or a static image (PNG, JPG, WebP) to pair with audio.
  - Trim start/end range with an interactive range slider and duration badge (defaulting to WhatsApp's 5s native video-sticker sweet spot, expandable up to 10s).
  - 1:1 square framing (`512×512` output): choose between **Fill (pan/zoom crop)** and **Fit (blurred or solid color background)**, plus optional **sticker shape** (Square, Rounded Square, Circle).
- **Bonus Audio & Creative Features:**
  - **Audio source selector:** Keep original video audio, **Record Mic Voiceover** right in the browser (with countdown/waveform level meter), or **Upload Custom Audio** (MP3/WAV/M4A/OGG) with audio start-offset trimming.
  - **Audio polish:** Volume boost slider, automatic loudness normalization toggle, and fun playback speed / voice-pitch presets (`0.75×`, `1×`, `1.25×`, `1.5×`, chipmunk/deep voice toggle).
  - **Text / Meme Captions:** Optional Top and/or Bottom text overlay with color picker, stroke outline, font size, and full emoji support (rendered via WYSIWYG HTML5 Canvas `overlay.png` so preview and export match pixel-for-pixel).
- **Authentic WhatsApp Chat Preview:**
  - Live interactive preview styled like a WhatsApp chat bubble: sticker loops visually, **muted by default with a sound badge**, and plays the chosen audio track when tapped—just like WhatsApp's real Sound Sticker behavior.
- **Dual Export + Mobile-First Handoff:**
  - **Primary Export — WhatsApp-Ready MP4 (`512×512`, H.264 `yuv420p` + AAC):** Optimized for WhatsApp's native *Stickers → Create → pick video → keep Original Sound*. On mobile browsers that support the Web Share API (`navigator.share` with files), offer a direct **Save / Share to Phone** button alongside standard download.
  - **Secondary Export — Official Sound Sticker Pack ZIP:** Generates strict `WhatsApp/stickers`-compliant assets: `sticker.webp` (`512×512` animated WebP stepped down in quality/fps to hit ≤ 500 KB for video inputs, or single-frame static WebP ≤ 100 KB for photo inputs), `sound.opus` (mono 32 kbps Ogg Opus with `aresample=48000:async=1:first_pts=0`, ≤ 256 KB, ≤ 10s), an auto-generated `96×96` `tray_image.png` (≤ 50 KB), and a complete `contents.json` manifest (including `identifier`, `name`, `publisher`, `tray_image_file`, `animated_sticker_pack`, `emojis`, and `sound_file`).
  - Concise built-in 3-step import guide showing how to drop the exported clip into WhatsApp's *Create Sticker*.

### Non-Goals
- No WhatsApp Web / Baileys bot or QR account linking.
- No server-side video transcoding, user accounts, database, or cloud media storage.
- No multi-sticker pack library manager / cloud sync between devices (each session creates and exports stickers on the fly).
- No native Android/iOS companion app in this repository.

### Anti-Goals (What would count as failure even if it technically works)
- **Broken on GitHub Pages due to `SharedArrayBuffer`:** Using `@ffmpeg/core-mt` without COOP/COEP headers would crash immediately on GitHub Pages. Must use the single-threaded `@ffmpeg/core` build.
- **Audio/video desync or rejected WhatsApp files:** Exporting incompatible pixel formats (e.g., `yuv444p` instead of `yuv420p`) or Ogg Opus files with timestamp gaps that WhatsApp rejects.
- **Desktop-only cramped UI:** Both the user and their friend will likely open the GitHub Pages link on their phones too, so mobile ergonomics (touch-friendly trim handles, responsive single-column flow, clear progress bar during WASM encoding) are essential.
- **Silent failure on big/heavy mobile videos:** Without input guards and clear progress feedback, WASM encoding a huge 4K video on a phone can look frozen or run out of memory. Must warn on large files (e.g. > 50 MB), downscale early in the filter chain, and show live FFmpeg encoding progress + cancel/reset recovery.

---

## 3. Constraints

- **GitHub Pages Static Hosting:** No custom HTTP response headers (no `Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy`). Therefore, FFmpeg MUST run with **single-threaded `@ffmpeg/core` (v0.12.x)** so `SharedArrayBuffer` is never required.
- **Asset URL & Routing Safety:** GitHub Pages serves project sites under `/<repo-name>/`. Vite must use `base: './'` and avoid root-absolute paths (`/assets/...`) so assets and workers load identically locally and on GitHub Pages.
- **Browser Compatibility:** Must work cleanly on desktop Chrome/Edge/Firefox/Safari and mobile Chrome (Android) + Safari (iOS). Mic recording must detect supported `MediaRecorder` MIME types (`audio/webm;codecs=opus` on Chrome/Android, `audio/mp4` on Safari/iOS) and transcode via FFmpeg.
- **WhatsApp Technical Specs:**
  - Native video-to-sticker MP4: `512×512`, `H.264` (`libx264`, `-pix_fmt yuv420p`, `-movflags +faststart`), `AAC` audio (`48 kHz`, mono/stereo), duration ≤ 10s (default cap/recommended preset 5s).
  - Official dual-stream pack (`WhatsApp/stickers` spec): `512×512` animated WebP (`libwebp`, `-loop 0`, **≤ 500 KB**) for videos or static WebP (**≤ 100 KB**) for photos, `96×96` `tray_image.png` (**≤ 50 KB**), plus Ogg Opus (`libopus`, `-ac 1`, `-b:a 32k`, `aresample=48000:async=1:first_pts=0`, **≤ 256 KB**, **≤ 10s**). *(Note: WhatsApp's native Android/iOS pack validator requires ≥ 3 stickers in a full native pack; the ZIP includes a short note explaining this when exporting a single sticker.)*
- **WASM Core Loading:** `@ffmpeg/core` `.wasm` (~31 MB) should be loaded lazily (when the user uploads media or hits Export, with a visible loading progress indicator) rather than blocking initial page load, and loaded from a reliable CDN via `toBlobURL` (or optionally vendored if size permits—see builder discretion below).

---

## 4. Approaches Considered

| Approach | Summary | Trade-offs | Status |
|---|---|---|---|
| **1. Local Node + Native FFmpeg Studio** | Run a local Node server using the user's installed FFmpeg binary, with LAN QR-to-phone download. | Fastest encoding (~1s) and handles huge 4K videos easily, but requires the user's PC to stay running whenever they or their friend use it. | Not chosen |
| **2. Local Studio + Optional Baileys Bot Tab** | Same as #1, plus an opt-in WhatsApp QR-linked bot tab for 1-click chat delivery. | Skips WhatsApp's native Create Sticker taps, but requires linking a WhatsApp account (which the user explicitly wanted to avoid) and adds account ban risk. | Not chosen |
| **3. 100% Browser-Only Website for GitHub Pages** | Pure static React + Vite + single-threaded `@ffmpeg/ffmpeg` (`@ffmpeg/core`) SPA deployed to GitHub Pages. Zero backend, zero WhatsApp login. | Encoding takes ~3–12s in WASM (and large 4K clips need a size warning/downscale), but can be hosted free on GitHub Pages so the user and friend can open it anytime from any phone or PC. | **Chosen by user** |

---

## 5. User-Decided & Proposed Design Details

### Decided by User
- **Audience:** Personal tool for the user and their friend.
- **No WhatsApp account linking:** Completely account-free workflow.
- **Hosting:** Static website deployable to **GitHub Pages**.
- **Bonus features included:** Beyond basic video trimming/cropping with original audio, include extra creative functions (custom voice recording / audio upload, captions, audio/speed tweaks, dual export).

### Proposed Architecture & UX (Builder Decisions Marked Clearly)
- **Tech Stack (our call):** Vite + React 19 + TypeScript + Tailwind CSS + `@ffmpeg/ffmpeg` & `@ffmpeg/util` (single-threaded `@ffmpeg/core@0.12.10`) + `jszip` (for the official `.webp` + `.opus` + `contents.json` ZIP bundle) + `lucide-react` icons.
- **Visual Direction (our call):** Clean, dark-first WhatsApp-inspired tactile creator studio (deep charcoal surfaces `#0b141a` / `#111b21`, WhatsApp emerald accent `#00a884` / `#25d366`, subtle glass borders, zero clutter). Desktop shows a crisp 2-column workspace (Editor Controls left, Sticky Live WhatsApp Chat Preview & Export right); Mobile stacks cleanly with the Live Preview at top and tabbed controls below (`Clip`, `Frame`, `Audio`, `Text`).
- **Two-Pass Canvas Mask + Caption Pipeline (our call):** Instead of FFmpeg's fragile `drawtext` filter (which needs external `.ttf` font files in WASM and lacks color emoji support), render captions and shape masks via offscreen `512×512` HTML5 Canvases, tailored cleanly to each export format's capabilities:
  - **Caption layer (`caption.png`, transparent RGBA):** Drawn cleanly with color emoji support and stroke outline, composited on top (`overlay=0:0`) inside the safe area.
  - **Shape masks (`Square` default, `Rounded Square`, `Circle`):**
    - For **WebP export (alpha-capable):** Generate a separate grayscale `mask.png` and apply `format=rgba,alphamerge` BEFORE compositing `caption.png` so Rounded Square and Circle stickers have **true transparent corners**.
    - For **MP4 export (H.264 `yuv420p`, no alpha):** Composite an opaque corner-matte frame (`matte.png`, using the user's selected background color, defaulting to `#0b141a`) over the video before captions, and show a subtle UI note that transparent corners apply to the WebP pack export while MP4 uses the background color.
- **Live Preview vs. Exported Audition (our call):**
  - While editing, the WhatsApp chat preview bubble plays trim, framing, captions, speed (`playbackRate`), volume gain, and original+custom audio mixing **live in real time** using standard browser media + Web Audio `GainNode` (keeping mobile editing instant with zero heavy DSP lag).
  - Duration-preserving voice pitch (`Chipmunk / Deep`) and FFmpeg `loudnorm` apply during **Generate**, indicated by a subtle pill badge in the Audio panel; as soon as Generate finishes, the preview bubble switches to auditioning the **actual rendered output** so the user can tap-test the exact final voice sticker before downloading.
- **FFmpeg Loading Strategy (our call):** Load `@ffmpeg/core@0.12.10` (ESM/UMD single-threaded) via `toBlobURL` from `unpkg` with a fallback CDN (`cdn.jsdelivr.net`), initialized lazily on first media load so first paint is instant and GitHub repo stays lightweight without committing a 31 MB `.wasm` binary.
- **Voice Recording & Custom Audio (our call):**
  - Mic recorder uses `MediaRecorder` with live duration counter and audio level bars, capped at the active sticker duration (max 10s).
  - Custom audio upload accepts MP3/WAV/M4A/OGG and provides a simple start-offset slider so users can grab the exact punchline/drop from a song or meme sound.
  - Optional "Mix with original video audio" vs "Replace video audio" toggle.
- **Audio & Speed Presets (our call):** Speed (`0.75×`, `1×`, `1.25×`, `1.5×`) applied consistently to video (`setpts`) and audio (`atempo`), plus an optional fun voice effect (`Normal`, `Chipmunk / High`, `Deep / Low`) using `asetrate` + `aresample` + `atempo` to preserve duration.
- **Export Quality Guardrails (our call):**
  - **WhatsApp-Ready MP4:** `512×512`, `24 fps` (for videos; static photo inputs create a clean static-frame video matching audio length), `libx264 -preset ultrafast -crf 24 -pix_fmt yuv420p -movflags +faststart`, `aac -b:a 96k -ar 48000` (with optional `loudnorm`).
  - **Official Sound Sticker ZIP:**
    - `sticker.webp`: For video inputs, `512×512` animated WebP (`libwebp -lossless 0 -compression_level 4 -loop 0`), iteratively stepping down (`12 fps / q:v 65` → `10 fps / q:v 45` → `8 fps / q:v 28`) until output is **≤ 500 KB** (official animated sticker spec). For static photo inputs, single-frame `512×512` WebP stepped down if needed to stay **≤ 100 KB** (`animated_sticker_pack: false`).
    - `sound.opus`: `libopus -b:a 32k -ac 1 -af "aresample=48000:async=1:first_pts=0"`, capped at `10s` and verified **≤ 256 KB** (falling back to `24k` if needed).
    - `tray_image.png`: Auto-generated `96×96` PNG (≤ 50 KB) rendered from the sticker frame via Canvas.
    - `contents.json`: Valid `WhatsApp/stickers` pack manifest with editable/default pack name, publisher, and emoji tags.
- **Testing & Verification (our call):** Unit tests (Vitest) for FFmpeg command/filter builders, trim/crop math, and `contents.json` manifest generation, plus real browser verification of upload → edit → preview → MP4 & ZIP export in headless/built preview.

---

## 6. Left to the Builder

- Exact Tailwind component breakdown, file/folder structure inside `src/`, and animation micro-interactions.
- Exact UI copy for the 3-step WhatsApp import drawer and error/warning banners (e.g., > 50 MB file advisory, microphone permission denied recovery).
- Exact Vite build/chunk optimization and GitHub Actions workflow details (Node 20/22, `actions/deploy-pages@v4`).
