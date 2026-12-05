import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const manifest = JSON.parse(readFileSync(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));

const inlineScripts = [...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)]
  .map(match => match[1])
  .filter(source => source.trim());

assert.ok(inlineScripts.length > 0, 'Expected at least one inline application script');
for (const [index, source] of inlineScripts.entries()) {
  try {
    new Function(source);
  } catch (error) {
    throw new Error('Inline script ' + (index + 1) + ' has a syntax error: ' + error.message);
  }
}

const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map(match => match[1]);
const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
assert.deepEqual([...new Set(duplicates)], [], 'HTML contains duplicate element IDs');

const swVersion = sw.match(/const VERSION = ["']([^"']+)["']/)?.[1];
const checkedCacheVersion = html.match(/const assetCacheName=["']([^"']+)["']/)?.[1];
assert.ok(swVersion, 'Service worker cache version is missing');
assert.equal(checkedCacheVersion, swVersion + '-assets', 'Offline readiness check must inspect the active service-worker cache');

const remoteBlock = sw.match(/const REMOTE = \[([\s\S]*?)\];/)?.[1] ?? '';
const remoteUrls = [...remoteBlock.matchAll(/["'](https:\/\/[^"']+)["']/g)].map(match => match[1]);
const readinessBlock = html.match(/const requiredAssets\s*=\s*\[([\s\S]*?)\];/)?.[1] ?? '';
for (const url of remoteUrls) {
  assert.ok(readinessBlock.includes(url), 'Offline readiness audit is missing a precached asset: ' + url);
}

assert.ok(sw.includes('"fonts.gstatic.com"'), 'Font binary host must be cached for offline typography');
assert.ok(html.includes('function checkOfflineReadiness'), 'Offline readiness check is missing');
assert.ok(html.includes("addEventListener('beforeinstallprompt'"), 'PWA installation prompt must be handled');
assert.ok(html.includes("addEventListener('appinstalled'"), 'Successful PWA installation must be handled');
assert.ok(html.includes('async function installApp()'), 'PWA install action must be implemented');
assert.ok(html.includes('install-label'), 'PWA install action must adapt to small screens');

assert.ok(html.includes('async function localHybrid'), 'Local contextual translation is missing');
assert.ok(html.includes('translateLocalText(phrase,lang)'), 'Local translation must process the selected word in its surrounding phrase');
assert.ok(html.includes('translation_ar:phraseTranslation||sentenceTranslation'), 'Local translation must not present an isolated-word guess as contextual output');
assert.ok(sw.includes('req.mode === "navigate"'), 'Service worker must refresh navigation responses from the network');
assert.ok(sw.includes('return cached || fresh || Response.error()'), 'A failed navigation response must fall back to the last good cached app shell');
assert.ok(sw.includes('"./icon-maskable.svg"'), 'The offline shell must cache the maskable PWA icon');

assert.ok(html.includes('async function onWord'), 'Word selection and translation handler is missing');
assert.ok(html.includes('const preferGemini=S.gem.trim().length>10&&navigator.onLine'), 'An explicitly configured Gemini key must be preferred while online');
assert.ok(html.includes('function shouldUseLocalModel(installed,online,mode,preferGemini)'), 'Translation engine priority must be isolated in a testable policy helper');
assert.ok(html.includes('function shouldUseCachedTranslation(cached,online,mode,preferGemini)'), 'Cache reuse must respect the selected translation engine mode');
assert.ok(html.includes('function docxHtmlBlocks(markup)'), 'DOCX structured content extraction is missing');
assert.ok(html.includes('mammoth.convertToHtml'), 'DOCX conversion must preserve headings and structure when available');
assert.ok(html.includes("el.querySelectorAll('tr')"), 'DOCX table row extraction is missing');
assert.ok(html.includes('walkList(el)'), 'DOCX list extraction is missing');
assert.ok(html.includes('mammoth.extractRawText'), 'DOCX plain-text fallback must remain available');
assert.ok(html.includes('models/gemini-3.5-flash-lite:generateContent'), 'Optional Gemini engine must use the current Flash-Lite model');
assert.ok(!html.includes('models/gemini-2.5-flash:generateContent'), 'Retired Gemini 2.5 model must not remain hard-coded');
assert.ok(sw.includes('"./icon-maskable.svg"'), 'Maskable PWA icon must be included in the offline shell');
assert.ok(readinessBlock.includes('./icon-maskable.svg'), 'Offline readiness must check the maskable icon');
assert.ok(manifest.icons.some(icon => icon.src === './icon-maskable.svg' && icon.purpose === 'maskable'), 'Manifest must declare the dedicated maskable icon');

