import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
const frenchCatalogue = JSON.parse(readFileSync(new URL('../content/french-books.json', import.meta.url), 'utf8'));
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.css': 'text/css; charset=utf-8'
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const target = resolve(ROOT, '.' + pathname);
    if (target !== ROOT && !target.startsWith(ROOT + sep)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    const data = await readFile(target);
    res.writeHead(200, {
      'Content-Type': MIME[extname(target)] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(data);
  } catch {
    res.writeHead(404).end('Not found');
  }
});

await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
const address = server.address();
const origin = `http://127.0.0.1:${address.port}`;
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const sizes = [
  { width: 280, height: 720, label: '280x720' },
  { width: 320, height: 720, label: '320x720' },
  { width: 360, height: 800, label: '360x800' },
  { width: 390, height: 844, label: '390x844' },
  { width: 430, height: 932, label: '430x932' },
  { width: 767, height: 1024, label: '767x1024' },
  { width: 844, height: 390, label: '844x390-landscape' },
  { width: 1024, height: 768, label: '1024x768-tablet' }
];

assert.equal(frenchCatalogue.books.length, 50, 'The curated reader must expose 50 books');
assert.ok(frenchCatalogue.books.every(book =>
  book.source === 'gutenberg' && book.access === 'public' &&
  /^https:\/\/www\.gutenberg\.org\/cache\/epub\/\d+\/pg\d+-images\.html$/.test(book.gutenbergUrl || '') &&
  !book.archiveIds?.length
), 'Every seeded library card must open a direct public edition without borrowing');

const results = [];
const pageErrors = [];
const failOnPageErrors = (page, label) => page.on('pageerror', error => pageErrors.push(label + ': ' + error.message));

async function isolateExternalRequests(page) {
  await page.route('https://**', async route => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.hostname === 'www.gutenberg.org' && requestUrl.pathname.startsWith('/cache/epub/')) {
      return route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: '<!doctype html><html><body><h1>Mock Gutenberg edition</h1><p>READDY_MOCK_GUTENBERG_TEXT_OPENED_SUCCESSFULLY</p></body></html>'
      });
    }
    if (requestUrl.hostname !== 'gutendex.com' || !requestUrl.pathname.startsWith('/books/')) return route.abort();
    const pageNumber = Math.max(1, Number(requestUrl.searchParams.get('page') || 1));
    const total = 1056;
    const start = (pageNumber - 1) * 32;
    const results = Array.from({ length: Math.max(0, Math.min(32, total - start)) }, (_, offset) => {
      const id = 800000 + start + offset + 1;
      return {
        id,
        title: 'Édition française de test ' + id,
        authors: [{ name: 'Auteur, Test ' + id }],
        languages: ['fr'],
        copyright: false,
        formats: {
          'text/html; charset=utf-8': 'https://www.gutenberg.org/cache/epub/' + id + '/pg' + id + '-images.html'
        }
      };
    });
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ count: total, results })
    });
  });
};

