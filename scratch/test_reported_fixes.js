// Run with Node.js and jsdom available on NODE_PATH (no live API calls).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const source = fs.readFileSync(path.join(__dirname, '..', 'sinflix-modifier.user.js'), 'utf8').replace(/\r\n/g, '\n');
// Expose the real closure functions only in the test copy, retaining the production DOM/templates.
const instrumented = source.replace(
    '        // Click handler to open the options popover or TheMovieDB modal when title is clicked',
    `        window.mediaTest = {
            renderMediaView, resetMediaState, closeTmdbModal, createTmdbModal,
            openTmdbModal, loadMediaById, loadAndRenderPersonView,
            setDetailsFetcher(fetcher) {
                fetchTmdbDetails = fetcher;
                fetchTmdbMediaById = fetcher;
                fetchTmdbPerson = fetcher;
            },
            setFetchers(rt, imdb) {
                fetchRottenTomatoesRating = rt;
                fetchImdbRating = imdb;
                resolveMdlDrama = async () => null;
            }
        };
        // Click handler to open the options popover or TheMovieDB modal when title is clicked`
).replace(/    if \(document.readyState === 'loading'\) \{[\s\S]*?\n    \}\n\}\)\(\);\s*$/, `
    window.sfxTest = { init, performSearch, clearHighlights, showMegaFetchrrPill,
        linkifyAndSetupAnchors, enhanceBuzzheavierContent, enhancePstMoeContent,
        cancelActiveSelection, getSetting, setSetting, resolveWithFallback,
        setDirectLinkResolver(resolver) { fetchDirectLink = resolver; } };
})();`);
assert.notEqual(instrumented, source);

function boot(t, { url = 'https://rentry.co/sin-flix', html = '', settings = {}, gmStyle = true, init = true } = {}) {
    const dom = new JSDOM(`<!doctype html><html><head></head><body>${html}</body></html>`, {
        url, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: new VirtualConsole()
    });
    t.after(() => dom.window.close());
    const w = dom.window;
    // jsdom does not implement native dialog lifecycle; browser coverage verifies modality.
    w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    w.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new w.Event('close')); };
    const values = new Map(Object.entries(settings));
    const errors = [];
    w.console.error = (...args) => errors.push(args.map(String).join(' '));
    t.after(() => assert.deepEqual(errors, [], 'No caught runtime errors'));
    w.GM_getValue = (key, fallback) => values.has(key) ? values.get(key) : fallback;
    w.GM_setValue = (key, val) => values.set(key, val);
    w.GM_xmlhttpRequest = options => options.onerror?.(new Error('Offline test'));
    w.GM_setClipboard = () => {};
    w.HTMLElement.prototype.scrollIntoView = () => {};
    w.scrollTo = () => {};
    let styleCalls = 0;
    if (gmStyle) w.GM_addStyle = css => {
        styleCalls++;
        const style = w.document.createElement('style');
        style.textContent = css;
        w.document.head.appendChild(style);
    };
    w.eval(instrumented);
    assert(w.sfxTest, 'Outer test hooks installed');
    if (init) w.sfxTest.init();
    return { w, doc: w.document, api: w.sfxTest, values, styleCalls: () => styleCalls };
}

function deferred() {
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
}
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
const media = (overrides = {}) => ({
    id: 1, name: 'Test Drama', _mediaType: 'tv', first_air_date: '2024-01-01',
    vote_average: 7.5, vote_count: 12, external_ids: { imdb_id: 'tt1234567' }, ...overrides
});
const hidden = (doc, id) => doc.getElementById(id).style.display === 'none';