assert.ok(html.includes('occurrenceIndex=Math.max(0,toks.indexOf(el))'), 'Translation cache keys must distinguish repeated word occurrences');
assert.ok(html.includes('const key=`${lang}::${low}::${sent}::${occurrenceIndex}`'), 'Occurrence index must be part of the translation cache key');
assert.ok(html.includes('function normalizeVocabulary(items)'), 'Persisted vocabulary must be normalized before use');
assert.ok(html.includes('MAX_VOCAB_ITEMS=5000'), 'Vocabulary storage must have a bounded entry count');
assert.ok(html.includes('MAX_BACKUP_BYTES=16*1024*1024'), 'Backup import size limit must match the supported backup format');
assert.ok(html.includes('const firstWord=body.querySelector(\'.wt\');if(firstWord)firstWord.tabIndex=0'), 'Only the first word on a page should enter the tab order');
assert.ok(html.includes("if(e.key==='ArrowRight')next="), 'Keyboard users must be able to move between words');
assert.ok(html.includes('!await caches.match(url)'), 'Offline readiness must include runtime-cached resources');
assert.ok(html.includes('new URL(asset,location.href).href'), 'Relative offline resources must be resolved to absolute URLs before Cache API lookups');
const resolvedOfflineURL = new URL('./index.html', 'https://example.github.io/readdy/').href;
assert.equal(resolvedOfflineURL, 'https://example.github.io/readdy/index.html', 'Offline asset resolution must respect the app subpath');
assert.ok(html.includes("translateLocalText('Hello.','en')"), 'English local model must run a real translation smoke test');
assert.ok(html.includes("translateLocalText('Bonjour.','fr')"), 'French local model must run a real translation smoke test');
const downloaderStart = html.indexOf('async function downloadLocalTranslator(){');
const downloaderEnd = html.indexOf('\nif(localModelInstalled())', downloaderStart);
const downloaderSource = html.slice(downloaderStart, downloaderEnd);
assert.ok(downloaderStart >= 0 && downloaderEnd > downloaderStart, 'Local model downloader block must be present');
assert.ok(downloaderSource.indexOf("translateLocalText('Hello.','en')") < downloaderSource.indexOf("store.set(LOCAL_MODEL_FLAG,'true')"), 'The local pair must not be marked ready before English inference succeeds');
assert.ok(downloaderSource.indexOf("translateLocalText('Bonjour.','fr')") < downloaderSource.indexOf("store.set(LOCAL_MODEL_FLAG,'true')"), 'The local pair must not be marked ready before French inference succeeds');
assert.ok(html.includes("LOCAL_MODEL_IDS={en:'OptimaMT/en-ar',fr:'OptimaMT/fr-ar'}"), 'Both specialist ONNX translation models must be configured');
assert.ok(html.includes("pipe('>>ara<< '+input,{max_new_tokens:256})"), 'OPUS-MT requests must include the required Arabic target token');
assert.ok(html.includes("dtype:'q8'"), 'Local ONNX models must use Q8');
assert.ok(html.includes("disable_quant_qdq:'1'"), 'OptimaMT merged decoder optimization must be enabled');
assert.ok(html.includes("await getLocalTranslator('en')")&&html.includes("await getLocalTranslator('fr')"), 'Both local language pipelines must be downloaded');
assert.ok(html.includes('function localModelCacheStatus(cacheKeys,modelId)'), 'Model cache validation must be reusable and testable');
assert.ok(html.includes('function localModelCacheReady(status)'), 'The model readiness predicate must validate every required artifact');
assert.ok(html.indexOf("checks.push(['اختبار المحركين المحليين دون اتصال',inferenceOK])") < html.indexOf("checks.push(['حالة المحركين المحليين محفوظة',localModelInstalled()&&completeModel])"), 'Saved readiness must be evaluated after both offline inference tests');
assert.ok(html.includes('600*1024*1024'), 'The downloader must verify at least 600 MB of free storage');
assert.ok(html.includes('caches.delete(LEGACY_NLLB_CACHE)'), 'The obsolete NLLB cache must only be removed after replacement models pass');
assert.ok(!html.includes("source_label:'NLLB محلي"), 'Old NLLB output must not be shown as a current local model result');
assert.ok(html.includes('if(S.cache.has(key)){renderPanel(S.cache.get(key));return}'), 'Downloaded local translation results should be reused from cache');

assert.ok(html.includes('toks.indexOf(el)'), 'Context selection must use the exact clicked word occurrence');
assert.ok(html.includes('function localPhrase(sent,w,tokenIndex=-1)'), 'Occurrence-aware contextual phrase extraction is missing');
assert.ok(html.includes('function rememberTranslation(key,rec)'), 'Bounded translation cache helper is missing');
assert.ok(html.includes('while(S.cache.size>150)'), 'In-memory translation cache must be bounded');
assert.ok(html.includes("s.setAttribute('role','button')"), 'Selectable words must expose button semantics');
assert.ok(html.includes("e.key==='Enter'||e.key===' '"), 'Selectable words must support keyboard activation');
assert.ok(html.includes('.wt:focus-visible'), 'Keyboard focus indicator is missing');
assert.ok(html.includes('function exportBackup()'), 'JSON vocabulary backup export is missing');
assert.ok(html.includes('async function importBackup(file)'), 'JSON vocabulary backup import is missing');
assert.ok(html.includes("data?.format!=='readdy-vocabulary-backup'"), 'Backup import must validate its format before restoring data');
assert.ok(html.includes('vocabImportInput'), 'Backup import control is missing');
assert.ok(manifest.name && manifest.start_url && manifest.display, 'PWA manifest is incomplete');
assert.ok(Array.isArray(manifest.icons) && manifest.icons.some(icon => icon.sizes === '192x192') && manifest.icons.some(icon => icon.sizes === '512x512'), 'PWA manifest must declare install icon sizes');
assert.ok(html.includes('<link rel="icon" href="./icon.svg"'), 'Browser favicon must use the Readdy app icon');


