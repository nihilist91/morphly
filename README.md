# Morphly — turn anything into anything

An offline Android toolbox in the spirit of PDF24 and iLovePDF, with one big difference: **every conversion runs on the phone**. There's no account, no server and no upload, so your files never leave the device unless you share them.

It's built with Expo SDK 58 / React Native 0.88 and uses the same stack and conventions as [Ledgerly](https://github.com/nihilist91/ledgerly): Expo Router, SQLite, zustand, AR / FR / EN with RTL, and a GitHub Actions APK pipeline with Telegram delivery.

## What it does

**51 tools in 6 groups**

| PDF | Images | Data | Docs | Files & ZIP | Utilities |
|---|---|---|---|---|---|
| **Smart scan** (edge detection, perspective fix, cleanup) · **Searchable PDF (OCR)** · **PDF → Word** · **PDF → Excel** · Merge · Split · Extract · Remove · **Organize** (thumbnails: reorder/rotate/duplicate/delete) · Rotate · **Compress** (lossless / recommended / extreme) · PDF → JPG/PNG · Images → PDF · **Scan → PDF** · Stamp & watermark (CONFIDENTIEL, COPIE, PAYÉ…) · Page numbers · **Sign** (drawn, vector, saved signatures) · Protect (AES-256) · Unlock · Pages per sheet (2/4-up) · **Fix double-sided scan** · Reverse · Properties · Flatten form | Convert (HEIC/WEBP/PNG/JPG) · Compress · Resize (%, width, exact, passport 35×45) · Crop (1:1, 4:5, 16:9, A4…) · Rotate & flip · **Remove GPS/EXIF** | Spreadsheet convert (Excel ⇄ CSV ⇄ JSON ⇄ ODS ⇄ HTML ⇄ Markdown) · **Excel → UNL** (Informix / TGR transfers) · Excel → PDF · JSON formatter | Word → PDF · Word → text/HTML · **Image → text (OCR)** · Text/Markdown/HTML/JSON → PDF · **Write a PDF** (Arabic OK) · Text toolbox | Create ZIP (**AES-256 or ZipCrypto password**) · Extract ZIP (password-aware) · **Batch rename** | **Open from a link** · **Drive & cloud** · QR maker (link, Wi-Fi, contact…) · QR & barcode scanner · **Montant en lettres** (FR/AR/EN, cheque style) · Unit converter · Checksums (MD5…SHA-512 + verify) · Base64 / data URI |

**The parts that make it more than a list of tools**

- **Open any file.** Pick a file, or share one into Morphly from WhatsApp, Gmail, Files or anywhere else, and it lists every tool that accepts it.
- **Drive & cloud.** Files from Google Drive, OneDrive, Dropbox or Nextcloud open through Android's picker. Paste (or share) a **link** — Drive, Docs/Sheets/Slides (exported as PDF, DOCX, XLSX…), Dropbox, OneDrive, SharePoint, GitHub or any direct URL — and Morphly downloads it and suggests what to do. Results go back to Drive with Share → Drive. That link download is the only time the app goes online.
- **Continue with…** Every result suggests the next step (merge → compress → protect). You can save the chain as a **recipe**.
- **Recipes.** These are multi-step pipelines you run in one tap. Five come built in: *Photos → compact PDF*, *Photos ready to share (no GPS)*, *Archive copy (COPIE + page numbers)*, *Excel → numbered PDF* and *2 pages per sheet*.
- **OCR everywhere.** ML Kit text recognition runs on the phone, with the model bundled so it works offline from the first launch. Scans become searchable: an invisible text layer is placed exactly over the words, so you can select and copy them. The same OCR powers PDF/scan/photo → Word (titles and paragraphs kept) and → Excel (tables rebuilt from word positions, numbers like `1 250,50` become real numbers). OCR reads Latin script only (French, English…), not Arabic yet.
- **Home-screen widget.** One row with Scan, Open, Link and QR. Scan goes straight to the camera.
- **History.** Every output is kept: share it again, save it to a phone folder, or feed it into another tool. Files are cleaned automatically after 1, 7 or 30 days, or never.
- **Remembers you.** Each tool remembers its last options (never passwords). You can pin your favourites, and recently used tools come first.
- **Smart details.**
  - Encrypted PDFs prompt for their password and keep going.
  - Phone photos with an EXIF rotation come out upright in the PDF.
  - Text-only PDFs stay vector when you compress them; only scans are rasterized, so file sizes don't grow.
  - French `;` CSVs and `1250,50` decimals are read correctly.
  - Excel dates come out exact, with no timezone drift.
  - Files can be exported as Windows-1252 for old systems.