async function layout(page, width, state) {
  const result = await page.evaluate(() => {
    const rect = element => {
      if (!element) return null;
      const r = element.getBoundingClientRect();
      return { left: r.left, right: r.right, width: r.width, top: r.top, bottom: r.bottom, height: r.height };
    };
    const header = document.querySelector('.hdr');
    const hero = document.querySelector('.hero');
    const actions = ['uploadBtn','themeBtn','helpBtn','settingsBtn','topicsBtn','vocabularyBtn','installBtn']
      .map(id => document.getElementById(id))
      .filter(el => el && el.getClientRects().length)
      .map(el => ({ id: el.id, ...rect(el) }));
    return {
      innerWidth: window.innerWidth,
      layoutViewportWidth: document.documentElement.clientWidth,
      bodyClientWidth: document.body.clientWidth,
      innerHeight: window.innerHeight,
      documentWidth: document.documentElement.scrollWidth,
      bodyWidth: document.body.scrollWidth,
      header: { ...rect(header), clientWidth: header?.clientWidth, scrollWidth: header?.scrollWidth },
      actions,
      hero: rect(hero),
      sheet: rect(document.querySelector('.sheet')),
      topic: rect(document.querySelector('#topicLibrary')),
      topicWidth: document.querySelector('#topicLibrary')?.scrollWidth,
      topicClientWidth: document.querySelector('#topicLibrary')?.clientWidth,
      sheetScrollWidth: document.querySelector('.sheet')?.scrollWidth,
      sheetClientWidth: document.querySelector('.sheet')?.clientWidth
    };
  });
  assert.ok(result.documentWidth <= width + 1, `${state}: document horizontal overflow at ${width}px: ${JSON.stringify(result)}`);
  assert.ok(result.bodyWidth <= width + 1, `${state}: body horizontal overflow at ${width}px: ${JSON.stringify(result)}`);
  if (result.header) {
    assert.ok(result.header.right <= width + 1 && result.header.left >= -1,
      `${state}: header outside viewport at ${width}px: ${JSON.stringify(result.header)}`);
    assert.ok(result.header.scrollWidth <= result.header.clientWidth + 1,
      `${state}: header children overflow at ${width}px: ${JSON.stringify(result.header)}`);
    for (const action of result.actions) {
      assert.ok(action.left >= -1 && action.right <= width + 1,
        `${state}: header action ${action.id} outside viewport at ${width}px: ${JSON.stringify(action)}`);
    }
  }
  if (state === 'home' && (width <= 767 || (width <= 960 && result.innerHeight <= 500)) && result.hero) {
    const layoutWidth = result.bodyClientWidth || result.layoutViewportWidth || width;
    const centerError = Math.abs((result.hero.left + result.hero.right) / 2 - layoutWidth / 2);
    const viewportMetrics = JSON.stringify({hero:result.hero,bodyClientWidth:result.bodyClientWidth,layoutViewportWidth:result.layoutViewportWidth,innerWidth:result.innerWidth});
    assert.ok(centerError <= 2, `${state}: home card is not centered in the usable layout viewport at ${width}px (error ${centerError}px; ${viewportMetrics})`);
    assert.ok(result.hero.left >= -1 && result.hero.right <= layoutWidth + 1,
      `${state}: home card exceeds the usable layout viewport at ${width}px (${viewportMetrics})`);
  }
  if (state === 'reader' && result.sheet) {
    assert.ok(result.sheet.left >= -1 && result.sheet.right <= width + 1,
      `reader page exceeds the viewport at ${width}px: ${JSON.stringify(result.sheet)}`);
    assert.ok(result.sheetScrollWidth <= result.sheetClientWidth + 1,
      `reader page has internal horizontal overflow at ${width}px`);
  }
  if (state === 'library' && result.topic) {
    assert.ok(result.topic.left >= -1 && result.topic.right <= width + 1,
      `topic library exceeds the viewport at ${width}px: ${JSON.stringify(result.topic)}`);
    assert.ok(result.topicWidth <= result.topicClientWidth + 1,
      `topic library has internal horizontal overflow at ${width}px`);
  }
  return result;
}

