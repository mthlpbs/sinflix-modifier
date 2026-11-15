// Exercise compact title actions with TMDb disabled, using the real MDL resolver.
const { chromium } = require(process.env.SFX_PLAYWRIGHT_PATH || 'playwright');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const source = fs.readFileSync(path.join(__dirname, '..', 'sinflix-modifier.user.js'), 'utf8');

(async () => {
    const browser = await chromium.launch({ headless: true,
        executablePath: process.env.SFX_BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
    const errors = [];
    const screenshots = path.join(os.tmpdir(), 'sfx-media-redesign');
    fs.mkdirSync(screenshots, { recursive: true });
    try {
        async function setup(options = {}) {
            const page = await browser.newPage({ viewport: { width: 1000, height: 700 }, ...options });
            page.on('pageerror', e => errors.push(e.message));
            await page.route('**/*', route => route.request().url() === 'https://rentry.co/sin-flix'
                ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head></head><body></body></html>' }) : route.abort());
            await page.goto('https://rentry.co/sin-flix');
            await page.setContent(`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
                <body style="background:#242424;color:#eee;font-family:Segoe UI;padding:24px">
                <h1>SinFlix</h1><div class="entry-text"><article><h4>Completed dramas</h4><p>
                <span id="family" class="sfx-drama-title" role="button" tabindex="0" data-name="Family Register (2026)">Family Register</span> [720p]<br>
                <span id="unknown" class="sfx-drama-title" role="button" tabindex="0" data-name="Unfindable (2026)">Unfindable</span> [720p]<br>
                <span id="pending" class="sfx-drama-title" role="button" tabindex="0" data-name="Pending (2026)">Pending</span> [720p]<br>
                <span id="long" class="sfx-drama-title" role="button" tabindex="0" data-name="A Much Longer Drama Title That Wraps Across Several Lines (2026)">Long title</span> [720p]
                </p></article></div></body></html>`);
            await page.evaluate(({ fallback }) => {
                if (fallback) delete HTMLElement.prototype.popover;
                window.values = { 'sfx-tmdb-enabled': false };
                window.GM_getValue = (key, other) => key in values ? values[key] : other;
                window.GM_setValue = (key, value) => { values[key] = value; };
                window.GM_addStyle = css => { const el = document.createElement('style'); el.textContent = css; document.head.append(el); };
                window.copied = [];
                window.GM_setClipboard = async text => { if (window.failClipboard) throw new Error('Denied'); copied.push(text); };
                window.opened = [];
                window.open = (...args) => { opened.push(args); return {}; };
                window.requests = [];
                window.pending = [];
                window.GM_xmlhttpRequest = request => {
                    requests.push(request.url);
                    if (!request.url.startsWith('https://mydramalist.com/search?')) throw new Error('Unexpected request: ' + request.url);
                    const query = new URL(request.url).searchParams.get('q');
                    const name = query.startsWith('Unfindable') ? 'Completely Unrelated' : query.replace(/\s*\(2026\)/, '');
                    const respond = () => request.onload({ status: 200, finalUrl: request.url,
                        responseText: [2020, 2026].map((year, i) => `<div id="mdl-${100 + i}" class="box"><h6 class="title"><a href="/${100 + i}-family-register">${name}</a></h6><span class="text-muted">South Korea, ${year}, Drama</span></div>`).join('') });
                    if (query.startsWith('Pending')) pending.push(respond);
                    else setTimeout(respond, 30);
                };
            }, { fallback: !!options.fallback });
            await page.addScriptTag({ content: source });
            await page.locator('#sfx-popover-menu').waitFor({ state: 'attached' });
            return page;
        }
        const page = await setup();
        const popup = page.locator('#sfx-popover-menu');
        const status = popup.locator('[role="status"]');
        const open = async id => { await page.locator('#' + id).click(); await popup.waitFor({ state: 'visible' }); };
        await open('family');
        const bounds = await popup.boundingBox();
        assert.equal(bounds.width, 264);
        assert(bounds.height < 190, `Compact desktop popup height: ${bounds.height}`);
        assert.deepEqual(await page.locator('#family').evaluate(el => {
            const css = getComputedStyle(el); return [css.borderBottomWidth, css.textDecorationLine];
        }), ['0px', 'none']);
        assert.equal(await popup.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(43, 51, 64)');
        await page.screenshot({ path: path.join(screenshots, 'title-actions-compact.png') });
        await page.getByRole('button', { name: 'Copy title', exact: true }).click();
        await status.filter({ hasText: 'Title copied' }).waitFor();
        assert.deepEqual(await page.evaluate(() => copied), ['Family Register (2026)']);
        await page.getByRole('button', { name: 'Copy MyDramaList link', exact: true }).click();
        await status.filter({ hasText: 'MyDramaList link copied' }).waitFor();
        assert.equal(await page.evaluate(() => copied.at(-1)), 'https://mydramalist.com/101-family-register', 'Match the release year without contacting TMDb');
        await page.evaluate(() => { window.failClipboard = true; });
        await page.locator('#sfx-popover-mdl-copy').click();
        await status.filter({ hasText: 'Couldn’t copy the link' }).waitFor();
        assert.equal(await page.evaluate(() => copied.length), 2, 'Clipboard failure never reports success');
        await page.evaluate(() => { window.failClipboard = false; });
        await page.locator('#sfx-popover-mdl-copy').click();
        await status.filter({ hasText: 'MyDramaList link copied' }).waitFor();
        await page.screenshot({ path: path.join(screenshots, 'title-actions-copy-success.png') });
        await page.keyboard.press('Escape');
        await popup.waitFor({ state: 'hidden' });
        assert.equal(await page.evaluate(() => document.activeElement.id), 'family');
        await open('family');
        await page.locator('#family').click();
        await popup.waitFor({ state: 'hidden' });
        await open('unknown');
        const copyCount = await page.evaluate(() => copied.length);
        await page.locator('#sfx-popover-mdl-copy').click();
        await status.filter({ hasText: 'No matching link found' }).waitFor();
        assert.equal(await page.evaluate(() => copied.length), copyCount, 'Do not copy an unrelated search result');
        await page.locator('h1').click();
        await popup.waitFor({ state: 'hidden' });
        await open('pending');
        await page.locator('#sfx-popover-mdl-copy').click();
        await status.filter({ hasText: 'Finding MyDramaList link' }).waitFor();
        await page.locator('#sfx-popover-mdl-copy').dispatchEvent('click');
        assert.equal(await page.evaluate(() => pending.length), 1, 'Repeated clicks do not duplicate pending requests');
        await open('family');
        await page.evaluate(() => pending.splice(0).forEach(respond => respond()));
        await page.waitForFunction(() => document.querySelector('.sfx-popover-status').textContent === '');
        assert.equal(await page.evaluate(() => copied.length), copyCount, 'A previous title cannot overwrite the clipboard');
        await page.getByRole('button', { name: 'Search Google', exact: true }).click();
        await popup.waitFor({ state: 'hidden' });
        assert.equal(await page.evaluate(() => opened.at(-1).length), 2, 'Search uses a tab by default');
        await page.evaluate(() => { values['sfx-drama-search-open-style'] = 'popup'; });
        await open('family');
        await page.getByRole('button', { name: 'Search MyDramaList', exact: true }).click();
        assert((await page.evaluate(() => opened.at(-1)[2])).includes('width=900'), 'Search respects popup preference');
        await page.locator('#family').focus();
        await page.keyboard.press('Enter');
        await popup.waitFor({ state: 'visible' });
        assert.equal(await page.evaluate(() => document.activeElement.id), 'sfx-popover-google');
        await page.keyboard.press('Escape');
        for (const [width, height] of [[320, 640], [390, 844], [700, 270]]) {
            await page.setViewportSize({ width, height });
            await open('long');
            const box = await popup.boundingBox();
            assert(box.x >= 12 && box.x + box.width <= width - 12, 'Popup fits horizontal viewport');
            assert(box.y >= 12 && box.y + box.height <= height - 12, 'Popup fits short viewports');
            assert(await popup.evaluate(el => el.scrollWidth <= el.clientWidth), 'Long titles wrap without horizontal overflow');
            await page.screenshot({ path: path.join(screenshots, `title-actions-${width}.png`) });
            await page.keyboard.press('Escape');
        }
        assert((await page.evaluate(() => requests)).every(url => url.startsWith('https://mydramalist.com/')));
        const touch = await setup({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
        await touch.locator('#family').tap();
        for (const button of await touch.locator('#sfx-popover-menu button').all()) {
            const box = await button.boundingBox();
            assert(box.width >= 44 && box.height >= 44, 'Touch controls keep 44px targets');
        }
        await touch.screenshot({ path: path.join(screenshots, 'title-actions-touch.png') });
        const fallback = await setup({ fallback: true });
        const fallbackPopup = fallback.locator('#sfx-popover-menu');
        await fallback.locator('#family').click();
        await fallbackPopup.waitFor({ state: 'visible' });
        await fallback.getByRole('button', { name: 'Copy MyDramaList link', exact: true }).click();
        await fallbackPopup.locator('[role="status"]').filter({ hasText: 'MyDramaList link copied' }).waitFor();
        await fallback.locator('h1').click();
        await fallbackPopup.waitFor({ state: 'hidden' });
        await fallback.locator('#family').click();
        await fallback.keyboard.press('Escape');
        await fallbackPopup.waitFor({ state: 'hidden' });
        assert.deepEqual(errors, []);
        console.log('Compact title actions passed: sizing, no underline, MDL matching/copy, error/retry, stale request, search preferences, dismissal, keyboard, touch and fallback.');
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
