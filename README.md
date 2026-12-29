# Sound Sticker Studio

Create **WhatsApp Sound Stickers** (animated or static stickers with tap-to-play audio) from your own videos or photos — **100% in your browser, with zero WhatsApp account login**.

- **Live App (GitHub Pages):** https://syntax166.github.io/Whatsapp-Sticker/

## Features

- **100% Private & Account-Free:** Runs single-threaded FFmpeg WebAssembly (`@ffmpeg/core`) locally in your browser. Your videos and voice recordings never leave your device, and no WhatsApp account linking is required.
- **Video & Photo Support:** Trim clips up to 10s (with a 5s WhatsApp sweet-spot preset), or pair any static photo with custom audio.
- **512×512 Square Framing:** Pan & zoom **Fill**, **Fit + Blur**, or **Fit + Solid Color**, plus **Square**, **Rounded**, and **Circle** shapes.
- **Voice & Sound Tools:** Keep original video audio, **record your own voiceover** directly in the browser, or **upload an audio file** (with start-offset trimming and replace/mix toggle). Includes volume boost, loudness normalization, playback speed (`0.75×`–`1.5×`), and fun voice pitch effects (`Chipmunk`, `Deep`).
- **WYSIWYG Meme Captions:** Top & bottom captions with full emoji support, colors, and bold outlines.
- **Interactive WhatsApp Preview:** Preview how your sticker looks in a WhatsApp chat bubble — muted by default until tapped.
- **Dual Export:**
  - **WhatsApp-Ready MP4** (`512×512`, H.264 `yuv420p` + AAC) for WhatsApp's built-in **Stickers → Create → Original Sound** flow (supports mobile Web Share API for one-tap saving).
  - **Official Sound Sticker Pack ZIP** (`sticker.webp` ≤ 500 KB animated / ≤ 100 KB static + mono Ogg Opus `sound.opus` ≤ 256 KB + `96×96` `tray_image.png` + `contents.json`).

## Local Development

```bash
npm install
npm run dev
```

Run tests and production build:

```bash
npm test -- --run
npm run build
```

## Deploying on GitHub Pages

This repo includes `.github/workflows/deploy.yml`, which automatically tests, builds, and deploys to GitHub Pages on every push to `main`. In your repository **Settings → Pages**, make sure **Source** is set to **GitHub Actions**.
