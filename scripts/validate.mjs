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

console.log('Readdy validation passed: ' + inlineScripts.length + ' inline scripts, ' + ids.length + ' element IDs, cache ' + swVersion + ', ' + remoteUrls.length + ' precached remote assets.');
