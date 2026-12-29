# WhatsApp Sound Sticker Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and deploy a 100% browser-only WhatsApp Sound Sticker Studio on GitHub Pages that converts user videos (or photos + audio) into WhatsApp-ready MP4s and strict `WhatsApp/stickers`-compliant `.webp` + `.opus` ZIP packs with zero WhatsApp account linking.

**Architecture:** Static Vite + React 19 + TypeScript + Tailwind CSS SPA using single-threaded `@ffmpeg/core@0.12.10` loaded lazily via `toBlobURL` (no `SharedArrayBuffer` / COOP+COEP headers required on GitHub Pages). Pure TypeScript modules compute trim/crop math, FFmpeg filter graphs, and pack manifests; offscreen HTML5 Canvases render WYSIWYG caption overlays, WebP alpha masks, MP4 corner mattes, and `96×96` tray icons; an interactive WhatsApp chat preview lets users test trim/audio/captions live and audition the final rendered sticker before downloading or sharing.

**Tech Stack:** Vite, React 19, TypeScript, Tailwind CSS v4, `@ffmpeg/ffmpeg`, `@ffmpeg/util`, `jszip`, `lucide-react`, Vitest, `@testing-library/react`, jsdom, GitHub Actions Pages deploy.

**Spec:** `docs/superpowers/specs/2026-12-29-whatsapp-sound-sticker-studio-design.md`

## Global Constraints

- **No WhatsApp login / no backend:** All media processing happens strictly in the browser.
- **GitHub Pages compatibility:** Single-threaded `@ffmpeg/core@0.12.10` only (zero `SharedArrayBuffer` dependency); Vite `base: './'` for project-subpath safety (`https://syntax166.github.io/Whatsapp-Sticker/`).
- **WhatsApp MP4 spec:** `512×512`, `libx264 -preset ultrafast -crf 24 -pix_fmt yuv420p -movflags +faststart`, `24 fps`, `aac -b:a 96k -ar 48000`, duration ≤ 10s (default 5s preset).
- **WhatsApp Pack ZIP spec:** Animated WebP `512×512` (`libwebp -loop 0`) stepped down to ≤ 500 KB for video inputs; static WebP `512×512` ≤ 100 KB (`animated_sticker_pack: false`) for photo inputs; `sound.opus` (`libopus -ac 1 -b:a 32k` → `24k` fallback, `aresample=48000:async=1:first_pts=0`, ≤ 256 KB, ≤ 10s); `96×96` `tray_image.png` ≤ 50 KB; valid `contents.json`.
- **Shape corners:** `Rounded Square` and `Circle` use `mask.png` + `format=rgba,alphamerge` for true transparency in WebP, and opaque `matte.png` (user background color, default `#0b141a`) in MP4.
- **Mobile ergonomics:** Touch-friendly layout, > 50 MB file advisory, Safari/iOS + Chrome/Android `MediaRecorder` MIME fallback, Web Share API (`navigator.share` with files) when supported.

## Review Focus

1. **Short video (< 5s):** Uploading a 2.3s video must clamp `endTime` to `2.3` and never generate a negative or out-of-range trim window (covered in Task 2).
2. **Muted/no-audio video with "Original audio" selected:** Exporting a silent screen recording must not crash FFmpeg on missing `0:a` stream; it must fall back cleanly to silent/no-sound handling with a clear warning (covered in Task 2 & Task 4).
3. **Extreme speed + pitch chain (`atempo` bounds):** Combining `1.5×` speed with `Deep` pitch or `0.75×` with `Chipmunk` can push the compensating `atempo` factor outside `[0.5, 2.0]`; `buildAtempoChain` must chain valid `atempo` stages (covered in Task 2).
4. **Static photo input + audio:** Photo input must generate both a valid static-frame looping MP4 matching the chosen audio length AND a single-frame static WebP ≤ 100 KB with `animated_sticker_pack: false` (covered in Task 2 & Task 4).
5. **WebP/Opus size limit overflow & CDN load failure:** High-motion clips exceeding 500 KB WebP or 256 KB Opus must automatically step down quality/bitrate, and primary CDN (`unpkg`) failure must fall back cleanly to `cdn.jsdelivr.net` (covered in Task 4).

---

## File Structure

