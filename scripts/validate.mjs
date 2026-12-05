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
assert.ok(html.includes('async function localHybrid'), 'Local contextual translation is missing');
assert.ok(html.includes('translateLocalText(phrase,lang)'), 'Local translation must process the selected word in its surrounding phrase');
assert.ok(html.includes('translation_ar:phraseTranslation||sentenceTranslation'), 'Local translation must not present an isolated-word guess as contextual output');
assert.ok(sw.includes('req.mode === "navigate"'), 'Service worker must refresh navigation responses from the network');

assert.ok(html.includes('async function onWord'), 'Word selection and translation handler is missing');
assert.ok(html.includes('toks.indexOf(el)'), 'Context selection must use the exact clicked word occurrence');
assert.ok(html.includes('function localPhrase(sent,w,tokenIndex=-1)'), 'Occurrence-aware contextual phrase extraction is missing');
assert.ok(html.includes('function rememberTranslation(key,rec)'), 'Bounded translation cache helper is missing');
assert.ok(html.includes('while(S.cache.size>150)'), 'In-memory translation cache must be bounded');
assert.ok(html.includes("s.setAttribute('role','button')"), 'Selectable words must expose button semantics');
assert.ok(html.includes("e.key!=='Enter'&&e.key!==' '"), 'Selectable words must support keyboard activation');
assert.ok(html.includes('.wt:focus-visible'), 'Keyboard focus indicator is missing');
assert.ok(html.includes('function exportBackup()'), 'JSON vocabulary backup export is missing');
assert.ok(html.includes('async function importBackup(file)'), 'JSON vocabulary backup import is missing');
assert.ok(html.includes("data?.format!=='readdy-vocabulary-backup'"), 'Backup import must validate its format before restoring data');
assert.ok(html.includes('vocabImportInput'), 'Backup import control is missing');
assert.ok(manifest.name && manifest.start_url && manifest.display, 'PWA manifest is incomplete');

function extractFunction(source, signature) {
  const start = source.indexOf(signature);
  assert.notEqual(start, -1, 'Function source not found: ' + signature);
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
    if (char === "'" || char === '"' || char === '`') { quote = char; continue; }
    if (char === '{') depth++;
    else if (char === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error('Unclosed function: ' + signature);
}

const importSource = extractFunction(html, 'async function importBackup(file)');
const backupState = { saved: [{ word: 'bonjour', lang: 'fr', translation_ar: 'مرحبا' }] };
let persisted = '', importToast = '', refreshed = false;
const importBackup = new Function(
  'S', 'saveVocab', 'updBadge', 'renderVocab', 'syncBm', 'toast', 'console',
  'return (' + importSource + ');'
)(
  backupState,
  () => { persisted = JSON.stringify(backupState.saved); },
  () => {},
  () => { refreshed = true; },
  () => {},
  message => { importToast = message; },
  { warn() {} }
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

const storageFailureState = { saved: [] };
let storageFailureToast = '';
const importWithStorageFailure = new Function(
  'S', 'saveVocab', 'updBadge', 'renderVocab', 'syncBm', 'toast', 'console',
  'return (' + importSource + ');'
)(
  storageFailureState,
  () => { storageFailureToast = 'تعذر حفظ المفردات في مساحة المتصفح'; return false; },
  () => {}, () => {}, () => {},
  message => { storageFailureToast = message; },
  { warn() {} }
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




const phraseSource = extractFunction(html, 'function localPhrase(sent,w,tokenIndex=-1)');
const WORD = /[\\p{L}\\p{N}]+(?:['’-][\\p{L}\\p{N}]+)*/gu;
const localPhrase = new Function('WORD', 'return (' + phraseSource + ');')(WORD);
const repeatedSentence = 'She saw the dog, and she saw the cat.';
const repeatedTokens = [...repeatedSentence.matchAll(WORD)];
const sawIndices = repeatedTokens.map((match, index) => match[0].toLowerCase() === 'saw' ? index : -1).filter(index => index >= 0);
assert.equal(sawIndices.length, 2, 'Repeated-word test sentence must contain two occurrences');
const firstSawContext = localPhrase(repeatedSentence, 'saw', sawIndices[0]);
const secondSawContext = localPhrase(repeatedSentence, 'saw', sawIndices[1]);
assert.notEqual(firstSawContext, secondSawContext, 'Repeated occurrences must use their own context');
assert.ok(secondSawContext.includes('cat'), 'Second occurrence must retain its actual nearby context');

console.log('Readdy validation passed: ' + inlineScripts.length + ' inline scripts, ' + ids.length + ' element IDs, cache ' + swVersion + ', ' + remoteUrls.length + ' precached remote assets.');