try {
  for (const size of sizes) {
    const context = await browser.newContext({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: 1,
      isMobile: size.width <= 767,
      hasTouch: size.width <= 767,
      serviceWorkers: 'block'
    });
    const page = await context.newPage();
    failOnPageErrors(page, size.label);
    await isolateExternalRequests(page);
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof window.readPasted === 'function', null, { timeout: 10000 });
    await page.waitForTimeout(250);

    if (size.label === '280x720') {
      const extraction = await page.evaluate(() => {
        const scripts = countScriptChars('مرحبا A');
        const docxBlocks = docxHtmlBlocks(
          '<h5>Heading five</h5><p>Body paragraph.</p><h6>Heading six</h6>' +
          '<table><tbody><tr><th>Term</th><td>Definition</td></tr></tbody></table>'
        );
        const rtlBlocks = pdfBlocks([
          {s:'يسار',x:260,y:100,w:30,fs:12},
          {s:'يمين',x:300,y:100,w:30,fs:12}
        ]);
        const plainLines = verbatimLines('first line\n\nsecond line');
        return {
          scripts,
          docxTexts: docxBlocks.map(block => block.text).filter(Boolean),
          rtlText: rtlBlocks.map(block => block.text).filter(Boolean).join(''),
          plainLines: plainLines.map(block => block.text)
        };
      });
      assert.deepEqual(extraction.scripts, { ar: 5, latin: 1 },
        'Arabic reader direction must count Arabic Unicode letters accurately');
      assert.ok(extraction.docxTexts.includes('Heading five') && extraction.docxTexts.includes('Heading six'),
        'DOCX heading levels five and six must be extracted');
      assert.ok(extraction.docxTexts.some(text => text.includes('Term') && text.includes('Definition')),
        'DOCX table cells must be retained');
      assert.ok(extraction.rtlText.indexOf('يمين') < extraction.rtlText.indexOf('يسار'),
        'Arabic PDF line items must be emitted in right-to-left order');
      assert.deepEqual(extraction.plainLines, ['first line', '', 'second line'],
        'Plain-text extraction must preserve paragraph gaps');

      const ingestion = await page.evaluate(async () => {
        window.mammoth = {
          convertToHtml: async () => ({
            value: '<h5>DOCX heading</h5><p>DOCX body paragraph.</p>' +
              '<ul><li>First item</li><li>Second item</li></ul>' +
              '<table><tbody><tr><th>Field</th><td>Value</td></tr></tbody></table>'
          }),
          extractRawText: async () => ({ value: 'DOCX fallback text.' })
        };
        await readDOCX(new File(['mock-docx'], 'sample.docx', {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        }));
        const docxText = S.pages.flatMap(page => page.blocks.map(block => block.text)).filter(Boolean).join(' ');
        goHome();

        const mockPage = {
          getTextContent: async () => ({ items: [] }),
          getViewport: ({scale}) => ({ width: 300 * scale, height: 400 * scale }),
          render: () => ({ promise: Promise.resolve() }),
          cleanup: () => {}
        };
        const mockPdf = {
          numPages: 1,
          getPage: async () => mockPage,
          destroy: async () => {}
        };
        window.pdfjsLib = {
          GlobalWorkerOptions: {},
          getDocument: () => ({ promise: Promise.resolve(mockPdf) })
        };
        window.Tesseract = {
          createWorker: async () => ({
            recognize: async () => ({
              data: { text: 'OCR recovered words from scanned page.', confidence: 92 }
            }),
            terminate: async () => {}
          })
        };
        await readPDF(new File(['mock-pdf'], 'scanned.pdf', { type: 'application/pdf' }));
        const pdfText = S.pages.flatMap(page => page.blocks.map(block => block.text)).filter(Boolean).join(' ');
        goHome();
        return { docxText, pdfText };
      });
      assert.ok(ingestion.docxText.includes('DOCX heading') &&
        ingestion.docxText.includes('First item') &&
        ingestion.docxText.includes('Field') && ingestion.docxText.includes('Value'),
        'DOCX ingestion must extract headings, list items and table cells');
      assert.ok(ingestion.pdfText.includes('OCR recovered words from scanned page'),
        'Scanned PDF ingestion must use OCR when its text layer is empty');
    }

    const home = await layout(page, size.width, 'home');
    if (size.width <= 767 || (size.width <= 960 && size.height <= 500)) {
      const headerDisplay = await page.locator('.hdr').evaluate(el => getComputedStyle(el).display);
      assert.equal(headerDisplay, 'grid', `Phone header is not using the responsive grid at ${size.label}`);
      const headerBrand = await page.locator('.hdr .brand span').evaluate(el => getComputedStyle(el).display);
      assert.notEqual(headerBrand, 'none', `Readdy wordmark is hidden at ${size.width}px`);
    }
    await mkdir(resolve(ROOT, 'test-results'), { recursive: true });
    await page.screenshot({ path: resolve(ROOT, 'test-results', `home-${size.label}.png`), fullPage: true });

    const websiteSplash = page.locator('#appSplash');
    assert.equal(await websiteSplash.isVisible(), false,
      'The branded splash must not auto-open when Readdy is visited as a website.');

    // Open an actual document with a deliberately long token to exercise wrapping.
    await page.evaluate(() => {
      const input = document.getElementById('pasteInput');
      input.value = 'Mobile reader layout check\nA very long unbroken token: ' + 'x'.repeat(180) +
        '\nA second line verifies normal paragraph wrapping and punctuation.';
      window.readPasted();
    });
    await page.locator('.sheet').first().waitFor({ timeout: 5000 });
    await page.waitForTimeout(180);
    const reader = await layout(page, size.width, 'reader');

    if (size.width <= 767 || (size.width <= 960 && size.height <= 500)) {
      const titleBox = await page.locator('#docTitleInput').boundingBox();
      assert.ok(titleBox && titleBox.x >= -1 && titleBox.x + titleBox.width <= size.width + 1,
        'document title field is missing or exceeds phone viewport at ' + size.label + ': ' + JSON.stringify(titleBox));
    }
    if (size.width <= 767) {
      const wordWidth = await page.locator('.body').first().evaluate(el => ({
        scroll: el.scrollWidth, client: el.clientWidth
      }));
      assert.ok(wordWidth.scroll <= wordWidth.client + 1,
        `long reader token overflows at ${size.width}px: ${JSON.stringify(wordWidth)}`);
    }

    await page.locator('#vocabularyBtn').click();
    await page.waitForFunction(() => { const el = document.getElementById('drawer'); return el?.classList.contains('open') && el.getBoundingClientRect().left >= -0.5; });
    const drawer = await page.locator('#drawer').boundingBox();
    assert.ok(drawer && drawer.x >= -1 && drawer.x + drawer.width <= size.width + 1,
      'vocabulary drawer exceeds viewport at ' + size.width + ': ' + JSON.stringify(drawer));
    await page.locator('#drawer .ibtn[aria-label="إغلاق"]').click();
    await page.waitForFunction(() => { const el = document.getElementById('drawer'); return !el?.classList.contains('open') && el.getBoundingClientRect().right <= 0.5; });
    await page.evaluate(() => window.show('apiModal', 1));
    const modal = await page.locator('#apiModal .mbox').boundingBox();
    assert.ok(modal && modal.x >= -1 && modal.x + modal.width <= size.width + 1,
      `settings modal exceeds viewport at ${size.width}px: ${JSON.stringify(modal)}`);
    await page.evaluate(() => window.show('apiModal', 0));

    await page.evaluate(() => window.openTopicLibrary());
    await page.waitForFunction(
      () => {
        const total = Number(document.getElementById('topicFrenchTotal')?.textContent || 0);
        const cards = document.querySelectorAll('#topicFrenchGrid .topic-french-card').length;
        return total >= 50 && cards >= 50;
      },
      null,
      { timeout: 10000 }
    );

    if (size.label === sizes[0].label) {
      // Exercise the real public-catalogue import once, not just the 50-book seed.
      await page.waitForFunction(
        () => {
          const total = Number(document.getElementById('topicFrenchTotal')?.textContent || 0);
          const status = document.getElementById('topicFrenchImportStatus')?.textContent || '';
          const button = document.getElementById('topicFrenchExpandButton');
          const label = button?.textContent || '';
          return total >= 1050 || /تعذّر تحميل|Could not load|Try again|إعادة المحاولة/i.test(status + ' ' + label);
        },
        null,
        { timeout: 90000 }
      );
      let catalogueState = await page.evaluate(() => ({
        total: Number(document.getElementById('topicFrenchTotal')?.textContent || 0),
        status: document.getElementById('topicFrenchImportStatus')?.textContent || '',
        button: document.getElementById('topicFrenchExpandButton')?.textContent || ''
      }));
      if (catalogueState.total < 1050) {
        const retry = page.locator('#topicFrenchExpandButton');
        if (await retry.isEnabled()) {
          await retry.click();
          await page.waitForFunction(
            () => {
              const total = Number(document.getElementById('topicFrenchTotal')?.textContent || 0);
              const status = document.getElementById('topicFrenchImportStatus')?.textContent || '';
              return total >= 1050 || /تعذّر تحميل|Could not load|Try again|إعادة المحاولة/i.test(status);
            },
            null,
            { timeout: 90000 }
          );
          catalogueState = await page.evaluate(() => ({
            total: Number(document.getElementById('topicFrenchTotal')?.textContent || 0),
            status: document.getElementById('topicFrenchImportStatus')?.textContent || '',
            button: document.getElementById('topicFrenchExpandButton')?.textContent || ''
          }));
        }
      }
      assert.ok(catalogueState.total >= 1050,
        'The expanded French catalogue did not add books beyond the 50 curated titles: ' + JSON.stringify(catalogueState));
    }
    const library = await layout(page, size.width, 'library');
    await page.screenshot({ path: resolve(ROOT, 'test-results', `library-${size.label}.png`), fullPage: true });

    if (size.label === sizes[0].label) {
      await page.locator('#topicFrenchGrid [data-french-open]').first().click();
      await page.waitForFunction(() => {
        const content = [...document.querySelectorAll('.sheet .body')].map(node => node.innerText).join(' ');
        return document.getElementById('topicLibrary')?.hidden && content.includes('READDY_MOCK_GUTENBERG_TEXT_OPENED_SUCCESSFULLY');
      }, null, { timeout: 12000 });
      await page.evaluate(() => goHome());
    }

    results.push({
      viewport: size.label,
      documentWidth: home.documentWidth,
      headerHeight: Math.round(home.header?.height || 0),
      readerPageWidth: Math.round(reader.sheet?.width || 0),
      topicWidth: Math.round(library.topic?.width || 0)
    });
    await context.close();
  }

  // Installed-app launches show the current branded logo splash, including its intro sound control.
  for (const size of [
    { width: 390, height: 844, label: 'app-phone' },
    { width: 844, height: 390, label: 'app-short-landscape' }
  ]) {
    const context = await browser.newContext({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: 1,
      isMobile: size.width <= 767,
      hasTouch: size.width <= 767,
      serviceWorkers: 'block'
    });
    await context.addInitScript(() => {
      const nativeMatchMedia = window.matchMedia.bind(window);
      window.matchMedia = query => {
        if (query === '(display-mode: standalone)') {
          return { matches:true, media:query, onchange:null, addListener(){}, removeListener(){}, addEventListener(){}, removeEventListener(){}, dispatchEvent(){return true;} };
        }
        return nativeMatchMedia(query);
      };
      localStorage.setItem('readdy_hide_app_launch_modal_v1','true');
    });
    const page = await context.newPage();
    failOnPageErrors(page, size.label);
    await isolateExternalRequests(page);
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const splash = page.locator('#appSplash');
    await splash.waitFor({ state:'visible', timeout:5000 });
    const splashBox = await splash.boundingBox();
    assert.ok(splashBox && splashBox.x <= 1 && splashBox.y <= 1 &&
      splashBox.width >= size.width - 1 && splashBox.height >= size.height - 1,
      'App splash must cover the full screen at ' + size.label + ': ' + JSON.stringify(splashBox));
    assert.equal(await splash.locator('.app-splash-logo img').evaluate(img => img.complete && img.naturalWidth > 0), true,
      'Readdy logo must load in the splash screen.');
    assert.equal(await splash.locator('.app-splash-headline').count(), 0,
      'Promotional headline must not appear in the app intro.');
    assert.equal(await splash.locator('.app-splash-art .app-splash-logo').isVisible(), true,
      'Current Readdy logo artwork must be visible in the app intro.');
    assert.equal(await splash.locator('#appSplashSound').isVisible(), true, 'Intro sound control must be available.');
    assert.equal(await splash.locator('#appSplashSkip').isVisible(), true, 'Splash skip control must be available.');
    if(size.height<=500){
      const mainBox=await splash.locator('.app-splash-main').boundingBox();
      const controlsBox=await splash.locator('.app-splash-controls').boundingBox();
      assert.ok(mainBox&&mainBox.y>=-1&&mainBox.y+mainBox.height<=size.height+1,
        'Splash content must fit on short landscape screens: '+JSON.stringify(mainBox));
      assert.ok(controlsBox&&controlsBox.y+controlsBox.height<=size.height+1,
        'Splash controls must fit on short landscape screens: '+JSON.stringify(controlsBox));
    }
    await splash.locator('#appSplashSkip').click();
    await page.waitForFunction(() => document.getElementById('appSplash').hidden, null, {timeout:2000});
    await page.reload({waitUntil:'domcontentloaded'});
    await splash.waitFor({state:'visible',timeout:5000});
    assert.equal(await splash.isVisible(),true,'Splash must play on every installed-app launch.');
    results.push({viewport:size.label,splash:'shown-on-every-app-launch',branding:'loaded',soundControl:'available'});
    await context.close();
  }
} finally {
  await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}

assert.deepEqual(pageErrors, [], 'Browser runtime errors detected: ' + pageErrors.join(' | '));
console.log('Phone layout browser checks passed:');
for (const result of results) console.log(JSON.stringify(result));
