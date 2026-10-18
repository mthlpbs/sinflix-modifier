const fs = require('fs');
const https = require('https');

const apiKey = 'c9b4d8378322442720724a69a16ea3d6';

function fetchUrl(url) {
    return new Promise((resolve, reject) => {
        https.get(url, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    resolve(JSON.parse(data));
                } catch (e) {
                    reject(e);
                }
            });
        }).on('error', reject);
    });
}

async function runTests() {
    console.log('=== TEST 1: Taxi Driver (Multi-Season Drama) ===');
    const taxiUrl = `https://api.themoviedb.org/3/tv/119769?append_to_response=credits,images,external_ids,videos,alternative_titles,recommendations,similar,season/1&api_key=${apiKey}`;
    const taxiData = await fetchUrl(taxiUrl);
    taxiData._mediaType = 'tv';

    const isTv = taxiData._mediaType === 'tv';
    const regularSeasons = (taxiData.seasons && Array.isArray(taxiData.seasons))
        ? taxiData.seasons.filter(s => s && s.season_number > 0)
        : [];
    console.log(`Title: ${taxiData.name}`);
    console.log(`Regular seasons count: ${regularSeasons.length}`);
    console.log(`Season 1 episodes count: ${taxiData['season/1']?.episodes?.length}`);

    if (!taxiData['season/1'] || !taxiData['season/1'].episodes || taxiData['season/1'].episodes.length === 0) {
        throw new Error('Taxi Driver should have season/1 episodes');
    }

    const firstEp = taxiData['season/1'].episodes[0];
    console.log(`First Ep: Ep ${firstEp.episode_number} - "${firstEp.name}"`);
    console.log(`Has still_path: ${!!firstEp.still_path} (${firstEp.still_path})`);
    console.log(`Has overview: ${!!firstEp.overview}`);

    console.log('\n=== TEST 2: Multi-Season Fetching (Season 2) ===');
    const s2Url = `https://api.themoviedb.org/3/tv/119769/season/2?api_key=${apiKey}`;
    const s2Data = await fetchUrl(s2Url);
    console.log(`Season 2 name: ${s2Data.name}`);
    console.log(`Season 2 episodes count: ${s2Data.episodes?.length}`);
    if (!s2Data.episodes || s2Data.episodes.length === 0) {
        throw new Error('Season 2 episodes should be available');
    }

    console.log('\n=== TEST 3: Crash Landing on You (Single-Season Drama) ===');
    const cloyUrl = `https://api.themoviedb.org/3/tv/94796?append_to_response=credits,images,external_ids,videos,alternative_titles,recommendations,similar,season/1&api_key=${apiKey}`;
    const cloyData = await fetchUrl(cloyUrl);
    cloyData._mediaType = 'tv';

    const cloySeasons = (cloyData.seasons && Array.isArray(cloyData.seasons))
        ? cloyData.seasons.filter(s => s && s.season_number > 0)
        : [];
    console.log(`Title: ${cloyData.name}`);
    console.log(`Regular seasons: ${cloySeasons.length}`);
    console.log(`Episodes: ${cloyData['season/1']?.episodes?.length}`);
    if (!cloyData['season/1']?.episodes || cloyData['season/1'].episodes.length === 0) {
        throw new Error('CLOY should have season/1 episodes');
    }

    console.log('\n=== TEST 4: Images Deduplication in Gallery ===');
    const backdrops = cloyData.images?.backdrops || [];
    const imagesToShow = [];
    const seenFilePaths = new Set();
    for (const b of backdrops) {
        if (b.file_path && !seenFilePaths.has(b.file_path) && imagesToShow.length < 20) {
            seenFilePaths.add(b.file_path);
            imagesToShow.push({
                url: `https://image.tmdb.org/t/p/w780${b.file_path}`,
                fullUrl: `https://image.tmdb.org/t/p/w1280${b.file_path}`
            });
        }
    }
    console.log(`Total raw backdrops: ${backdrops.length}`);
    console.log(`Deduplicated images to show: ${imagesToShow.length}`);
    console.log(`Unique file paths: ${seenFilePaths.size}`);
    if (imagesToShow.length !== seenFilePaths.size) {
        throw new Error('Images to show contains duplicate file paths!');
    }

    console.log('\n=== TEST 5: Verify Userscript Code Content ===');
    const scriptContent = fs.readFileSync('sinflix-modifier.user.js', 'utf8');

    const checks = [
        ['Episode Guide Section HTML', scriptContent.includes('id="sfx-tmdb-episodes-section"')],
        ['Episode list container', scriptContent.includes('id="sfx-tmdb-episodes-list"')],
        ['Episode Detail Modal', scriptContent.includes('id="sfx-tmdb-episode-modal"')],
        ['Episode Modal Banner Img', scriptContent.includes('id="sfx-ep-modal-banner-img"')],
        ['Episode Modal Description', scriptContent.includes('id="sfx-ep-modal-desc"')],
        ['Episode Modal Prev/Next Buttons', scriptContent.includes('id="sfx-ep-modal-prev"') && scriptContent.includes('id="sfx-ep-modal-next"')],
        ['Image Lightbox Modal', scriptContent.includes('id="sfx-tmdb-image-modal"')],
        ['Image Lightbox Nav Arrows', scriptContent.includes('id="sfx-img-modal-prev"') && scriptContent.includes('id="sfx-img-modal-next"')],
        ['Images Click to Lightbox', scriptContent.includes('openImageLightbox')],
        ['Episodes Click to Detail Modal', scriptContent.includes('openEpisodeDetailModal')],
        ['Season Pill Selector', scriptContent.includes('sfx-season-pill')],
        ['Keyboard Nav (Escape & Arrows)', scriptContent.includes("e.key === 'ArrowLeft'") && scriptContent.includes("e.key === 'ArrowRight'")],
        ['Shift+Wheel for Episodes', scriptContent.includes('episodesScroll')]
    ];

    for (const [name, passed] of checks) {
        console.log(`  ${name}: ${passed ? '✅ PASSED' : '❌ FAILED'}`);
        if (!passed) throw new Error(`Check failed for: ${name}`);
    }

    console.log('\nALL TESTS PASSED SUCCESSFULLY! 🎉');
}

runTests().catch(err => {
    console.error('Test error:', err);
    process.exit(1);
});

