import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
const manifest = JSON.parse(readFileSync(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));

const scripts = [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
  .map(match => match[1]).filter(source => source.trim());
assert.equal(scripts.length, 2, 'Expected two application inline scripts');
scripts.forEach((source, i) => {
  try { new Function(source); }
  catch (error) { throw new Error('Inline script ' + (i + 1) + ' syntax error: ' + error.message); }
});

const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map(match => match[1]);
assert.deepEqual([...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))], [], 'Duplicate HTML IDs detected');

const swVersion = sw.match(/const VERSION = ["']([^"']+)["']/)?.[1];
const htmlVersion = html.match(/const assetCacheName=["']([^"']+)["']/)?.[1];
assert.ok(swVersion, 'Missing service-worker cache version');
assert.equal(htmlVersion, swVersion + '-assets', 'HTML and service-worker cache versions must match');
const remoteBlock = sw.match(/const REMOTE = \[([\s\S]*?)\];/)?.[1] ?? '';
const remoteUrls = [...remoteBlock.matchAll(/["'](https:\/\/[^"']+)["']/g)].map(match => match[1]);
const readinessBlock = html.match(/const requiredAssets\s*=\s*\[([\s\S]*?)\];/)?.[1] ?? '';
for (const url of remoteUrls) assert.ok(readinessBlock.includes(url), 'Offline readiness omits: ' + url);
assert.ok(sw.includes('"fonts.gstatic.com"'), 'Font binaries must be cacheable');
assert.ok(sw.includes('req.mode === "navigate"'), 'Navigation should refresh from network');
assert.ok(sw.includes('return cached || fresh || Response.error()'), 'Navigation errors should fall back to cached shell');
assert.ok(sw.includes('"./icon-maskable.svg"'), 'Maskable icon must be cached');
assert.ok(html.includes('new URL(asset,location.href).href'), 'Relative offline assets must be resolved to the app base URL');
assert.equal(new URL('./index.html', 'https://example.github.io/reeddy/').href, 'https://example.github.io/reeddy/index.html');

assert.ok(html.includes("addEventListener('beforeinstallprompt'"), 'PWA install prompt handler missing');
assert.ok(html.includes("addEventListener('appinstalled'"), 'PWA installed handler missing');
assert.ok(html.includes('async function installApp()'), 'PWA install action missing');
assert.ok(html.includes('install-label'), 'PWA install control must support small screens');
assert.ok(html.includes('<link rel="icon" href="./icon.svg"'), 'Favicon must use Readdy icon');
assert.ok(manifest.name && manifest.start_url && manifest.scope && manifest.display, 'PWA manifest incomplete');
assert.ok(manifest.icons.some(icon => icon.sizes === '192x192') && manifest.icons.some(icon => icon.sizes === '512x512'), 'PWA icon sizes missing');
assert.ok(manifest.icons.some(icon => icon.src === './icon-maskable.svg' && icon.purpose === 'maskable'), 'Maskable icon missing from manifest');

assert.ok(html.includes('function docxHtmlBlocks(markup)'), 'Structured DOCX extraction missing');
assert.ok(html.includes('mammoth.convertToHtml'), 'DOCX HTML conversion missing');
assert.ok(html.includes("el.querySelectorAll('tr')"), 'DOCX table extraction missing');
assert.ok(html.includes('walkList(el)'), 'DOCX list extraction missing');
assert.ok(html.includes('Math.min(depth*24,96)'), 'Nested DOCX list indentation missing');
assert.ok(html.includes('mammoth.extractRawText'), 'DOCX plain-text fallback missing');
assert.ok(html.includes("n.endsWith('.pdf')") && html.includes("n.endsWith('.docx')") && html.includes("n.endsWith('.txt')"), 'PDF/DOCX/TXT support missing');
assert.ok(html.includes('isImage='), 'Image OCR support missing');
assert.ok(html.includes('MAX_FILE_BYTES=25*1024*1024'), '25 MB file-size guard missing');