- `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/index.css`, `.github/workflows/deploy.yml` — Project build, Vitest config, Tailwind v4 styling, and GitHub Pages deploy workflow.
- `src/types/sticker.ts` — All shared domain types (`StickerProjectState`, `FrameConfig`, `AudioConfig`, `CaptionConfig`, `PackMetadata`, `ExportResult`).
- `src/lib/ffmpegArgs.ts` — Pure math & FFmpeg argument/filter-graph builders (trim clamping, `atempo` chaining, crop/scale, MP4, animated/static WebP, Opus).
- `src/lib/packManifest.ts` — Valid `WhatsApp/stickers` `contents.json` builder, filename sanitizer, and pack README text.
- `src/lib/canvasRenderer.ts` — Offscreen `512×512` Canvas renderers (`caption.png`, `mask.png`, `matte.png`) and `96×96` `tray_image.png` extractor.
- `src/lib/ffmpegService.ts` — Lazy `@ffmpeg/core@0.12.10` loader (CDN fallback), stream probing, iterative MP4/WebP/Opus encoding, ZIP assembly, cancel/reset.
- `src/hooks/useVoiceRecorder.ts` — Cross-browser mic voiceover recorder with live level meter and max-duration cap.
- `src/components/UploadZone.tsx` — Video/image dropzone & file picker + > 50 MB advisory.
- `src/components/TrimControls.tsx` — Interactive clip trim range controls + 5s/10s presets.
- `src/components/FrameControls.tsx` — Fill/Fit framing, pan/zoom controls, Square/Rounded/Circle shape selector, background color picker.
- `src/components/AudioControls.tsx` — Original / Mic Record / Upload Audio selector, audio offset, Replace vs Mix, Volume, Loudnorm, Speed & Voice Effect controls.
- `src/components/CaptionControls.tsx` — Top/bottom caption inputs, color, stroke, font size.
- `src/components/WhatsAppPreview.tsx` — Interactive WhatsApp chat bubble preview (live Web Audio mix while editing; switches to exact rendered clip after Generate).
- `src/components/ExportPanel.tsx` — MP4 & Official Pack ZIP export triggers, progress/cancel, mobile Share/Download, compliance badges, and 3-step WhatsApp import guide.
- `src/App.tsx`, `src/main.tsx` — Main workspace layout, state orchestration, responsive desktop/mobile chrome.

---

### Task 1: Project Scaffolding, Git Remote Sync & GitHub Pages Config

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.tsx`, `src/index.css`, `src/App.tsx`, `.gitignore`, `.github/workflows/deploy.yml`
- Test: `tests/setup.test.ts`

**Interfaces:**
- Produces: Working Vite + React 19 + TypeScript + Tailwind v4 + Vitest harness with `base: './'`, synced to `https://github.com/Syntax166/Whatsapp-Sticker.git` (`main`).

- [ ] **Step 1: Initialize git repo and sync existing `origin/main` without losing remote commits**

Run in `C:\Users\irfan\.gemini\antigravity\scratch\whatsapp-sound-sticker-studio`:
`git init -b main; git remote add origin https://github.com/Syntax166/Whatsapp-Sticker.git; git fetch origin; git merge origin/main --allow-unrelated-histories`
Expected: Remote `main` history merged cleanly while keeping `docs/superpowers/`.

- [ ] **Step 2: Create `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/index.css`, `src/main.tsx`, minimal `src/App.tsx`, `.gitignore`, and `.github/workflows/deploy.yml`**

Key settings:
- Dependencies: `react`, `react-dom`, `@ffmpeg/ffmpeg`, `@ffmpeg/util`, `jszip`, `lucide-react`.
- DevDependencies: `vite`, `@vitejs/plugin-react`, `typescript`, `@types/react`, `@types/react-dom`, `tailwindcss`, `@tailwindcss/vite`, `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`.
- `vite.config.ts`: `base: './'`, `optimizeDeps: { exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'] }`, Vitest config (`environment: 'jsdom'`, `globals: true`).
- `.github/workflows/deploy.yml`: Triggers on push to `main` + `workflow_dispatch`, Node 22, `npm ci`, `npm run build`, `actions/upload-pages-artifact@v3` (`dist`), `actions/deploy-pages@v4`.

- [ ] **Step 3: Install dependencies and add smoke test `tests/setup.test.ts`**