function extractFunction(source, signature) {
  const start = source.indexOf(signature);
  assert.notEqual(start, -1, 'Function source not found: ' + signature);
  const open = source.indexOf('{', start);
  let depth = 0, quote = null, escaped = false;
  for (let i = open; i < source.length; i++) {
    const char = source[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === "'" || char === '"' || char === '`') { quote = char; continue; }
    if (char === '{') depth++;
    else if (char === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error('Unclosed function: ' + signature);
}



const localPolicySource = extractFunction(html, 'function shouldUseLocalModel(installed,online,mode,preferGemini)');
const localPolicy = new Function('return (' + localPolicySource + ');')();
assert.equal(localPolicy(true, true, 'balanced', false), false, 'Balanced mode must use online engines while connected');
assert.equal(localPolicy(true, false, 'balanced', false), true, 'Balanced mode must use local engines when offline');
assert.equal(localPolicy(true, true, 'local', false), true, 'Local-first mode must use the downloaded local models while online');
assert.equal(localPolicy(true, true, 'local', true), false, 'An explicitly configured Gemini key must override local-first mode while online');
assert.equal(localPolicy(false, true, 'local', false), false, 'Local-first mode must not claim local inference before models are downloaded');

const cachedPolicySource = extractFunction(html, 'function shouldUseCachedTranslation(cached,online,mode,preferGemini)');
const cachedPolicy = new Function('return (' + cachedPolicySource + ');')();
const localRecord = { source_label: 'OptimaMT المحلي — دون اتصال' };
const onlineRecord = { source_label: 'Google + سياق' };
const geminiRecord = { source_label: 'Gemini AI' };
assert.equal(cachedPolicy(localRecord, true, 'balanced', false), false, 'Balanced online mode must not reuse an old local translation');
assert.equal(cachedPolicy(localRecord, true, 'local', false), true, 'Local-first mode should reuse a cached local translation');
assert.equal(cachedPolicy(onlineRecord, true, 'balanced', false), true, 'Balanced mode may reuse a cached online translation');
assert.equal(cachedPolicy(localRecord, true, 'balanced', true), false, 'An explicit Gemini preference must not be bypassed by a local cache entry');
assert.equal(cachedPolicy(geminiRecord, true, 'balanced', true), true, 'A cached Gemini response may satisfy an explicit Gemini preference');
assert.ok(html.includes("if(localModelInstalled()){\n   try{\n    const localResult=await localHybrid"), 'A local model must be attempted when online providers fail');
assert.ok(html.includes('function setTranslationMode(value)'), 'Translation engine preference must be saved by a dedicated handler');

const modeSetterSource = extractFunction(html, 'function setTranslationMode(value)');
let savedMode = '', modeToast = '';
const modeState = { translationMode: 'balanced' };
const modeSetter = new Function('store', '
let installToast = '', promptCount = 0;
const installButton = { hidden: false };
const installPrompt = {
  prompt: async () => { promptCount++; },
  userChoice: Promise.resolve({ outcome: 'accepted' })
};
const installApp = new Function(
  'deferredInstallPrompt', '$', 'toast', 'console',
  'return (' + installSource + ');'
)(
  installPrompt,
  () => installButton,
  message => { installToast = message; },
  { warn() {} }
);
await installApp();
assert.equal(promptCount, 1, 'PWA install action must invoke the browser prompt');
assert.equal(installButton.hidden, true, 'PWA install action must hide after the prompt is consumed');
assert.ok(installToast.includes('بدأ تثبيت'), 'Accepted PWA installation must produce accurate feedback');

const importSource = extractFunction(html, 'async function importBackup(file)');
const backupState = { saved: [{ word: 'bonjour', lang: 'fr', translation_ar: 'مرحبا' }] };
let persisted = '', importToast = '', refreshed = false;
const importBackup = new Function(
  'S', 'saveVocab', 'updBadge', 'renderVocab', 'syncBm', 'toast', 'console', 'MAX_BACKUP_BYTES', 'MAX_VOCAB_ITEMS',
  'return (' + importSource + ');'
)(
  backupState,
  () => { persisted = JSON.stringify(backupState.saved); return true; },
  () => {},
  () => { refreshed = true; },
  () => {},
  message => { importToast = message; },
  { warn() {} },
  16 * 1024 * 1024,
  5000
);
await importBackup({
  size: 128,
  text: async () => JSON.stringify({
    format: 'readdy-vocabulary-backup',
    version: 1,
    vocabulary: [
      { word: 'hello', lang: 'en', translation_ar: 'مرحبا' },
      { word: 'BONJOUR', lang: 'fr', translation_ar: 'صباح الخير' },
      { word: 'bonjour', lang: 'de', translation_ar: 'invalid language' },
      { word: '', lang: 'en' }
    ]
  })
});
assert.equal(backupState.saved.length, 2, 'Backup import must merge unique supported-language words');
assert.ok(backupState.saved.some(item => item.lang === 'en' && item.word === 'hello'), 'Backup import must add valid entries');
assert.ok(persisted && refreshed, 'Backup import must persist and refresh the vocabulary view');
await importBackup({ size: 2, text: async () => '{}' });
assert.ok(importToast.includes('غير صالح'), 'Backup import must reject invalid backup files');

let oversizedWasRead = false;
importToast = '';
await importBackup({
  size: 16 * 1024 * 1024 + 1,
  text: async () => { oversizedWasRead = true; return '{}'; }
});
assert.equal(oversizedWasRead, false, 'Oversized JSON backups must be rejected before reading their contents');
assert.ok(importToast.includes('أكبر من 16'), 'Oversized backup must produce a size warning');

const exportSource = extractFunction(html, 'function exportBackup()');
let exportLimitToast = '', downloadAttempted = false;
const exportBackup = new Function(
  'S', 'toast', 'URL', 'Blob', 'document', 'setTimeout', 'MAX_BACKUP_BYTES',
  'return (' + exportSource + ');'
)(
  { saved: [{ word: 'hello', lang: 'en', translation_ar: 'مرحبا' }] },
  message => { exportLimitToast = message; },
  {},
  Blob,
  { createElement: () => { downloadAttempted = true; return {}; }, body: { append() {} } },
  () => {},
  1
);
exportBackup();
assert.equal(downloadAttempted, false, 'Oversized backup export must stop before initiating a download');
assert.ok(exportLimitToast.includes('16 ميغابايت'), 'Oversized export must explain the limit');


const storageFailureState = { saved: [] };
let storageFailureToast = '';
const importWithStorageFailure = new Function(
  'S', 'saveVocab', 'updBadge', 'renderVocab', 'syncBm', 'toast', 'console', 'MAX_BACKUP_BYTES', 'MAX_VOCAB_ITEMS',
  'return (' + importSource + ');'
)(
  storageFailureState,
  () => { storageFailureToast = 'تعذر حفظ المفردات في مساحة المتصفح'; return false; },
  () => {}, () => {}, () => {},
  message => { storageFailureToast = message; },
  { warn() {} },
  16 * 1024 * 1024,
  5000
);
await importWithStorageFailure({
  size: 64,
  text: async () => JSON.stringify({
    format: 'readdy-vocabulary-backup',
    version: 1,
    vocabulary: [{ word: 'test', lang: 'en', translation_ar: 'اختبار' }]
  })
});
assert.ok(storageFailureToast.includes('تعذر حفظ'), 'A failed local save must not be reported as a successful restore');





const normalizeSource = extractFunction(html, 'function normalizeVocabulary(items)');
const normalizeVocabulary = new Function('MAX_VOCAB_ITEMS', 'return (' + normalizeSource + ');')(5000);
const normalizedVocabulary = normalizeVocabulary([
  { word: ' Hello ', lang: 'EN', translation_ar: 'مرحبا', ipa: 'x' },
  { word: 'hello', lang: 'en', translation_ar: 'duplicate' },
  { word: 'bonjour', lang: 'fr', translation_ar: 'صباح الخير' },
  { word: 'ignored', lang: 'de', translation_ar: 'لغة غير مدعومة' },
  { word: ' '.repeat(1), lang: 'en' },
  null
]);
assert.equal(normalizedVocabulary.length, 2, 'Vocabulary normalization must remove invalid and duplicate entries');
assert.equal(normalizedVocabulary[0].word, 'Hello', 'Vocabulary normalization must trim words');
assert.equal(normalizedVocabulary[0].lang, 'en', 'Vocabulary normalization must normalize supported language codes');


const docxTextSource = extractFunction(html, 'function docxTextOf(node)');
const docxBlocksSource = extractFunction(html, 'function docxHtmlBlocks(markup)');
const docxMocks = new Function(
  'DOMParser', 'document',
  'const docxTextOf = ' + docxTextSource + '; return ' + docxBlocksSource + ';'
);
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
  cloneNode(deep = false) {
    return new MockElement(this.tagName, deep ? this.children.map(child => child.cloneNode(true)) : [], this.ownText);
  }
  querySelectorAll(selector) {
    const tags = selector.split(',').map(x => x.trim().toUpperCase()), found = [];
    const visit = node => { for (const child of node.children || []) { if (tags.includes(child.tagName)) found.push(child); visit(child); } };
    visit(this); return found;
  }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(x => x !== this); }
  replaceWith(node) {
    if (!this.parent) return;
    const index = this.parent.children.indexOf(this);
    if (index >= 0) { node.parent = this.parent; this.parent.children.splice(index, 1, node); }
  }
}
const textNode = value => new MockText(value);
const el = (tag, children = [], text = '') => new MockElement(tag, children, text);
const docxBody = el('body', [
  el('h1', [], 'Chapter one'),
  el('p', [], 'Opening paragraph'),
  el('ol', [
    el('li', [textNode('First item'), el('ul', [el('li', [], 'Nested item')])]),
    el('li', [], 'Second item')
  ]),
  el('table', [el('tr', [el('th', [], 'Term'), el('td', [], 'Definition')])]),
  el('blockquote', [el('p', [], 'Quoted words')])
]);
class MockDOMParser {
  parseFromString() { return { body: docxBody }; }
}
const docxHtmlBlocks = docxMocks(MockDOMParser, { createTextNode: textNode });
const extractedDocx = docxHtmlBlocks('<mock-docx/>');
const extractedDocxText = extractedDocx.map(block => block.text).filter(Boolean);
assert.ok(extractedDocx.some(block => block.type === 'h1' && block.text === 'Chapter one'), 'DOCX heading level must be retained');
assert.ok(extractedDocxText.includes('Opening paragraph'), 'DOCX paragraphs must be retained');
assert.ok(extractedDocxText.includes('1. First item') && extractedDocx.some(block => block.text === '• Nested item' && block.indent === 24), 'DOCX numbered and nested bulleted lists must be retained with hierarchy indentation');
assert.ok(extractedDocxText.includes('Term   |   Definition'), 'DOCX table rows must be retained as readable cells');
assert.ok(extractedDocxText.includes('“Quoted words”'), 'DOCX block quotes must be retained');

const afterVocabSource = extractFunction(html, 'function afterVocab(successMessage)');
let vocabToast = '';
const afterVocab = new Function('saveVocab', 'updBm', 'updBadge', 'renderVocab', 'syncBm', 'toast', 'return (' + afterVocabSource + ');')(
  () => true, () => {}, () => {}, () => {}, () => {}, message => { vocabToast = message; }
);
assert.equal(afterVocab('Saved.'), true, 'Vocabulary save handler must return the persistence result');
assert.equal(vocabToast, 'Saved.', 'Successful vocabulary mutations must be reported accurately');
const afterVocabFailure = new Function('saveVocab', 'updBm', 'updBadge', 'renderVocab', 'syncBm', 'toast', 'return (' + afterVocabSource + ');')(
  () => false, () => {}, () => {}, () => {}, () => {}, message => { vocabToast = message; }
);
assert.equal(afterVocabFailure('Saved.'), false, 'Failed vocabulary writes must not return success');
assert.ok(vocabToast.includes('تعذر حفظ'), 'Failed vocabulary writes must produce an accurate warning');


const pairCacheStatusSource = extractFunction(html, 'function localModelCacheStatus(cacheKeys,modelId)');
const pairCacheReadySource = extractFunction(html, 'function localModelCacheReady(status)');
const localModelCacheStatus = new Function('return (' + pairCacheStatusSource + ');')();
const localModelCacheReady = new Function('return (' + pairCacheReadySource + ');')();
function mockModelCache(modelId) {
  return [
    'https://huggingface.co/' + modelId + '/resolve/main/config.json',
    'https://huggingface.co/' + modelId + '/resolve/main/generation_config.json',
    'https://huggingface.co/' + modelId + '/resolve/main/tokenizer.json',
    'https://huggingface.co/' + modelId + '/resolve/main/onnx/encoder_model_quantized.onnx',
    'https://huggingface.co/' + modelId + '/resolve/main/onnx/decoder_model_merged_quantized.onnx'
  ];
}
const englishModelStatus = localModelCacheStatus(mockModelCache('OptimaMT/en-ar'), 'OptimaMT/en-ar');
const frenchModelStatus = localModelCacheStatus(mockModelCache('OptimaMT/fr-ar'), 'OptimaMT/fr-ar');
assert.ok(localModelCacheReady(englishModelStatus), 'English model should be considered ready only when all required artifacts exist');
assert.ok(localModelCacheReady(frenchModelStatus), 'French model should be considered ready only when all required artifacts exist');
assert.equal(localModelCacheReady(localModelCacheStatus(mockModelCache('OptimaMT/en-ar').slice(0, 4), 'OptimaMT/en-ar')), false, 'A missing ONNX decoder must keep a model incomplete');
assert.equal(localModelCacheReady(localModelCacheStatus(mockModelCache('OptimaMT/en-ar'), 'OptimaMT/fr-ar')), false, 'English model cache entries must not satisfy French model readiness');

const localTranslateSource = extractFunction(html, 'async function translateLocalText(text,lang)');
const localTranslateCalls = [];
const translateLocalText = new Function(
  'getLocalTranslator',
  'return (' + localTranslateSource + ');'
)(async lang => async (input, options) => {
  localTranslateCalls.push({ lang, input, options });
  return [{ translation_text: 'تمت الترجمة' }];
});
assert.equal(await translateLocalText('Bonjour.', 'fr'), 'تمت الترجمة', 'Local French translation should return its generated text');
assert.deepEqual(localTranslateCalls[0], {
  lang: 'fr',
  input: '>>ara<< Bonjour.',
  options: { max_new_tokens: 256 }
}, 'Local OPUS translation must add the required Arabic target token and generation limit');

const phraseSource = extractFunction(html, 'function localPhrase(sent,w,tokenIndex=-1)');
const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;
const localPhrase = new Function('WORD', 'return (' + phraseSource + ');')(WORD);
const repeatedSentence = 'She saw the dog, and she saw the cat.';
const repeatedTokens = [...repeatedSentence.matchAll(WORD)];
const sawIndices = repeatedTokens.map((match, index) => match[0].toLowerCase() === 'saw' ? index : -1).filter(index => index >= 0);
assert.equal(sawIndices.length, 2, 'Repeated-word test sentence must contain two occurrences');
const firstSawContext = localPhrase(repeatedSentence, 'saw', sawIndices[0]);
const secondSawContext = localPhrase(repeatedSentence, 'saw', sawIndices[1]);
assert.notEqual(firstSawContext, secondSawContext, 'Repeated occurrences must use their own context');
assert.ok(secondSawContext.includes('cat'), 'Second occurrence must retain its actual nearby context');


const ingestSource = extractFunction(html, 'async function ingest(f)');
let ingestToast = '';
const ingest = new Function('MAX_FILE_BYTES', 'toast', 'return (' + ingestSource + ');')(
  25 * 1024 * 1024,
  message => { ingestToast = message; }
);
await ingest({ size: 25 * 1024 * 1024 + 1, name: 'large.pdf', type: 'application/pdf' });
assert.ok(ingestToast.includes('25 ميغابايت'), 'Oversized documents must be rejected before parsing');
ingestToast = '';
await ingest({ size: 128, name: 'unknown.exe', type: 'application/octet-stream' });
assert.ok(ingestToast.includes('صيغة الملف غير مدعومة'), 'Unsupported file formats must be rejected');
assert.ok(html.includes("n.endsWith('.docx')"), 'DOCX must remain a supported input');
assert.ok(html.includes("n.endsWith('.pdf')"), 'PDF must remain a supported input');
assert.ok(html.includes("n.endsWith('.txt')"), 'TXT must remain a supported input');
assert.ok(html.includes('isImage='), 'Image OCR formats must remain supported');

console.log('Readdy validation passed: ' + inlineScripts.length + ' inline scripts, ' + ids.length + ' element IDs, cache ' + swVersion + ', ' + remoteUrls.length + ' precached remote assets.');
, 'S', 'toast', 'return (' + modeSetterSource + ');')(
  { set: (_key, value) => { savedMode = value; return true; } },
  () => ({ value: 'balanced' }),
  modeState,
  message => { modeToast = message; }
);
modeSetter('local');
assert.equal(modeState.translationMode, 'local', 'Selecting local-first must update the in-memory preference');
assert.equal(savedMode, 'local', 'Selecting local-first must persist the preference');
assert.ok(modeToast.includes('المحلي أولاً'), 'Selecting local-first must confirm the setting');