test('search finds adjacent nodes, treats HTML literally, preserves links, and clears cleanly', t => {
    const { doc, api, w } = boot(t);
    const container = doc.createElement('div');
    container.className = 'entry-text';
    container.innerHTML = '<article><p>Drama Drama</p><a href="https://example.com">drama</a><p>DRAMA</p><p></p></article>';
    doc.body.prepend(container);
    const article = container.querySelector('article');
    const hostile = '<img src=x onerror="alert(1)"> Drama & <script>bad()</script>';
    article.lastChild.textContent = hostile;
    const original = article.textContent;
    const anchor = article.querySelector('a');
    let clicks = 0;
    anchor.addEventListener('click', e => { e.preventDefault(); clicks++; });
    api.performSearch('drama');
    assert.equal(article.querySelectorAll('.sfx-search-highlight').length, 5);
    assert.equal(doc.getElementById('sfx-island-count').textContent, '1/5');
    assert.equal(article.querySelectorAll('img, script').length, 0);
    assert.equal(article.textContent, original);
    anchor.dispatchEvent(new w.MouseEvent('click', { bubbles: false, cancelable: true }));
    assert.equal(clicks, 1);
    doc.getElementById('sfx-island-next').click();
    assert.equal(doc.getElementById('sfx-island-count').textContent, '2/5');
    api.performSearch('<img');
    assert.equal(article.querySelectorAll('.sfx-search-highlight').length, 1);
    api.performSearch('alert(1)');
    assert.equal(article.querySelectorAll('.sfx-search-highlight').length, 1);
    api.performSearch('x');
    assert.equal(article.querySelectorAll('.sfx-search-highlight').length, 0);
    assert.equal(article.textContent, original);
    assert.equal(doc.getElementById('sfx-island-count').textContent, '0/0');
});

for (const gmStyle of [true, false]) {
    test(`global CSS is injected once (${gmStyle ? 'GM_addStyle' : 'fallback'})`, t => {
        const { doc, styleCalls } = boot(t, { gmStyle, init: false });
        assert.equal(styleCalls(), gmStyle ? 1 : 0);
        assert.equal(doc.querySelectorAll('style').length, 1);
    });
}

test('MEGA pill respects disabled, enabled, repeated and changed settings', t => {
    const { api, doc, styleCalls } = boot(t, {
        url: 'https://mega.nz/file/abc#key', init: false, settings: { 'sfx-mega-fetchrr-enabled': false }
    });
    api.showMegaFetchrrPill();
    assert.equal(doc.getElementById('sfx-fetchrr-pill'), null);
    assert.equal(styleCalls(), 1);
    api.setSetting('sfx-mega-fetchrr-enabled', true);
    api.showMegaFetchrrPill();
    api.showMegaFetchrrPill();
    assert.equal(doc.querySelectorAll('#sfx-fetchrr-pill').length, 1);
    api.setSetting('sfx-mega-fetchrr-enabled', false);
    api.showMegaFetchrrPill();
    assert.equal(doc.getElementById('sfx-fetchrr-pill'), null);
});

test('the main download style persists all choices and replaces the BuzzHeavier override', t => {
    const { doc, w, values } = boot(t, { settings: { 'sfx-download-link-style': 'popup', 'sfx-buzzheavier-download-style': 'self' } });
    const select = doc.getElementById('sfx-select-download-style');
    assert.equal(doc.getElementById('sfx-select-buzzheavier-download-style'), null);
    assert.equal(select.value, 'popup');
    for (const value of ['self', 'tab', 'popup']) {
        select.value = value;
        select.dispatchEvent(new w.Event('change'));
        assert.equal(values.get('sfx-download-link-style'), value);
        assert.equal(w.localStorage.getItem('sfx-download-link-style'), JSON.stringify(value));
    }
    for (const [id, key] of [
        ['split', 'sfx-bh-quality-split'], ['copy-all', 'sfx-bh-copy-all'], ['custom-select', 'sfx-bh-custom-select']
    ]) {
        const toggle = doc.getElementById(`sfx-toggle-buzzheavier-${id}`);
        toggle.checked = false;
        toggle.dispatchEvent(new w.Event('change'));
        assert.equal(values.get(key), false);
    }
});

