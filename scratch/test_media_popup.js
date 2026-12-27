// Deterministic browser coverage for the complete popup and its nested overlays.
// Install Playwright or set SFX_PLAYWRIGHT_PATH to its module directory.
const { chromium } = require(process.env.SFX_PLAYWRIGHT_PATH || 'playwright');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const source = fs.readFileSync(path.join(__dirname, '..', 'sinflix-modifier.user.js'), 'utf8');
const marker = '        // Click handler to open the options popover or TheMovieDB modal when title is clicked';
assert(source.includes(marker), 'Test hook anchor exists');
const script = source.replace(marker, `
    fetchTmdbDetails = async () => { window.fetchCount++; return window.mockDetails(); };
    fetchTmdbPerson = async () => window.mockPerson();
    fetchRottenTomatoesRating = () => window.mockRt();
    fetchImdbRating = () => window.mockImdb();
    resolveMdlDrama = () => window.mockMdl();
    window.mediaBrowserTest = { renderMediaView, renderPersonView, openTmdbModal, collectDramaDownloadLinks };
${marker}`);

(async () => {
    const browser = await chromium.launch({ headless: true,
        executablePath: process.env.SFX_BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' });
    try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.route('**/*', route => {
            if (route.request().url().includes('/broken-profile.jpg')) return route.abort();
            if (route.request().url() === 'https://rentry.co/sin-flix') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><head></head><body></body></html>' });
            if (route.request().url().startsWith('https://image.tmdb.org/')) return route.fulfill({ contentType: 'image/svg+xml',
                body: '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><defs><linearGradient id="a"><stop stop-color="#367e83"/><stop offset="1" stop-color="#68596e"/></linearGradient></defs><path fill="url(#a)" d="M0 0h1280v720H0z"/></svg>' });
            return route.abort();
        });
        await page.goto('https://rentry.co/sin-flix');
        await page.setContent(`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
            <body style="background:#111116;color:white;font-family:Segoe UI;padding:60px;min-height:200vh">
            <h1>SinFlix</h1><div class="entry-text"><article>
            <h4>Get your k-fix @ SinFlix!</h4>
            <ul><li><span style="color:orange" id="intro-note">NOTE: Any dead links can be re-uploaded upon request.</span> <a id="intro-link" href="https://my.cbox.ws/sin-flix">https://my.cbox.ws/sin-flix</a></li></ul>
            <div class="admonition info"><p>Useful Scripts!</p><p><strong>Sinflix modifier: <a id="script-link" href="https://greasyfork.org/en/scripts/574030-sinflix-modifier">https://greasyfork.org/en/scripts/574030-sinflix-modifier</a></strong></p></div>
            <h4 id="side-project">Side Project:</h4><div class="admonition info"><p>List of some older K-Dramas: <a id="directory-link" href="https://rentry.org/KDRAMA4ever">https://rentry.org/KDRAMA4ever</a> (I have no affiliation with this list)</p></div>
            <blockquote><p>K Drama Special encoding projects</p></blockquote>
            <p id="project-list"><strong><span style="color:orange" id="project-notice">This concludes my special encoding projects. Enjoy the dramas.</span></strong><br>
            Hong Gil Dong, the Hero! [540p/720p/1080p w/engsubs] (24ep) - <a href="https://x.gd/project-private">PrivateBin</a> | <a href="https://x.gd/project-nopaste">NoPaste</a><br>
            &nbsp;&nbsp;&nbsp;<span style="color:orange" id="first-project-note">Note: Now complete as of Nov 12. Enjoy the high quality version!</span><br>
            Sign [540p/720p/1080p w/engsubs] (20ep) - <a id="project-raw-link" href="https://buzzheavier.com/project-fixture">https://buzzheavier.com/project-fixture</a><br>
            &nbsp;&nbsp;&nbsp;<span style="color:orange">English subs is now complete! As of Nov 11th.</span></p>
            <h4>Completed dramas</h4><p>
            <span id="source-title" class="sfx-drama-title" role="button" tabindex="0" data-name="A Trap Called Desire (2026)">A Trap Called Desire (2026)</span> [1080p] <a href="https://buzzheavier.com/a1b2c3d4e5f6">BuzzHeavier</a> [720p] <a href="https://mega.nz/folder/fixture#test-key">MEGA</a><br>
            <span class="sfx-drama-title" data-name="Other drama">Other drama</span> <a href="https://buzzheavier.com/otherfixture">Wrong title download</a>
            </p><p id="label-samples">Download samples [720p] <a id="raw-buzz" href="https://buzzheavier.com/label-fixture">https://buzzheavier.com/label-fixture</a> <a id="raw-xgd" href="https://x.gd/fixture">https://x.gd/fixture</a> <a id="raw-0g" href="https://0g.gg/fixture">https://0g.gg/fixture</a> <a id="raw-darklab" href="https://p.darklab.sh/fixture">https://p.darklab.sh/fixture</a> <a id="named-source" href="https://x.gd/private-fixture">PrivateBin</a></p></article></div></body></html>`);
        await page.evaluate(() => {
            window.values = { 'sfx-tmdb-enabled': true, 'sfx-tmdb-api-key': 'fixture' };
            window.GM_getValue = (key, fallback) => key in values ? values[key] : fallback;
            window.GM_setValue = (key, value) => { values[key] = value; };
            window.GM_addStyle = css => { const style = document.createElement('style'); style.textContent = css; document.head.append(style); };
            window.copied = [];
            window.GM_setClipboard = text => { copied.push(text); };
            window.opened = [];
            window.open = (url, target, features) => { const popup = { url, target, features, closed: false, location: { href: url } }; opened.push(popup); return popup; };
            window.fetchCount = 0;
            window.mockDetails = async () => structuredClone(window.mockMedia);
            window.mockPerson = async () => ({ name: 'Jang Seo-hee', biography: 'Actor biography.', combined_credits: { cast: [] } });
            window.mockRt = async () => ({ tomatometer: '96%', audience: '89%' });
            window.mockImdb = async () => ({ rating: '8.5' });
            window.mockMdl = async () => ({ matched: { url: 'https://mydramalist.com/123-test' } });
            window.mockMedia = {
                id: 123, name: 'A Trap Called Desire', _mediaType: 'tv', first_air_date: '2026-01-01',
                original_language: 'ko', genres: [{ name: 'Mystery' }, { name: 'Crime' }, { name: 'Drama' }],
                number_of_episodes: 100, status: 'Returning Series', seasons: [{ season_number: 1 }],
                overview: 'Falsely accused of murder, a woman loses everything overnight. Determined to reclaim her stolen life, she uncovers a far-reaching conspiracy as she exposes hidden truths and confronts the powerful figures who sacrificed innocent lives to pay for their ambition. Every answer leads her deeper into a trap built long ago.',
                vote_average: 8.6, vote_count: 200, external_ids: { imdb_id: 'tt123' },
                poster_path: null, backdrop_path: '/fixture.svg', images: { backdrops: [{ file_path: '/fixture.svg' }, { file_path: '/fixture2.svg' }] },
                'season/1': { episodes: [1, 2].map(n => ({ id: n, episode_number: n, season_number: 1, name: 'Episode ' + n, air_date: '2026-01-01', runtime: 64, vote_average: 8, still_path: '/fixture.svg', overview: 'A revealing encounter changes everything for the characters in this episode.' })) },
                videos: { results: [{ site: 'YouTube', type: 'Trailer', official: true, key: 'fixture', name: 'Trailer' }] },
                credits: { crew: [{ name: 'Jung Kwang Soo', job: 'Director' }],
                    cast: ['Jang Seo-hee', 'Jeon Hye-won', 'Seol Jung-hwan', 'Joo Sae-byeok', 'Yoon Hae-young', 'Yoo Tae-woong', 'Jang Se-hyun', 'Son Sung-yoon', 'Seo Kwon-soon'].map((name, i) => ({ id: i + 1, name, character: 'Character name' })) }
            };
        });
        await page.addScriptTag({ content: script });
        assert(await page.evaluate(() => {
            document.addEventListener('contextmenu', e => e.preventDefault(), { capture: true, once: true });
            return document.querySelector('#directory-link').dispatchEvent(
                new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })
            );
        }), 'Site handlers cannot cancel the native link menu');
        const dialog = page.locator('#sfx-tmdb-modal-backdrop');
        const open = async () => {
            await page.locator('#source-title').click();
            await page.waitForFunction(() => document.querySelector('#sfx-tmdb-content')?.style.display === 'flex');
        };
        const screenshotDir = path.join(os.tmpdir(), 'sfx-media-redesign');
        fs.mkdirSync(screenshotDir, { recursive: true });
        const settings = page.locator('#sfx-settings-dialog');
        const actions = page.locator('#sfx-view-menu');
        async function checkActions() {
            await page.locator('#sfx-view-more').click();
            await page.waitForFunction(() => document.querySelector('#sfx-view-menu').matches(':popover-open'));
            await actions.screenshot({ path: path.join(screenshotDir, 'actions.png') });
            await page.keyboard.press('ArrowDown');
            assert(await page.locator('#sfx-view-copy-title').evaluate(el => el === document.activeElement));
            await page.keyboard.press('ArrowUp');
            assert(await page.locator('#sfx-view-settings').evaluate(el => el === document.activeElement));
            const popupBounds = await dialog.boundingBox();
            await page.mouse.click(popupBounds.x + 12, popupBounds.y + 100);
            assert(!(await actions.evaluate(el => el.matches(':popover-open'))), 'Clicking the popup background dismisses the action popover');
            assert(await dialog.evaluate(el => el.open), 'Dismissing actions keeps the main popup open');
            await page.locator('#sfx-view-more').click();
            await page.keyboard.press('Escape');
            assert(!(await actions.evaluate(el => el.matches(':popover-open'))));
            assert(await dialog.evaluate(el => el.open));
        }

        if (process.argv.includes('--actions')) {
            await open();
            await checkActions();
            await page.locator('#sfx-view-more').click();
            await page.locator('#sfx-view-copy-title').click();
            assert(await page.evaluate(() => copied.length > 0));
            await page.locator('#sfx-view-more').click();
            await page.locator('#sfx-view-downloads').click();
            await page.locator('#source-title.sfx-listing-highlight').waitFor({ timeout: 5000 });
            await open();
            await page.evaluate(() => {
                const data = mockDetails();
                data.seasons = [{ season_number: 1 }, { season_number: 2 }];
                mediaBrowserTest.renderMediaView(data, false, { seasonNumber: 1 });
            });
            assert.match(await page.locator('#sfx-tmdb-title').textContent(), / - Season 1/);
            await page.locator('#sfx-view-more').click();
            await page.locator('#sfx-view-settings').click();
            assert(await settings.evaluate(el => el.open));
            assert.deepEqual(errors, []);
            console.log('PASS: native context menu, drama actions and season title');
            return;
        }

        const launcher = page.locator('#sfx-corner-actions');
        const cornerBounds = await launcher.boundingBox();
        assert(cornerBounds.y > 900 && cornerBounds.x > 1100, 'The dock is in the bottom-right corner');
        for (const id of ['intro-link', 'script-link', 'directory-link', 'project-raw-link']) {
            assert.equal(await page.locator('#' + id).textContent(), await page.locator('#' + id).getAttribute('href'), 'Informational and side-project links keep their original labels');
        }
        assert(await page.locator('#intro-note').isVisible());
        assert(await page.locator('#project-notice').isVisible(), 'Section-wide orange notices remain inline');
        const noteButtons = page.locator('.sfx-project-note-trigger');
        assert.equal(await noteButtons.count(), 2, 'Each per-title orange note has its own info button');
        const firstTip = page.locator('.sfx-project-note').first();
        assert(!(await firstTip.isVisible()));
        assert(await noteButtons.first().evaluate(el => el.previousElementSibling?.textContent === 'NoPaste'), 'The info icon follows the row’s last source');
        await noteButtons.first().hover();
        await firstTip.waitFor({ state: 'visible' });
        assert((await firstTip.textContent()).includes('Nov 12'));
        assert.equal(await page.locator('#first-project-note').evaluate(el => getComputedStyle(el).color), 'rgb(255, 165, 0)');
        await firstTip.hover();
        assert(await firstTip.isVisible(), 'The pointer can move onto the note popup');
        await page.screenshot({ path: path.join(screenshotDir, 'project-note.png') });
        await page.keyboard.press('Escape');
        await firstTip.waitFor({ state: 'hidden' });
        await noteButtons.nth(1).focus();
        await page.locator('.sfx-project-note').nth(1).waitFor({ state: 'visible' });
        await page.locator('h1').click();
        await page.locator('.sfx-project-note').nth(1).waitFor({ state: 'hidden' });
        for (const width of [390, 320]) {
            await page.setViewportSize({ width, height: 844 });
            await noteButtons.first().click();
            await firstTip.waitFor({ state: 'visible' });
            const bounds = await firstTip.boundingBox();
            assert(bounds.x >= 0 && bounds.x + bounds.width <= width, 'Project notes fit narrow screens');
            await page.keyboard.press('Escape');
        }
        await page.setViewportSize({ width: 1440, height: 1080 });
        await page.evaluate(() => scrollTo(0, 0));
        await page.mouse.move(5, 5);
        assert(!(await page.locator('#sfx-island-default-view').isVisible()), 'The old search bar stays hidden');
        assert(await page.locator('#sfx-dock-search-btn').isVisible(), 'Search is available in the dock at rest');
        assert.equal(await page.locator('#raw-buzz').textContent(), 'buzzheavier');
        assert.equal(await page.locator('#raw-xgd').textContent(), 'x.gd');
        assert.equal(await page.locator('#raw-0g').textContent(), '0g.gg');
        assert.equal(await page.locator('#raw-darklab').textContent(), 'darklab');
        assert.equal(await page.locator('#named-source').textContent(), 'PrivateBin', 'Explicit source names are preserved');
        await launcher.hover();
        assert(await page.locator('#sfx-island-settings').isVisible());
        assert(await page.locator('#sfx-island-chat').isVisible());
        assert.equal(await page.locator('.sfx-corner-actions').evaluate(el => getComputedStyle(el).borderRadius), '999px', 'Settings and Chat share a capsule');
        await page.screenshot({ path: path.join(screenshotDir, 'corner-capsule.png') });
        await page.locator('#sfx-island-settings').click();
        assert(await settings.evaluate(el => el.matches(':modal')));
        assert(await page.locator('[data-settings-panel="general"]').isVisible());
        await page.screenshot({ path: path.join(screenshotDir, 'settings-general.png') });
        await page.locator('[data-settings-page="about"]').click();
        assert(await page.locator('.sfx-settings-about a').isVisible());
        const search = page.locator('#sfx-settings-search-input');
        await search.fill('Page & navigation');
        assert(await page.locator('[data-settings-panel="general"]').isVisible());
        await search.fill('');
        assert(await page.locator('.sfx-settings-about a').isVisible());
        await page.locator('[data-settings-page="links"]').click();
        const compactToggle = page.locator('#sfx-toggle-compact-download-links');
        assert(await compactToggle.isChecked(), 'Compact host labels are enabled by default');
        assert.equal(await page.locator('#sfx-select-buzzheavier-download-style').count(), 0, 'The separate BuzzHeavier preference is removed');
        await page.locator('#sfx-select-download-style').selectOption('popup');
        assert.equal(await page.evaluate(() => values['sfx-download-link-style']), 'popup');
        await compactToggle.locator('..').click();
        assert.equal(await page.locator('#raw-buzz').textContent(), 'https://buzzheavier.com/label-fixture');
        assert.equal(await page.evaluate(() => values['sfx-compact-download-links']), false);
        await compactToggle.locator('..').click();
        assert.equal(await page.locator('#raw-buzz').textContent(), 'buzzheavier');
        assert.equal(await page.locator('#raw-buzz').getAttribute('href'), 'https://buzzheavier.com/label-fixture', 'Formatting never changes the destination');
        await page.screenshot({ path: path.join(screenshotDir, 'settings-links.png') });
        await page.locator('[data-settings-page="tmdb"]').click();
        await page.locator('#sfx-input-tmdb-api-key').fill('fixture-updated');
        await page.keyboard.press('Escape');
        assert(!(await settings.evaluate(el => el.open)));
        assert.equal(await page.evaluate(() => values['sfx-tmdb-api-key']), 'fixture-updated', 'Closing settings persists credentials');
        await page.locator('#sfx-island-chat').click();
        assert.equal(await page.evaluate(() => opened.at(-1).url), 'https://my.cbox.ws/sin-flix');
        await page.locator('#sfx-island-settings').click();
        for (const width of [390, 320]) {
            await page.setViewportSize({ width, height: 844 });
            for (const category of ['general', 'links', 'tmdb', 'hosts']) {
                await page.locator(`[data-settings-page="${category}"]`).click();
                assert(await settings.evaluate(el => el.scrollWidth <= el.clientWidth + 1), `Settings fit at ${width}px`);
                assert(await page.locator('.sfx-settings-main').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
            }
            if (width === 390) await page.screenshot({ path: path.join(screenshotDir, 'settings-mobile.png') });
        }
        await page.setViewportSize({ width: 1440, height: 1080 });
        await page.mouse.click(5, 5);
        await page.waitForFunction(() => !document.querySelector('#sfx-settings-dialog').open);
        if (process.argv.includes('--settings')) {
            assert.deepEqual(errors, []);
            console.log('PASS: project notes, dock, settings, search, credential saving and mobile layout');
            return;
        }
        await page.mouse.move(5, 5);
        await page.locator('#raw-buzz').click();
        assert.equal(await page.evaluate(() => opened.at(-1).url), 'https://buzzheavier.com/label-fixture');
        assert((await page.evaluate(() => opened.at(-1).features)).includes('popup=yes'), 'Existing links honor the saved popup choice');
        await page.locator('#sfx-island-settings').click();
        await page.locator('[data-settings-page="links"]').click();
        await page.locator('#sfx-select-download-style').selectOption('tab');
        await page.keyboard.press('Escape');
        await page.locator('#named-source').click();
        assert.equal(await page.evaluate(() => opened.at(-1).url), 'https://x.gd/private-fixture');
        assert.equal(await page.evaluate(() => opened.at(-1).features), 'noopener,noreferrer');
        const verifyScrolling = async label => {
            await page.setViewportSize({ width: 1440, height: 700 });
            const artTop = await page.locator('#sfx-tmdb-ambient-bg').evaluate(el => el.getBoundingClientRect().top);
            await page.locator('#sfx-tmdb-scroll-layer').evaluate(el => { el.scrollTop = 180; });
            await page.waitForFunction(() => document.querySelector('#sfx-tmdb-scroll-layer').scrollTop > 75);
            assert(!(await dialog.evaluate(el => el.classList.contains('sfx-header-scrolled'))), 'Scrolling does not enable the old header bar');
            assert.equal(await page.locator('.sfx-media-hero-card').evaluate(el => getComputedStyle(el).opacity), '1', 'Content never dims on scroll');
            const header = await page.locator('.sfx-tmdb-header').boundingBox();
            const bounds = await dialog.boundingBox();
            assert(header.y + header.height < bounds.y, 'Header scrolls out of view');
            const art = await page.locator('#sfx-tmdb-ambient-bg').boundingBox();
            assert(art.y < artTop - 75, 'Artwork glow scrolls away with the content');
            assert(art.height <= 260, 'Artwork blur stays short at the top');
            await page.screenshot({ path: path.join(screenshotDir, label + '-scrolled.png') });
            await page.locator('#sfx-tmdb-scroll-layer').evaluate(el => { el.scrollTop = 0; });
            await page.setViewportSize({ width: 1440, height: 1080 });
        };
        await open();
        assert(await dialog.evaluate(el => el.matches(':modal')));
        assert.equal(await page.locator('#sfx-media-overview-more').evaluate(el => getComputedStyle(el).borderTopWidth), '0px', 'More is an unboxed text action');
        assert.equal(await page.locator('#sfx-media-overview-more').evaluate(el => getComputedStyle(el).boxShadow), 'none');
        for (const id of ['sfx-tmdb-tmdb-card', 'sfx-tmdb-imdb-card', 'sfx-tmdb-rt-card']) assert(await page.locator('#' + id).isVisible());
        assert.equal(await page.locator('#sfx-tmdb-rt-subval').textContent(), '🍿 89%');
        assert(await page.locator('#sfx-view-details-section').isVisible());
        assert(await page.locator('#sfx-tmdb-download-section').isVisible());
        const downloads = page.locator('#sfx-tmdb-dl-sinflix a');
        assert.equal(await downloads.count(), 1, 'One clear action leads to the title’s download listing');
        assert.equal(await downloads.first().getAttribute('href'), '#source-title');
        const openedBeforeListing = await page.evaluate(() => opened.length);
        await downloads.first().click();
        await page.waitForFunction(() => !document.querySelector('#sfx-tmdb-modal-backdrop').open && document.querySelector('#source-title').classList.contains('sfx-listing-highlight'));
        assert.equal(await page.evaluate(() => document.activeElement.id), 'source-title', 'Focus follows the listing');
        assert.equal(await page.evaluate(() => opened.length), openedBeforeListing, 'The listing action does not open a host or tab');
        await page.screenshot({ path: path.join(screenshotDir, 'download-listing-highlight.png') });
        await page.waitForFunction(() => !document.querySelector('#source-title').classList.contains('sfx-listing-highlight'));
        await open();
        assert.deepEqual(await page.evaluate(() => {
            const p = document.createElement('p');
            p.innerHTML = '<span class="sfx-drama-title">Raw listing</span> [540p] z9y8x7w6v5u4 https://transfer.it/fixture<br><a href="https://buzzheavier.com/not-this-row">Other listing</a>';
            return mediaBrowserTest.collectDramaDownloadLinks(p.firstChild).map(x => x.url);
        }), ['https://transfer.it/fixture', 'https://buzzheavier.com/z9y8x7w6v5u4'], 'Raw IDs and URLs are limited to the title’s own line');
        assert.deepEqual(await page.evaluate(() => {
            const row = document.createElement('tr');
            row.innerHTML = '<td><span class="sfx-drama-title">Table listing</span></td><td><a href="https://mydramalist.com/123">Info</a><a href="javascript:alert(1)">Invalid</a><a href="https://transfer.it/table-fixture">Download</a><span class="sfx-drama-title">Next title</span><a href="https://buzzheavier.com/another-title">Other</a></td>';
            return mediaBrowserTest.collectDramaDownloadLinks(row.querySelector('.sfx-drama-title')).map(x => x.url);
        }), ['https://transfer.it/table-fixture'], 'Table rows exclude metadata, unsafe URLs, and neighboring titles');
        await page.locator('#sfx-view-google').click();
        assert((await page.evaluate(() => opened.at(-1).url)).includes('A%20Trap%20Called%20Desire'));
        await page.locator('#sfx-view-mdl').click();
        await page.waitForFunction(() => opened.at(-1).location.href === 'https://mydramalist.com/123-test');
        await page.locator('#sfx-view-copy').click();
        await page.waitForFunction(() => copied.at(-1) === 'https://mydramalist.com/123-test');
        assert.equal(await page.locator('.sfx-view-toast').textContent(), 'MyDramaList link copied');
        assert.equal(await dialog.evaluate(el => getComputedStyle(el, '::backdrop').backdropFilter), 'none', 'Main popup backdrop stays clear');
        assert.equal(await page.locator('#sfx-tmdb-ambient-bg').evaluate(el => getComputedStyle(el).filter), 'none', 'Artwork does not blur the popup');
        await checkActions();
        await page.screenshot({ path: path.join(screenshotDir, 'popup.png') });
        await verifyScrolling('popup');
        assert.equal(await page.locator('#sfx-view-size').count(), 0, 'Full-window control is removed');
        assert.equal(await page.evaluate(() => fetchCount), 2, 'Returning to the listing and reopening loads the selected drama again');

        // Native Escape dismisses child viewers before the parent popup.
        await page.locator('#sfx-media-overview-more').click();
        const synopsis = page.locator('#sfx-tmdb-synopsis-modal');
        assert(await synopsis.evaluate(el => el.matches(':modal')), 'Overview uses a native dialog');
        assert((await synopsis.boundingBox()).width <= 640, 'Overview keeps readable line lengths');
        assert.equal(await synopsis.evaluate(el => getComputedStyle(el, '::backdrop').backdropFilter), 'none');
        await page.screenshot({ path: path.join(screenshotDir, 'overview-popup.png') });
        await page.locator('#sfx-tmdb-synopsis-content').click();
        assert(await synopsis.evaluate(el => el.open), 'Clicking overview text does not dismiss it');
        const mainBounds = await dialog.boundingBox();
        await page.mouse.click(mainBounds.x + 12, mainBounds.y + mainBounds.height / 2);
        await page.waitForFunction(() => !document.querySelector('#sfx-tmdb-synopsis-modal').open);
        assert(await dialog.evaluate(el => el.open), 'Outside click closes only the overview');
        await page.locator('#sfx-media-overview-more').click();
        await page.keyboard.press('Escape');
        assert(await dialog.evaluate(el => el.open));
        assert(!(await page.locator('#sfx-tmdb-synopsis-modal').evaluate(el => el.open)));
        await page.locator('#sfx-play-trailer-btn').click();
        assert(await page.locator('#sfx-tmdb-trailer-modal').evaluate(el => el.classList.contains('sfx-open')));
        await page.mouse.click(mainBounds.x + 8, mainBounds.y + 8);
        assert(!(await page.locator('#sfx-tmdb-trailer-modal').evaluate(el => el.classList.contains('sfx-open'))), 'Trailer dismisses on its background');
        assert(await dialog.evaluate(el => el.open));
        await page.locator('#sfx-play-trailer-btn').click();
        await page.keyboard.press('Escape');
        assert(await dialog.evaluate(el => el.open));
        await page.evaluate(() => { window.mockPerson = async () => ({ name: 'Jang Seo-hee', biography: 'An actor biography with enough detail to read in the biography popup. '.repeat(12), combined_credits: { cast: [] } }); });
        await page.locator('.sfx-tmdb-cast-item').first().click();
        await page.waitForFunction(() => document.querySelector('#sfx-tmdb-modal-backdrop').classList.contains('sfx-actor-mode'));
        await page.locator('#sfx-bio-more-btn').click();
        assert(await page.locator('#sfx-tmdb-bio-modal').evaluate(el => el.matches(':modal')));
        await page.mouse.click(mainBounds.x + 12, mainBounds.y + mainBounds.height / 2);
        await page.waitForFunction(() => !document.querySelector('#sfx-tmdb-bio-modal').open);
        assert(await dialog.evaluate(el => el.open), 'Biography light-dismiss leaves the profile open');
        await page.locator('#sfx-tmdb-back-btn').click();
        assert.equal(await page.locator('#sfx-media-hero-title').textContent(), 'A Trap Called Desire');
        await page.locator('#sfx-view-more').click();
        await page.locator('#sfx-view-downloads').click();
        assert(!(await actions.evaluate(el => el.matches(':popover-open'))), 'Choosing an action dismisses the popover');
        assert(await page.locator('#sfx-tmdb-scroll-layer').evaluate(el => el.scrollTop > 0), 'Downloads are in the same popup');
        await page.locator('#sfx-tmdb-scroll-layer').evaluate(el => { el.scrollTop = 0; });

        // Episode and image viewers share native modality, the new surface, and light dismiss.
        const episode = page.locator('#sfx-tmdb-episode-modal');
        await page.locator('.sfx-episode-card').first().focus();
        await page.keyboard.press('Enter');
        assert(await episode.evaluate(el => el.matches(':modal')));
        assert(await page.locator('#sfx-ep-modal-prev').isDisabled());
        await page.screenshot({ path: path.join(screenshotDir, 'episode-dialog.png') });
        await page.locator('#sfx-ep-modal-next').click();
        assert((await page.locator('#sfx-ep-modal-title').textContent()).includes('2.'));
        assert(await page.locator('#sfx-ep-modal-next').isDisabled());
        await page.mouse.click(mainBounds.x + 12, mainBounds.y + mainBounds.height / 2);
        await page.waitForFunction(() => !document.querySelector('#sfx-tmdb-episode-modal').open);
        assert(await dialog.evaluate(el => el.open));
        await page.locator('.sfx-gallery-button').first().click();
        const image = page.locator('#sfx-tmdb-image-modal');
        assert(await image.evaluate(el => el.matches(':modal')));
        assert.equal(await page.locator('#sfx-img-modal-counter').textContent(), '1 / 2');
        await page.locator('#sfx-img-modal-next').click();
        assert.equal(await page.locator('#sfx-img-modal-counter').textContent(), '2 / 2');
        assert.equal(await page.locator('#sfx-img-original').getAttribute('href'), await page.locator('#sfx-img-modal-view').getAttribute('src'));
        await page.screenshot({ path: path.join(screenshotDir, 'image-dialog.png') });
        await page.keyboard.press('ArrowLeft');
        assert.equal(await page.locator('#sfx-img-modal-counter').textContent(), '1 / 2');
        await page.keyboard.press('Escape');
        assert(!(await image.evaluate(el => el.open)));
        assert(await dialog.evaluate(el => el.open));

        for (const [width, height] of [[390, 844], [320, 568], [844, 390]]) {
            await page.setViewportSize({ width, height });
            for (const [opener, viewer] of [['.sfx-episode-card', '#sfx-tmdb-episode-modal'], ['.sfx-gallery-button', '#sfx-tmdb-image-modal']]) {
                await page.locator(opener).first().click();
                assert(await page.locator(viewer).evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'New media dialogs fit mobile widths');
                assert((await page.locator(viewer).boundingBox()).width <= width - 24);
                await page.keyboard.press('Escape');
            }
            await page.locator('#sfx-media-overview-more').click();
            assert((await synopsis.boundingBox()).width <= width - 32, 'Overview fits narrow screens');
            await page.keyboard.press('Escape');
            assert(await page.locator('#sfx-tmdb-scroll-layer').evaluate(el => el.scrollWidth <= el.clientWidth + 1), `No overflow at ${width}px`);
            const ratingBounds = await page.locator('.sfx-media-scores-actions-row').boundingBox();
            for (const id of ['sfx-tmdb-tmdb-card', 'sfx-tmdb-imdb-card', 'sfx-tmdb-rt-card']) {
                const box = await page.locator('#' + id).boundingBox();
                assert(box.x >= ratingBounds.x - 1 && box.x + box.width <= ratingBounds.x + ratingBounds.width + 1, 'Every available rating fits inside the row');
            }
            for (const id of ['sfx-tmdb-close', 'sfx-view-google', 'sfx-view-mdl', 'sfx-view-copy']) {
                const box = await page.locator('#' + id).boundingBox();
                assert(box.width >= 44 && box.height >= 44, 'Touch targets remain usable');
            }
            if (width === 390) await page.screenshot({ path: path.join(screenshotDir, 'mobile-popup.png') });
        
        }
        await page.setViewportSize({ width: 1440, height: 1080 });
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.querySelector('#sfx-tmdb-modal-backdrop').open);
        await page.locator('#source-title').focus();
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.querySelector('#sfx-tmdb-modal-backdrop').open);
        await page.mouse.click(5, 5);
        await page.waitForFunction(() => !document.querySelector('#sfx-tmdb-modal-backdrop').open);
        await page.waitForFunction(() => !document.querySelector('#sfx-tmdb-modal-backdrop').classList.contains('sfx-open'));
        await page.evaluate(() => { mockMedia.vote_count = 0; window.mockImdb = async () => null; window.mockRt = async () => null; });
        await open();
        for (const id of ['sfx-tmdb-tmdb-card', 'sfx-tmdb-imdb-card', 'sfx-tmdb-rt-card']) assert(!(await page.locator('#' + id).isVisible()), 'Missing ratings stay hidden');

        // Keep requests pending to inspect the actual loading UI, including profile navigation.
        await page.evaluate(() => {
            window.mockDetails = () => new Promise(resolve => { window.finishLoading = resolve; });
            window.mediaBrowserTest.openTmdbModal('Loading test');
        });
        const loading = page.locator('#sfx-tmdb-loading');
        assert(await loading.isVisible());
        assert.equal(await loading.getAttribute('role'), 'status');
        assert.equal(await page.locator('[class*="sfx-skeleton-"]').count(), 0, 'Old loading card is removed');
        assert.equal(await dialog.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(43, 51, 64)', 'Viewer uses the lighter slate surface');
        assert.equal(await page.locator('.sfx-load-poster').evaluate(el => Math.round(el.getBoundingClientRect().width)), 180);
        await page.screenshot({ path: path.join(screenshotDir, 'loading-popup.png') });
        for (const width of [390, 320]) {
            await page.setViewportSize({ width, height: 844 });
            assert(await page.locator('#sfx-tmdb-scroll-layer').evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'Loading fits mobile widths');
            assert.equal(await page.locator('.sfx-load-poster').evaluate(el => Math.round(el.getBoundingClientRect().width)), 104);
        }
        await page.emulateMedia({ reducedMotion: 'reduce' });
        assert.equal(await page.locator('.sfx-load-layout').evaluate(el => getComputedStyle(el).animationName), 'none');
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.setViewportSize({ width: 1440, height: 1080 });
        await page.evaluate(() => finishLoading(structuredClone(mockMedia)));
        await page.waitForFunction(() => document.querySelector('#sfx-tmdb-loading').style.display === 'none');
        await page.evaluate(() => { window.mockPerson = () => new Promise(resolve => { window.finishProfile = resolve; }); });
        await page.locator('.sfx-tmdb-cast-item').first().click();
        assert.equal(await dialog.getAttribute('data-loading-view'), 'person');
        assert.equal(await page.locator('.sfx-load-poster').evaluate(el => getComputedStyle(el).borderRadius), '50%');
        assert.equal(await page.locator('.sfx-load-poster').evaluate(el => Math.round(el.getBoundingClientRect().width)), 140);
        assert(!(await page.locator('.sfx-load-actions').isVisible()), 'Profiles do not use drama loading actions');
        await page.screenshot({ path: path.join(screenshotDir, 'loading-profile.png') });
        await page.setViewportSize({ width: 390, height: 844 });
        assert.equal(await page.locator('.sfx-load-poster').evaluate(el => Math.round(el.getBoundingClientRect().width)), 88);
        assert(await page.locator('#sfx-tmdb-scroll-layer').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
        await page.screenshot({ path: path.join(screenshotDir, 'loading-profile-mobile.png') });
        await page.evaluate(() => finishProfile({ name: 'Jang Seo-hee', profile_path: '/profile-fixture.jpg', biography: 'Actor biography.', combined_credits: { cast: [] } }));
        await page.waitForFunction(() => document.querySelector('#sfx-tmdb-loading').style.display === 'none');
        await page.waitForFunction(() => document.querySelector('#sfx-person-photo-wrap img')?.naturalWidth > 0);
        const portrait = page.locator('#sfx-person-photo-wrap');
        assert((await portrait.locator('img').getAttribute('src')).includes('/h632/profile-fixture.jpg'));
        for (const [width, height] of [[390, 844], [1440, 1080]]) {
            await page.setViewportSize({ width, height });
            assert(await portrait.evaluate(el => {
                const box = el.getBoundingClientRect();
                const style = getComputedStyle(el);
                return box.width === box.height && style.borderRadius === '50%' && style.overflow === 'hidden';
            }), 'Loaded portrait is clipped to a circle at every size');
            assert.equal(await portrait.locator('img').evaluate(el => getComputedStyle(el).objectFit), 'cover');
            await page.screenshot({ path: path.join(screenshotDir, width === 390 ? 'profile-circle-mobile.png' : 'profile-circle.png') });
        }
        await page.evaluate(() => mediaBrowserTest.renderPersonView({ name: 'Missing Photo', profile_path: '/broken-profile.jpg', combined_credits: { cast: [] } }));
        await page.waitForFunction(() => !document.querySelector('#sfx-person-photo-wrap img'));
        assert.equal(await portrait.locator('.sfx-person-avatar-fallback').textContent(), 'MP');
        assert.equal(await portrait.evaluate(el => getComputedStyle(el).borderRadius), '50%');

        // The first filmography card keeps its border and hover clearance at each scroll edge.
        await page.evaluate(() => mediaBrowserTest.renderPersonView({
            name: 'Filmography test', profile_path: '/profile-fixture.jpg',
            combined_credits: { cast: ['tv', 'movie'].flatMap(media_type => Array.from({ length: 6 }, (_, i) => ({
                id: (media_type === 'tv' ? 100 : 200) + i, media_type,
                name: 'Drama ' + (i + 1), title: 'Movie ' + (i + 1),
                first_air_date: '2026-01-01', release_date: '2026-01-01',
                poster_path: '/poster-fixture.svg', character: 'Character name'
            }))) }
        }));
        await page.emulateMedia({ reducedMotion: 'reduce' });
        for (const width of [1440, 390, 320]) {
            await page.setViewportSize({ width, height: 1080 });
            for (const id of ['sfx-person-tv-container', 'sfx-person-movies-container']) {
                const row = page.locator('#' + id);
                await row.scrollIntoViewIfNeeded();
                await row.locator('.sfx-credit-card').last().scrollIntoViewIfNeeded();
                await row.evaluate(el => { el.scrollLeft = 0; });
                await row.locator('.sfx-credit-card').first().hover();
                assert(await row.evaluate(el => {
                    const edge = el.getBoundingClientRect();
                    const poster = el.querySelector('.sfx-credit-poster-wrap').getBoundingClientRect();
                    return poster.left >= edge.left + 8 && poster.right <= edge.right - 8 &&
                        poster.top >= edge.top + 7 && poster.bottom <= edge.bottom - 7;
                }), `First credit poster stays inside its row at ${width}px`);
                const overflow = await page.locator('#sfx-tmdb-scroll-layer').evaluate(el => ({
                    scroll: el.scrollWidth, client: el.clientWidth,
                    boxes: [...el.querySelectorAll('.sfx-tmdb-scroll-body, .sfx-tmdb-person-view, .sfx-credit-scroll-container')].map(node => ({ name: node.className, width: node.getBoundingClientRect().width, left: node.getBoundingClientRect().left }))
                }));
                assert(overflow.scroll <= overflow.client + 1, `Row gutters fit at ${width}px: ${JSON.stringify(overflow)}`);
            }
            if (width === 390) await page.screenshot({ path: path.join(screenshotDir, 'filmography-edges-mobile.png') });
        
        }
        assert.deepEqual(errors, []);
        const samePage = await browser.newPage();
        await samePage.route('**/*', route => route.fulfill({ contentType: 'text/html', body: route.request().url().includes('/sin-flix')
            ? '<div class="entry-text"><article><p>Drama [720p] (8ep) - <a id="same-page-download" target="_blank" href="https://download.example/same-page">Download</a></p></article></div>'
            : '<p>Download destination</p>' }));
        await samePage.goto('https://rentry.co/sin-flix');
        await samePage.evaluate(() => {
            window.GM_getValue = (key, fallback) => key === 'sfx-download-link-style' ? 'self' : fallback;
            window.GM_setValue = () => {};
            window.GM_addStyle = css => { const style = document.createElement('style'); style.textContent = css; document.head.append(style); };
        });
        await samePage.addScriptTag({ content: source });
        const pageCount = browser.contexts().flatMap(context => context.pages()).length;
        await Promise.all([samePage.waitForURL('https://download.example/same-page'), samePage.locator('#same-page-download').click()]);
        assert.equal(browser.contexts().flatMap(context => context.pages()).length, pageCount, 'Same Page navigates the existing page despite target=_blank');
        await samePage.close();
        // Browsers without Popover or interest invokers retain hover, focus, tap and dismissal.
        const legacy = await browser.newPage({ viewport: { width: 390, height: 844 } });
        await legacy.setContent('<div class="entry-text"><article><h4>Side Project:</h4><p>Test drama [720p] (8ep) - <a href="https://x.gd/test">PrivateBin</a><br><span style="color:orange">Note: Complete.</span></p></article></div><button id="outside">Outside</button>');
        await legacy.evaluate(() => {
            delete HTMLElement.prototype.popover;
            delete HTMLButtonElement.prototype.interestForElement;
            window.GM_getValue = (key, fallback) => fallback;
            window.GM_setValue = () => {};
            window.GM_addStyle = css => { const style = document.createElement('style'); style.textContent = css; document.head.append(style); };
        });
        await legacy.addScriptTag({ content: source });
        const legacyTrigger = legacy.locator('.sfx-project-note-trigger');
        const legacyTip = legacy.locator('.sfx-project-note');
        await legacyTrigger.hover();
        assert(await legacyTip.isVisible());
        await legacyTip.hover();
        assert(await legacyTip.isVisible());
        await legacy.keyboard.press('Escape');
        assert(!(await legacyTip.isVisible()));
        await legacyTrigger.click();
        assert(await legacyTip.isVisible());
        await legacy.locator('#outside').click();
        assert(!(await legacyTip.isVisible()));
        await legacyTrigger.focus();
        assert(await legacyTip.isVisible());
        await legacy.close();
        await page.evaluate(() => mediaBrowserTest.renderMediaView({ ...mockMedia, id: 999, name: 'Title without a page listing' }));
        assert.equal(await downloads.count(), 0, 'Changing title clears previous download links');
        assert(await page.locator('#sfx-tmdb-sinflix-msg').isVisible(), 'Missing listing has an honest empty state');
        assert(await page.locator('#sfx-tmdb-dl-dramaday').isVisible(), 'Search remains available without a direct link');
        await page.setViewportSize({ width: 1440, height: 1080 });
        await page.evaluate(() => {
            const p = document.createElement('p');
            p.innerHTML = '<span class="sfx-drama-title" data-name="Grouped drama">Grouped drama</span> [720p] <a href="https://x.gd/first">PrivateBin</a> | <a href="https://x.gd/second">NoPaste</a> [1080p] <a href="https://x.gd/third">https://x.gd/third</a> | <a href="https://x.gd/fourth">https://x.gd/fourth</a>';
            document.body.prepend(p);
            mediaBrowserTest.renderMediaView({ ...mockMedia, name: 'Grouped drama', _mediaType: 'tv' });
        });
        assert.equal(await downloads.count(), 1, 'Multiple source options share the listing action');
        assert.equal(await page.locator('.sfx-download-summary').textContent(), '4 sources listed on this page.');
        await page.locator('#sfx-tmdb-download-section').scrollIntoViewIfNeeded();
        await page.screenshot({ path: path.join(screenshotDir, 'downloads-grouped.png') });
        const qualitySize = await downloads.first().boundingBox();
        assert(qualitySize.height <= 72, `Downloads stay compact: ${JSON.stringify(qualitySize)}`);
        assert(qualitySize.width < 350, 'The listing action stays compact instead of filling the popup width');
        await page.evaluate(() => mediaBrowserTest.renderMediaView({ ...mockMedia, name: 'Grouped drama', _mediaType: 'movie' }));
        assert.equal(await downloads.count(), 0, 'A movie cannot borrow a drama’s download links, even with the exact same name');
        assert(await page.locator('#sfx-tmdb-dl-dramaday').isVisible());
        assert(await page.locator('#sfx-tmdb-dl-extto').isVisible());
        assert(!(await page.locator('#sfx-tmdb-sinflix-msg').isVisible()), 'Movies are not presented as missing drama listings');
        await page.locator('#sfx-view-more').click();
        await page.locator('#sfx-view-settings').click();
        await page.waitForFunction(() => !document.querySelector('#sfx-tmdb-modal-backdrop').open);
        assert(await settings.evaluate(el => el.open), 'Settings can be opened from the media popup');
        assert.equal(await page.locator('[data-settings-page="tmdb"]').getAttribute('aria-current'), 'page');
        await page.locator('#sfx-island-settings-close').click();
        assert(!(await settings.evaluate(el => el.open)));
        await page.evaluate(() => {
            const spacer = document.createElement('div');
            window.mockDetails = async () => structuredClone(window.mockMedia);
            spacer.style.height = '2400px';
            const row = document.createElement('p');
            const duplicate = document.querySelector('#source-title').cloneNode(true);
            duplicate.id = 'duplicate-source-title';
            row.append(duplicate, ' [720p] ');
            const source = document.createElement('a');
            source.href = 'https://x.gd/duplicate-source';
            source.textContent = 'PrivateBin';
            row.append(source);
            document.querySelector('.entry-text article').append(spacer, row);
        });
        await page.locator('#duplicate-source-title').click();
        await page.waitForFunction(() => document.querySelector('#sfx-tmdb-content')?.style.display === 'flex');
        assert.equal(await downloads.first().getAttribute('href'), '#duplicate-source-title', 'A repeated title returns to the exact clicked occurrence');
        await page.evaluate(() => scrollTo(0, 0));
        await downloads.first().click();
        await page.waitForFunction(() => document.querySelector('#duplicate-source-title').classList.contains('sfx-listing-highlight'));
        const targetBounds = await page.locator('#duplicate-source-title').boundingBox();
        assert(targetBounds.y >= 0 && targetBounds.y < 1080, 'The title is in view when highlighting starts after a long scroll');
        assert(!(await page.locator('#source-title').evaluate(el => el.classList.contains('sfx-listing-highlight'))));
        await page.waitForFunction(() => !document.querySelector('#duplicate-source-title').classList.contains('sfx-listing-highlight'));
        assert.deepEqual(errors, []);
        console.log('PASS: complete popup layout, all ratings, search/copy toast, nested viewers, mobile sizes, native focus/dismissal, absent ratings.');
        console.log('Screenshots:', screenshotDir);
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