assert.ok(html.includes("LOCAL_MODEL_IDS={en:'OptimaMT/en-ar',fr:'OptimaMT/fr-ar'}"), 'Both OptimaMT model IDs must be configured');
assert.ok(html.includes("pipe('>>ara<< '+input,{max_new_tokens:256})"), 'OPUS-MT Arabic target prefix missing');
assert.ok(html.includes("dtype:'q8'"), 'Q8 quantization missing');
assert.ok(html.includes("disable_quant_qdq:'1'"), 'Merged decoder optimization missing');
assert.ok(html.includes("await getLocalTranslator('en')") && html.includes("await getLocalTranslator('fr')"), 'Both translation pipelines must be downloaded');
assert.ok(html.includes('600*1024*1024'), '600 MB storage guard missing');
assert.ok(html.includes('caches.delete(LEGACY_NLLB_CACHE)'), 'Old model cache cleanup missing');
assert.ok(!html.includes("source_label:'NLLB محلي"), 'Legacy NLLB output must not be presented');
assert.ok(html.includes('CC BY 4.0'), 'Model licence must be disclosed');
assert.ok(readme.includes('OptimaMT/en-ar') && readme.includes('OptimaMT/fr-ar'), 'README must document both models');
assert.ok(readme.includes('University of Helsinki OPUS-MT'), 'Model attribution missing');

const downloaderStart = html.indexOf('async function downloadLocalTranslator(){');
const downloaderEnd = html.indexOf('\nif(localModelInstalled())', downloaderStart);
const downloader = html.slice(downloaderStart, downloaderEnd);
assert.ok(downloaderStart >= 0 && downloaderEnd > downloaderStart, 'Downloader source not found');
assert.ok(downloader.indexOf("translateLocalText('Hello.','en')") < downloader.indexOf("store.set(LOCAL_MODEL_FLAG,'true')"), 'English smoke test must precede readiness');
assert.ok(downloader.indexOf("translateLocalText('Bonjour.','fr')") < downloader.indexOf("store.set(LOCAL_MODEL_FLAG,'true')"), 'French smoke test must precede readiness');

assert.ok(html.includes('function localHybrid'), 'Local contextual translation missing');
assert.ok(html.includes('translateLocalText(phrase,lang)'), 'Context phrase must be translated locally');
assert.ok(html.includes('translation_ar:phraseTranslation||sentenceTranslation'), 'Local result must not fake word alignment');
assert.ok(html.includes('function localPhrase(sent,w,tokenIndex=-1)'), 'Clicked-occurrence phrase extraction missing');
assert.ok(html.includes('occurrenceIndex=Math.max(0,toks.indexOf(el))'), 'Cache must distinguish repeated word positions');
assert.ok(html.includes('function rememberTranslation(key,rec)'), 'Bounded translation cache helper missing');
assert.ok(html.includes('while(S.cache.size>150)'), 'Translation cache must be bounded');
assert.ok(html.includes('function normalizeVocabulary(items)'), 'Vocabulary normalization missing');
assert.ok(html.includes('MAX_VOCAB_ITEMS=5000') && html.includes('MAX_BACKUP_BYTES=16*1024*1024'), 'Vocabulary/backup limits missing');
assert.ok(html.includes('function exportBackup()') && html.includes('async function importBackup(file)'), 'JSON backup and restore missing');
assert.ok(html.includes('blob.size>MAX_BACKUP_BYTES'), 'Backup export size check missing');
assert.ok(html.includes("data?.format!=='readdy-vocabulary-backup'"), 'Backup schema validation missing');
assert.ok(html.includes('vocabImportInput'), 'Backup import control missing');

assert.ok(html.includes("s.setAttribute('role','button')"), 'Selectable words need button semantics');
assert.ok(html.includes("e.key==='Enter'||e.key===' '"), 'Selectable words need keyboard activation');
assert.ok(html.includes("if(e.key==='ArrowRight')next="), 'Word navigation needs arrow keys');
assert.ok(html.includes('.wt:focus-visible'), 'Visible keyboard focus style missing');
assert.ok(html.includes("const firstWord=body.querySelector('.wt');if(firstWord)firstWord.tabIndex=0"), 'Word reader needs roving tabindex');
assert.ok(html.includes('models/gemini-3.5-flash-lite:generateContent'), 'Gemini Flash-Lite model ID missing');
assert.ok(!html.includes('models/gemini-2.5-flash:generateContent'), 'Obsolete Gemini model ID remains');
assert.ok(html.includes("addEventListener('online'"), 'Online state listener missing');
assert.ok(html.includes("addEventListener('offline'"), 'Offline state listener missing');