```ts
import { describe, it, expect } from 'vitest';

describe('project setup', () => {
  it('runs vitest in jsdom environment', () => {
    expect(typeof document).toBe('object');
  });
});
```

- [ ] **Step 4: Run `npm test` and `npm run build` and verify relative paths in `dist/index.html`**

Run: `npm test -- --run; npm run build`
Expected: Test passes; `dist/index.html` references `./assets/...` (no leading `/assets/`).

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "chore: scaffold Vite React app and GitHub Pages deploy workflow"
```

---

### Task 2: Domain Types, Trim/Crop Math, FFmpeg Filter Builders & Pack Manifest

**Files:**
- Create: `src/types/sticker.ts`
- Create: `src/lib/ffmpegArgs.ts`
- Create: `src/lib/packManifest.ts`
- Test: `tests/ffmpegArgs.test.ts`
- Test: `tests/packManifest.test.ts`

**Interfaces:**
- Produces in `src/types/sticker.ts`:
  - `MediaKind = 'video' | 'image'`
  - `StickerShape = 'square' | 'rounded' | 'circle'`
  - `FrameMode = 'fill' | 'fit-blur' | 'fit-solid'`
  - `AudioSourceMode = 'original' | 'record' | 'upload' | 'none'`
  - `VoiceEffect = 'normal' | 'chipmunk' | 'deep'`
  - `TrimConfig`, `FrameConfig`, `AudioConfig`, `CaptionConfig`, `PackMetadata`, `StickerProjectState`, `ExportArtifact`.
- Produces in `src/lib/ffmpegArgs.ts`:
  - `clampTrimRange(start: number, end: number, mediaDuration: number, maxDuration?: number): { start: number; end: number; duration: number }`
  - `buildAtempoChain(factor: number): string[]`
  - `buildVideoFrameFilter(frame: FrameConfig, inputWidth: number, inputHeight: number): string`
  - `buildAudioFilterGraph(audio: AudioConfig, hasOriginalAudio: boolean, hasCustomAudio: boolean, clipDuration: number): { filterComplex: string; mapAudio: string | null }`
  - `buildMp4Command(opts: EncodeCommandOptions): string[]`
  - `buildWebpCommand(opts: WebpEncodeOptions): string[]`
  - `buildOpusCommand(opts: OpusEncodeOptions): string[]`
- Produces in `src/lib/packManifest.ts`:
  - `sanitizePackFileName(name: string): string`
  - `buildContentsJson(pack: PackMetadata, opts: { isAnimated: boolean; hasSound: boolean }): WhatsAppContentsManifest`
  - `buildPackReadme(packName: string): string`

- [ ] **Step 1: Write failing tests in `tests/ffmpegArgs.test.ts` and `tests/packManifest.test.ts`**

Test assertions to pin (including all Review Focus items):
- `clampTrimRange(0, 5, 2.3)` returns `{ start: 0, end: 2.3, duration: 2.3 }` (short video < 5s).
- `clampTrimRange(1, 20, 30, 10)` caps `duration` at `10` (`end: 11`).
- `buildAtempoChain(0.35)` returns valid stages each within `[0.5, 2.0]` whose product ≈ `0.35`; `buildAtempoChain(2.4)` chains stages whose product ≈ `2.4`.
- `buildAudioFilterGraph` when `source === 'original'` and `hasOriginalAudio === false` returns `mapAudio: null` (no `0:a` stream crash).
- `buildAudioFilterGraph` for `'chipmunk'` (`asetrate=48000*1.35,aresample=48000` + compensating `atempo`) and `'deep'` (`asetrate=48000*0.76,aresample=48000` + compensating `atempo`) + `loudnorm` toggle + `'mix'` (`amix=inputs=2:duration=first`).
- `buildMp4Command` includes `libx264`, `-preset`, `ultrafast`, `-pix_fmt`, `yuv420p`, `-movflags`, `+faststart`, `aac`, `-ar`, `48000`; for `mediaKind === 'image'` includes `-loop`, `1` and `-t`.
- `buildWebpCommand` for video includes `libwebp`, `-loop`, `0`, `fps=...`, `alphamerge` when shape is `rounded`/`circle`, and omits `alphamerge` when `square`; for image includes `-frames:v`, `1`.
- `buildOpusCommand` includes `libopus`, `-ac`, `1`, `-b:a`, `32k` (or `24k`), `aresample=48000:async=1:first_pts=0`, and `-t` ≤ `10`.
- `buildContentsJson` sets `animated_sticker_pack: true` for video and `false` for image, includes `tray_image_file: 'tray_image.png'`, `sound_file: 'sound.opus'` (omitted when `hasSound: false`), sanitizes `/` and `..` and truncates filenames ≤ 128 chars.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- --run tests/ffmpegArgs.test.ts tests/packManifest.test.ts`
Expected: FAIL with missing module errors.