const installSource = extractFunction(html, 'async function installApp()');
let installToast = '', promptCount = 0;
const installButton = { hidden: false };
const installPrompt = {
  prompt: async () => { promptCount++; },
  userChoice: Promise.resolve({ outcome: 'accepted' })
};
const installApp = new Function(
  'deferredInstallPrompt', '$', 'toast', 'console',
  'return (' + installSource + ');'
)(
  installPrompt,
  () => installButton,
  message => { installToast = message; },
  { warn() {} }
);
await installApp();
assert.equal(promptCount, 1, 'PWA install action must invoke the browser prompt');
assert.equal(installButton.hidden, true, 'PWA install action must hide after the prompt is consumed');
assert.ok(installToast.includes('بدأ تثبيت'), 'Accepted PWA installation must produce accurate feedback');

const importSource = extractFunction(html, 'async function importBackup(file)');
const backupState = { saved: [{ word: 'bonjour', lang: 'fr', translation_ar: 'مرحبا' }] };
let persisted = '', importToast = '', refreshed = false;
const importBackup = new Function(
  'S', 'saveVocab', 'updBadge', 'renderVocab', 'syncBm', 'toast', 'console', 'MAX_BACKUP_BYTES', 'MAX_VOCAB_ITEMS',
  'return (' + importSource + ');'
)(
  backupState,
  () => { persisted = JSON.stringify(backupState.saved); return true; },
  () => {},
  () => { refreshed = true; },
  () => {},
  message => { importToast = message; },
  { warn() {} },
  16 * 1024 * 1024,
  5000
);
await importBackup({
  size: 128,
  text: async () => JSON.stringify({
    format: 'readdy-vocabulary-backup',
    version: 1,
    vocabulary: [
      { word: 'hello', lang: 'en', translation_ar: 'مرحبا' },
      { word: 'BONJOUR', lang: 'fr', translation_ar: 'صباح الخير' },
      { word: 'bonjour', lang: 'de', translation_ar: 'invalid language' },
      { word: '', lang: 'en' }
    ]
  })
});
assert.equal(backupState.saved.length, 2, 'Backup import must merge unique supported-language words');
assert.ok(backupState.saved.some(item => item.lang === 'en' && item.word === 'hello'), 'Backup import must add valid entries');
assert.ok(persisted && refreshed, 'Backup import must persist and refresh the vocabulary view');
await importBackup({ size: 2, text: async () => '{}' });
assert.ok(importToast.includes('غير صالح'), 'Backup import must reject invalid backup files');