test('existing, generated and dynamically inserted download links read the current main style on click', t => {
    const { doc, w, api } = boot(t, { html: '<div class="entry-text"><article><p>Drama [720p] (8ep) - <a id="existing" href="https://x.gd/test" target="_blank">PrivateBin</a> a1b2c3d4e5f6</p><div class="admonition"><a id="info" href="https://example.com">Help</a></div></article></div>', settings: { 'sfx-download-link-style': 'popup' } });
    const opened = [];
    w.open = (url, target, features) => { opened.push({ url, target, features }); return {}; };
    doc.querySelector('#existing').click();
    assert.equal(opened.at(-1).url, 'https://x.gd/test');
    assert(opened.at(-1).features.includes('popup=yes'));
    api.setSetting('sfx-download-link-style', 'tab');
    doc.querySelector('a[href*="buzzheavier"]').click();
    assert.equal(opened.at(-1).url, 'https://buzzheavier.com/a1b2c3d4e5f6');
    assert.equal(opened.at(-1).features, 'noopener,noreferrer');
    api.setSetting('sfx-download-link-style', 'popup');
    const late = doc.createElement('a');
    late.href = 'https://mega.nz/file/late'; late.textContent = 'MEGA';
    doc.querySelector('article p').append(late);
    late.click();
    assert.equal(opened.at(-1).url, late.href);
    assert(opened.at(-1).features.includes('popup=yes'));
    const before = opened.length;
    late.addEventListener('click', e => e.preventDefault());
    late.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
    doc.querySelector('#info').addEventListener('click', e => e.preventDefault());
    doc.querySelector('#info').click();
    assert.equal(opened.length, before, 'Modified clicks and informational links keep native handling');
});

test('BuzzHeavier reserves a popup before resolving and follows the main preference', t => {
    const { w, api } = boot(t, { settings: { 'sfx-download-link-style': 'popup', 'sfx-buzzheavier-download-style': 'tab' } });
    let callback;
    api.setDirectLinkResolver((url, server, resolved) => { callback = resolved; });
    const opened = [];
    w.open = (url, target, features) => { const popup = { url, target, features, closed: false, location: { href: url } }; opened.push(popup); return popup; };
    api.resolveWithFallback('https://buzzheavier.com/a1b2c3d4e5f6', 0, 'dl');
    assert.equal(opened.length, 1);
    assert.equal(opened[0].url, 'about:blank', 'Popup opens during activation, before asynchronous resolution');
    callback('https://download.example/episode.mkv');
    assert.equal(opened[0].location.href, 'https://download.example/episode.mkv');
    assert.equal(opened.length, 1, 'Resolution reuses the popup');
    api.setSetting('sfx-download-link-style', 'tab');
    const tabs = [];
    w.GM_openInTab = url => tabs.push(url);
    api.resolveWithFallback('https://buzzheavier.com/a1b2c3d4e5f6', 0, 'dl');
    callback('https://download.example/second.mkv');
    assert.deepEqual(tabs, ['https://download.example/second.mkv']);
});

test('BuzzHeavier filenames and sizes render as literal text', t => {
    const { doc, api } = boot(t, { init: false, url: 'https://buzzheavier.com/abc', html: `
        <div class="file-name"></div><div class="download-row">
        <a class="download-btn" hx-get="/abc/download"><span class="size"></span></a></div>` });
    const filename = '<img src=x onerror="bad()"> & episode.mkv';
    const size = '<svg onload="bad()"> 1 GB';
    doc.querySelector('.file-name').textContent = filename;
    doc.querySelector('.size').textContent = size;
    api.enhanceBuzzheavierContent();
    const card = doc.querySelector('.sfx-bh-single-card');
    assert(card);
    assert.equal(card.querySelector('.sfx-bh-file-title').textContent, filename);
    assert.equal(card.querySelector('.sfx-bh-file-size').textContent, size);
    assert.equal(card.querySelector('[onerror], [onload], img'), null);
});

test('paste labels and copy titles escape HTML and attributes', t => {
    const { doc, api } = boot(t, { init: false, url: 'https://pst.moe/paste/abc', html: '<pre></pre>' });
    const label = '1080p"><img src=x onerror="bad()">';
    doc.querySelector('pre').textContent = `--- ${label} ---\nhttps://example.com/episode.mkv`;
    api.enhancePstMoeContent(doc.querySelector('pre'));
    const section = doc.querySelector('.sfx-pst-section');
    assert(section);
    assert.equal(section.querySelector('.sfx-quality-badge').textContent, label);
    assert(section.querySelector('.sfx-bh-copy-dropdown-trigger').title.includes(label));
    assert.equal(section.querySelector('img, [onerror]'), null);
    assert(section.querySelector('.sfx-copy-all-item').textContent.includes(label));
});