- [ ] **Step 3: Implement `src/types/sticker.ts`, `src/lib/ffmpegArgs.ts`, and `src/lib/packManifest.ts`**

Keep filter construction strictly deterministic and pure (no browser DOM/FFmpeg runtime calls).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- --run tests/ffmpegArgs.test.ts tests/packManifest.test.ts`
Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/types/sticker.ts src/lib/ffmpegArgs.ts src/lib/packManifest.ts tests/ffmpegArgs.test.ts tests/packManifest.test.ts
git commit -m "feat: add sticker domain types, FFmpeg filter builders, and pack manifest"
```

---

### Task 3: Offscreen Canvas Layer Renderer (`caption.png`, `mask.png`, `matte.png`, `tray_image.png`)

**Files:**
- Create: `src/lib/canvasRenderer.ts`
- Test: `tests/canvasRenderer.test.ts`

**Interfaces:**
- Consumes: `CaptionConfig`, `StickerShape` from `src/types/sticker.ts`.
- Produces in `src/lib/canvasRenderer.ts`:
  - `wrapCaptionLines(text: string, maxCharsPerLine: number): string[]`
  - `hasCaptionContent(caption: CaptionConfig): boolean`
  - `renderCaptionOverlayPng(caption: CaptionConfig): Promise<Uint8Array | null>` (`512×512` transparent RGBA PNG, returns `null` when both top/bottom are blank)
  - `renderShapeMaskPng(shape: StickerShape): Promise<Uint8Array | null>` (`512×512` grayscale mask PNG for WebP `alphamerge`; returns `null` for `'square'`)
  - `renderCornerMattePng(shape: StickerShape, bgColor: string): Promise<Uint8Array | null>` (`512×512` transparent-center / opaque-outer-corners PNG for MP4; returns `null` for `'square'`)
  - `renderTrayIconPng(source: HTMLVideoElement | HTMLImageElement | null, bgColor: string): Promise<Uint8Array>` (`96×96` PNG for `tray_image.png`)

- [ ] **Step 1: Write failing tests in `tests/canvasRenderer.test.ts`**