let oversizedWasRead = false;
importToast = '';
await importBackup({
  size: 16 * 1024 * 1024 + 1,
  text: async () => { oversizedWasRead = true; return '{}'; }
});
assert.equal(oversizedWasRead, false, 'Oversized JSON backups must be rejected before reading their contents');
assert.ok(importToast.includes('أكبر من 16'), 'Oversized backup must produce a size warning');

const exportSource = extractFunction(html, 'function exportBackup()');
let exportLimitToast = '', downloadAttempted = false;
const exportBackup = new Function(
  'S', 'toast', 'URL', 'Blob', 'document', 'setTimeout', 'MAX_BACKUP_BYTES',
  'return (' + exportSource + ');'
)(
  { saved: [{ word: 'hello', lang: 'en', translation_ar: 'مرحبا' }] },
  message => { exportLimitToast = message; },
  {},
  Blob,
  { createElement: () => { downloadAttempted = true; return {}; }, body: { append() {} } },
  () => {},
  1
);
exportBackup();
assert.equal(downloadAttempted, false, 'Oversized backup export must stop before initiating a download');
assert.ok(exportLimitToast.includes('16 ميغابايت'), 'Oversized export must explain the limit');


const storageFailureState = { saved: [] };
let storageFailureToast = '';
const importWithStorageFailure = new Function(
  'S', 'saveVocab', 'updBadge', 'renderVocab', 'syncBm', 'toast', 'console', 'MAX_BACKUP_BYTES', 'MAX_VOCAB_ITEMS',
  'return (' + importSource + ');'
)(
  storageFailureState,
  () => { storageFailureToast = 'تعذر حفظ المفردات في مساحة المتصفح'; return false; },
  () => {}, () => {}, () => {},
  message => { storageFailureToast = message; },
  { warn() {} },
  16 * 1024 * 1024,
  5000
);
await importWithStorageFailure({
  size: 64,
  text: async () => JSON.stringify({
    format: 'readdy-vocabulary-backup',
    version: 1,
    vocabulary: [{ word: 'test', lang: 'en', translation_ar: 'اختبار' }]
  })
});
assert.ok(storageFailureToast.includes('تعذر حفظ'), 'A failed local save must not be reported as a successful restore');





