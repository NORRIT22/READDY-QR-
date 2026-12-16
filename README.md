# Readdy

**A contextual reading and translation platform.**

Readdy is a browser-based reader for English and French documents with Arabic contextual translation, vocabulary saving, speech, PDF/DOCX/TXT/image import, and OCR.

## Brand identity

Readdy's approved visual identity uses the dark navy `#080E21` with a lime-green star mark. The official 192px and 512px WebP app icons are used consistently by the app header, home hero and favicon. A full-bleed maskable SVG wraps the official 512px icon for adaptive PWA installation; it is included in the offline cache. Light and dark interface accents are derived from the same navy/lime palette.

## Install the app

Readdy is installable as a Progressive Web App on supported browsers. When the browser exposes an installation prompt, use the **تثبيت** button in the app header. On iPhone or iPad, open the browser Share menu and choose **Add to Home Screen**. The install experience depends on the browser and operating system; the app remains usable as a normal website when installation is unavailable.

## Reading memory and resume

Readdy automatically saves the extracted content of opened documents and the reading position in browser IndexedDB on the current device. It records the current page and relative position, and may also save the last selected word as a navigation anchor. Scroll checkpoints are written automatically; **حفظ المكان** saves immediately. The home screen lists the six most recent documents for resuming. Up to 15 documents are retained, and each can be deleted individually or the entire local history cleared. The original uploaded file is not retained; only extracted reading content is stored. This data stays in the current browser profile and is not synchronized or uploaded to a server. Clearing browser data, private browsing, or storage eviction may remove it.

## French book library

The French library starts with 50 curated titles and can add up to 1,000 more French-language works from the Gutendex catalogue. It requests entries marked as not restricted by U.S. copyright status and keeps the additional catalogue in the current browser for seven days. The library fetches metadata and opens available HTML or plain-text editions directly in Readdy's main reader; it does not package 1,000 full-text books in the app download. If a title is not available as a readable text edition, it is not added to the expanded reader catalogue.

Project Gutenberg determines copyright status under U.S. law only. Users outside the United States must check their own country's rules before downloading, reusing, or redistributing a title. See [Project Gutenberg's copyright policy](https://www.gutenberg.org/policy/permission.html).

## Offline setup

1. Open the published site while connected to the internet.
2. Allow the service worker to install. If prompted by the app, reload once.
3. Open **Translation settings** and choose **Download local engines**.
4. Keep the page open while both language models download and their translation smoke tests finish.
5. In Translation settings, use **إكمال تجهيز ملفات القراءة دون اتصال** to retry missing reading/OCR resources, then run **Check offline readiness**. The check verifies the shell, OCR/runtime resources, both model file sets, and actual English and French inference with remote model downloads disabled.
6. Switch the browser to offline mode and reopen the app to verify the local workflow.

The app shell and reading/OCR resources are cached by the service worker. Translation models are cached separately by Transformers.js in the browser Cache API. Browser storage may be cleared or evicted, so rerun the readiness check after clearing site data or changing browsers.

## Local translation models, attribution and licence

Readdy uses two specialist ONNX translation models rather than one large multilingual model:

- [OptimaMT/en-ar](https://huggingface.co/OptimaMT/en-ar) — English to Arabic; repository size approximately 122 MB.
- [OptimaMT/fr-ar](https://huggingface.co/OptimaMT/fr-ar) — French to Arabic; repository size approximately 119 MB.
- Runtime: [Transformers.js 3.x](https://huggingface.co/docs/transformers.js), ONNX Runtime Web, Q8 configuration.
- The model inputs are prefixed with the required Arabic target token `>>ara<<`.
- The model cards identify the weights as **CC BY 4.0**. Credit the University of Helsinki OPUS-MT project and OptimaMT's ONNX export/decoder modification, and retain the licence and attribution notices when redistributing the models or derivatives. See the [Creative Commons Attribution 4.0 licence](https://creativecommons.org/licenses/by/4.0/).

The two repositories total roughly 241 MB before runtime/cache overhead; leave at least 600 MB free for the models and runtime. The Translation settings screen also provides **حذف المحركين وتحرير المساحة** to remove both downloaded model files from this browser; the app switches back to Balanced mode and reloads to release in-memory weights. You can download the models again later. Model files are downloaded by each user into their own browser storage. They are not bundled into the Git repository or GitHub Pages deployment. The French and English models are separate; Readdy only exposes these two source-language pairs. Translation is automatic, can vary with context and text quality, and is not certified translation. The model architecture translates phrases and sentences but does not provide exact word-to-token alignment.

## Vocabulary backup and accessibility

- Export saved words as a portable JSON backup and restore them from the vocabulary drawer. Import validates the format, file size and entry count, filters unsupported languages, and merges entries without overwriting existing words.
- JSON backups are limited to 16 MB and 5,000 entries. For very large collections, CSV export remains available.
- Existing saved entries are normalized on startup. Duplicate and over-limit import entries are reported.
- Each rendered page contributes one tab stop to the word reader. Use the arrow keys to move between words, Home/End to jump within a page, and Enter/Space to open a word. Visible focus styling is provided for keyboard navigation.

DOCX parsing first attempts to retain heading levels, paragraphs, numbered/bulleted lists, and table rows. If that conversion is unavailable or produces no readable structure, Readdy falls back to plain-text extraction. The reader does not reproduce Word page layout or embedded document images exactly.

## Supported files

- PDF
- DOCX
- TXT
- PNG, JPG/JPEG, WEBP, BMP

OCR uses Tesseract.js with English and French trained data. PDF, DOCX, OCR, fonts, and app-shell resources need to be loaded/cached once while online before offline use. Large or scanned documents may require substantial device memory.

## Translation engine preference

The default **Balanced** mode uses the online translation providers while connected and the two local OptimaMT models while offline. Choose **Local-first** in Translation settings to keep selected text on-device whenever both models are installed, even while online. In either mode, an explicitly configured Gemini key takes priority while connected; if online providers fail, downloaded local models are attempted before the built-in dictionary fallback.

Changing the mode is saved in this browser. Local-first requires both language models to be downloaded and to pass the offline inference check. If they are missing, Readdy uses online providers temporarily when connected.

## Privacy

Local OptimaMT inference runs in the browser after both models are downloaded. In Balanced mode, the selected word, nearby phrase, and sentence are sent to online translation providers while connected; in Local-first mode they are processed by the downloaded local model instead. When an online request fails, Readdy attempts local inference if the models are installed. Optional Gemini analysis uses `gemini-3.5-flash-lite` and sends the selected word and its sentence to Google only when the user explicitly configures a personal API key. The key is kept in the current browser session, not in the site files. Do not enter shared API keys or process confidential documents unless the relevant service and privacy terms are acceptable.

## Development

This is a static web app. Serve it over HTTPS or localhost; opening `index.html` directly as a `file://` URL does not support service workers.

Built by [NORRIT22](https://github.com/NORRIT22).

## Icons

`icons.woff2` is a subset of Google Material Symbols Outlined (Apache License 2.0), self-hosted so icons do not depend on Google Fonts. A new icon name must be added to the subset before use.