test('linkification handles adjacent URL text nodes', t => {
    const { doc, api } = boot(t, { init: false });
    const div = doc.createElement('div');
    for (const url of ['https://one.example/a', 'https://two.example/b']) {
        const p = doc.createElement('p');
        p.textContent = url;
        div.appendChild(p);
    }
    api.linkifyAndSetupAnchors(div, true);
    assert.equal(div.querySelectorAll('a').length, 2);
    assert.equal(div.querySelectorAll('a[target="_self"]').length, 2);
});

test('selection cancellation tolerates missing island labels and removes all selectors', t => {
    const { doc, api } = boot(t, { init: false, html: `
        <div id="sfx-island-wrap" class="sfx-progress-mode"><div class="sfx-island-selection-actions"></div></div>
        <div class="sfx-checkbox-col"></div><div class="sfx-pst-checkbox-col"></div>` });
    api.cancelActiveSelection();
    assert.equal(doc.querySelector('.sfx-checkbox-col, .sfx-pst-checkbox-col, .sfx-island-selection-actions'), null);
});

test('ratings hide missing/invalid data, show real scores, and reset gallery/ring/subscore', async t => {
    const { w, doc } = boot(t);
    const api = w.mediaTest;
    api.setFetchers(async () => ({ tomatometer: '0%', audience: '86%' }), async () => ({ rating: '8.2' }));
    api.renderMediaView(media());
    await flush();
    for (const id of ['sfx-tmdb-tmdb-card', 'sfx-tmdb-rt-card', 'sfx-tmdb-imdb-card']) assert(!hidden(doc, id));
    assert.equal(doc.getElementById('sfx-tmdb-rt-score').textContent, '0%');
    assert.equal(doc.getElementById('sfx-tmdb-rt-subval').textContent, '🍿 86%');
    assert.equal(doc.getElementById('sfx-tmdb-imdb-score').textContent, '8.2');
    const modal = api.createTmdbModal();
    doc.getElementById('sfx-tmdb-images-section').style.display = 'block';
    api.resetMediaState(modal);
    assert.equal(doc.getElementById('sfx-user-score-bar').getAttribute('stroke-dasharray'), '0, 100');
    assert(hidden(doc, 'sfx-tmdb-images-section'));
    assert(hidden(doc, 'sfx-tmdb-rt-subval'));
    assert.equal(doc.getElementById('sfx-tmdb-imdb-score').textContent, '--');
    for (const invalid of [null, { tomatometer: 'N/A', audience: 'No score' }, { tomatometer: '101%' }]) {
        api.setFetchers(async () => invalid, async () => ({ rating: 'N/A' }));
        api.renderMediaView(media({ vote_count: 0 }));
        await flush();
        for (const id of ['sfx-tmdb-tmdb-card', 'sfx-tmdb-rt-card', 'sfx-tmdb-imdb-card']) assert(hidden(doc, id));
    }
    api.setFetchers(async () => ({ audience: '75%' }), async () => ({ rating: 'Infinity' }));
    api.renderMediaView(media({ vote_average: Infinity }));
    await flush();
    assert(!hidden(doc, 'sfx-tmdb-rt-card'));
    assert(hidden(doc, 'sfx-tmdb-rt-subval'));
    assert(hidden(doc, 'sfx-tmdb-tmdb-card'));
    assert(hidden(doc, 'sfx-tmdb-imdb-card'));
    assert.equal(doc.getElementById('sfx-tmdb-rt-score').textContent, '75%');
});