const normalizeSource = extractFunction(html, 'function normalizeVocabulary(items)');
const normalizeVocabulary = new Function('MAX_VOCAB_ITEMS', 'return (' + normalizeSource + ');')(5000);
const normalizedVocabulary = normalizeVocabulary([
  { word: ' Hello ', lang: 'EN', translation_ar: 'مرحبا', ipa: 'x' },
  { word: 'hello', lang: 'en', translation_ar: 'duplicate' },
  { word: 'bonjour', lang: 'fr', translation_ar: 'صباح الخير' },
  { word: 'ignored', lang: 'de', translation_ar: 'لغة غير مدعومة' },
  { word: ' '.repeat(1), lang: 'en' },
  null
]);
assert.equal(normalizedVocabulary.length, 2, 'Vocabulary normalization must remove invalid and duplicate entries');
assert.equal(normalizedVocabulary[0].word, 'Hello', 'Vocabulary normalization must trim words');
assert.equal(normalizedVocabulary[0].lang, 'en', 'Vocabulary normalization must normalize supported language codes');


const docxTextSource = extractFunction(html, 'function docxTextOf(node)');
const docxBlocksSource = extractFunction(html, 'function docxHtmlBlocks(markup)');
const docxMocks = new Function(
  'DOMParser', 'document',
  'const docxTextOf = ' + docxTextSource + '; return ' + docxBlocksSource + ';'
);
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
  cloneNode(deep = false) {
    return new MockElement(this.tagName, deep ? this.children.map(child => child.cloneNode(true)) : [], this.ownText);
  }
  querySelectorAll(selector) {
    const tags = selector.split(',').map(x => x.trim().toUpperCase()), found = [];
    const visit = node => { for (const child of node.children || []) { if (tags.includes(child.tagName)) found.push(child); visit(child); } };
    visit(this); return found;
  }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(x => x !== this); }
  replaceWith(node) {
    if (!this.parent) return;
    const index = this.parent.children.indexOf(this);
    if (index >= 0) { node.parent = this.parent; this.parent.children.splice(index, 1, node); }
  }
}
const textNode = value => new MockText(value);
const el = (tag, children = [], text = '') => new MockElement(tag, children, text);
const docxBody = el('body', [
  el('h1', [], 'Chapter one'),
  el('p', [], 'Opening paragraph'),
  el('ol', [
    el('li', [textNode('First item'), el('ul', [el('li', [], 'Nested item')])]),
    el('li', [], 'Second item')
  ]),
  el('table', [el('tr', [el('th', [], 'Term'), el('td', [], 'Definition')])]),
  el('blockquote', [el('p', [], 'Quoted words')])
]);
class MockDOMParser {
  parseFromString() { return { body: docxBody }; }
}
const docxHtmlBlocks = docxMocks(MockDOMParser, { createTextNode: textNode });
const extractedDocx = docxHtmlBlocks('<mock-docx/>');
const extractedDocxText = extractedDocx.map(block => block.text).filter(Boolean);
assert.ok(extractedDocx.some(block => block.type === 'h1' && block.text === 'Chapter one'), 'DOCX heading level must be retained');
assert.ok(extractedDocxText.includes('Opening paragraph'), 'DOCX paragraphs must be retained');
assert.ok(extractedDocxText.includes('1. First item') && extractedDocx.some(block => block.text === '• Nested item' && block.indent === 24), 'DOCX numbered and nested bulleted lists must be retained with hierarchy indentation');
assert.ok(extractedDocxText.includes('Term   |   Definition'), 'DOCX table rows must be retained as readable cells');
assert.ok(extractedDocxText.includes('“Quoted words”'), 'DOCX block quotes must be retained');

