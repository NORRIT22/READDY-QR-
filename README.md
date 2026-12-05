# Readdy

**A contextual reading and translation platform.**

Readdy is a browser-based reader for English and French documents with Arabic contextual translation, vocabulary saving, speech, PDF/DOCX/TXT/image import, and OCR.

## Install the app

Readdy is installable as a Progressive Web App on supported browsers. When the browser exposes an installation prompt, use the **تثبيت** button in the app header. On iPhone or iPad, open the browser Share menu and choose **Add to Home Screen**. The install experience depends on the browser and operating system; the app remains usable as a normal website when installation is unavailable.

## Offline setup

1. Open the published site while connected to the internet.
2. Allow the service worker to install. If prompted by the app, reload once.
3. Open **Translation settings** and choose **Download local translation engine**.
4. Keep the page open until the model download and initialization finish.
5. Use **Check offline readiness**. Then test by switching the browser to offline mode and reopening the app.

The app shell and supported reading assets are cached by its service worker. The local NLLB-200 model is cached separately by Transformers.js in the browser Cache API. The current reader supports English/French to Arabic translation. The model supports many more languages, but the UI does not expose all of them. The readiness check verifies the active service-worker cache version, the expected OCR/runtime assets, the model files, and an actual local inference rather than only checking whether storage APIs exist.

## Local translation model and license

- Model: [Xenova/nllb-200-distilled-600M](https://huggingface.co/Xenova/nllb-200-distilled-600M)
- Runtime: [Transformers.js](https://huggingface.co/docs/transformers.js)
- Browser quantization: Q8.
- Approximate model weight download: about 900 MB, excluding tokenizer/runtime assets; actual transfer and storage size can vary.
- License: CC BY-NC 4.0 (non-commercial use only). Review the model card and license before commercial distribution.

The model is downloaded by each user to their own browser storage. It is not bundled into the Git repository or GitHub Pages deployment. Browser storage can be cleared or evicted by the browser or the user, so keep the readiness check available and repeat the download if the model files are removed.

## Vocabulary backup and accessibility

- JSON backups are limited to 16 MB and 5,000 entries. The app checks the generated backup size before downloading it; use CSV when a very large vocabulary needs spreadsheet export.
- Existing valid saved entries are normalized on startup. Imports merge without replacing existing entries and clearly report duplicates or entries skipped at the maximum capacity.
- Each rendered page contributes one tab stop to the word reader. Use the arrow keys to move between words, Home/End to jump within a page, and Enter/Space to open a word.

- Export the saved vocabulary as a portable JSON backup and restore it later from the vocabulary drawer. Import validates the backup format, limits file size and entry count, filters unsupported languages, and merges entries without overwriting existing words.
- CSV export remains available for spreadsheets.
- Selectable words can be activated by mouse, Enter, or Space from the keyboard. Visible focus styling is provided for keyboard navigation.

DOCX parsing first attempts to retain heading levels, paragraphs, numbered/bulleted lists, and table rows. If that conversion is unavailable or produces no readable structure, Readdy falls back to plain-text extraction. The reader does not reproduce Word page layout or embedded document images exactly.

## Supported files

- PDF
- DOCX
- TXT
- PNG, JPG/JPEG, WEBP, BMP

OCR uses Tesseract.js with English and French trained data. PDF, DOCX, OCR, fonts, and app-shell resources need to be loaded/cached once while online before offline use. Large or scanned documents may require substantial device memory.

## Privacy

Local model inference runs in the browser after model download. The local model is the primary translation engine after installation; if it fails while the device is online, the app may fall back to external translation providers. Before installation, the selected word, nearby phrase, and sentence are sent to online translation providers when connected. Optional Gemini analysis uses `gemini-3.5-flash-lite` and sends the selected word and its sentence to Google only when the user explicitly configures a personal API key. The key is kept in the current browser session, not in the site files. Do not enter shared API keys or process confidential documents unless the relevant service and privacy terms are acceptable.

## Development

This is a static web app. Serve it over HTTPS or localhost; opening `index.html` directly as a `file://` URL does not support service workers.

Built by [NORRIT22](https://github.com/NORRIT22).