function extractFunction(source, signature) {
  const start = source.indexOf(signature);
  assert.notEqual(start, -1, 'Function not found: ' + signature);
  const open = source.indexOf('{', start);
  let depth = 0, quote = null, escaped = false;
  for (let i = open; i < source.length; i++) {
    const char = source[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\\\') escaped = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === "'" || char === '"' || char === '\u0060') { quote = char; continue; }
    if (char === '{') depth++;
    else if (char === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error('Unclosed function: ' + signature);
}

/* Translation engine selection policy */
const localPolicy = new Function('return (' + extractFunction(html, 'function shouldUseLocalModel(installed,online,mode,preferGemini)') + ');')();
assert.equal(localPolicy(true, true, 'balanced', false), false, 'Balanced mode uses online engines while connected');
assert.equal(localPolicy(true, false, 'balanced', false), true, 'Balanced mode uses local engines offline');
assert.equal(localPolicy(true, true, 'local', false), true, 'Local-first mode uses local engines while online');
assert.equal(localPolicy(true, true, 'local', true), false, 'Explicit Gemini overrides local-first online');
assert.equal(localPolicy(false, true, 'local', false), false, 'Local mode must not claim unavailable models');

const cachedPolicy = new Function('return (' + extractFunction(html, 'function shouldUseCachedTranslation(cached,online,mode,preferGemini)') + ');')();
const localCache = { source_label: 'OptimaMT المحلي — دون اتصال' };
const onlineCache = { source_label: 'Google + سياق' };
const geminiCache = { source_label: 'Gemini AI' };
assert.equal(cachedPolicy(localCache, true, 'balanced', false), false, 'Balanced online mode bypasses cached local results');
assert.equal(cachedPolicy(localCache, true, 'local', false), true, 'Local-first reuses cached local results');
assert.equal(cachedPolicy(onlineCache, true, 'balanced', false), true, 'Balanced mode reuses cached online results');
assert.equal(cachedPolicy(localCache, true, 'balanced', true), false, 'Gemini preference bypasses cached local results');
assert.equal(cachedPolicy(geminiCache, true, 'balanced', true), true, 'Gemini preference may reuse cached Gemini results');

assert.ok(html.includes('function setTranslationMode(value)'), 'Translation preference handler missing');
const setMode = new Function('store', '$', 'S', 'toast', 'K', 'return (' + extractFunction(html, 'function setTranslationMode(value)') + ');')(
  { set: (_key, value) => { globalThis.__savedMode = value; return true; } },
  () => ({ value: 'balanced' }),
  { translationMode: 'balanced' },
  message => { globalThis.__modeToast = message; },
  { mode: 'test-translation-mode' }
);
setMode('local');
assert.equal(globalThis.__savedMode, 'local', 'Translation preference must persist');
assert.equal(globalThis.__modeToast.includes('المحلي أولاً'), true, 'Local-first selection must be acknowledged');
delete globalThis.__savedMode;
delete globalThis.__modeToast;
assert.ok(html.includes('const preferGemini=S.gem.trim().length>10&&navigator.onLine'), 'Configured Gemini must be preferred online');
assert.ok(html.includes('const preferLocal') === false, 'No stale local-preference variable should remain');
assert.ok(html.includes('const preferGemini=S.gem.trim().length>10&&navigator.onLine'), 'Gemini preference flag missing');
assert.ok(html.includes("if(localModelInstalled()){\\n   try{\\n    const localResult=await localHybrid"), 'Online failure must fall back to local inference');

/* Model cache completeness */
const cacheStatus = new Function('return (' + extractFunction(html, 'function localModelCacheStatus(cacheKeys,modelId)') + ');')();
const cacheReady = new Function('return (' + extractFunction(html, 'function localModelCacheReady(status)') + ');')();
const mockModelCache = modelId => [
  'https://huggingface.co/' + modelId + '/resolve/main/config.json',
  'https://huggingface.co/' + modelId + '/resolve/main/generation_config.json',
  'https://huggingface.co/' + modelId + '/resolve/main/tokenizer.json',
  'https://huggingface.co/' + modelId + '/resolve/main/onnx/encoder_model_quantized.onnx',
  'https://huggingface.co/' + modelId + '/resolve/main/onnx/decoder_model_merged_quantized.onnx'
];
assert.ok(cacheReady(cacheStatus(mockModelCache('OptimaMT/en-ar'), 'OptimaMT/en-ar')), 'English model cache complete');
assert.ok(cacheReady(cacheStatus(mockModelCache('OptimaMT/fr-ar'), 'OptimaMT/fr-ar')), 'French model cache complete');
assert.equal(cacheReady(cacheStatus(mockModelCache('OptimaMT/en-ar').slice(0, 4), 'OptimaMT/en-ar')), false, 'Missing decoder means incomplete model');
assert.equal(cacheReady(cacheStatus(mockModelCache('OptimaMT/en-ar'), 'OptimaMT/fr-ar')), false, 'English cache cannot satisfy French readiness');

/* OPUS-MT target token */
const localTranslate = new Function('getLocalTranslator', 'return (' + extractFunction(html, 'async function translateLocalText(text,lang)') + ');')(
  async lang => async (input, options) => [{ translation_text: lang + ':' + input }]
);
assert.equal(await localTranslate('Bonjour.', 'fr'), 'fr:>>ara<< Bonjour.', 'OPUS-MT must receive its Arabic target token');
assert.equal(await localTranslate('', 'en'), '', 'Empty text should not run inference');

/* Repeated-word context extraction */
const WORD = /[\\p{L}\\p{N}]+(?:['’-][\\p{L}\\p{N}]+)*/gu;
const localPhrase = new Function('WORD', 'return (' + extractFunction(html, 'function localPhrase(sent,w,tokenIndex=-1)') + ');')(WORD);
const repeatedSentence = 'She saw the dog, and she saw the cat.';
const repeatedWords = [...repeatedSentence.matchAll(WORD)].map((m, i) => m[0].toLowerCase() === 'saw' ? i : -1).filter(i => i >= 0);
const contexts = repeatedWords.map(i => localPhrase(repeatedSentence, 'saw', i));
assert.equal(repeatedWords.length, 2, 'Test sentence must contain two repeated words');
assert.notEqual(contexts[0], contexts[1], 'Repeated words must use their own context');
assert.ok(contexts[1].includes('cat'), 'Second repeated word must retain its nearby context');

/* Document import size/type guards */
let ingestToast = '';
const ingest = new Function('MAX_FILE_BYTES', 'toast', 'return (' + extractFunction(html, 'async function ingest(f)') + ');')(
  25 * 1024 * 1024, message => { ingestToast = message; }
);
await ingest({ size: 25 * 1024 * 1024 + 1, name: 'large.pdf', type: 'application/pdf' });
assert.ok(ingestToast.includes('25 ميغابايت'), 'Oversized documents must be rejected before parsing');
ingestToast = '';
await ingest({ size: 128, name: 'unknown.exe', type: 'application/octet-stream' });
assert.ok(ingestToast.includes('صيغة الملف غير مدعومة'), 'Unsupported file types must be rejected');

/* Vocabulary normalization and backups */
const normalize = new Function('MAX_VOCAB_ITEMS', 'return (' + extractFunction(html, 'function normalizeVocabulary(items)') + ');')(5000);
const normalized = normalize([
  { word: ' Hello ', lang: 'EN', translation_ar: 'مرحبا' },
  { word: 'hello', lang: 'en', translation_ar: 'duplicate' },
  { word: 'bonjour', lang: 'fr', translation_ar: 'صباح الخير' },
  { word: 'bad', lang: 'de' }, null
]);
assert.equal(normalized.length, 2, 'Vocabulary normalization must deduplicate and filter unsupported language codes');
assert.equal(normalized[0].word, 'Hello');
assert.equal(normalized[0].lang, 'en');

let persisted = '', importToast = '', refreshed = false;
const backupState = { saved: [{ word: 'bonjour', lang: 'fr', translation_ar: 'مرحبا' }] };
const importBackup = new Function(
  'S', 'saveVocab', 'updBadge', 'renderVocab', 'syncBm', 'toast', 'console', 'MAX_BACKUP_BYTES', 'MAX_VOCAB_ITEMS',
  'return (' + extractFunction(html, 'async function importBackup(file)') + ');'
)(
  backupState,
  () => { persisted = JSON.stringify(backupState.saved); return true; },
  () => {}, () => { refreshed = true; }, () => {},
  message => { importToast = message; }, { warn() {} },
  16 * 1024 * 1024, 5000
);
await importBackup({ size: 100, text: async () => JSON.stringify({
  format: 'readdy-vocabulary-backup', version: 1,
  vocabulary: [
    { word: 'hello', lang: 'en', translation_ar: 'مرحبا' },
    { word: 'BONJOUR', lang: 'fr', translation_ar: 'صباح الخير' },
    { word: 'bonjour', lang: 'de', translation_ar: 'غير مدعوم' }
  ]
}) });
assert.equal(backupState.saved.length, 2, 'Backup import must merge unique supported-language entries');
assert.ok(persisted && refreshed, 'Backup import must persist and refresh its view');
assert.ok(importToast.includes('أضيفت 1'), 'Backup import must report actual additions');
let oversizedRead = false;
await importBackup({ size: 16 * 1024 * 1024 + 1, text: async () => { oversizedRead = true; return '{}'; } });
assert.equal(oversizedRead, false, 'Oversized backup must be rejected before reading');
assert.ok(importToast.includes('أكبر من 16'), 'Oversized backup must show a size warning');
await importBackup({ size: 2, text: async () => '{}' });
assert.ok(importToast.includes('غير صالح'), 'Invalid backup schema must be rejected');

const exportBackup = new Function('S', 'toast', 'URL', 'Blob', 'document', 'setTimeout', 'MAX_BACKUP_BYTES',
  'return (' + extractFunction(html, 'function exportBackup()') + ');');
let exportToast = '', downloadAttempted = false;
class MockBlob { constructor(parts) { this.size = parts.join('').length; } }
exportBackup(
  { saved: [{ word: 'hello', lang: 'en', translation_ar: 'مرحبا' }] },
  message => { exportToast = message; }, {}, MockBlob,
  { createElement: () => { downloadAttempted = true; return {}; }, body: { append() {} } },
  () => {}, 1
)();
assert.equal(downloadAttempted, false, 'Oversized JSON export must stop before download');
assert.ok(exportToast.includes('16 ميغابايت'), 'Oversized JSON export must explain its limit');

const afterVocab = new Function('saveVocab', 'updBm', 'updBadge', 'renderVocab', 'syncBm', 'toast',
  'return (' + extractFunction(html, 'function afterVocab(successMessage)') + ');');
let vocabToast = '';
assert.equal(afterVocab(() => true, () => {}, () => {}, () => {}, () => {}, msg => { vocabToast = msg; })('Saved.'), true);
assert.equal(vocabToast, 'Saved.');
assert.equal(afterVocab(() => false, () => {}, () => {}, () => {}, () => {}, msg => { vocabToast = msg; })('Saved.'), false);
assert.ok(vocabToast.includes('تعذر حفظ'), 'Storage failure must be shown accurately');

/* DOCX structure preservation */
const docxTextSource = extractFunction(html, 'function docxTextOf(node)');
const docxBlocksSource = extractFunction(html, 'function docxHtmlBlocks(markup)');
class MockText {
  constructor(value) { this.value = value; this.parent = null; }
  get textContent() { return this.value; }
  cloneNode() { return new MockText(this.value); }
}
class MockElement {
  constructor(tag, children = [], text = '') {
    this.tagName = tag.toUpperCase(); this.children = children; this.ownText = text; this.parent = null;
    for (const child of children) child.parent = this;
  }
  get textContent() { return this.ownText + this.children.map(child => child.textContent).join(''); }
  cloneNode(deep = false) { return new MockElement(this.tagName, deep ? this.children.map(child => child.cloneNode(true)) : [], this.ownText); }
  querySelectorAll(selector) {
    const tags = selector.split(',').map(x => x.trim().toUpperCase()), found = [];
    const visit = node => { for (const child of node.children || []) { if (tags.includes(child.tagName)) found.push(child); visit(child); } };
    visit(this); return found;
  }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(x => x !== this); }
  replaceWith(node) { if (this.parent) { const i = this.parent.children.indexOf(this); if (i >= 0) { node.parent = this.parent; this.parent.children.splice(i, 1, node); } } }
}
const textNode = value => new MockText(value);
const el = (tag, children = [], text = '') => new MockElement(tag, children, text);
const mockBody = el('body', [
  el('h1', [], 'Chapter one'),
  el('p', [], 'Opening paragraph'),
  el('ol', [
    el('li', [textNode('First item'), el('ul', [el('li', [], 'Nested item')])]),
    el('li', [], 'Second item')
  ]),
  el('table', [el('tr', [el('th', [], 'Term'), el('td', [], 'Definition')])]),
  el('blockquote', [el('p', [], 'Quoted words')])
]);
class MockDOMParser { parseFromString() { return { body: mockBody }; } }
const docxBlocks = new Function('DOMParser', 'document',
  'const docxTextOf = ' + docxTextSource + '; return ' + docxBlocksSource + ';'
)(MockDOMParser, { createTextNode: textNode })('<mock-docx/>');
const docxTexts = docxBlocks.map(block => block.text).filter(Boolean);
assert.ok(docxBlocks.some(block => block.type === 'h1' && block.text === 'Chapter one'));
assert.ok(docxTexts.includes('Opening paragraph'));
assert.ok(docxBlocks.some(block => block.text === '• Nested item' && block.indent === 24));
assert.ok(docxTexts.includes('Term   |   Definition'));
assert.ok(docxTexts.includes('“Quoted words”'));

/* PWA install prompt */
const installApp = new Function('deferredInstallPrompt', '$', 'toast', 'console',
  'return (' + extractFunction(html, 'async function installApp()') + ');');
let installCount = 0, installToast = '';
const installButton = { hidden: false };
await installApp(
  { prompt: async () => { installCount++; }, userChoice: Promise.resolve({ outcome: 'accepted' }) },
  () => installButton, msg => { installToast = msg; }, { warn() {} }
)();
assert.equal(installCount, 1);
assert.equal(installButton.hidden, true);
assert.ok(installToast.includes('بدأ تثبيت'));

/* Final checks: translation fallback and accessibility */
assert.ok(html.includes("if(localModelInstalled()){\\\\n   try{\\\\n    const localResult=await localHybrid"), 'Online failure should attempt a local fallback');
assert.ok(html.includes("e.key==='Enter'||e.key===' '"), 'Keyboard activation missing');
assert.ok(html.includes("if(e.key==='ArrowRight')next="), 'Keyboard word navigation missing');
assert.ok(html.includes('function setTranslationMode(value)'), 'Translation mode selector handler missing');

console.log('Readdy validation passed: ' + scripts.length + ' inline scripts, ' + ids.length + ' unique element IDs, cache ' + swVersion + ', ' + remoteUrls.length + ' offline resources.');
, 'S', 'toast', 'K', 'return (' + extractFunction(html, 'function setTranslationMode(value)') + ');')(
  { set: (_key, value) => { globalThis.__savedMode = value; return true; } },
  () => ({ value: 'balanced' }),
  { translationMode: 'balanced' },
  message => { globalThis.__modeToast = message; },
  { mode: 'test-translation-mode' }
);
setMode('local');
assert.equal(globalThis.__savedMode, 'local', 'Translation preference must persist');
assert.equal(globalThis.__modeToast.includes('المحلي أولاً'), true, 'Local-first selection must be acknowledged');
delete globalThis.__savedMode;
delete globalThis.__modeToast;
assert.ok(html.includes('const preferGemini=S.gem.trim().length>10&&navigator.onLine'), 'Configured Gemini must be preferred online');
assert.ok(html.includes('const preferLocal') === false, 'No stale local-preference variable should remain');
assert.ok(html.includes('const preferGemini=S.gem.trim().length>10&&navigator.onLine'), 'Gemini preference flag missing');
assert.ok(html.includes("if(localModelInstalled()){\\n   try{\\n    const localResult=await localHybrid"), 'Online failure must fall back to local inference');

/* Model cache completeness */
const cacheStatus = new Function('return (' + extractFunction(html, 'function localModelCacheStatus(cacheKeys,modelId)') + ');')();
const cacheReady = new Function('return (' + extractFunction(html, 'function localModelCacheReady(status)') + ');')();
const mockModelCache = modelId => [
  'https://huggingface.co/' + modelId + '/resolve/main/config.json',
  'https://huggingface.co/' + modelId + '/resolve/main/generation_config.json',
  'https://huggingface.co/' + modelId + '/resolve/main/tokenizer.json',
  'https://huggingface.co/' + modelId + '/resolve/main/onnx/encoder_model_quantized.onnx',
  'https://huggingface.co/' + modelId + '/resolve/main/onnx/decoder_model_merged_quantized.onnx'
];
assert.ok(cacheReady(cacheStatus(mockModelCache('OptimaMT/en-ar'), 'OptimaMT/en-ar')), 'English model cache complete');
assert.ok(cacheReady(cacheStatus(mockModelCache('OptimaMT/fr-ar'), 'OptimaMT/fr-ar')), 'French model cache complete');
assert.equal(cacheReady(cacheStatus(mockModelCache('OptimaMT/en-ar').slice(0, 4), 'OptimaMT/en-ar')), false, 'Missing decoder means incomplete model');
assert.equal(cacheReady(cacheStatus(mockModelCache('OptimaMT/en-ar'), 'OptimaMT/fr-ar')), false, 'English cache cannot satisfy French readiness');

/* OPUS-MT target token */
const localTranslate = new Function('getLocalTranslator', 'return (' + extractFunction(html, 'async function translateLocalText(text,lang)') + ');')(
  async lang => async (input, options) => [{ translation_text: lang + ':' + input }]
);
assert.equal(await localTranslate('Bonjour.', 'fr'), 'fr:>>ara<< Bonjour.', 'OPUS-MT must receive its Arabic target token');
assert.equal(await localTranslate('', 'en'), '', 'Empty text should not run inference');

/* Repeated-word context extraction */
const WORD = /[\\p{L}\\p{N}]+(?:['’-][\\p{L}\\p{N}]+)*/gu;
const localPhrase = new Function('WORD', 'return (' + extractFunction(html, 'function localPhrase(sent,w,tokenIndex=-1)') + ');')(WORD);
const repeatedSentence = 'She saw the dog, and she saw the cat.';
const repeatedWords = [...repeatedSentence.matchAll(WORD)].map((m, i) => m[0].toLowerCase() === 'saw' ? i : -1).filter(i => i >= 0);
const contexts = repeatedWords.map(i => localPhrase(repeatedSentence, 'saw', i));
assert.equal(repeatedWords.length, 2, 'Test sentence must contain two repeated words');
assert.notEqual(contexts[0], contexts[1], 'Repeated words must use their own context');
assert.ok(contexts[1].includes('cat'), 'Second repeated word must retain its nearby context');

/* Document import size/type guards */
let ingestToast = '';
const ingest = new Function('MAX_FILE_BYTES', 'toast', 'return (' + extractFunction(html, 'async function ingest(f)') + ');')(
  25 * 1024 * 1024, message => { ingestToast = message; }
);
await ingest({ size: 25 * 1024 * 1024 + 1, name: 'large.pdf', type: 'application/pdf' });
assert.ok(ingestToast.includes('25 ميغابايت'), 'Oversized documents must be rejected before parsing');
ingestToast = '';
await ingest({ size: 128, name: 'unknown.exe', type: 'application/octet-stream' });
assert.ok(ingestToast.includes('صيغة الملف غير مدعومة'), 'Unsupported file types must be rejected');

/* Vocabulary normalization and backups */
const normalize = new Function('MAX_VOCAB_ITEMS', 'return (' + extractFunction(html, 'function normalizeVocabulary(items)') + ');')(5000);
const normalized = normalize([
  { word: ' Hello ', lang: 'EN', translation_ar: 'مرحبا' },
  { word: 'hello', lang: 'en', translation_ar: 'duplicate' },
  { word: 'bonjour', lang: 'fr', translation_ar: 'صباح الخير' },
  { word: 'bad', lang: 'de' }, null
]);
assert.equal(normalized.length, 2, 'Vocabulary normalization must deduplicate and filter unsupported language codes');
assert.equal(normalized[0].word, 'Hello');
assert.equal(normalized[0].lang, 'en');

let persisted = '', importToast = '', refreshed = false;
const backupState = { saved: [{ word: 'bonjour', lang: 'fr', translation_ar: 'مرحبا' }] };
const importBackup = new Function(
  'S', 'saveVocab', 'updBadge', 'renderVocab', 'syncBm', 'toast', 'console', 'MAX_BACKUP_BYTES', 'MAX_VOCAB_ITEMS',
  'return (' + extractFunction(html, 'async function importBackup(file)') + ');'
)(
  backupState,
  () => { persisted = JSON.stringify(backupState.saved); return true; },
  () => {}, () => { refreshed = true; }, () => {},
  message => { importToast = message; }, { warn() {} },
  16 * 1024 * 1024, 5000
);
await importBackup({ size: 100, text: async () => JSON.stringify({
  format: 'readdy-vocabulary-backup', version: 1,
  vocabulary: [
    { word: 'hello', lang: 'en', translation_ar: 'مرحبا' },
    { word: 'BONJOUR', lang: 'fr', translation_ar: 'صباح الخير' },
    { word: 'bonjour', lang: 'de', translation_ar: 'غير مدعوم' }
  ]
}) });
assert.equal(backupState.saved.length, 2, 'Backup import must merge unique supported-language entries');
assert.ok(persisted && refreshed, 'Backup import must persist and refresh its view');
assert.ok(importToast.includes('أضيفت 1'), 'Backup import must report actual additions');
let oversizedRead = false;
await importBackup({ size: 16 * 1024 * 1024 + 1, text: async () => { oversizedRead = true; return '{}'; } });
assert.equal(oversizedRead, false, 'Oversized backup must be rejected before reading');
assert.ok(importToast.includes('أكبر من 16'), 'Oversized backup must show a size warning');
await importBackup({ size: 2, text: async () => '{}' });
assert.ok(importToast.includes('غير صالح'), 'Invalid backup schema must be rejected');

const exportBackup = new Function('S', 'toast', 'URL', 'Blob', 'document', 'setTimeout', 'MAX_BACKUP_BYTES',
  'return (' + extractFunction(html, 'function exportBackup()') + ');');
let exportToast = '', downloadAttempted = false;
class MockBlob { constructor(parts) { this.size = parts.join('').length; } }
exportBackup(
  { saved: [{ word: 'hello', lang: 'en', translation_ar: 'مرحبا' }] },
  message => { exportToast = message; }, {}, MockBlob,
  { createElement: () => { downloadAttempted = true; return {}; }, body: { append() {} } },
  () => {}, 1
)();
assert.equal(downloadAttempted, false, 'Oversized JSON export must stop before download');
assert.ok(exportToast.includes('16 ميغابايت'), 'Oversized JSON export must explain its limit');

const afterVocab = new Function('saveVocab', 'updBm', 'updBadge', 'renderVocab', 'syncBm', 'toast',
  'return (' + extractFunction(html, 'function afterVocab(successMessage)') + ');');
let vocabToast = '';
assert.equal(afterVocab(() => true, () => {}, () => {}, () => {}, () => {}, msg => { vocabToast = msg; })('Saved.'), true);
assert.equal(vocabToast, 'Saved.');
assert.equal(afterVocab(() => false, () => {}, () => {}, () => {}, () => {}, msg => { vocabToast = msg; })('Saved.'), false);
assert.ok(vocabToast.includes('تعذر حفظ'), 'Storage failure must be shown accurately');

/* DOCX structure preservation */
const docxTextSource = extractFunction(html, 'function docxTextOf(node)');
const docxBlocksSource = extractFunction(html, 'function docxHtmlBlocks(markup)');
class MockText {
  constructor(value) { this.value = value; this.parent = null; }
  get textContent() { return this.value; }
  cloneNode() { return new MockText(this.value); }
}
class MockElement {
  constructor(tag, children = [], text = '') {
    this.tagName = tag.toUpperCase(); this.children = children; this.ownText = text; this.parent = null;
    for (const child of children) child.parent = this;
  }
  get textContent() { return this.ownText + this.children.map(child => child.textContent).join(''); }
  cloneNode(deep = false) { return new MockElement(this.tagName, deep ? this.children.map(child => child.cloneNode(true)) : [], this.ownText); }
  querySelectorAll(selector) {
    const tags = selector.split(',').map(x => x.trim().toUpperCase()), found = [];
    const visit = node => { for (const child of node.children || []) { if (tags.includes(child.tagName)) found.push(child); visit(child); } };
    visit(this); return found;
  }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(x => x !== this); }
  replaceWith(node) { if (this.parent) { const i = this.parent.children.indexOf(this); if (i >= 0) { node.parent = this.parent; this.parent.children.splice(i, 1, node); } } }
}
const textNode = value => new MockText(value);
const el = (tag, children = [], text = '') => new MockElement(tag, children, text);
const mockBody = el('body', [
  el('h1', [], 'Chapter one'),
  el('p', [], 'Opening paragraph'),
  el('ol', [
    el('li', [textNode('First item'), el('ul', [el('li', [], 'Nested item')])]),
    el('li', [], 'Second item')
  ]),
  el('table', [el('tr', [el('th', [], 'Term'), el('td', [], 'Definition')])]),
  el('blockquote', [el('p', [], 'Quoted words')])
]);
class MockDOMParser { parseFromString() { return { body: mockBody }; } }
const docxBlocks = new Function('DOMParser', 'document',
  'const docxTextOf = ' + docxTextSource + '; return ' + docxBlocksSource + ';'
)(MockDOMParser, { createTextNode: textNode })('<mock-docx/>');
const docxTexts = docxBlocks.map(block => block.text).filter(Boolean);
assert.ok(docxBlocks.some(block => block.type === 'h1' && block.text === 'Chapter one'));
assert.ok(docxTexts.includes('Opening paragraph'));
assert.ok(docxBlocks.some(block => block.text === '• Nested item' && block.indent === 24));
assert.ok(docxTexts.includes('Term   |   Definition'));
assert.ok(docxTexts.includes('“Quoted words”'));

/* PWA install prompt */
const installApp = new Function('deferredInstallPrompt', '$', 'toast', 'console',
  'return (' + extractFunction(html, 'async function installApp()') + ');');
let installCount = 0, installToast = '';
const installButton = { hidden: false };
await installApp(
  { prompt: async () => { installCount++; }, userChoice: Promise.resolve({ outcome: 'accepted' }) },
  () => installButton, msg => { installToast = msg; }, { warn() {} }
)();
assert.equal(installCount, 1);
assert.equal(installButton.hidden, true);
assert.ok(installToast.includes('بدأ تثبيت'));

/* Final checks: translation fallback and accessibility */
assert.ok(html.includes("if(localModelInstalled()){\\\\n   try{\\\\n    const localResult=await localHybrid"), 'Online failure should attempt a local fallback');
assert.ok(html.includes("e.key==='Enter'||e.key===' '"), 'Keyboard activation missing');
assert.ok(html.includes("if(e.key==='ArrowRight')next="), 'Keyboard word navigation missing');
assert.ok(html.includes('function setTranslationMode(value)'), 'Translation mode selector handler missing');

console.log('Readdy validation passed: ' + scripts.length + ' inline scripts, ' + ids.length + ' unique element IDs, cache ' + swVersion + ', ' + remoteUrls.length + ' offline resources.');