const afterVocabSource = extractFunction(html, 'function afterVocab(successMessage)');
let vocabToast = '';
const afterVocab = new Function('saveVocab', 'updBm', 'updBadge', 'renderVocab', 'syncBm', 'toast', 'return (' + afterVocabSource + ');')(
  () => true, () => {}, () => {}, () => {}, () => {}, message => { vocabToast = message; }
);
assert.equal(afterVocab('Saved.'), true, 'Vocabulary save handler must return the persistence result');
assert.equal(vocabToast, 'Saved.', 'Successful vocabulary mutations must be reported accurately');
const afterVocabFailure = new Function('saveVocab', 'updBm', 'updBadge', 'renderVocab', 'syncBm', 'toast', 'return (' + afterVocabSource + ');')(
  () => false, () => {}, () => {}, () => {}, () => {}, message => { vocabToast = message; }
);
assert.equal(afterVocabFailure('Saved.'), false, 'Failed vocabulary writes must not return success');
assert.ok(vocabToast.includes('تعذر حفظ'), 'Failed vocabulary writes must produce an accurate warning');


const pairCacheStatusSource = extractFunction(html, 'function localModelCacheStatus(cacheKeys,modelId)');
const pairCacheReadySource = extractFunction(html, 'function localModelCacheReady(status)');
const localModelCacheStatus = new Function('return (' + pairCacheStatusSource + ');')();
const localModelCacheReady = new Function('return (' + pairCacheReadySource + ');')();
function mockModelCache(modelId) {
  return [
    'https://huggingface.co/' + modelId + '/resolve/main/config.json',
    'https://huggingface.co/' + modelId + '/resolve/main/generation_config.json',
    'https://huggingface.co/' + modelId + '/resolve/main/tokenizer.json',
    'https://huggingface.co/' + modelId + '/resolve/main/onnx/encoder_model_quantized.onnx',
    'https://huggingface.co/' + modelId + '/resolve/main/onnx/decoder_model_merged_quantized.onnx'
  ];
}
const englishModelStatus = localModelCacheStatus(mockModelCache('OptimaMT/en-ar'), 'OptimaMT/en-ar');
const frenchModelStatus = localModelCacheStatus(mockModelCache('OptimaMT/fr-ar'), 'OptimaMT/fr-ar');
assert.ok(localModelCacheReady(englishModelStatus), 'English model should be considered ready only when all required artifacts exist');
assert.ok(localModelCacheReady(frenchModelStatus), 'French model should be considered ready only when all required artifacts exist');
assert.equal(localModelCacheReady(localModelCacheStatus(mockModelCache('OptimaMT/en-ar').slice(0, 4), 'OptimaMT/en-ar')), false, 'A missing ONNX decoder must keep a model incomplete');
assert.equal(localModelCacheReady(localModelCacheStatus(mockModelCache('OptimaMT/en-ar'), 'OptimaMT/fr-ar')), false, 'English model cache entries must not satisfy French model readiness');