test('late ratings cannot overwrite another title, a same-ID movie, or a reopened title', async t => {
    const { w, doc } = boot(t);
    const api = w.mediaTest;
    for (const replacement of [media({ id: 2 }), media({ _mediaType: 'movie' }), media()]) {
        const rt = deferred(), imdb = deferred();
        api.setFetchers(() => rt.promise, () => imdb.promise);
        api.renderMediaView(media());
        api.setFetchers(async () => ({ tomatometer: '50%' }), async () => ({ rating: '5.0' }));
        api.renderMediaView(replacement);
        await flush();
        rt.resolve({ tomatometer: '99%', audience: '99%', url: 'https://example.com/stale' });
        imdb.resolve({ rating: '9.9' });
        await flush();
        assert.equal(doc.getElementById('sfx-tmdb-rt-score').textContent, '50%');
        assert.equal(doc.getElementById('sfx-tmdb-imdb-score').textContent, '5.0');
        assert(hidden(doc, 'sfx-tmdb-rt-subval'));
        assert(!doc.getElementById('sfx-tmdb-rt-card').href.includes('stale'));
    }
    const rt = deferred(), imdb = deferred();
    api.setFetchers(() => rt.promise, () => imdb.promise);
    api.renderMediaView(media());
    const modal = api.createTmdbModal();
    modal.classList.add('sfx-open');
    api.closeTmdbModal();
    rt.resolve({ audience: '90%' });
    imdb.resolve({ rating: '9' });
    await flush();
    assert(hidden(doc, 'sfx-tmdb-rt-card'));
    assert(hidden(doc, 'sfx-tmdb-imdb-card'));
    // Reopening the same cached object must reject callbacks from its previous render, too.
    const same = media(), oldRt = deferred();
    api.setFetchers(() => oldRt.promise, async () => null);
    api.renderMediaView(same);
    api.setFetchers(async () => null, async () => null);
    api.renderMediaView(same);
    oldRt.resolve({ audience: '90%' });
    await flush();
    assert(hidden(doc, 'sfx-tmdb-rt-card'));
});

test('failed rating requests leave badges hidden without unhandled errors', async t => {
    const { w, doc } = boot(t);
    w.mediaTest.setFetchers(async () => { throw new Error('RT offline'); }, async () => { throw new Error('IMDb offline'); });
    w.mediaTest.renderMediaView(media({ vote_average: 0 }));
    await flush();
    for (const id of ['sfx-tmdb-tmdb-card', 'sfx-tmdb-rt-card', 'sfx-tmdb-imdb-card']) assert(hidden(doc, id));
});

test('titles without an IMDb entry skip the rating request and hide its badge', async t => {
    const { w, doc } = boot(t);
    let requests = 0;
    w.mediaTest.setFetchers(async () => null, async () => { requests++; return { rating: '8' }; });
    w.mediaTest.renderMediaView(media({ external_ids: {} }));
    await flush();
    assert.equal(requests, 0);
    assert(hidden(doc, 'sfx-tmdb-imdb-card'));
});

test('closing then reopening ignores both an old detail response and the old close timer', async t => {
    const { w, doc } = boot(t, { settings: { 'sfx-tmdb-api-key': 'offline-test-key' } });
    const api = w.mediaTest;
    api.setFetchers(async () => null, async () => null);
    const old = deferred(), latest = deferred();
    api.setDetailsFetcher(name => name === 'Old' ? old.promise : latest.promise);
    const oldLoad = api.openTmdbModal('Old');
    api.closeTmdbModal();
    const newLoad = api.openTmdbModal('Latest');
    latest.resolve(media({ id: 2, name: 'Latest' }));
    await newLoad;
    old.resolve(media({ name: 'Old' }));
    await oldLoad;
    await new Promise(resolve => setTimeout(resolve, 320));
    assert.equal(doc.getElementById('sfx-media-hero-title').textContent, 'Latest');
    assert(api.createTmdbModal().classList.contains('sfx-open'));
    assert.equal(api.createTmdbModal().open, true, 'Reopened native dialog remains modal');
});

test('media and person loads cannot replace a newer rendered title', async t => {
    const { w, doc } = boot(t);
    const api = w.mediaTest;
    api.setFetchers(async () => null, async () => null);
    for (const load of [() => api.loadMediaById(1), () => api.loadAndRenderPersonView(1, 'Old Person')]) {
        const pending = deferred();
        api.setDetailsFetcher(() => pending.promise);
        const loading = load();
        api.renderMediaView(media({ id: 2, name: 'Latest' }));
        pending.resolve(media({ name: 'Old' }));
        await loading;
        assert.equal(doc.getElementById('sfx-media-hero-title').textContent, 'Latest');
        assert(!api.createTmdbModal().classList.contains('sfx-actor-mode'));
    }
});