## Project layout

```
src/
  engine/      pure TypeScript — testable in Node, no React Native
    pdf.ts       @cantoo/pdf-lib: merge/split/rotate/n-up/watermark/sign/encrypt…
    data.ts      SheetJS: Excel/CSV/JSON/UNL/HTML/MD, exact dates
    text.ts      Markdown (marked), Word (mammoth), print-ready HTML, text tools
    archive.ts   fflate zip/unzip (zip-slip safe)
    qr.ts png.ts QR codes → SVG/PNG (own tiny PNG encoder), EXIF orientation
    words.ts     amounts in words FR/AR/EN
    units.ts ranges.ts bytes.ts
  platform/    the phone: expo-file-system, pickers, image-manipulator, PdfRenderer, expo-print
  tools/       catalog.ts (single source of truth: options, inputs, chaining) · runners.ts · pipeline.ts
  app/         Expo Router screens (tabs: Tools, Recipes, History, Settings + tool/organize/sign/qr/scan/…)
  components/  UI kit (ported from Ledgerly), OptionsForm, ResultPanel, SignaturePad…
  db/ store/ i18n/ theme/
```

Native pieces:

- `modules/morphly-native` is our own small Expo module (Kotlin). It wraps ML Kit text recognition and Google's document scanner (Play services).
- `react-native-android-widget` provides the home-screen widget.

- `react-native-pdf-thumbnail` renders pages with Android's PdfRenderer. It is patched in `patches/` so it can render above 72 dpi.
- `expo-print` turns HTML into PDF (Word, Excel, Markdown).
- `expo-image-manipulator` handles image work.
- `expo-camera` reads barcodes.
- `expo-sharing` handles receiving shares from other apps.

## Develop

```bash
npm install            # applies patches/ automatically
npm test               # engine + catalog + i18n tests (Node, used in CI)
npm run test:local     # end-to-end tool runs on real files (needs ImageMagick, poppler, LibreOffice, Tesseract)
npx tsc --noEmit && npx expo lint
npx expo run:android   # dev build (Expo Go can't load the native PDF renderer)
```

## Build the APK (same as Ledgerly)

One time, on your PC:

```bash
npx eas-cli@latest login
npx eas-cli@latest init                     # writes extra.eas.projectId into app.json → commit it
npx eas-cli@latest credentials -p android   # "Set up a new keystore" → stored on Expo
```

GitHub repo → *Settings → Secrets → Actions*:

| Secret | Use |
|---|---|
| `EXPO_TOKEN` | required — expo.dev → Account settings → Access tokens |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | optional — the APK arrives in Telegram. The chat id is your **numeric user id**, not your phone number: press Start in your bot, then read it from `https://api.telegram.org/bot<TOKEN>/getUpdates` |
| `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_TO` | optional — Gmail app password, download link by email |

Every push to `main` type-checks, lints, runs the tests and builds the JS bundle. It then builds a signed APK on the runner (no EAS queue, no build credits), publishes a GitHub Release and sends it to you.

## Privacy

- **Permissions:** the camera (for document scanning and QR codes) and vibration, nothing else. The photo picker needs no permission.
- **Blocked permissions:** microphone, media/storage and overlay are explicitly blocked.
- **Saving files:** saving to the phone goes through the system folder picker (Storage Access Framework).

## Ideas for next versions

- Arabic OCR (Tesseract `ara` model, opt-in download).
- Browse your Google Drive inside the app and auto-upload results (Google Sign-In).
- PDF → PowerPoint.
- Compare two PDFs.
- Fill PDF forms field by field.