const localTranslateSource = extractFunction(html, 'async function translateLocalText(text,lang)');
const localTranslateCalls = [];
const translateLocalText = new Function(
  'getLocalTranslator',
  'return (' + localTranslateSource + ');'
)(async lang => async (input, options) => {
  localTranslateCalls.push({ lang, input, options });
  return [{ translation_text: 'تمت الترجمة' }];
});
assert.equal(await translateLocalText('Bonjour.', 'fr'), 'تمت الترجمة', 'Local French translation should return its generated text');
assert.deepEqual(localTranslateCalls[0], {
  lang: 'fr',
  input: '>>ara<< Bonjour.',
  options: { max_new_tokens: 256 }
}, 'Local OPUS translation must add the required Arabic target token and generation limit');

const phraseSource = extractFunction(html, 'function localPhrase(sent,w,tokenIndex=-1)');
const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;
const localPhrase = new Function('WORD', 'return (' + phraseSource + ');')(WORD);
const repeatedSentence = 'She saw the dog, and she saw the cat.';
const repeatedTokens = [...repeatedSentence.matchAll(WORD)];
const sawIndices = repeatedTokens.map((match, index) => match[0].toLowerCase() === 'saw' ? index : -1).filter(index => index >= 0);
assert.equal(sawIndices.length, 2, 'Repeated-word test sentence must contain two occurrences');
const firstSawContext = localPhrase(repeatedSentence, 'saw', sawIndices[0]);
const secondSawContext = localPhrase(repeatedSentence, 'saw', sawIndices[1]);
assert.notEqual(firstSawContext, secondSawContext, 'Repeated occurrences must use their own context');
assert.ok(secondSawContext.includes('cat'), 'Second occurrence must retain its actual nearby context');


const ingestSource = extractFunction(html, 'async function ingest(f)');
let ingestToast = '';
const ingest = new Function('MAX_FILE_BYTES', 'toast', 'return (' + ingestSource + ');')(
  25 * 1024 * 1024,
  message => { ingestToast = message; }
);
await ingest({ size: 25 * 1024 * 1024 + 1, name: 'large.pdf', type: 'application/pdf' });
assert.ok(ingestToast.includes('25 ميغابايت'), 'Oversized documents must be rejected before parsing');
ingestToast = '';
await ingest({ size: 128, name: 'unknown.exe', type: 'application/octet-stream' });
assert.ok(ingestToast.includes('صيغة الملف غير مدعومة'), 'Unsupported file formats must be rejected');
assert.ok(html.includes("n.endsWith('.docx')"), 'DOCX must remain a supported input');
assert.ok(html.includes("n.endsWith('.pdf')"), 'PDF must remain a supported input');
assert.ok(html.includes("n.endsWith('.txt')"), 'TXT must remain a supported input');
assert.ok(html.includes('isImage='), 'Image OCR formats must remain supported');

console.log('Readdy validation passed: ' + inlineScripts.length + ' inline scripts, ' + ids.length + ' element IDs, cache ' + swVersion + ', ' + remoteUrls.length + ' precached remote assets.');