Assert:
- `wrapCaptionLines` splits long text cleanly on word boundaries without exceeding line limits.
- `hasCaptionContent` returns `false` for whitespace-only inputs and `true` when top or bottom has text.
- `renderCaptionOverlayPng` returns `null` when empty, and invokes a `512×512` canvas with `strokeText` / `fillText` when populated.
- `renderShapeMaskPng('square')` and `renderCornerMattePng('square', '#0b141a')` both return `null`.
- `renderShapeMaskPng('circle')` and `renderCornerMattePng('rounded', '#0b141a')` produce `Uint8Array` PNG bytes on a `512×512` canvas.
- `renderTrayIconPng(null, '#0b141a')` produces a `96×96` fallback PNG `Uint8Array`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- --run tests/canvasRenderer.test.ts`
Expected: FAIL with missing module.

- [ ] **Step 3: Implement `src/lib/canvasRenderer.ts`**

Draw rounded-rect (`r = 96px` on `512×512`) and circle (`r = 256px`) paths cleanly using standard Canvas 2D APIs; use `even-odd` fill rule for `renderCornerMattePng` so the center cutout stays 100% transparent while only the four outer corners hold `bgColor`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- --run tests/canvasRenderer.test.ts`
Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/canvasRenderer.ts tests/canvasRenderer.test.ts
git commit -m "feat: add offscreen Canvas renderers for captions, shape masks, mattes, and tray icon"
```

---

### Task 4: Browser FFmpeg WASM Engine & Dual Export Service

**Files:**
- Create: `src/lib/ffmpegService.ts`
- Test: `tests/ffmpegService.test.ts`

**Interfaces:**
- Consumes: `src/types/sticker.ts`, `src/lib/ffmpegArgs.ts`, `src/lib/packManifest.ts`, `src/lib/canvasRenderer.ts`.
- Produces in `src/lib/ffmpegService.ts`:
  - `FFMPEG_CORE_CDNS`: `['https://unpkg.com/@ffmpeg/core@0.12.10/dist/esm', 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm']`
  - `FFmpegService` class (and default `ffmpegService` singleton) with:
    - `load(onStatus?: (msg: string) => void): Promise<void>` (lazy load with CDN fallback)
    - `terminateAndReset(): void` (cancels active run and resets instance cleanly)
    - `exportMp4(project: StickerProjectState, traySource: HTMLVideoElement | HTMLImageElement | null, onProgress?: (pct: number, stage: string) => void): Promise<ExportArtifact>`
    - `exportOfficialPackZip(project: StickerProjectState, traySource: HTMLVideoElement | HTMLImageElement | null, onProgress?: (pct: number, stage: string) => void): Promise<ExportArtifact>`

- [ ] **Step 1: Write failing tests in `tests/ffmpegService.test.ts`**

Using an injectable mock FFmpeg client adapter (so tests run fast and deterministically in Node/jsdom):
- Test CDN fallback: when first CDN throws during `toBlobURL`/`load`, second CDN (`cdn.jsdelivr.net`) is used and succeeds.
- Test animated WebP quality ladder: when pass 1 (`12 fps / q 65`) returns 650 KB (> 500 KB), service automatically retries with pass 2 (`10 fps / q 45`); if still > 500 KB retries pass 3 (`8 fps / q 28`).
- Test static WebP cap: for `mediaKind === 'image'`, steps down if > 100 KB and sets `animated_sticker_pack: false` in `contents.json`.
- Test Opus bitrate fallback: when `32k` output exceeds 256 KB, retries with `24k`.
- Test silent video (`hasOriginalAudio: false` + `source: 'original'`): skips `sound.opus` cleanly in ZIP, sets no `sound_file` in `contents.json`, and includes a non-fatal warning string in `ExportArtifact.warnings`.
- Test ZIP bundle contains `sticker.webp`, `sound.opus`, `tray_image.png`, `contents.json`, and `README.txt` (verified by reading back with `JSZip.loadAsync`).

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- --run tests/ffmpegService.test.ts`
Expected: FAIL with missing module.

- [ ] **Step 3: Implement `src/lib/ffmpegService.ts`**

Clean up virtual FS temp files in a `finally` block after every encode so repeated exports never leak WASM memory. Detect original audio track cleanly using FFmpeg log output on probe (or `<video>` metadata + FFmpeg stream probe) so muted videos never crash encoding.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- --run tests/ffmpegService.test.ts`
Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/ffmpegService.ts tests/ffmpegService.test.ts
git commit -m "feat: add lazy single-threaded FFmpeg WASM service and dual MP4/ZIP exporter"
```

---

### Task 5: Interactive Studio UI, Voice Recorder & Live WhatsApp Preview

**Files:**
- Create: `src/hooks/useVoiceRecorder.ts`
- Create: `src/components/UploadZone.tsx`
- Create: `src/components/TrimControls.tsx`
- Create: `src/components/FrameControls.tsx`
- Create: `src/components/AudioControls.tsx`
- Create: `src/components/CaptionControls.tsx`
- Create: `src/components/WhatsAppPreview.tsx`
- Create: `src/components/ExportPanel.tsx`
- Modify: `src/App.tsx`, `src/index.css`
- Test: `tests/App.test.tsx`

**Interfaces:**
- Consumes: `src/types/sticker.ts`, `src/lib/ffmpegArgs.ts`, `src/lib/ffmpegService.ts`.
- Produces: Complete responsive Studio UI:
  - Dark WhatsApp-inspired creator palette (`#0b141a` canvas, `#111b21` panels, `#202c33` elevated controls, `#00a884` / `#25d366` accent).
  - Desktop 2-column layout (tabbed controls left, sticky WhatsApp Chat Preview & Export right); Mobile responsive stack (preview top, tabbed `Clip | Frame | Audio | Text` controls below, sticky export bar).
  - `WhatsAppPreview` renders the sticker inside an authentic WhatsApp chat wallpaper/bubble with a muted-by-default sound badge, tap-to-play audio (Web Audio `GainNode` mixing live video + custom audio during editing; seamlessly switches to the exact rendered MP4 output after clicking Generate with a "Previewing final render" pill).
  - `ExportPanel` provides Primary **Generate WhatsApp Video (MP4)** and Secondary **Generate Official Pack (ZIP)** buttons, progress bar + Cancel button, mobile `navigator.share` file sharing + Download button, file size / WhatsApp compliance badges, and collapsible 3-step *Stickers → Create → Original Sound* guide.

- [ ] **Step 1: Write failing UI tests in `tests/App.test.tsx`**

Assert:
- Initial screen renders the Studio header, zero-login privacy badge ("100% in your browser · No WhatsApp login"), and video/photo upload dropzone.
- Selecting a video file > 50 MB displays the large-file advisory banner without blocking.
- Switching between `Clip`, `Frame`, `Audio`, and `Text` tabs updates visible controls; selecting `Rounded` or `Circle` shows the MP4 background-corner notice; selecting `Chipmunk` or `Deep` shows the "applied on Generate" badge.
- Typing a top caption updates the live preview text immediately.
- Export buttons and the 3-step WhatsApp import guide render clearly.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- --run tests/App.test.tsx`
Expected: FAIL because components are not yet built.

- [ ] **Step 3: Implement `useVoiceRecorder.ts`, all 7 UI components, `src/index.css`, and `src/App.tsx`**

Ensure:
- `useVoiceRecorder` negotiates `audio/webm;codecs=opus` → `audio/webm` → `audio/mp4`, stops cleanly at `maxDuration`, displays live RMS bars via `AnalyserNode`, and handles denied mic permissions gracefully with a clear inline message.
- All Object URLs (`URL.createObjectURL`) are properly revoked on media replacement/unmount to prevent mobile memory leaks.
- Every interactive control has accessible labels, keyboard support, and touch-friendly tap targets (≥ 40px).

- [ ] **Step 4: Run full test suite and production build**

Run: `npm test -- --run; npm run build`
Expected: All tests PASS and `vite build` succeeds with zero TypeScript errors.

- [ ] **Step 5: Commit**

```bash
git add src/ tests/App.test.tsx
git commit -m "feat: build interactive WhatsApp Sound Sticker Studio UI and live chat preview"
```

---

### Task 6: Verification, GitHub Push & Live GitHub Pages Deployment

**Files:**
- Modify: `README.md` (concise project overview, live GitHub Pages URL, and local dev commands)

**Interfaces:**
- Produces: Verified production build pushed to `https://github.com/Syntax166/Whatsapp-Sticker` (`main`) triggering GitHub Actions deployment to `https://syntax166.github.io/Whatsapp-Sticker/`.

- [ ] **Step 1: Write concise `README.md` with live link and GitHub Pages instructions**

Include live URL `https://syntax166.github.io/Whatsapp-Sticker/`, feature overview, privacy note (100% browser-side, no WhatsApp login), and local dev commands (`npm install`, `npm run dev`, `npm test`, `npm run build`).

- [ ] **Step 2: Run full test suite, typecheck, and production build**

Run: `npx tsc --noEmit; npm test -- --run; npm run build`
Expected: Zero TS errors, all unit & UI tests pass, clean `dist/` output with relative asset URLs.

- [ ] **Step 3: Verify built app in live browser preview (`npm run preview`)**

Start `npm run preview` on a local port and inspect via browser subagent (desktop + mobile viewport) to verify zero console errors, clean layout, interactive tabs, and upload/preview flows.

- [ ] **Step 4: Commit and push to `origin main`**

```bash
git add README.md
git commit -m "docs: add README with live GitHub Pages URL and usage guide"
git push -u origin main
```

- [ ] **Step 5: Verify GitHub Pages deployment status**

Check whether GitHub Pages is enabled for `Syntax166/Whatsapp-Sticker` (Actions workflow runs on push to `main`). If GitHub Pages Source isn't yet set to "GitHub Actions" in repo Settings, give the user the exact 2-click link (`https://github.com/Syntax166/Whatsapp-Sticker/settings/pages`) to flip Source → **GitHub Actions** and confirm the live URL `https://syntax166.github.io/Whatsapp-Sticker/`.
