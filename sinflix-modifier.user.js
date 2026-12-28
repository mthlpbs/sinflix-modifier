// ==UserScript==
// @name         SinFlix Modifier
// @namespace    https://greasyfork.org/en/users/1490967-asurpbs
// @version      26.12.28
// @description  Enhances SinFlix pages with Google & MyDramaList search icons, BuzzHeavier ID auto-linking, back-to-top button, inline search, customizable section ordering, and a SinFlix chat button. On BuzzHeavier folder pages: auto-splits episodes by quality (1080p/720p/540p etc.) into separate tables sorted highest-to-lowest. On pst.moe, p.darklab.sh & 0g.gg: clickable links, same-tab opening, and copy-all-links per resolution. On Transfer.it: direct download links, PotPlayer stream integration, and batch copy utilities powered by Dynamic Island. On mega.nz file/folder pages: Dynamic Island pill that opens Fetchrr.io with the link pre-filled. On fetchrr.io: auto-fills the mega link and clicks Parse.
// @license      MIT
// @author       asurpbs
// @match        https://rentry.co/*
// @match        https://rentry.org/*
// @match        https://text.is/*
// @match        https://pst.moe/paste/*
// @match        https://*.pst.moe/paste/*
// @match        https://p.darklab.sh/*
// @match        https://*.darklab.sh/*
// @match        http://0g.gg/*
// @match        http://*.0g.gg/*
// @match        https://0g.gg/*
// @match        https://*.0g.gg/*
// @match        http://buzzheavier.com/*
// @match        http://*.buzzheavier.com/*
// @match        https://buzzheavier.com/*
// @match        https://*.buzzheavier.com/*
// @match        http://transfer.it/*
// @match        http://*.transfer.it/*
// @match        https://transfer.it/*
// @match        https://*.transfer.it/*
// @match        *://*/*.mhtml*
// @match        file:///*
// @match        https://mega.nz/*
// @match        https://*.mega.nz/*
// @match        https://fetchrr.io/*
// @match        https://*.fetchrr.io/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addStyle
// @grant        GM_xmlhttpRequest
// @grant        GM_setClipboard
// @grant        GM_openInTab
// @connect      api.themoviedb.org
// @connect      *.themoviedb.org
// @connect      rottentomatoes.com
// @connect      *.rottentomatoes.com
// @connect      algolia.net
// @connect      *.algolia.net
// @connect      v3-cinemeta.strem.io
// @connect      cinemeta-live.strem.io
// @connect      *.strem.io
// @connect      omdbapi.com
// @connect      *.omdbapi.com
// @connect      mydramalist.com
// @connect      *.mydramalist.com
// @connect      v3.sg.media-imdb.com
// @connect      *.media-imdb.com
// @connect      imdb.com
// @connect      *.imdb.com
// @connect      rentry.co
// @connect      rentry.org
// @connect      text.is
// @connect      *
// @run-at       document-start
// @updateURL https://raw.githubusercontent.com/mthlpbs/sinflix-modifier/refs/heads/main/sinflix-modifier.user.js
// @downloadURL https://raw.githubusercontent.com/mthlpbs/sinflix-modifier/refs/heads/main/sinflix-modifier.user.js
// @copyright    2026, mthlpbs (https://greasyfork.org/en/users/1490967-asurpbs)
// ==/UserScript==

(function() {
    'use strict';

    // Module-level reference to buzzheavier's debounced enhance runner (set in init())
    let bhRunEnhance = null;
    // Module-level reference to transfer.it's debounced enhance runner (set in init())
    let tiRunEnhance = null;
    // Tracks whether the current page is an active SinFlix page (main or completed sub-site)
    let isActiveSinFlixPage = false;
    // Module-level callback to refresh Completed Dramas Old View UI when toggled in settings
    let syncCompletedOldViewFn = null;
    // Module-level bridges for Completed Dramas auto-load, Command Palette, and search cache
    let completedDramasApi = null;
    let openCommandPaletteFn = null;
    let closeCommandPaletteFn = null;
    let clearIntegratedSearchCacheFn = null;

    const sfxSettingCache = new Map();
    const sfxIsBlank = v => v === undefined || v === null || v === '';

    // Completed Korean Dramas dynamic sub-site URL discovery (twice-weekly refresh)
    const COMPLETED_SUBSITE_URLS_KEY = 'sfx-completed-subsite-urls';
    const COMPLETED_SUBSITE_UPDATED_AT_KEY = 'sfx-completed-subsite-urls-updated-at';
    const COMPLETED_SUBSITE_FAIL_AT_KEY = 'sfx-completed-subsite-urls-fail-at';
    const COMPLETED_SUBSITE_REFRESH_MS = 3.5 * 24 * 60 * 60 * 1000;
    const COMPLETED_SUBSITE_FAIL_COOLDOWN_MS = 5 * 60 * 1000;
    const MAIN_SINFLIX_URLS = [
        'https://rentry.co/sin-flix',
        'https://rentry.co/sin0flix',
        'https://text.is/Sinflix'
    ];
    const EXCLUDED_SUBSITE_HOSTS = /(^|\.)(my\.cbox\.ws|cbox\.ws|mydramalist\.com|greasyfork\.org|imdb\.com|themoviedb\.org|youtube\.com|youtu\.be|google\.com)$/i;

    function normalizePageUrl(rawUrl, base = window.location.href) {
        try {
            const url = new URL(rawUrl, base);
            if (!/^https?:$/i.test(url.protocol)) return '';
            return (url.origin + url.pathname.replace(/\/+$/, '')).toLowerCase();
        } catch (_) {
            return '';
        }
    }

    function isMainSinFlixUrl(href = window.location.href) {
        try {
            const url = new URL(href, window.location.href);
            const host = url.hostname.toLowerCase();
            if ((host === 'rentry.co' || host === 'rentry.org') && /^\/sin-?0?flix(?:\/|$)/i.test(url.pathname)) {
                return true;
            }
            if (host === 'text.is' && /^\/sinflix(?:\/|$)/i.test(url.pathname)) {
                return true;
            }
            return false;
        } catch (_) {
            return false;
        }
    }

    function getCachedCompletedSubsiteUrls() {
        let raw = getSetting(COMPLETED_SUBSITE_URLS_KEY, []);
        if (typeof raw === 'string') {
            try {
                raw = JSON.parse(raw);
            } catch (_) {
                raw = [];
            }
        }
        if (!Array.isArray(raw)) return [];
        const seen = new Set();
        const result = [];
        for (const item of raw) {
            if (typeof item !== 'string') continue;
            const trimmed = item.trim();
            const norm = normalizePageUrl(trimmed);
            if (!norm || seen.has(norm)) continue;
            seen.add(norm);
            result.push(trimmed);
        }
        return result;
    }

    function saveCompletedSubsiteUrls(urls, timestamp = Date.now()) {
        if (!Array.isArray(urls)) return [];
        const seen = new Set();
        const cleaned = [];
        for (const raw of urls) {
            if (typeof raw !== 'string') continue;
            const trimmed = raw.trim();
            const norm = normalizePageUrl(trimmed);
            if (!norm || seen.has(norm)) continue;
            seen.add(norm);
            cleaned.push(trimmed);
        }
        setSetting(COMPLETED_SUBSITE_URLS_KEY, cleaned);
        setSetting(COMPLETED_SUBSITE_UPDATED_AT_KEY, timestamp);
        return cleaned;
    }

    function isCachedCompletedSubsiteUrl(href = window.location.href) {
        const norm = normalizePageUrl(href);
        if (!norm) return false;
        return getCachedCompletedSubsiteUrls().some(u => normalizePageUrl(u) === norm);
    }

    function isSinFlixSiteUrl(href = window.location.href) {
        return isMainSinFlixUrl(href) || isCachedCompletedSubsiteUrl(href);
    }

    function findCompletedDramasHeader(root) {
        if (!root) return null;
        const byId = root.querySelector('h4[id^="completed-korean-dramas"], h3[id^="completed-korean-dramas"]');
        if (byId) return byId;
        const headings = root.querySelectorAll('h1, h2, h3, h4');
        for (const h of headings) {
            if (/completed\s+korean\s+dramas/i.test(h.textContent || '')) {
                return h;
            }
        }
        return null;
    }

    function extractCompletedSectionElements(article) {
        const header = findCompletedDramasHeader(article);
        if (!header) return { header: null, warningEl: null, contentEls: [] };
        let warningEl = null;
        const contentEls = [];
        let el = header.nextElementSibling;
        while (el) {
            if (/^H[1-4]$/i.test(el.tagName) || el.tagName === 'HR') break;
            if (el.id === 'sfx-old-view-bar' || el.id === 'sfx-completed-dramas-container' || el.classList?.contains('sfx-filter-container')) {
                el = el.nextElementSibling;
                continue;
            }
            if (!warningEl && el.tagName === 'P' && (el.querySelector('span[style*="color:orange"]') || /dead links/i.test(el.textContent || ''))) {
                warningEl = el;
            } else {
                contentEls.push(el);
            }
            el = el.nextElementSibling;
        }
        return { header, warningEl, contentEls };
    }

    function extractDramaItemsFromElements(elements) {
        const items = [];
        for (const el of elements || []) {
            if (!el) continue;
            const childNodes = Array.from(el.childNodes);
            let currentNodes = [];
            const flush = () => {
                const hasContent = currentNodes.some(n => {
                    if (n.nodeType === Node.ELEMENT_NODE) return true;
                    if (n.nodeType === Node.TEXT_NODE && n.textContent.trim().length > 0) return true;
                    return false;
                });
                if (hasContent) {
                    const text = currentNodes.map(n => n.textContent || '').join('');
                    const epMatch = text.match(/\((\d+)\s*ep\b/i);
                    const episodes = epMatch ? parseInt(epMatch[1], 10) : null;
                    const hasListingMarker = episodes !== null || /\[[^\]]*\b(?:\d{3,4}p|4k)\b/i.test(text);
                    items.push({ nodes: currentNodes, text, episodes, hasListingMarker });
                }
                currentNodes = [];
            };
            if (el.tagName === 'LI' || el.tagName === 'DIV') {
                for (const node of childNodes) {
                    if (node.nodeName === 'BR') flush();
                    else currentNodes.push(node);
                }
                flush();
            } else if (el.tagName === 'P') {
                for (const node of childNodes) {
                    if (node.nodeName === 'BR') flush();
                    else currentNodes.push(node);
                }
                flush();
            } else if (el.tagName === 'UL' || el.tagName === 'OL') {
                for (const li of el.querySelectorAll('li')) {
                    currentNodes = Array.from(li.childNodes);
                    flush();
                }
            }
        }
        return items;
    }

    function extractCompletedSubsiteLinksFromDoc(doc, baseUrl = window.location.href) {
        if (!doc) return [];
        const article = doc.querySelector('.entry-text article') || doc.querySelector('article') || doc.body;
        if (!article) return [];
        const { contentEls } = extractCompletedSectionElements(article);
        if (!contentEls.length) return [];
        const items = extractDramaItemsFromElements(contentEls);
        if (items.some(i => i.hasListingMarker)) return [];
        const seen = new Set();
        const links = [];
        for (const el of contentEls) {
            for (const a of el.querySelectorAll('a[href]')) {
                const rawHref = a.getAttribute('href');
                if (!rawHref) continue;
                let resolved;
                try {
                    resolved = new URL(rawHref, baseUrl);
                } catch (_) {
                    continue;
                }
                if (!/^https?:$/i.test(resolved.protocol)) continue;
                if (isMainSinFlixUrl(resolved.href)) continue;
                if (EXCLUDED_SUBSITE_HOSTS.test(resolved.hostname)) continue;
                const norm = normalizePageUrl(resolved.href);
                if (!norm || seen.has(norm)) continue;
                seen.add(norm);
                links.push({ url: resolved.href, label: (a.textContent || resolved.href).trim() });
            }
        }
        return links;
    }

    function isPotentialSinFlixCompletedSubsite(doc = document) {
        if (!doc) return false;
        const article = doc.querySelector('.entry-text article');
        if (!article) return false;
        if (!findCompletedDramasHeader(article)) return false;
        const anchors = article.querySelectorAll('a[href]');
        for (const a of anchors) {
            const href = a.getAttribute('href');
            if (!href) continue;
            try {
                const resolved = new URL(href, window.location.href);
                if (isMainSinFlixUrl(resolved.href)) return true;
            } catch (_) {}
        }
        if (/sinflix/i.test(doc.title || '')) return true;
        for (const h of article.querySelectorAll('h4, h3, h2, h1')) {
            if (/sinflix/i.test(h.textContent || '')) return true;
        }
        return false;
    }

    let subsiteRefreshPromise = null;
    function refreshCompletedSubsiteUrls({ force = false } = {}) {
        const cached = getCachedCompletedSubsiteUrls();
        const lastUpdated = Number(getSetting(COMPLETED_SUBSITE_UPDATED_AT_KEY, 0)) || 0;
        const now = Date.now();
        if (!force && cached.length > 0 && now - lastUpdated < COMPLETED_SUBSITE_REFRESH_MS) {
            return Promise.resolve(cached);
        }
        if (!force) {
            const lastFail = Number(getSetting(COMPLETED_SUBSITE_FAIL_AT_KEY, 0)) || 0;
            if (lastFail > 0 && now - lastFail < COMPLETED_SUBSITE_FAIL_COOLDOWN_MS) {
                return Promise.resolve(cached);
            }
        }
        if (subsiteRefreshPromise) return subsiteRefreshPromise;
        subsiteRefreshPromise = (async () => {
            try {
                for (const mainUrl of MAIN_SINFLIX_URLS) {
                    try {
                        const html = await makeSfxRequest(mainUrl);
                        if (!html) continue;
                        const doc = new DOMParser().parseFromString(html, 'text/html');
                        const found = extractCompletedSubsiteLinksFromDoc(doc, mainUrl);
                        if (found.length > 0) {
                            return saveCompletedSubsiteUrls(found.map(f => f.url));
                        }
                    } catch (_) {
                        // Try next mirror URL
                    }
                }
                setSetting(COMPLETED_SUBSITE_FAIL_AT_KEY, Date.now());
                return cached;
            } finally {
                subsiteRefreshPromise = null;
            }
        })();
        return subsiteRefreshPromise;
    }

    function sanitizeImportedNode(node) {
        if (!node) return null;
        if (node.nodeType === Node.TEXT_NODE) return node;
        if (node.nodeType !== Node.ELEMENT_NODE) return null;
        const tag = node.tagName.toUpperCase();
        if (['SCRIPT', 'IFRAME', 'STYLE', 'OBJECT', 'EMBED', 'LINK', 'META'].includes(tag)) {
            return null;
        }
        for (const bad of Array.from(node.querySelectorAll('script, iframe, style, object, embed, link, meta'))) {
            bad.remove();
        }
        const elements = [node, ...Array.from(node.querySelectorAll('*'))];
        for (const el of elements) {
            for (const attr of Array.from(el.attributes)) {
                const name = attr.name.toLowerCase();
                if (name.startsWith('on')) {
                    el.removeAttribute(attr.name);
                } else if ((name === 'href' || name === 'src' || name === 'action') && /^\s*(?:javascript|vbscript):/i.test(attr.value)) {
                    el.removeAttribute(attr.name);
                }
            }
        }
        return node;
    }

    // TheMovieDB default credentials (empty by default - must be provided by user)
    const DEFAULT_TMDB_READ_TOKEN = '';
    const DEFAULT_TMDB_API_KEY = '';

    function getTmdbCredentials() {
        let readToken = (getSetting('sfx-tmdb-read-token', DEFAULT_TMDB_READ_TOKEN) || '').trim();
        let apiKey = (getSetting('sfx-tmdb-api-key', DEFAULT_TMDB_API_KEY) || '').trim();
        if (readToken.toLowerCase().startsWith('bearer ')) {
            readToken = readToken.slice(7).trim();
        }
        return { readToken, apiKey };
    }

    // Cross-origin request helper using GM_xmlhttpRequest with fetch fallback
    function makeSfxRequest(url, headers = {}, method = 'GET', data = null, timeoutMs = 12000) {
        return new Promise((resolve, reject) => {
            const reqMethod = (method || 'GET').toUpperCase();
            if (typeof GM_xmlhttpRequest !== 'undefined') {
                const gmOpts = {
                    method: reqMethod,
                    url: url,
                    headers: headers,
                    timeout: timeoutMs,
                    onload: function(response) {
                        if (response.status >= 200 && response.status < 400) {
                            resolve(response.responseText);
                        } else {
                            reject(new Error(`HTTP error: ${response.status}`));
                        }
                    },
                    onerror: function(err) {
                        reject(err);
                    },
                    ontimeout: function() {
                        reject(new Error('Request timed out'));
                    }
                };
                if (data && (reqMethod === 'POST' || reqMethod === 'PUT')) {
                    gmOpts.data = data;
                }
                GM_xmlhttpRequest(gmOpts);
            } else if (typeof fetch !== 'undefined') {
                const fetchOpts = { method: reqMethod, headers: headers };
                if (data && (reqMethod === 'POST' || reqMethod === 'PUT')) {
                    fetchOpts.body = data;
                }
                let abortTimer = null;
                if (typeof AbortController !== 'undefined' && timeoutMs > 0) {
                    const controller = new AbortController();
                    fetchOpts.signal = controller.signal;
                    abortTimer = setTimeout(() => controller.abort(), timeoutMs);
                }
                fetch(url, fetchOpts)
                    .then(res => {
                        if (!res.ok) throw new Error(`HTTP error: ${res.status}`);
                        return res.text();
                    })
                    .then(resolve)
                    .catch(reject)
                    .finally(() => {
                        if (abortTimer) clearTimeout(abortTimer);
                    });
            } else {
                reject(new Error('No request mechanism available'));
            }
        });
    }

    // Inject custom CSS styling (gated by site so unrelated rentry.co/text.is pages stay untouched)
    let baseCss = `

        /* --- Responsive CSS Variables --- */
        :root {
            --sfx-island-full-width: 480px;
            --sfx-island-collapsed-width: 96px;
            --sfx-island-settings-width: 480px;
            --sfx-collapsed-label-max-width: 50px;
            --sfx-collapsed-label-opacity: 1;
            --sfx-collapsed-padding: 0 10px;
            --sfx-collapsed-justify: flex-start;
        }

        @media (max-width: 768px) {
            :root {
                --sfx-island-full-width: 380px;
                --sfx-island-collapsed-width: 88px;
                --sfx-island-settings-width: 380px;
                --sfx-collapsed-label-max-width: 40px;
                --sfx-collapsed-label-opacity: 1;
                --sfx-collapsed-padding: 0 10px;
                --sfx-collapsed-justify: flex-start;
            }
        }

        @media (max-width: 480px) {
            :root {
                --sfx-island-full-width: calc(100vw - 32px);
                --sfx-island-collapsed-width: 36px;
                --sfx-island-settings-width: calc(100vw - 32px);
                --sfx-collapsed-label-max-width: 0px;
                --sfx-collapsed-label-opacity: 0;
                --sfx-collapsed-padding: 0;
                --sfx-collapsed-justify: center;
            }
            #sfx-island-wrap.sfx-collapsed #sfx-island-label {
                display: none !important;
            }
        }

        /* --- iOS 27 Dynamic Island Capsule --- */
        #sfx-island-wrap {
            position: fixed;
            top: 14px;
            left: 50%;
            transform: translateX(-50%) translateZ(0);
            z-index: 10000;

            /* Sizing & Shape */
            width: min(var(--sfx-island-full-width), calc(100vw - 32px));
            height: 44px;
            border-radius: 22px;
            padding: 0 16px;

            /* Style */
            background: rgba(15, 15, 20, 0.85);
            border: 1px solid rgba(255, 255, 255, 0.12);
            box-shadow: 0 12px 32px rgba(0, 0, 0, 0.4), 0 0 0 1px rgba(0, 0, 0, 0.2);
            backdrop-filter: blur(24px) saturate(180%);
            -webkit-backdrop-filter: blur(24px) saturate(180%);

            /* Layout */
            display: flex;
            align-items: center;
            box-sizing: border-box;
            overflow: hidden;
            cursor: pointer;
            user-select: none;

            /* Performance & Animation */
            will-change: transform, width, height, border-radius, padding;
            transition:
                width 0.45s cubic-bezier(0.25, 1, 0.4, 1),
                height 0.45s cubic-bezier(0.25, 1, 0.4, 1),
                border-radius 0.45s cubic-bezier(0.25, 1, 0.4, 1),
                padding 0.45s cubic-bezier(0.25, 1, 0.4, 1),
                background 0.3s ease,
                box-shadow 0.3s ease;
        }

        /* Views */
        #sfx-island-default-view {
            display: flex;
            align-items: center;
            width: 100%;
            height: 100%;
            gap: 10px;
            box-sizing: border-box;
        }

        #sfx-island-wrap.sfx-collapsed #sfx-island-default-view {
            gap: 5px;
            justify-content: var(--sfx-collapsed-justify);
        }

        #sfx-island-settings-view {
            display: none;
            flex-direction: column;
            width: 100%;
            height: 100%;
            box-sizing: border-box;
        }

        /* Settings Open State */
        #sfx-island-wrap.sfx-settings-open {
            width: min(var(--sfx-island-settings-width), calc(100vw - 32px));
            height: min(480px, calc(100vh - 100px));
            border-radius: 24px;
            padding: 12px 16px;
            align-items: flex-start;
        }

        #sfx-island-wrap.sfx-settings-open #sfx-island-default-view {
            display: none;
        }

        #sfx-island-wrap.sfx-settings-open #sfx-island-settings-view {
            display: flex;
        }

        /* Collapsed State */
        #sfx-island-wrap.sfx-collapsed {
            width: var(--sfx-island-collapsed-width);
            height: 30px;
            border-radius: 15px;
            background: rgba(15, 15, 20, 0.72);
            border-color: rgba(255, 255, 255, 0.08);
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
            padding: var(--sfx-collapsed-padding);
        }

        /* Progress/Status Mode State */
        #sfx-island-wrap.sfx-progress-mode {
            z-index: 30000 !important;
            width: auto !important;
            max-width: 90% !important;
            height: 34px !important;
            border-radius: 17px !important;
            padding: 0 16px !important;
            background: rgba(15, 15, 20, 0.85) !important;
            border-color: rgba(255, 255, 255, 0.12) !important;
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3) !important;
        }

        #sfx-island-wrap.sfx-progress-mode #sfx-island-label {
            display: inline !important;
            max-width: none !important;
            opacity: 1 !important;
            color: #ffffff !important;
        }

        #sfx-island-wrap.sfx-progress-mode #sfx-island-input,
        #sfx-island-wrap.sfx-progress-mode #sfx-island-search-clear,
        #sfx-island-wrap.sfx-progress-mode #sfx-island-count,
        #sfx-island-wrap.sfx-progress-mode .sfx-island-nav,
        #sfx-island-wrap.sfx-progress-mode .sfx-island-divider,
        #sfx-island-wrap.sfx-progress-mode .sfx-island-action {
            display: none !important;
        }

        /* Icons & Inner Elements */
        #sfx-island-search-icon {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 18px;
            height: 18px;
            color: rgba(255, 255, 255, 0.6);
            flex-shrink: 0;
            transition: color 0.3s ease;
        }

        #sfx-island-wrap:hover #sfx-island-search-icon {
            color: #ffffff;
        }

        #sfx-island-search-icon svg {
            width: 100%;
            height: 100%;
            fill: currentColor;
        }

        #sfx-island-label {
            font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
            font-size: 13px;
            font-weight: 500;
            color: rgba(255, 255, 255, 0.6);
            white-space: nowrap;
            max-width: 0;
            opacity: 0;
            display: none;
            transition: opacity 0.25s ease, max-width 0.25s ease;
        }

        #sfx-island-wrap.sfx-collapsed #sfx-island-label {
            display: inline;
            max-width: var(--sfx-collapsed-label-max-width);
            opacity: var(--sfx-collapsed-label-opacity);
        }

        /* Input Box */
        #sfx-island-input {
            flex: 1;
            background: transparent;
            border: none;
            outline: none;
            color: #ffffff;
            font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
            font-size: 14px;
            padding: 0;
            margin: 0;
            min-width: 0;
            opacity: 1;
            pointer-events: auto;
            transition: opacity 0.25s ease;
        }

        #sfx-island-input::placeholder {
            color: rgba(255, 255, 255, 0.35);
        }

        #sfx-island-wrap.sfx-collapsed #sfx-island-input {
            display: none !important;
        }

        /* Match Counter */
        #sfx-island-count {
            font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", monospace;
            font-size: 11px;
            font-weight: 600;
            color: rgba(255, 255, 255, 0.4);
            white-space: nowrap;
            flex-shrink: 0;
            transition: opacity 0.25s ease;
        }

        #sfx-island-wrap.sfx-collapsed #sfx-island-count {
            display: none !important;
        }

        /* Prev / Next Nav Buttons */
        .sfx-island-nav {
            background: transparent !important;
            border: none !important;
            outline: none !important;
            box-shadow: none !important;
            cursor: pointer;
            padding: 0;
            margin: 0;
            width: 22px;
            height: 22px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            color: rgba(255, 255, 255, 0.5);
            flex-shrink: 0;
            transition: background 0.2s, color 0.2s, opacity 0.25s;
        }

        .sfx-island-nav:hover:not(:disabled) {
            background: rgba(255, 255, 255, 0.1);
            color: #ffffff;
        }

        .sfx-island-nav:disabled {
            opacity: 0.15;
            cursor: not-allowed;
        }

        #sfx-island-wrap.sfx-collapsed .sfx-island-nav {
            display: none !important;
        }

        .sfx-island-nav svg {
            width: 14px;
            height: 14px;
            fill: none;
            stroke: currentColor;
            stroke-width: 2.5;
            stroke-linecap: round;
            stroke-linejoin: round;
        }

        /* Divider Line */
        .sfx-island-divider {
            width: 1px;
            height: 18px;
            background: rgba(255, 255, 255, 0.1);
            flex-shrink: 0;
            transition: opacity 0.25s;
        }

        #sfx-island-wrap.sfx-collapsed .sfx-island-divider {
            display: none !important;
        }

        /* Action Buttons */
        .sfx-island-action {
            background: transparent !important;
            border: none !important;
            outline: none !important;
            box-shadow: none !important;
            cursor: pointer;
            padding: 0;
            margin: 0;
            width: 26px;
            height: 26px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            color: rgba(255, 255, 255, 0.55);
            flex-shrink: 0;
            transition: background 0.2s, color 0.2s, opacity 0.25s;
        }

        .sfx-island-action:hover {
            background: rgba(255, 255, 255, 0.1);
            color: #ffffff;
        }

        #sfx-island-wrap.sfx-collapsed .sfx-island-action {
            display: none !important;
        }

        .sfx-island-action svg {
            width: 15px;
            height: 15px;
            fill: currentColor;
        }

        /* Highlights */
        .sfx-search-highlight {
            background-color: rgba(255, 235, 59, 0.6) !important;
            color: #000000 !important;
            border-radius: 2px;
            padding: 1px 0;
            font-weight: 500;
        }

        .sfx-search-highlight.sfx-current-match {
            background-color: rgba(0, 230, 118, 0.9) !important;
            color: #000000 !important;
            box-shadow: 0 0 6px rgba(0, 230, 118, 0.8);
        }

        /* --- Back to Top Floating Button (aligned above Liquid Glass dock) --- */
        #sfx-back-to-top {
            position: fixed;
            bottom: calc(max(20px, env(safe-area-inset-bottom)) + 58px);
            right: max(20px, env(safe-area-inset-right));
            width: 42px;
            height: 42px;
            border-radius: 50%;
            background: rgba(24, 24, 28, 0.74);
            border: 1px solid rgba(255, 255, 255, 0.16);
            box-shadow: 0 10px 28px rgba(0, 0, 0, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.2);
            backdrop-filter: blur(28px) saturate(190%);
            -webkit-backdrop-filter: blur(28px) saturate(190%);

            display: flex;
            align-items: center;
            justify-content: center;
            color: rgba(255, 255, 255, 0.85);
            cursor: pointer;
            z-index: 9998;

            /* Animation states */
            opacity: 0;
            transform: translateY(10px) scale(0.92) translateZ(0);
            pointer-events: none;
            will-change: opacity, transform;
            transition:
                opacity 0.26s cubic-bezier(0.25, 1, 0.5, 1),
                transform 0.26s cubic-bezier(0.25, 1, 0.5, 1),
                background-color 0.18s ease,
                border-color 0.18s ease,
                color 0.18s ease;
        }

        #sfx-back-to-top.sfx-show {
            opacity: 1;
            transform: translateY(0) scale(1) translateZ(0);
            pointer-events: auto;
        }

        #sfx-back-to-top:hover {
            background-color: rgba(40, 40, 46, 0.86);
            border-color: rgba(255, 255, 255, 0.26);
            color: #ffffff;
        }

        #sfx-back-to-top:active {
            transform: scale(0.94) translateZ(0);
        }

        #sfx-back-to-top svg {
            width: 17px;
            height: 17px;
            fill: none;
            stroke: currentColor;
            stroke-width: 2.2;
            stroke-linecap: round;
            stroke-linejoin: round;
        }

        html:not(.dark-mode) #sfx-back-to-top {
            background: rgba(250, 250, 252, 0.82);
            border-color: rgba(0, 0, 0, 0.1);
            box-shadow: 0 10px 26px rgba(0, 0, 0, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.9);
            color: #1c1c1e;
        }

        html:not(.dark-mode) #sfx-back-to-top:hover {
            background: rgba(255, 255, 255, 0.94);
            color: #000000;
        }

        body:has(#sfx-island-wrap.sfx-search-open) #sfx-back-to-top {
            opacity: 0;
            pointer-events: none;
            transform: translateY(6px) scale(0.92) translateZ(0);
        }

        /* --- Settings Panel Styles --- */
        .sfx-settings-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            width: 100%;
            font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
            font-size: 13.5px;
            font-weight: 600;
            color: #ffffff;
            height: 26px;
            box-sizing: border-box;
        }

        .sfx-settings-divider {
            height: 0.5px;
            background: rgba(255, 255, 255, 0.12);
            margin: 4px 0 2px 0;
            width: 100%;
        }

        .sfx-switch-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            width: 100%;
            height: 24px;
            box-sizing: border-box;
            padding: 0 4px;
        }

        .sfx-switch-label {
            font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
            font-size: 13px;
            color: rgba(255, 255, 255, 0.85);
        }

        .sfx-switch {
            position: relative;
            display: inline-block;
            width: 34px;
            height: 20px;
            flex-shrink: 0;
            margin: 0;
        }

        .sfx-switch input {
            opacity: 0;
            width: 0;
            height: 0;
            margin: 0;
        }

        .sfx-slider {
            position: absolute;
            cursor: pointer;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background-color: rgba(255, 255, 255, 0.16);
            border-radius: 20px;
            transition: background-color 0.2s ease;
        }

        .sfx-slider::before {
            position: absolute;
            content: "";
            height: 16px;
            width: 16px;
            left: 2px;
            bottom: 2px;
            background-color: #ffffff;
            border-radius: 50%;
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
            transition: transform 0.2s cubic-bezier(0.25, 1, 0.5, 1);
            will-change: transform;
        }

        .sfx-switch input:checked + .sfx-slider {
            background-color: #30d158;
        }

        .sfx-switch input:checked + .sfx-slider::before {
            transform: translateX(14px);
        }

        #sfx-island-search-clear {
            background: transparent !important;
            border: none !important;
            outline: none !important;
            box-shadow: none !important;
            cursor: pointer;
            padding: 0;
            margin: 0 6px 0 2px;
            width: 16px;
            height: 16px;
            border-radius: 50%;
            display: none;
            align-items: center;
            justify-content: center;
            color: rgba(255, 255, 255, 0.45);
            flex-shrink: 0;
            transition: color 0.2s, background 0.2s, opacity 0.25s;
        }

        #sfx-island-search-clear:hover {
            color: #ffffff;
            background: rgba(255, 255, 255, 0.15);
        }

        #sfx-island-search-clear svg {
            width: 10px;
            height: 10px;
            fill: currentColor;
        }

        #sfx-island-wrap.sfx-collapsed #sfx-island-search-clear {
            display: none !important;
        }

        .sfx-settings-scroll-container {
            width: 100%;
            height: calc(100% - 32px);
            overflow-y: auto;
            overscroll-behavior: contain;
            display: flex;
            flex-direction: column;
            gap: 12px;
            padding: 4px 6px 12px 0;
            box-sizing: border-box;
        }

        .sfx-settings-scroll-container::-webkit-scrollbar {
            width: 4px;
        }
        .sfx-settings-scroll-container::-webkit-scrollbar-track {
            background: transparent;
        }
        .sfx-settings-scroll-container::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.16);
            border-radius: 2px;
        }
        .sfx-settings-scroll-container::-webkit-scrollbar-thumb:hover {
            background: rgba(255, 255, 255, 0.3);
        }

        .sfx-settings-section-title {
            font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
            font-size: 10.5px;
            font-weight: 600;
            color: rgba(255, 255, 255, 0.4);
            text-transform: uppercase;
            letter-spacing: 0.8px;
            margin: 10px 4px 2px 4px;
            user-select: none;
        }

        .sfx-settings-section-title:first-child {
            margin-top: 2px;
        }

        .sfx-settings-group {
            background: rgba(255, 255, 255, 0.04);
            border: 1px solid rgba(255, 255, 255, 0.06);
            border-radius: 12px;
            padding: 2px 0;
            display: flex;
            flex-direction: column;
            width: 100%;
            box-sizing: border-box;
        }

        .sfx-settings-row-divider {
            height: 0.5px;
            background: rgba(255, 255, 255, 0.08);
            margin: 0 12px;
        }

        .sfx-switch-row, .sfx-settings-select-row, .sfx-settings-input-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            width: 100%;
            height: 38px;
            box-sizing: border-box;
            padding: 0 12px;
            gap: 10px;
        }

        .sfx-switch-label, .sfx-select-label, .sfx-input-label {
            font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
            font-size: 13px;
            font-weight: 500;
            color: rgba(255, 255, 255, 0.9);
        }

        .sfx-settings-select-row select, .sfx-settings-input-row input {
            background: rgba(255, 255, 255, 0.08);
            border: 1px solid rgba(255, 255, 255, 0.12);
            border-radius: 8px;
            color: #ffffff;
            padding: 4px 8px;
            font-size: 12px;
            width: 138px;
            height: 26px;
            box-sizing: border-box;
            outline: none;
            font-family: inherit;
            transition: border-color 0.2s, background-color 0.2s;
        }

        .sfx-settings-select-row select {
            cursor: pointer;
        }

        .sfx-settings-select-row select option {
            background: #15151a;
            color: #ffffff;
        }

        .sfx-settings-select-row select:focus, .sfx-settings-input-row input:focus {
            border-color: #30d158;
            background: rgba(255, 255, 255, 0.12);
        }

        .sfx-settings-input-row.sfx-input-wide input {
            width: 200px;
            text-overflow: ellipsis;
        }

        .sfx-settings-guide-card {
            padding: 9px 12px 10px 12px;
            box-sizing: border-box;
            background: rgba(255, 255, 255, 0.02);
            border-bottom-left-radius: 11px;
            border-bottom-right-radius: 11px;
        }

        .sfx-settings-guide-title {
            display: flex;
            align-items: center;
            gap: 6px;
            font-size: 11px;
            font-weight: 600;
            color: rgba(255, 255, 255, 0.75);
            text-transform: uppercase;
            letter-spacing: 0.5px;
            margin-bottom: 6px;
        }

        .sfx-settings-guide-title svg {
            color: #30d158;
            flex-shrink: 0;
        }

        .sfx-settings-guide-list {
            margin: 0;
            padding-left: 18px;
            font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
            font-size: 11.5px;
            line-height: 1.5;
            color: rgba(255, 255, 255, 0.65);
        }

        .sfx-settings-guide-list li {
            margin-bottom: 4px;
        }

        .sfx-settings-guide-list li:last-child {
            margin-bottom: 0;
        }

        .sfx-settings-guide-list a {
            color: #30d158;
            text-decoration: underline;
            text-underline-offset: 2px;
            transition: color 0.15s;
        }

        .sfx-settings-guide-list a:hover {
            color: #4ade80;
            text-decoration: underline;
        }

        .sfx-settings-guide-list b {
            color: rgba(255, 255, 255, 0.9);
            font-weight: 600;
        }

        .sfx-settings-btn-row {
            display: flex;
            align-items: center;
            justify-content: flex-end;
            padding: 7px 12px;
            box-sizing: border-box;
            background: rgba(255, 255, 255, 0.015);
        }

        .sfx-settings-save-btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            padding: 5px 14px;
            background: rgba(48, 209, 88, 0.15);
            color: #30d158;
            border: 1px solid rgba(48, 209, 88, 0.35);
            border-radius: 8px;
            font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
            font-size: 11.5px;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.2s ease;
        }

        .sfx-settings-save-btn:hover {
            background: #30d158;
            color: #0b2210;
            border-color: #30d158;
            box-shadow: 0 2px 10px rgba(48, 209, 88, 0.35);
        }

        .sfx-settings-save-btn.sfx-saved {
            background: #30d158 !important;
            color: #0b2210 !important;
            border-color: #30d158 !important;
        }

        /* --- Drama Title interactive element --- */
        .sfx-drama-title {
            cursor: pointer;
            color: #ffffff;
            border-bottom: 0;
            text-decoration: none;
            transition: color 0.2s, text-shadow 0.2s;
        }
        .sfx-drama-title:hover {
            color: #30d158;
            text-shadow: 0 0 8px rgba(48, 209, 88, 0.4);
        }

        /* Title actions share the media popup's slate surface and rounded controls. */
        #sfx-popover-menu {
            position: fixed; inset: auto; margin: 0; z-index: 20010; display: none; flex-direction: column; gap: 10px;
            box-sizing: border-box; width: min(264px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); overflow: auto;
            padding: 12px; border: 1px solid #ffffff28; border-radius: 18px; background: #2b3340; color: #f7f9fc;
            box-shadow: 0 16px 48px #0004; color-scheme: dark; text-align: left;
            font: 400 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        }
        #sfx-popover-menu.sfx-show { display: flex; }
        #sfx-popover-menu[popover]:not(:popover-open) { display: none; }
        #sfx-popover-menu *, #sfx-popover-menu *::before { box-sizing: border-box; }
        #sfx-popover-menu .sfx-popover-header { display: flex; align-items: center; gap: 8px; }
        #sfx-popover-menu .sfx-popover-title { margin: 0; flex: 1; min-width: 0; color: #f7f9fc; font-size: 15px; font-weight: 650; line-height: 1.3; letter-spacing: -.15px; overflow-wrap: anywhere; }
        #sfx-popover-menu button { appearance: none; margin: 0; cursor: pointer; font: inherit; color: inherit; }
        #sfx-popover-menu .sfx-popover-close { display: grid; place-items: center; flex: 0 0 28px; width: 28px; height: 28px; padding: 4px; border: 1px solid #ffffff28; border-radius: 50%; background: #ffffff0c; }
        #sfx-popover-menu .sfx-popover-close svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; }
        #sfx-popover-menu .sfx-popover-search-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        #sfx-popover-menu .sfx-popover-search-label { color: #c5ced9; font-size: 12px; font-weight: 500; }
        #sfx-popover-menu .sfx-popover-icons { display: flex; gap: 6px; }
        #sfx-popover-menu .sfx-popover-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 6px; border: 1px solid #ffffff28; border-radius: 50%; background: #ffffff09; }
        #sfx-popover-menu .sfx-popover-icon-btn span, #sfx-popover-menu #sfx-popover-copy span { display: none; }
        #sfx-popover-menu .sfx-popover-icon-btn svg { flex: 0 0 18px; width: 18px; height: 18px; }
        #sfx-popover-menu .sfx-popover-copy-actions { display: flex; gap: 8px; padding-top: 10px; border-top: 1px solid #ffffff18; }
        #sfx-popover-menu .sfx-popover-copy-btn { display: flex; align-items: center; justify-content: center; gap: 7px; min-height: 36px; flex: 1; min-width: 0; padding: 7px 10px; border: 1px solid #ffffff28; border-radius: 20px; background: #ffffff08; font-size: 12px; font-weight: 550; }
        #sfx-popover-menu #sfx-popover-copy { flex: 0 0 36px; padding: 7px; }
        #sfx-popover-menu #sfx-popover-mdl-copy { background: #b8d8ed; color: #182633; border-color: #b8d8ed; }
        #sfx-popover-menu .sfx-popover-copy-btn svg { width: 18px; height: 18px; flex: 0 0 18px; fill: none; stroke: currentColor; stroke-width: 1.8; }
        #sfx-popover-menu button:focus, #sfx-popover-menu button:focus-visible { outline: none !important; }
        #sfx-popover-menu button[aria-disabled="true"] { cursor: progress; opacity: .7; }
        #sfx-popover-menu .sfx-popover-status { margin: -4px 0 0; color: #c5ced9; font-size: 11px; line-height: 1.5; overflow-wrap: anywhere; }
        #sfx-popover-menu .sfx-popover-status:empty { margin-top: -10px; }
        #sfx-popover-menu .sfx-popover-status[data-tone="success"] { color: #92e8b9; }
        #sfx-popover-menu .sfx-popover-status[data-tone="error"] { color: #ffd0b0; }
        @media (hover: hover) {
            #sfx-popover-menu button:hover { background: #ffffff18; }
            #sfx-popover-menu #sfx-popover-mdl-copy:hover { background: #cce5f5; }
        }
        @media (pointer: coarse) {
            #sfx-popover-menu .sfx-popover-close { flex-basis: 44px; width: 44px; height: 44px; }
            #sfx-popover-menu .sfx-popover-icon-btn { width: 44px; height: 44px; }
            #sfx-popover-menu .sfx-popover-copy-btn { min-height: 44px; }
            #sfx-popover-menu #sfx-popover-copy { flex-basis: 44px; }
        }

        /* --- TheMovieDB Apple TV / Apple Music Glassmorphism Modal --- */
        #sfx-tmdb-modal-backdrop {
            position: fixed;
            top: 0;
            left: 0;
            width: 100vw;
            height: 100vh;
            z-index: 20000;
            background: #222530;
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.32s cubic-bezier(0.16, 1, 0.3, 1);
            box-sizing: border-box;
            padding: 0;
            margin: 0;
            overflow: hidden;
        }
        #sfx-tmdb-modal-backdrop.sfx-open {
            opacity: 1;
            pointer-events: auto;
        }
        #sfx-tmdb-modal-backdrop.sfx-closing {
            opacity: 0;
            pointer-events: none;
        }

        .sfx-tmdb-ambient-bg {
            position: absolute;
            top: -6%;
            left: -6%;
            width: 112%;
            height: 112%;
            background-size: cover;
            background-position: center 25%;
            filter: blur(55px) saturate(180%) brightness(0.32);
            transform: scale(1.08);
            pointer-events: none;
            z-index: 1;
            opacity: 0;
            transition: opacity 0.45s ease, background-image 0.45s ease;
        }
        .sfx-tmdb-ambient-bg.sfx-active {
            opacity: 0.85;
        }
        .sfx-tmdb-ambient-overlay {
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: radial-gradient(circle at 50% 28%, rgba(10, 10, 16, 0.25) 0%, rgba(6, 6, 9, 0.92) 100%);
            pointer-events: none;
            z-index: 2;
        }
        /* Dedicated scroll layer for the complete media popup. */
        .sfx-tmdb-scroll-layer {
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            overflow-y: auto;
            overflow-x: hidden;
            overscroll-behavior: contain;
            -webkit-overflow-scrolling: touch;
            z-index: 10;
        }
        .sfx-tmdb-scroll-layer::-webkit-scrollbar {
            width: 8px;
        }
        .sfx-tmdb-scroll-layer::-webkit-scrollbar-track {
            background: transparent;
        }
        .sfx-tmdb-scroll-layer::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.2);
            border-radius: 4px;
        }
        .sfx-tmdb-scroll-layer::-webkit-scrollbar-thumb:hover {
            background: rgba(255, 255, 255, 0.35);
        }

        /* Fullscreen Container: No window borders, no boxed card */
        #sfx-tmdb-modal-card {
            position: relative;
            z-index: 10;
            background: transparent;
            border: none;
            box-shadow: none;
            border-radius: 0;
            width: 100%;
            min-height: 100%;
            display: flex;
            flex-direction: column;
            overflow: visible;
            box-sizing: border-box;
            color: #ffffff;
            font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI", sans-serif;
            transform: none;
            opacity: 0;
            filter: none;
            transition: opacity 0.28s ease;
            user-select: text;
            flex-shrink: 0;
        }
        #sfx-tmdb-modal-backdrop.sfx-open #sfx-tmdb-modal-card {
            transform: none;
            opacity: 1;
            filter: none;
        }
        #sfx-tmdb-modal-backdrop.sfx-closing #sfx-tmdb-modal-card {
            transform: none;
            opacity: 0;
            filter: none;
        }

        /* Fullscreen Sticky Top Header */
        .sfx-tmdb-header {
            position: sticky;
            top: 0;
            z-index: 100;
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 16px 40px;
            gap: 16px;
            flex-shrink: 0;
            background: rgba(12, 12, 20, 0.82);
            backdrop-filter: blur(28px) saturate(190%);
            -webkit-backdrop-filter: blur(28px) saturate(190%);
            border-radius: 0;
            border-bottom: 1px solid rgba(255, 255, 255, 0.1);
            box-sizing: border-box;
            width: 100%;
        }
        .sfx-tmdb-title-group {
            display: flex;
            align-items: center;
            gap: 10px;
            min-width: 0;
            flex: 1;
        }
        .sfx-tmdb-title {
            margin: 0;
            font-size: 19px;
            font-weight: 700;
            letter-spacing: -0.2px;
            color: #ffffff;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            display: flex;
            align-items: baseline;
            gap: 8px;
        }
        .sfx-tmdb-year {
            font-size: 15px;
            font-weight: 500;
            color: rgba(255, 255, 255, 0.55);
            flex-shrink: 0;
        }
        .sfx-tmdb-back-btn {
            background: rgba(255, 255, 255, 0.12);
            backdrop-filter: blur(16px);
            -webkit-backdrop-filter: blur(16px);
            border: 1px solid rgba(255, 255, 255, 0.22);
            outline: none;
            cursor: pointer;
            width: 32px;
            height: 32px;
            border-radius: 50%;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            color: #ffffff;
            flex-shrink: 0;
            padding: 0;
            transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
            box-shadow: 0 2px 10px rgba(0, 0, 0, 0.3);
        }
        .sfx-tmdb-back-btn:hover {
            background: rgba(255, 255, 255, 0.22);
            color: #ffffff;
            border-color: rgba(255, 255, 255, 0.4);
            transform: scale(1.06);
        }
        .sfx-tmdb-back-btn:active {
            transform: scale(0.94);
        }
        .sfx-tmdb-back-btn svg {
            width: 17px;
            height: 17px;
            fill: currentColor;
        }
        .sfx-header-person-thumb {
            width: 32px;
            height: 32px;
            border-radius: 50%;
            overflow: hidden;
            border: 1.5px solid rgba(255, 255, 255, 0.25);
            flex-shrink: 0;
            opacity: 0;
            max-width: 0;
            margin-right: 0;
            transform: scale(0.75);
            transition: opacity 0.25s ease, transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), max-width 0.25s ease, margin-right 0.25s ease;
            background: rgba(255, 255, 255, 0.08);
            pointer-events: none;
            display: inline-flex;
            align-items: center;
            justify-content: center;
        }
        .sfx-header-person-thumb img {
            width: 32px;
            height: 32px;
            object-fit: cover;
            display: block;
            border-radius: 50%;
        }

        /* Actor & Media View Sticky Header Transitions */
        #sfx-tmdb-modal-backdrop.sfx-actor-mode .sfx-header-search-capsule,
        #sfx-tmdb-modal-backdrop.sfx-actor-mode .sfx-tmdb-search-icons {
            display: none !important;
        }
        /* Hide search icons while loading details */
        #sfx-tmdb-modal-backdrop.sfx-loading .sfx-header-search-capsule,
        #sfx-tmdb-modal-backdrop.sfx-loading .sfx-tmdb-search-icons {
            display: none !important;
        }
        #sfx-tmdb-modal-backdrop.sfx-actor-mode .sfx-header-media-thumb {
            display: none !important;
        }
        #sfx-tmdb-modal-backdrop:not(.sfx-actor-mode) .sfx-header-person-thumb {
            display: none !important;
        }

        /* Title in header initially hidden in both actor and media views */
        #sfx-tmdb-modal-backdrop .sfx-tmdb-title {
            opacity: 0;
            transform: translateY(6px);
            transition: opacity 0.25s ease, transform 0.25s cubic-bezier(0.16, 1, 0.3, 1);
            pointer-events: none;
        }

        /* Scrolled state: Actor mode */
        #sfx-tmdb-modal-backdrop.sfx-actor-mode.sfx-header-scrolled .sfx-header-person-thumb {
            opacity: 1;
            max-width: 32px;
            margin-right: 6px;
            transform: scale(1);
            pointer-events: auto;
        }
        #sfx-tmdb-modal-backdrop.sfx-actor-mode.sfx-header-scrolled .sfx-tmdb-title {
            opacity: 1;
            transform: translateY(0);
            pointer-events: auto;
        }

        /* Scrolled state: Media mode */
        #sfx-tmdb-modal-backdrop:not(.sfx-actor-mode).sfx-header-scrolled .sfx-header-media-thumb {
            opacity: 1;
            max-width: 28px;
            margin-right: 8px;
            transform: scale(1);
            pointer-events: auto;
        }
        #sfx-tmdb-modal-backdrop:not(.sfx-actor-mode).sfx-header-scrolled .sfx-tmdb-title {
            opacity: 1;
            transform: translateY(0);
            pointer-events: auto;
        }

        .sfx-header-media-thumb {
            width: 28px;
            height: 40px;
            border-radius: 4px;
            overflow: hidden;
            border: 1px solid rgba(255, 255, 255, 0.25);
            flex-shrink: 0;
            opacity: 0;
            max-width: 0;
            margin-right: 0;
            transform: scale(0.75);
            transition: opacity 0.25s ease, transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), max-width 0.25s ease, margin-right 0.25s ease;
            background: rgba(255, 255, 255, 0.08);
            pointer-events: none;
            display: inline-flex;
            align-items: center;
            justify-content: center;
        }
        .sfx-header-media-thumb img {
            width: 28px;
            height: 40px;
            object-fit: cover;
            display: block;
            border-radius: 4px;
        }

        #sfx-tmdb-search-capsule {
            display: none !important;
        }
        .sfx-header-search-capsule {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            background: rgba(255, 255, 255, 0.08);
            border: 1px solid rgba(255, 255, 255, 0.16);
            border-radius: 20px;
            padding: 3px 8px;
            box-sizing: border-box;
            backdrop-filter: blur(12px);
            -webkit-backdrop-filter: blur(12px);
        }
        .sfx-header-search-capsule .sfx-popover-icon-btn {
            width: 24px !important;
            height: 24px !important;
            border-radius: 50% !important;
            border: none !important;
            background: transparent !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            cursor: pointer;
            transition: transform 0.18s ease, background 0.18s ease;
            padding: 0 !important;
        }
        .sfx-header-search-capsule .sfx-popover-icon-btn:hover {
            transform: scale(1.1);
            background: rgba(255, 255, 255, 0.16) !important;
        }

        .sfx-tmdb-header-actions {
            display: flex;
            align-items: center;
            gap: 10px;
            flex-shrink: 0;
        }
        .sfx-tmdb-search-icons {
            display: flex;
            align-items: center;
            gap: 6px;
        }
        .sfx-tmdb-search-icons .sfx-popover-icon-btn {
            width: 26px !important;
            height: 26px !important;
        }
        .sfx-tmdb-close-btn {
            background: rgba(255, 255, 255, 0.08);
            border: 1px solid rgba(255, 255, 255, 0.12);
            cursor: pointer;
            width: 32px;
            height: 32px;
            border-radius: 50%;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            color: rgba(255, 255, 255, 0.8);
            padding: 0;
            transition: all 0.18s ease;
        }
        .sfx-tmdb-close-btn:hover {
            background: rgba(255, 255, 255, 0.22);
            color: #ffffff;
            transform: scale(1.08);
        }
        .sfx-tmdb-close-btn:active {
            transform: scale(0.92);
        }
        .sfx-tmdb-close-btn svg {
            width: 16px;
            height: 16px;
            fill: currentColor;
        }

        .sfx-tmdb-divider {
            height: 1px;
            background: rgba(255, 255, 255, 0.08);
            width: 100%;
            flex-shrink: 0;
        }

        .sfx-tmdb-scroll-body {
            overflow: visible;
            width: 100%;
            max-width: 1160px;
            margin: 0 auto;
            padding: 30px 40px 140px 40px;
            display: flex;
            flex-direction: column;
            gap: 24px;
            box-sizing: border-box;
        }


        /* Loading follows the same unboxed poster, actions, overview, and cast layout with Apple-style shimmer & 12-blade spinner. */
        .sfx-apple-spinner {
            position: relative;
            display: inline-block;
            width: var(--sfx-spin-size, 20px);
            height: var(--sfx-spin-size, 20px);
            color: currentColor;
            flex-shrink: 0;
        }
        .sfx-apple-spinner span {
            position: absolute;
            left: 50%;
            top: 0;
            width: 9%;
            height: 28%;
            margin-left: -4.5%;
            border-radius: 999px;
            background: currentColor;
            transform-origin: center 178%;
            animation: sfxAppleSpinFade 1s linear infinite;
            opacity: 0.22;
        }
        .sfx-apple-spinner span:nth-child(1)  { transform: rotate(0deg);   animation-delay: -0.9167s; }
        .sfx-apple-spinner span:nth-child(2)  { transform: rotate(30deg);  animation-delay: -0.8333s; }
        .sfx-apple-spinner span:nth-child(3)  { transform: rotate(60deg);  animation-delay: -0.75s; }
        .sfx-apple-spinner span:nth-child(4)  { transform: rotate(90deg);  animation-delay: -0.6667s; }
        .sfx-apple-spinner span:nth-child(5)  { transform: rotate(120deg); animation-delay: -0.5833s; }
        .sfx-apple-spinner span:nth-child(6)  { transform: rotate(150deg); animation-delay: -0.5s; }
        .sfx-apple-spinner span:nth-child(7)  { transform: rotate(180deg); animation-delay: -0.4167s; }
        .sfx-apple-spinner span:nth-child(8)  { transform: rotate(210deg); animation-delay: -0.3333s; }
        .sfx-apple-spinner span:nth-child(9)  { transform: rotate(240deg); animation-delay: -0.25s; }
        .sfx-apple-spinner span:nth-child(10) { transform: rotate(270deg); animation-delay: -0.1667s; }
        .sfx-apple-spinner span:nth-child(11) { transform: rotate(300deg); animation-delay: -0.0833s; }
        .sfx-apple-spinner span:nth-child(12) { transform: rotate(330deg); animation-delay: 0s; }
        @keyframes sfxAppleSpinFade {
            0%   { opacity: 1; }
            100% { opacity: 0.16; }
        }
        @keyframes sfxSkeletonShimmer {
            0%   { background-position: 200% 0; }
            100% { background-position: -200% 0; }
        }
        @keyframes sfxViewReveal {
            from { opacity: 0; transform: translateY(10px); }
            to   { opacity: 1; transform: translateY(0); }
        }
        .sfx-img-skeleton {
            background: linear-gradient(
                100deg,
                rgba(255, 255, 255, 0.05) 22%,
                rgba(255, 255, 255, 0.14) 50%,
                rgba(255, 255, 255, 0.05) 78%
            ) !important;
            background-size: 220% 100% !important;
            animation: sfxSkeletonShimmer 1.45s cubic-bezier(0.4, 0, 0.2, 1) infinite !important;
        }
        .sfx-lazy-img {
            opacity: 0;
            transition: opacity 0.32s ease;
        }
        .sfx-lazy-img.sfx-img-loaded {
            opacity: 1;
        }
        .sfx-sr-only {
            position: absolute !important;
            width: 1px !important;
            height: 1px !important;
            padding: 0 !important;
            margin: -1px !important;
            overflow: hidden !important;
            clip: rect(0, 0, 0, 0) !important;
            white-space: nowrap !important;
            border: 0 !important;
        }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-loading {
            position: absolute;
            inset: 0;
            z-index: 35;
            display: flex;
            align-items: center;
            justify-content: center;
            width: 100%;
            height: 100%;
            min-height: 100%;
            padding: 0;
            box-sizing: border-box;
            background: var(--sfx-view-surface, #141417);
            color: rgba(255, 255, 255, 0.72);
        }

        /* Content Area & Sections (Vertical Stack) */
        .sfx-tmdb-content {
            display: flex;
            flex-direction: column;
            gap: 18px;
            width: 100%;
            min-width: 0;
            box-sizing: border-box;
        }
        .sfx-tmdb-section {
            width: 100%;
            min-width: 0;
            box-sizing: border-box;
        }

        /* Media Hero Backdrop Card */
        .sfx-media-hero-card {
            position: relative;
            width: 100%;
            border-radius: 18px;
            overflow: hidden;
            background-color: #0e0f14;
            background-clip: padding-box;
            border: 1px solid rgba(255, 255, 255, 0.12);
            box-shadow: 0 16px 48px rgba(0, 0, 0, 0.65);
            display: flex;
            box-sizing: border-box;
            transition: opacity 0.28s ease, transform 0.28s ease;
        }
        .sfx-media-hero-bg {
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            bottom: 4px;
            background-size: cover;
            background-position: center top;
            background-repeat: no-repeat;
            pointer-events: none;
            z-index: 0;
        }
        .sfx-media-hero-overlay {
            position: absolute;
            inset: 0;
            background: linear-gradient(90deg, rgba(14, 15, 20, 0.98) 0%, rgba(14, 15, 20, 0.88) 42%, rgba(14, 15, 20, 0.62) 100%),
                        linear-gradient(0deg, #0e0f14 0%, rgba(14, 15, 20, 0.98) 28px, transparent 65%);
            pointer-events: none;
            z-index: 1;
        }
        .sfx-media-hero-body {
            position: relative;
            z-index: 2;
            display: flex;
            gap: 32px;
            padding: 32px;
            width: 100%;
            box-sizing: border-box;
        }
        .sfx-media-poster-wrap {
            flex-shrink: 0;
            width: 220px;
            height: 330px;
            border-radius: 14px;
            overflow: hidden;
            border: 1px solid rgba(255, 255, 255, 0.2);
            box-shadow: 0 12px 36px rgba(0, 0, 0, 0.75);
            background: rgba(255, 255, 255, 0.04);
        }
        .sfx-media-poster-img {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
        }
        .sfx-media-details {
            display: flex;
            flex-direction: column;
            gap: 12px;
            min-width: 0;
            flex: 1;
            color: #ffffff;
        }
        .sfx-media-title-row {
            display: flex;
            align-items: baseline;
            gap: 8px;
            flex-wrap: wrap;
        }
        .sfx-media-main-title {
            font-size: 32px;
            font-weight: 700;
            color: #ffffff;
            line-height: 1.15;
            margin: 0;
            letter-spacing: -0.4px;
        }
        .sfx-media-release-year {
            font-size: 26px;
            font-weight: 400;
            color: rgba(255, 255, 255, 0.6);
            letter-spacing: -0.2px;
        }
        .sfx-media-meta-line {
            font-size: 13.5px;
            font-weight: 500;
            color: rgba(255, 255, 255, 0.72);
            line-height: 1.4;
        }
        .sfx-meta-bullet {
            margin: 0 7px;
            opacity: 0.55;
            user-select: none;
        }
        .sfx-media-scores-actions-row {
            display: flex;
            align-items: center;
            gap: 22px;
            flex-wrap: wrap;
            padding: 4px 0;
        }

        /* User Score Circular Progress */
        .sfx-user-score-wrap {
            display: flex;
            align-items: center;
            gap: 10px;
            cursor: pointer;
            user-select: none;
            text-decoration: none !important;
            color: #ffffff !important;
            transition: transform 0.18s ease;
        }
        .sfx-user-score-wrap:hover {
            transform: scale(1.05);
        }
        .sfx-user-score-circle {
            position: relative;
            width: 48px;
            height: 48px;
            background: #081c22;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.5);
            flex-shrink: 0;
        }
        .sfx-user-score-svg {
            width: 44px;
            height: 44px;
            transform: rotate(-90deg);
        }
        .sfx-circle-bg {
            fill: none;
            stroke: #204529;
            stroke-width: 3.2;
        }
        .sfx-circle-bar {
            fill: none;
            stroke: #21d07a;
            stroke-width: 3.2;
            stroke-linecap: round;
            transition: stroke-dasharray 0.6s ease;
        }
        .sfx-user-score-val {
            position: absolute;
            font-size: 13px;
            font-weight: 700;
            color: #ffffff;
            display: flex;
            align-items: baseline;
        }
        .sfx-user-score-val .sfx-score-pct {
            font-size: 8px;
            font-weight: 600;
            margin-left: 1px;
            opacity: 0.8;
        }
        .sfx-user-score-lbl {
            font-size: 12px;
            font-weight: 700;
            line-height: 1.15;
            color: #ffffff;
            letter-spacing: 0.2px;
        }

        /* Borderless Rotten Tomatoes & IMDb Badges */
        .sfx-hero-score-badge {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            text-decoration: none !important;
            color: #ffffff !important;
            background: transparent !important;
            border: none !important;
            padding: 4px 6px;
            border-radius: 8px;
            transition: transform 0.18s ease, opacity 0.18s ease;
            cursor: pointer;
        }
        .sfx-hero-score-badge:hover {
            transform: translateY(-2px);
            opacity: 0.9;
        }
        .sfx-hero-score-icon {
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
        }
        .sfx-hero-score-icon svg {
            width: 28px;
            height: 28px;
            display: block;
        }
        .sfx-hero-score-details {
            display: flex;
            flex-direction: column;
            line-height: 1.15;
        }
        .sfx-hero-score-val {
            font-size: 15.5px;
            font-weight: 700;
            color: #ffffff;
        }
        .sfx-hero-score-subval {
            font-size: 11px;
            font-weight: 500;
            color: rgba(255, 255, 255, 0.65);
            margin-top: 2px;
        }

        /* Search Action Badges (Google & MDL in Rating Section) */
        .sfx-hero-search-actions {
            display: inline-flex;
            align-items: center;
            gap: 10px;
        }
        .sfx-hero-action-badge {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 36px;
            height: 36px;
            border-radius: 50%;
            background: rgba(255, 255, 255, 0.08);
            border: 1px solid rgba(255, 255, 255, 0.18);
            backdrop-filter: blur(12px);
            -webkit-backdrop-filter: blur(12px);
            color: #ffffff;
            cursor: pointer;
            transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
            outline: none;
            padding: 0;
            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
            flex-shrink: 0;
        }
        .sfx-hero-action-badge:hover {
            background: rgba(255, 255, 255, 0.16);
            border-color: rgba(255, 255, 255, 0.35);
            transform: translateY(-2px) scale(1.06);
            box-shadow: 0 6px 20px rgba(0, 0, 0, 0.4);
        }
        .sfx-hero-action-badge:active {
            transform: scale(0.95);
        }
        .sfx-hero-action-badge svg {
            width: 19px;
            height: 19px;
            display: block;
        }
        .sfx-hero-mdl-wrap {
            position: relative;
            display: inline-flex;
        }
        .sfx-hero-mdl-menu {
            position: absolute;
            top: calc(100% + 8px);
            left: 50%;
            transform: translateX(-50%);
            background: rgba(20, 22, 30, 0.96);
            border: 1px solid rgba(255, 255, 255, 0.16);
            border-radius: 14px;
            padding: 6px;
            box-shadow: 0 16px 40px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(255, 255, 255, 0.05);
            backdrop-filter: blur(24px) saturate(180%);
            -webkit-backdrop-filter: blur(24px) saturate(180%);
            z-index: 1000;
            min-width: 175px;
            display: flex;
            flex-direction: column;
            gap: 3px;
            animation: sfxFadeInMenu 0.18s cubic-bezier(0.16, 1, 0.3, 1);
        }
        @keyframes sfxFadeInMenu {
            from { opacity: 0; transform: translateX(-50%) translateY(-6px); }
            to { opacity: 1; transform: translateX(-50%) translateY(0); }
        }
        .sfx-hero-mdl-item {
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 9px 12px;
            background: transparent;
            border: none;
            border-radius: 10px;
            color: #ffffff;
            font-size: 13px;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.15s ease;
            text-align: left;
            white-space: nowrap;
            width: 100%;
            outline: none;
            box-sizing: border-box;
        }
        .sfx-hero-mdl-item:hover {
            background: rgba(255, 255, 255, 0.12);
            color: #ffffff;
        }
        .sfx-hero-mdl-item:active {
            background: rgba(255, 255, 255, 0.18);
        }
        .sfx-hero-mdl-item svg {
            width: 16px;
            height: 16px;
            fill: currentColor;
            opacity: 0.85;
            flex-shrink: 0;
        }

        /* Play Trailer Action Button */
        .sfx-play-trailer-action-btn {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            background: rgba(255, 255, 255, 0.12);
            border: 1px solid rgba(255, 255, 255, 0.22);
            backdrop-filter: blur(12px);
            -webkit-backdrop-filter: blur(12px);
            color: #ffffff;
            font-size: 13.5px;
            font-weight: 700;
            padding: 9px 18px;
            border-radius: 24px;
            cursor: pointer;
            transition: all 0.2s ease;
            outline: none;
            box-shadow: 0 4px 16px rgba(0, 0, 0, 0.35);
        }
        .sfx-play-trailer-action-btn:hover {
            background: #e50914;
            border-color: #e50914;
            transform: scale(1.05);
            box-shadow: 0 6px 20px rgba(229, 9, 20, 0.45);
        }
        .sfx-play-trailer-action-btn:active {
            transform: scale(0.96);
        }
        .sfx-play-trailer-action-btn svg {
            width: 16px;
            height: 16px;
            fill: currentColor;
        }

        /* Tagline */
        .sfx-media-tagline {
            font-size: 14px;
            font-style: italic;
            color: rgba(255, 255, 255, 0.65);
            line-height: 1.35;
        }

        /* Overview */
        .sfx-media-overview-wrap {
            display: flex;
            flex-direction: column;
            gap: 4px;
        }
        .sfx-media-overview-heading {
            font-size: 15px;
            font-weight: 700;
            color: #ffffff;
            margin: 0;
        }
        .sfx-media-overview-text {
            font-size: 13.5px;
            line-height: 1.6;
            color: rgba(255, 255, 255, 0.82);
            margin: 0;
            max-width: 820px;
        }
        .sfx-media-more-btn {
            background: none;
            border: none;
            color: #388bfd;
            font-size: 12px;
            font-weight: 700;
            letter-spacing: 0.5px;
            cursor: pointer;
            padding: 0 0 0 5px;
            text-transform: uppercase;
            outline: none;
            display: inline;
            vertical-align: baseline;
            transition: color 0.18s;
        }
        .sfx-media-more-btn:hover {
            color: #58a6ff;
            text-decoration: underline;
        }

        /* Crew / Creator line */
        .sfx-media-crew {
            display: flex;
            align-items: center;
            gap: 28px;
            flex-wrap: wrap;
            margin-top: 4px;
        }
        .sfx-crew-member {
            display: flex;
            flex-direction: column;
            gap: 2px;
        }
        .sfx-crew-name {
            font-size: 13.5px;
            font-weight: 700;
            color: #ffffff;
        }
        .sfx-crew-job {
            font-size: 11.5px;
            color: rgba(255, 255, 255, 0.55);
        }

        /* Section Title & Headers */
        .sfx-tmdb-section-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 8px;
            flex-wrap: wrap;
            gap: 8px;
        }
        .sfx-tmdb-section-title {
            font-size: 12px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.8px;
            color: rgba(255, 255, 255, 0.45);
        }

        /* Cast Section - Circular Avatars */
        .sfx-tmdb-cast-scroll-container {
            width: 100%;
            overflow-x: auto;
            overflow-y: hidden;
            padding: 8px 2px 10px 2px;
            box-sizing: border-box;
            scroll-snap-type: x proximity;
            -webkit-overflow-scrolling: touch;
        }
        .sfx-tmdb-cast-scroll-container::-webkit-scrollbar {
            height: 5px;
        }
        .sfx-tmdb-cast-scroll-container::-webkit-scrollbar-track {
            background: transparent;
        }
        .sfx-tmdb-cast-scroll-container::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.12);
            border-radius: 3px;
        }
        .sfx-tmdb-cast-list {
            display: flex;
            gap: 16px;
        }
        .sfx-tmdb-cast-item {
            min-width: 90px;
            max-width: 90px;
            display: flex;
            flex-direction: column;
            align-items: center;
            text-align: center;
            gap: 8px;
            flex-shrink: 0;
            scroll-snap-align: start;
            cursor: pointer;
            transition: transform 0.2s ease;
            user-select: none;
        }
        .sfx-tmdb-cast-item:hover {
            transform: translateY(-3px);
        }
        .sfx-tmdb-cast-photo {
            width: 80px;
            height: 80px;
            border-radius: 50%;
            object-fit: cover;
            border: 2px solid rgba(255, 255, 255, 0.15);
            background: rgba(255, 255, 255, 0.05);
            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.4);
            transition: transform 0.2s, border-color 0.2s, box-shadow 0.2s;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            font-size: 20px;
            font-weight: 700;
            color: #ffffff;
            letter-spacing: 0.5px;
        }
        .sfx-tmdb-cast-item:hover .sfx-tmdb-cast-photo {
            transform: scale(1.06);
            border-color: rgba(255, 255, 255, 0.45);
            box-shadow: 0 6px 20px rgba(0, 0, 0, 0.55);
        }
        .sfx-tmdb-cast-name {
            font-size: 12px;
            font-weight: 700;
            color: #ffffff;
            line-height: 1.25;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
            word-break: break-word;
            transition: color 0.18s ease;
        }
        .sfx-tmdb-cast-item:hover .sfx-tmdb-cast-name {
            color: #30d158;
        }
        .sfx-tmdb-cast-char {
            font-size: 11px;
            color: rgba(255, 255, 255, 0.5);
            line-height: 1.2;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
            word-break: break-word;
        }

        /* Images Gallery (Moved under Cast) */
        .sfx-tmdb-gallery-container {
            width: 100%;
            border-radius: 18px;
            overflow: hidden;
            background: rgba(0, 0, 0, 0.35);
            border: 1px solid rgba(255, 255, 255, 0.1);
            box-sizing: border-box;
        }
        .sfx-tmdb-gallery {
            display: flex;
            gap: 14px;
            overflow-x: auto;
            scroll-snap-type: x mandatory;
            padding: 12px;
            box-sizing: border-box;
            width: 100%;
        }
        .sfx-tmdb-gallery::-webkit-scrollbar {
            height: 6px;
        }
        .sfx-tmdb-gallery::-webkit-scrollbar-track {
            background: transparent;
        }
        .sfx-tmdb-gallery::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.15);
            border-radius: 3px;
        }
        .sfx-tmdb-gallery-item {
            height: 180px;
            min-width: 320px;
            max-width: 320px;
            border-radius: 14px;
            object-fit: cover;
            scroll-snap-align: start;
            border: 1px solid rgba(255, 255, 255, 0.12);
            background: rgba(255, 255, 255, 0.03);
            transition: transform 0.22s ease, box-shadow 0.22s ease;
            flex-shrink: 0;
            cursor: pointer;
        }
        .sfx-tmdb-gallery-item:hover {
            transform: scale(1.02);
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
        }

        /* Play Trailer Popup Modal (Borderless, Video Only) */
        .sfx-tmdb-trailer-modal-backdrop {
            position: fixed;
            top: 0;
            left: 0;
            width: 100vw;
            height: 100vh;
            background: rgba(4, 4, 8, 0.88);
            backdrop-filter: blur(24px);
            -webkit-backdrop-filter: blur(24px);
            z-index: 26000;
            display: flex;
            align-items: center;
            justify-content: center;
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.24s ease;
            box-sizing: border-box;
            padding: 24px;
        }
        .sfx-tmdb-trailer-modal-backdrop.sfx-open {
            opacity: 1;
            pointer-events: auto;
        }
        .sfx-tmdb-trailer-modal-card {
            background: #000000;
            border: none !important;
            border-radius: 16px;
            max-width: 960px;
            width: 100%;
            box-shadow: 0 32px 80px rgba(0, 0, 0, 0.95);
            display: flex;
            flex-direction: column;
            box-sizing: border-box;
            position: relative;
            transform: scale(0.96);
            transition: transform 0.24s cubic-bezier(0.16, 1, 0.3, 1);
            overflow: hidden;
        }
        .sfx-tmdb-trailer-modal-backdrop.sfx-open .sfx-tmdb-trailer-modal-card {
            transform: scale(1);
        }
        .sfx-tmdb-trailer-player-box {
            width: 100%;
            aspect-ratio: 16 / 9;
            background: #000000;
            border: none !important;
            border-radius: 16px;
            overflow: hidden;
            position: relative;
        }
        .sfx-tmdb-trailer-player-box iframe {
            width: 100%;
            height: 100%;
            border: none !important;
            display: block;
        }
        .sfx-tmdb-trailer-modal-close {
            position: absolute;
            top: 12px;
            right: 12px;
            z-index: 25;
            background: rgba(0, 0, 0, 0.65);
            border: 1px solid rgba(255, 255, 255, 0.22);
            color: #ffffff;
            border-radius: 50%;
            width: 36px;
            height: 36px;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            transition: all 0.2s ease;
            padding: 0;
            outline: none;
            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.6);
        }
        .sfx-tmdb-trailer-modal-close:hover {
            background: rgba(255, 255, 255, 0.25);
            transform: scale(1.08);
            border-color: rgba(255, 255, 255, 0.5);
        }
        .sfx-tmdb-trailer-modal-close svg {
            width: 18px;
            height: 18px;
            fill: currentColor;
        }

        /* Seasons Section (Under Cast & Crew) */
        .sfx-season-section-count, .sfx-rec-section-count {
            font-size: 11.5px;
            font-weight: 600;
            color: rgba(255, 255, 255, 0.35);
            margin-left: 6px;
        }
        .sfx-tmdb-seasons-scroll-container, .sfx-tmdb-recs-scroll-container {
            width: 100%;
            overflow-x: auto;
            overflow-y: hidden;
            padding: 6px 2px 12px 2px;
            box-sizing: border-box;
            scroll-snap-type: x proximity;
            -webkit-overflow-scrolling: touch;
        }
        .sfx-tmdb-seasons-scroll-container::-webkit-scrollbar, .sfx-tmdb-recs-scroll-container::-webkit-scrollbar {
            height: 5px;
        }
        .sfx-tmdb-seasons-scroll-container::-webkit-scrollbar-track, .sfx-tmdb-recs-scroll-container::-webkit-scrollbar-track {
            background: transparent;
        }
        .sfx-tmdb-seasons-scroll-container::-webkit-scrollbar-thumb, .sfx-tmdb-recs-scroll-container::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.12);
            border-radius: 3px;
        }
        .sfx-tmdb-seasons-list, .sfx-tmdb-recs-list {
            display: flex;
            gap: 14px;
        }
        .sfx-season-card {
            min-width: 130px;
            max-width: 130px;
            display: flex;
            flex-direction: column;
            gap: 8px;
            flex-shrink: 0;
            scroll-snap-align: start;
            user-select: none;
            transition: transform 0.22s ease;
        }
        .sfx-season-card:hover {
            transform: translateY(-3px);
        }
        .sfx-season-poster-wrap {
            position: relative;
            width: 100%;
            aspect-ratio: 2 / 3;
            border-radius: 12px;
            overflow: hidden;
            background: rgba(255, 255, 255, 0.05);
            border: 1px solid rgba(255, 255, 255, 0.12);
            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.4);
            display: flex;
            align-items: center;
            justify-content: center;
            transition: border-color 0.2s, box-shadow 0.2s;
        }
        .sfx-season-card:hover .sfx-season-poster-wrap {
            border-color: rgba(255, 255, 255, 0.35);
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.6);
        }
        .sfx-season-card.sfx-season-current .sfx-season-poster-wrap {
            border-color: rgba(var(--sfx-accent-rgb, 255, 255, 255), 0.72);
            box-shadow: 0 0 0 2px rgba(var(--sfx-accent-rgb, 255, 255, 255), 0.25), 0 8px 24px rgba(0, 0, 0, 0.55);
        }
        .sfx-season-current-badge {
            position: absolute;
            bottom: 7px;
            left: 50%;
            transform: translateX(-50%);
            padding: 2px 8px;
            border-radius: 999px;
            font-size: 10px;
            font-weight: 650;
            letter-spacing: 0.01em;
            color: #111114;
            background: rgba(255, 255, 255, 0.92);
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
            white-space: nowrap;
        }
        .sfx-season-poster {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
        }
        .sfx-season-poster-fallback {
            color: rgba(255, 255, 255, 0.25);
            font-size: 32px;
        }
        .sfx-season-badge {
            position: absolute;
            top: 7px;
            left: 7px;
            padding: 2px 6px;
            border-radius: 6px;
            font-size: 10px;
            font-weight: 700;
            background: rgba(0, 0, 0, 0.72);
            backdrop-filter: blur(8px);
            border: 1px solid rgba(255, 255, 255, 0.15);
            color: #30d158;
            letter-spacing: 0.3px;
        }
        .sfx-season-title {
            font-size: 13px;
            font-weight: 700;
            color: #ffffff;
            line-height: 1.25;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .sfx-season-meta {
            font-size: 11px;
            color: rgba(255, 255, 255, 0.5);
            line-height: 1.2;
            display: flex;
            align-items: center;
            gap: 4px;
        }

        /* Episode Guide Section (After Images) */
        .sfx-episodes-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 12px;
        }
        .sfx-episodes-title-wrap {
            display: flex;
            align-items: baseline;
            gap: 8px;
        }
        .sfx-episodes-section-count {
            font-size: 12.5px;
            font-weight: 600;
            color: rgba(255, 255, 255, 0.45);
        }
        .sfx-episodes-season-selector {
            display: flex;
            align-items: center;
            gap: 8px;
            overflow-x: auto;
            max-width: 100%;
            padding: 2px 0;
            box-sizing: border-box;
        }
        .sfx-episodes-season-selector::-webkit-scrollbar {
            height: 4px;
        }
        .sfx-episodes-season-selector::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.16);
            border-radius: 2px;
        }
        .sfx-season-pill {
            background: rgba(255, 255, 255, 0.08) !important;
            border: 1px solid rgba(255, 255, 255, 0.14) !important;
            color: rgba(255, 255, 255, 0.72) !important;
            font-family: inherit;
            font-size: 11.5px;
            font-weight: 600;
            padding: 4px 12px;
            border-radius: 14px;
            cursor: pointer;
            outline: none !important;
            box-shadow: none !important;
            white-space: nowrap;
            transition: all 0.2s ease;
        }
        .sfx-season-pill:hover {
            background: rgba(255, 255, 255, 0.16) !important;
            color: #ffffff !important;
            border-color: rgba(255, 255, 255, 0.28) !important;
        }
        .sfx-season-pill.sfx-active {
            background: #ffffff !important;
            color: #000000 !important;
            border-color: #ffffff !important;
            box-shadow: 0 2px 10px rgba(255, 255, 255, 0.25) !important;
        }
        .sfx-tmdb-episodes-scroll-container {
            width: 100%;
            overflow-x: auto;
            scroll-snap-type: x mandatory;
            padding: 4px 2px 14px 2px;
            box-sizing: border-box;
        }
        .sfx-tmdb-episodes-scroll-container::-webkit-scrollbar {
            height: 6px;
        }
        .sfx-tmdb-episodes-scroll-container::-webkit-scrollbar-track {
            background: transparent;
        }
        .sfx-tmdb-episodes-scroll-container::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.14);
            border-radius: 3px;
        }
        .sfx-tmdb-episodes-list {
            display: flex;
            gap: 16px;
        }
        .sfx-episode-card {
            min-width: 270px;
            max-width: 270px;
            display: flex;
            flex-direction: column;
            gap: 10px;
            flex-shrink: 0;
            scroll-snap-align: start;
            cursor: pointer;
            user-select: none;
            border-radius: 14px;
            background: rgba(255, 255, 255, 0.035);
            border: 1px solid rgba(255, 255, 255, 0.09);
            padding: 10px;
            box-sizing: border-box;
            transition: transform 0.22s cubic-bezier(0.2, 0, 0.2, 1), box-shadow 0.22s ease, border-color 0.22s ease, background 0.22s ease;
        }
        .sfx-episode-card:hover {
            transform: translateY(-4px);
            border-color: rgba(255, 255, 255, 0.3);
            background: rgba(255, 255, 255, 0.07);
            box-shadow: 0 10px 28px rgba(0, 0, 0, 0.6);
        }
        .sfx-ep-still-wrap {
            position: relative;
            width: 100%;
            aspect-ratio: 16 / 9;
            border-radius: 10px;
            overflow: hidden;
            background: rgba(0, 0, 0, 0.5);
            border: 1px solid rgba(255, 255, 255, 0.08);
            display: flex;
            align-items: center;
            justify-content: center;
        }
        .sfx-ep-still {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
        }
        .sfx-ep-still-fallback {
            width: 100%;
            height: 100%;
            display: flex;
            align-items: center;
            justify-content: center;
            background: linear-gradient(135deg, rgba(255, 255, 255, 0.07), rgba(255, 255, 255, 0.02));
            color: rgba(255, 255, 255, 0.4);
            font-size: 13px;
            font-weight: 700;
            letter-spacing: 0.5px;
        }
        .sfx-ep-badge-num {
            position: absolute;
            bottom: 7px;
            left: 7px;
            padding: 2px 7px;
            border-radius: 6px;
            font-size: 10px;
            font-weight: 700;
            background: rgba(0, 0, 0, 0.75);
            backdrop-filter: blur(8px);
            border: 1px solid rgba(255, 255, 255, 0.2);
            color: #ffffff;
            letter-spacing: 0.3px;
        }
        .sfx-ep-badge-runtime {
            position: absolute;
            bottom: 7px;
            right: 7px;
            padding: 2px 6px;
            border-radius: 6px;
            font-size: 10px;
            font-weight: 600;
            background: rgba(0, 0, 0, 0.75);
            backdrop-filter: blur(8px);
            border: 1px solid rgba(255, 255, 255, 0.15);
            color: rgba(255, 255, 255, 0.85);
        }
        .sfx-ep-badge-rating {
            position: absolute;
            top: 7px;
            right: 7px;
            padding: 2px 6px;
            border-radius: 6px;
            font-size: 10px;
            font-weight: 700;
            background: rgba(0, 0, 0, 0.75);
            backdrop-filter: blur(8px);
            border: 1px solid rgba(255, 255, 255, 0.15);
            color: #30d158;
        }
        .sfx-ep-info {
            display: flex;
            flex-direction: column;
            gap: 4px;
        }
        .sfx-ep-title {
            font-size: 13.5px;
            font-weight: 700;
            color: #ffffff;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            line-height: 1.3;
        }
        .sfx-ep-meta {
            font-size: 11.5px;
            color: rgba(255, 255, 255, 0.48);
            line-height: 1.2;
        }
        .sfx-ep-desc {
            font-size: 12px;
            line-height: 1.45;
            color: rgba(255, 255, 255, 0.65);
            margin: 2px 0 0 0;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
        }
        .sfx-episodes-loading, .sfx-episodes-empty {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 10px;
            color: rgba(255, 255, 255, 0.65);
            font-size: 13px;
            padding: 28px 24px;
            text-align: center;
            width: 100%;
            box-sizing: border-box;
        }

        /* Episode Detail Pop-up Modal */
        .sfx-tmdb-episode-modal-backdrop {
            position: fixed;
            top: 0;
            left: 0;
            width: 100vw;
            height: 100vh;
            background: rgba(4, 4, 8, 0.85);
            backdrop-filter: blur(24px);
            -webkit-backdrop-filter: blur(24px);
            z-index: 26500;
            display: flex;
            align-items: center;
            justify-content: center;
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.24s ease;
            box-sizing: border-box;
            padding: 20px;
        }
        .sfx-tmdb-episode-modal-backdrop.sfx-open {
            opacity: 1;
            pointer-events: auto;
        }
        .sfx-tmdb-episode-modal-card {
            background: #14141c;
            border: 1px solid rgba(255, 255, 255, 0.16);
            border-radius: 20px;
            max-width: 620px;
            width: 100%;
            max-height: 88vh;
            box-shadow: 0 32px 80px rgba(0, 0, 0, 0.95);
            display: flex;
            flex-direction: column;
            overflow: hidden;
            position: relative;
            transform: scale(0.96);
            transition: transform 0.24s cubic-bezier(0.16, 1, 0.3, 1);
            box-sizing: border-box;
        }
        .sfx-tmdb-episode-modal-backdrop.sfx-open .sfx-tmdb-episode-modal-card {
            transform: scale(1);
        }
        .sfx-ep-modal-banner {
            position: relative;
            width: 100%;
            aspect-ratio: 16 / 9;
            max-height: 280px;
            background: #000000;
            overflow: hidden;
            flex-shrink: 0;
        }
        .sfx-ep-modal-banner-img {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
        }
        .sfx-ep-modal-banner-gradient {
            position: absolute;
            bottom: 0;
            left: 0;
            right: 0;
            height: 70px;
            background: linear-gradient(to bottom, transparent, #14141c);
            pointer-events: none;
        }
        .sfx-ep-modal-close {
            position: absolute;
            top: 14px;
            right: 14px;
            z-index: 25;
            background: rgba(0, 0, 0, 0.65);
            border: 1px solid rgba(255, 255, 255, 0.25);
            color: #ffffff;
            border-radius: 50%;
            width: 34px;
            height: 34px;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            transition: all 0.2s ease;
            padding: 0;
            outline: none;
            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.6);
        }
        .sfx-ep-modal-close:hover {
            background: rgba(255, 255, 255, 0.25);
            transform: scale(1.08);
            border-color: rgba(255, 255, 255, 0.5);
        }
        .sfx-ep-modal-close svg {
            width: 17px;
            height: 17px;
            fill: currentColor;
        }
        .sfx-ep-modal-scroll {
            overflow-y: auto;
            padding: 14px 24px 20px 24px;
            display: flex;
            flex-direction: column;
            gap: 10px;
            flex: 1;
            box-sizing: border-box;
        }
        .sfx-ep-modal-scroll::-webkit-scrollbar {
            width: 6px;
        }
        .sfx-ep-modal-scroll::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.18);
            border-radius: 3px;
        }
        .sfx-ep-modal-pill {
            display: inline-block;
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.5px;
            text-transform: uppercase;
            color: #30d158;
            background: rgba(48, 209, 88, 0.12);
            border: 1px solid rgba(48, 209, 88, 0.32);
            padding: 3px 10px;
            border-radius: 12px;
            width: fit-content;
        }
        .sfx-ep-modal-title {
            font-size: 19px;
            font-weight: 700;
            color: #ffffff;
            margin: 0;
            line-height: 1.3;
        }
        .sfx-ep-modal-meta-row {
            display: flex;
            gap: 12px;
            align-items: center;
            font-size: 12.5px;
            color: rgba(255, 255, 255, 0.65);
            flex-wrap: wrap;
        }
        .sfx-ep-modal-desc-heading {
            font-size: 11px;
            font-weight: 700;
            color: rgba(255, 255, 255, 0.4);
            text-transform: uppercase;
            letter-spacing: 0.6px;
            margin-top: 4px;
        }
        .sfx-ep-modal-desc {
            font-size: 13.5px;
            line-height: 1.65;
            color: rgba(255, 255, 255, 0.85);
            margin: 0;
            word-break: break-word;
            white-space: pre-line;
        }
        .sfx-ep-modal-footer {
            border-top: 1px solid rgba(255, 255, 255, 0.08);
            padding: 12px 24px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            background: rgba(0, 0, 0, 0.3);
            box-sizing: border-box;
        }
        .sfx-ep-nav-btn {
            background: rgba(255, 255, 255, 0.08) !important;
            border: 1px solid rgba(255, 255, 255, 0.15) !important;
            color: #ffffff !important;
            font-family: inherit;
            font-size: 12.5px;
            font-weight: 600;
            padding: 7px 16px;
            border-radius: 16px;
            cursor: pointer;
            outline: none !important;
            box-shadow: none !important;
            transition: all 0.2s ease;
        }
        .sfx-ep-nav-btn:hover:not(:disabled) {
            background: rgba(255, 255, 255, 0.18) !important;
            border-color: rgba(255, 255, 255, 0.3) !important;
            transform: translateY(-1px);
        }
        .sfx-ep-nav-btn:disabled {
            opacity: 0.25 !important;
            cursor: not-allowed !important;
        }

        /* Image Lightbox Pop-Up Modal */
        .sfx-tmdb-image-modal-backdrop {
            position: fixed;
            top: 0;
            left: 0;
            width: 100vw;
            height: 100vh;
            background: rgba(4, 4, 8, 0.92);
            backdrop-filter: blur(24px);
            -webkit-backdrop-filter: blur(24px);
            z-index: 27000;
            display: flex;
            align-items: center;
            justify-content: center;
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.24s ease;
            box-sizing: border-box;
            padding: 24px;
        }
        .sfx-tmdb-image-modal-backdrop.sfx-open {
            opacity: 1;
            pointer-events: auto;
        }
        .sfx-tmdb-image-modal-card {
            position: relative;
            max-width: 90vw;
            max-height: 90vh;
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
        }
        .sfx-img-modal-view {
            max-width: 90vw;
            max-height: 82vh;
            object-fit: contain;
            border-radius: 14px;
            box-shadow: 0 32px 80px rgba(0, 0, 0, 0.95);
            border: 1px solid rgba(255, 255, 255, 0.14);
            display: block;
        }
        .sfx-img-modal-close {
            position: absolute;
            top: -46px;
            right: 0;
            width: 36px;
            height: 36px;
            border-radius: 50%;
            background: rgba(255, 255, 255, 0.12);
            border: 1px solid rgba(255, 255, 255, 0.22);
            color: #ffffff;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: all 0.2s ease;
            outline: none;
            padding: 0;
        }
        .sfx-img-modal-close:hover {
            background: rgba(255, 255, 255, 0.25);
            transform: scale(1.08);
        }
        .sfx-img-modal-close svg {
            width: 18px;
            height: 18px;
            fill: currentColor;
        }
        .sfx-img-nav-arrow {
            position: absolute;
            top: 50%;
            transform: translateY(-50%);
            width: 44px;
            height: 44px;
            border-radius: 50%;
            background: rgba(0, 0, 0, 0.72) !important;
            border: 1px solid rgba(255, 255, 255, 0.22) !important;
            color: #ffffff !important;
            font-size: 24px;
            font-weight: 300;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: all 0.2s ease;
            outline: none !important;
            box-shadow: 0 4px 16px rgba(0, 0, 0, 0.6) !important;
            z-index: 10;
            user-select: none;
            padding: 0 0 2px 0;
        }
        .sfx-img-nav-arrow:hover {
            background: rgba(255, 255, 255, 0.25) !important;
            transform: translateY(-50%) scale(1.1);
        }
        .sfx-img-prev {
            left: -60px;
        }
        .sfx-img-next {
            right: -60px;
        }
        @media (max-width: 768px) {
            .sfx-img-prev { left: 10px; }
            .sfx-img-next { right: 10px; }
            .sfx-img-modal-close { top: 10px; right: 10px; z-index: 20; }
        }
        .sfx-img-modal-counter {
            margin-top: 12px;
            font-size: 12px;
            font-weight: 600;
            color: rgba(255, 255, 255, 0.7);
            background: rgba(0, 0, 0, 0.6);
            border: 1px solid rgba(255, 255, 255, 0.12);
            padding: 3px 12px;
            border-radius: 12px;
            letter-spacing: 0.5px;
        }

        /* Recommendations / Suggestions Section (After Image Section) */
        .sfx-rec-card {
            min-width: 140px;
            max-width: 140px;
            display: flex;
            flex-direction: column;
            gap: 8px;
            flex-shrink: 0;
            scroll-snap-align: start;
            cursor: pointer;
            user-select: none;
            transition: transform 0.22s ease;
        }
        .sfx-rec-card:hover {
            transform: translateY(-4px);
        }
        .sfx-rec-poster-wrap {
            position: relative;
            width: 100%;
            aspect-ratio: 2 / 3;
            border-radius: 12px;
            overflow: hidden;
            background: rgba(255, 255, 255, 0.05);
            border: 1px solid rgba(255, 255, 255, 0.12);
            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.4);
            display: flex;
            align-items: center;
            justify-content: center;
            transition: border-color 0.2s, box-shadow 0.2s;
        }
        .sfx-rec-card:hover .sfx-rec-poster-wrap {
            border-color: rgba(255, 255, 255, 0.4);
            box-shadow: 0 8px 26px rgba(0, 0, 0, 0.65);
        }
        .sfx-rec-poster {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
        }
        .sfx-rec-poster-fallback {
            color: rgba(255, 255, 255, 0.25);
            font-size: 36px;
        }
        .sfx-rec-lang-badge {
            position: absolute;
            top: 7px;
            left: 7px;
            padding: 2px 6px;
            border-radius: 6px;
            font-size: 10px;
            font-weight: 800;
            background: rgba(0, 0, 0, 0.72);
            backdrop-filter: blur(8px);
            border: 1px solid rgba(255, 255, 255, 0.18);
            color: #58a6ff;
            text-transform: uppercase;
            letter-spacing: 0.5px;
        }
        .sfx-rec-score-badge {
            position: absolute;
            bottom: 7px;
            right: 7px;
            padding: 2px 6px;
            border-radius: 6px;
            font-size: 10px;
            font-weight: 700;
            background: rgba(0, 0, 0, 0.75);
            backdrop-filter: blur(8px);
            border: 1px solid rgba(255, 255, 255, 0.15);
            color: #21d07a;
            letter-spacing: 0.3px;
        }
        .sfx-rec-title {
            font-size: 12.5px;
            font-weight: 700;
            color: #ffffff;
            line-height: 1.25;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
            word-break: break-word;
            transition: color 0.18s ease;
        }
        .sfx-rec-card:hover .sfx-rec-title {
            color: #30d158;
        }
        .sfx-rec-meta {
            font-size: 11px;
            color: rgba(255, 255, 255, 0.5);
            line-height: 1.2;
        }

        @media (max-width: 768px) {
            .sfx-media-hero-body {
                flex-direction: column;
                align-items: center;
                text-align: center;
                padding: 20px;
                gap: 18px;
            }
            .sfx-media-poster-wrap {
                width: 160px;
                height: 240px;
            }
            .sfx-media-details {
                align-items: center;
            }
            .sfx-media-title-row {
                justify-content: center;
            }
            .sfx-media-scores-actions-row {
                justify-content: center;
            }
            .sfx-media-crew {
                justify-content: center;
            }
        }


        /* Mobile-first TMDB layout refinements */
        @media (max-width: 768px) {
            .sfx-tmdb-header {
                padding: max(10px, env(safe-area-inset-top)) 12px 10px 12px;
                gap: 8px;
                min-height: 56px;
            }
            .sfx-tmdb-title-group {
                gap: 7px;
                overflow: hidden;
            }
            .sfx-tmdb-title {
                font-size: 15px;
                gap: 5px;
                min-width: 0;
            }
            .sfx-tmdb-year {
                font-size: 12px;
            }
            .sfx-tmdb-header-actions {
                gap: 6px;
            }
            .sfx-tmdb-back-btn,
            .sfx-tmdb-close-btn {
                width: 38px;
                height: 38px;
            }
            .sfx-header-search-capsule {
                padding: 2px 4px;
                gap: 2px;
            }
            .sfx-header-search-capsule .sfx-popover-icon-btn {
                width: 34px !important;
                height: 34px !important;
            }
            .sfx-tmdb-scroll-body {
                padding: 16px 12px calc(88px + env(safe-area-inset-bottom)) 12px;
                gap: 16px;
            }
            .sfx-tmdb-content {
                gap: 14px;
            }
            .sfx-media-hero-card {
                border-radius: 14px;
            }
            .sfx-media-hero-overlay {
                background:
                    linear-gradient(180deg, rgba(14, 15, 20, 0.4) 0%, rgba(14, 15, 20, 0.9) 36%, rgba(14, 15, 20, 0.99) 72%, #0e0f14 100%);
            }
            .sfx-media-hero-body {
                padding: 16px;
                gap: 14px;
            }
            .sfx-media-poster-wrap {
                width: min(42vw, 150px);
                height: auto;
                aspect-ratio: 2 / 3;
                border-radius: 12px;
            }
            .sfx-media-details {
                gap: 10px;
                width: 100%;
            }
            .sfx-media-title-row {
                width: 100%;
                justify-content: center;
            }
            .sfx-media-main-title {
                font-size: clamp(22px, 6vw, 28px);
                line-height: 1.12;
            }
            .sfx-media-release-year {
                font-size: clamp(18px, 5vw, 22px);
            }
            .sfx-media-meta-line {
                font-size: 12px;
                line-height: 1.45;
            }
            .sfx-media-scores-actions-row {
                width: 100%;
                justify-content: flex-start;
                flex-wrap: nowrap;
                gap: 12px;
                overflow-x: auto;
                overflow-y: hidden;
                padding: 4px 2px 8px;
                scroll-snap-type: x proximity;
                -webkit-overflow-scrolling: touch;
                scrollbar-width: none;
            }
            .sfx-media-scores-actions-row::-webkit-scrollbar {
                display: none;
            }
            .sfx-media-scores-actions-row > * {
                flex: 0 0 auto;
                scroll-snap-align: start;
            }
            .sfx-media-overview-text {
                font-size: 13px;
                line-height: 1.55;
                text-align: left;
            }
            .sfx-media-overview-heading {
                text-align: left;
            }
            .sfx-media-crew {
                width: 100%;
                justify-content: flex-start;
                gap: 18px;
                text-align: left;
            }
            .sfx-tmdb-section-header {
                align-items: center;
                flex-wrap: nowrap;
                gap: 10px;
            }
            .sfx-tmdb-section-title {
                font-size: 11px;
            }
            .sfx-tmdb-cast-scroll-container {
                margin-left: -12px;
                width: calc(100% + 24px);
                padding-left: 12px;
                padding-right: 12px;
            }
            .sfx-rec-card {
                min-width: 118px;
                max-width: 118px;
            }
            .sfx-season-card {
                min-width: 132px;
                max-width: 132px;
            }
            .sfx-tmdb-download-card {
                min-height: 58px;
                padding: 10px 12px;
            }
        }

        @media (max-width: 480px) {
            .sfx-tmdb-header {
                padding-left: 10px;
                padding-right: 10px;
            }
            .sfx-header-search-capsule {
                display: none;
            }
            #sfx-tmdb-modal-backdrop:not(.sfx-header-scrolled) .sfx-tmdb-title-group {
                flex: 0 1 auto;
            }
            .sfx-tmdb-scroll-body {
                padding-left: 10px;
                padding-right: 10px;
            }
            .sfx-media-hero-body {
                padding: 14px 12px 16px;
            }
            .sfx-media-poster-wrap {
                width: min(46vw, 138px);
            }
            .sfx-user-score-circle {
                width: 44px;
                height: 44px;
            }
            .sfx-user-score-svg {
                width: 40px;
                height: 40px;
            }
            .sfx-play-trailer-action-btn {
                min-height: 40px;
                padding: 8px 14px;
            }
            .sfx-rec-card {
                min-width: 108px;
                max-width: 108px;
            }
        }

        /* Download Options Section */
        .sfx-tmdb-download-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 12px;
            width: 100%;
        }
        @media (max-width: 640px) {
            .sfx-tmdb-download-grid {
                grid-template-columns: 1fr;
            }
        }
        .sfx-tmdb-download-card {
            background: rgba(255, 255, 255, 0.05);
            border: 1px solid rgba(255, 255, 255, 0.1);
            border-radius: 14px;
            padding: 11px 14px;
            display: flex;
            align-items: center;
            gap: 12px;
            text-decoration: none;
            color: #ffffff;
            cursor: pointer;
            box-sizing: border-box;
            transition: background 0.2s ease, border-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;
        }
        .sfx-tmdb-download-card:hover {
            background: rgba(255, 255, 255, 0.1);
            border-color: rgba(255, 255, 255, 0.25);
            transform: translateY(-2px);
            box-shadow: 0 6px 20px rgba(0, 0, 0, 0.4);
        }
        .sfx-dl-icon-badge {
            width: 34px;
            height: 34px;
            border-radius: 10px;
            background: rgba(48, 209, 88, 0.15);
            border: 1px solid rgba(48, 209, 88, 0.35);
            color: #30d158;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
        }
        .sfx-dl-icon-badge svg {
            width: 18px;
            height: 18px;
            fill: currentColor;
        }
        .sfx-dl-ext-badge {
            background: rgba(255, 159, 10, 0.15);
            border-color: rgba(255, 159, 10, 0.35);
            color: #ff9f0a;
        }
        .sfx-dl-info {
            display: flex;
            flex-direction: column;
            min-width: 0;
            flex: 1;
        }
        .sfx-dl-name,
        .sfx-dl-site {
            font-size: 13px;
            font-weight: 700;
            color: #ffffff;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .sfx-dl-desc {
            font-size: 10.5px;
            color: rgba(255, 255, 255, 0.5);
            margin-top: 1px;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }
        .sfx-dl-arrow {
            color: rgba(255, 255, 255, 0.4);
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            font-size: 14px;
            transition: transform 0.2s ease, color 0.2s ease;
        }
        .sfx-dl-arrow svg {
            width: 14px;
            height: 14px;
        }
        .sfx-tmdb-download-card:hover .sfx-dl-arrow {
            color: #ffffff;
            transform: translate(2px, -2px);
        }

        /* SinFlix Download Card (rentry.co/sin0flix) */
        .sfx-dl-card-sinflix {
            background: linear-gradient(135deg, rgba(48, 209, 88, 0.08) 0%, rgba(255, 255, 255, 0.04) 100%) !important;
            border: 1px solid rgba(48, 209, 88, 0.28) !important;
        }
        .sfx-dl-card-sinflix:hover {
            background: linear-gradient(135deg, rgba(48, 209, 88, 0.16) 0%, rgba(255, 255, 255, 0.08) 100%) !important;
            border-color: rgba(48, 209, 88, 0.52) !important;
            transform: translateY(-2px);
            box-shadow: 0 6px 20px rgba(48, 209, 88, 0.18) !important;
        }
        .sfx-dl-card-sinflix .sfx-dl-name {
            color: #30d158 !important;
        }
        .sfx-dl-card-sinflix .sfx-dl-arrow {
            color: #30d158 !important;
            font-size: 15px;
            font-weight: 700;
        }
        .sfx-dl-card-sinflix:hover .sfx-dl-arrow {
            transform: translateY(2px);
            color: #ffffff !important;
        }
        .sfx-tmdb-sinflix-msg {
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 12px;
            font-weight: 500;
            color: #ff453a;
            padding: 7px 12px;
            border-radius: 8px;
            background: rgba(255, 69, 58, 0.12);
            border: 1px solid rgba(255, 69, 58, 0.25);
            text-align: center;
            margin-top: 8px;
        }
        @keyframes sfxSpotlightGlow {
            0% {
                box-shadow: 0 0 0 0 rgba(48, 209, 88, 0.85);
                background-color: rgba(48, 209, 88, 0.32) !important;
            }
            40% {
                box-shadow: 0 0 24px 6px rgba(48, 209, 88, 0.65);
                background-color: rgba(48, 209, 88, 0.25) !important;
            }
            100% {
                box-shadow: 0 0 0 0 rgba(48, 209, 88, 0);
                background-color: transparent !important;
            }
        }
        .sfx-drama-spotlight {
            animation: sfxSpotlightGlow 2.6s ease-out !important;
            border-radius: 6px;
            position: relative;
            z-index: 100;
        }

        /* Person Profile View Container */
        .sfx-tmdb-person-view {
            display: flex;
            flex-direction: column;
            gap: 28px;
            width: 100%;
            min-width: 0;
            box-sizing: border-box;
        }

        /* Apple TV+ Style Person Hero Card */
        .sfx-person-hero-card {
            display: flex;
            align-items: center;
            gap: 28px;
            padding: 8px 0 16px 0;
            width: 100%;
            box-sizing: border-box;
            transition: opacity 0.28s ease, transform 0.28s ease;
        }
        .sfx-person-photo-wrap {
            flex-shrink: 0;
        }
        .sfx-person-photo {
            width: 140px;
            height: 140px;
            border-radius: 50%;
            object-fit: cover;
            border: 2px solid rgba(255, 255, 255, 0.22);
            box-shadow: 0 10px 32px rgba(0, 0, 0, 0.65);
            flex-shrink: 0;
            background: rgba(255, 255, 255, 0.05);
            display: block;
        }
        .sfx-person-info {
            display: flex;
            flex-direction: column;
            gap: 6px;
            min-width: 0;
            flex: 1;
        }
        .sfx-person-name {
            font-size: 32px;
            font-weight: 700;
            color: #ffffff;
            letter-spacing: -0.4px;
            margin: 0;
            line-height: 1.15;
            overflow-wrap: anywhere;
        }
        .sfx-person-meta-text {
            font-size: 13.5px;
            font-weight: 500;
            color: rgba(255, 255, 255, 0.6);
            letter-spacing: 0.2px;
            margin-bottom: 2px;
        }
        .sfx-person-bio-wrap {
            font-size: 13.5px;
            line-height: 1.6;
            color: rgba(255, 255, 255, 0.78);
            max-width: 820px;
        }
        .sfx-person-bio {
            display: -webkit-box;
            -webkit-line-clamp: 3;
            -webkit-box-orient: vertical;
            overflow: hidden;
            display: inline;
        }
        .sfx-bio-more-btn {
            background: none;
            border: none;
            color: #388bfd;
            font-size: 12px;
            font-weight: 700;
            letter-spacing: 0.5px;
            cursor: pointer;
            padding: 0 0 0 5px;
            text-transform: uppercase;
            outline: none;
            display: inline;
            vertical-align: baseline;
            transition: color 0.18s;
        }
        .sfx-bio-more-btn:hover {
            color: #58a6ff;
            text-decoration: underline;
        }

        /* Apple TV+ Style Biography Pop-Up Modal */
        .sfx-tmdb-bio-modal-backdrop {
            position: fixed;
            top: 0;
            left: 0;
            width: 100vw;
            height: 100vh;
            background: rgba(4, 4, 8, 0.72);
            backdrop-filter: blur(20px);
            -webkit-backdrop-filter: blur(20px);
            z-index: 25000;
            display: flex;
            align-items: center;
            justify-content: center;
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.24s ease;
            box-sizing: border-box;
            padding: 24px;
        }
        .sfx-tmdb-bio-modal-backdrop.sfx-open {
            opacity: 1;
            pointer-events: auto;
        }
        .sfx-tmdb-bio-modal-card {
            background: rgba(28, 28, 36, 0.95);
            border: 1px solid rgba(255, 255, 255, 0.16);
            border-radius: 18px;
            max-width: 580px;
            width: 100%;
            max-height: 82vh;
            padding: 24px 28px 28px 28px;
            box-shadow: 0 24px 64px rgba(0, 0, 0, 0.88);
            display: flex;
            flex-direction: column;
            gap: 14px;
            box-sizing: border-box;
            position: relative;
            transform: scale(0.96);
            transition: transform 0.24s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .sfx-tmdb-bio-modal-backdrop.sfx-open .sfx-tmdb-bio-modal-card {
            transform: scale(1);
        }
        .sfx-tmdb-bio-close {
            position: absolute;
            top: 20px;
            left: 20px;
            background: rgba(255, 255, 255, 0.1);
            border: 1px solid rgba(255, 255, 255, 0.15);
            color: #ffffff;
            border-radius: 50%;
            width: 32px;
            height: 32px;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            transition: all 0.2s ease;
            padding: 0;
            outline: none;
        }
        .sfx-tmdb-bio-close:hover {
            background: rgba(255, 255, 255, 0.2);
            transform: scale(1.06);
        }
        .sfx-tmdb-bio-close svg {
            width: 16px;
            height: 16px;
            fill: currentColor;
        }
        .sfx-tmdb-bio-title {
            margin: 36px 0 0 0;
            font-size: 22px;
            font-weight: 700;
            color: #ffffff;
            letter-spacing: -0.3px;
        }
        .sfx-tmdb-bio-content {
            font-size: 13.5px;
            line-height: 1.7;
            color: rgba(255, 255, 255, 0.84);
            overflow-y: auto;
            max-height: 52vh;
            padding-right: 8px;
            white-space: pre-line;
        }
        .sfx-tmdb-bio-content::-webkit-scrollbar {
            width: 6px;
        }
        .sfx-tmdb-bio-content::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.2);
            border-radius: 3px;
        }

        .sfx-section-count, .sfx-person-section-count {
            font-size: 11px;
            font-weight: 600;
            color: rgba(255, 255, 255, 0.5);
            background: rgba(255, 255, 255, 0.08);
            padding: 2px 8px;
            border-radius: 12px;
            letter-spacing: 0.3px;
        }

        /* Filmography Credits Horizontal Scroller */
        .sfx-credit-scroll-container {
            width: calc(100% + 24px);
            margin-inline: -12px;
            overflow-x: auto;
            overflow-y: hidden;
            padding: 12px 12px 24px;
            box-sizing: border-box;
            scroll-snap-type: x proximity;
            scroll-padding-inline: 12px;
            -webkit-overflow-scrolling: touch;
        }
        .sfx-credit-scroll-container::-webkit-scrollbar {
            height: 6px;
        }
        .sfx-credit-scroll-container::-webkit-scrollbar-track {
            background: transparent;
        }
        .sfx-credit-scroll-container::-webkit-scrollbar-thumb {
            background: rgba(255, 255, 255, 0.14);
            border-radius: 3px;
        }
        .sfx-credit-list {
            display: flex;
            gap: 16px;
            width: max-content;
            min-width: 100%;
        }
        .sfx-credit-card {
            min-width: 165px;
            max-width: 165px;
            display: flex;
            flex-direction: column;
            gap: 8px;
            flex-shrink: 0;
            scroll-snap-align: start;
            cursor: pointer;
            transition: transform 0.22s ease;
            user-select: none;
        }
        .sfx-credit-card:hover {
            transform: translateY(-4px);
        }
        .sfx-credit-poster-wrap {
            position: relative;
            width: 100%;
            height: 248px;
            box-sizing: border-box;
            border-radius: 14px;
            overflow: hidden;
            border: 1px solid rgba(255, 255, 255, 0.12);
            background: rgba(255, 255, 255, 0.04);
            box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
            transition: border-color 0.2s, box-shadow 0.2s;
        }
        .sfx-credit-card:hover .sfx-credit-poster-wrap {
            border-color: rgba(48, 209, 88, 0.6);
            box-shadow: 0 10px 28px rgba(0, 0, 0, 0.65);
        }
        .sfx-credit-poster {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
        }
        .sfx-credit-year-badge {
            position: absolute;
            bottom: 8px;
            right: 8px;
            background: rgba(0, 0, 0, 0.8);
            border: 1px solid rgba(255, 255, 255, 0.25);
            color: #ffffff;
            font-size: 11px;
            font-weight: 700;
            padding: 3px 7px;
            border-radius: 6px;
            backdrop-filter: blur(8px);
            -webkit-backdrop-filter: blur(8px);
        }
        .sfx-credit-title {
            font-size: 13.5px;
            font-weight: 600;
            color: #ffffff;
            line-height: 1.3;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
            word-break: break-word;
            transition: color 0.18s;
        }
        .sfx-credit-card:hover .sfx-credit-title {
            color: #30d158;
        }
        .sfx-credit-char {
            font-size: 12px;
            color: rgba(255, 255, 255, 0.52);
            line-height: 1.3;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        /* Not Found / Error state */
        .sfx-tmdb-empty {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            text-align: center;
            padding: 36px 16px;
            gap: 14px;
        }
        .sfx-tmdb-empty-title {
            font-size: 15px;
            font-weight: 600;
            color: rgba(255, 255, 255, 0.9);
        }
        .sfx-tmdb-empty-desc {
            font-size: 12.5px;
            color: rgba(255, 255, 255, 0.5);
            max-width: 360px;
            line-height: 1.45;
        }

        .sfx-tmdb-creds-empty {
            padding: 44px 20px;
            gap: 16px;
        }

        .sfx-tmdb-creds-icon {
            width: 52px;
            height: 52px;
            border-radius: 50%;
            background: rgba(48, 209, 88, 0.12);
            border: 1px solid rgba(48, 209, 88, 0.25);
            display: flex;
            align-items: center;
            justify-content: center;
            margin-bottom: 2px;
        }

        .sfx-tmdb-creds-box {
            background: rgba(255, 255, 255, 0.04);
            border: 1px solid rgba(255, 255, 255, 0.08);
            border-radius: 14px;
            padding: 16px 20px;
            max-width: 440px;
            text-align: left;
            box-sizing: border-box;
            display: flex;
            flex-direction: column;
            gap: 14px;
        }

        .sfx-tmdb-creds-steps {
            margin: 0;
            padding-left: 20px;
            font-size: 13px;
            line-height: 1.6;
            color: rgba(255, 255, 255, 0.75);
        }

        .sfx-tmdb-creds-steps li {
            margin-bottom: 6px;
        }

        .sfx-tmdb-creds-steps li:last-child {
            margin-bottom: 0;
        }

        .sfx-tmdb-creds-steps a {
            color: #30d158;
            text-decoration: underline;
            text-underline-offset: 2px;
            font-weight: 500;
        }

        .sfx-tmdb-creds-steps a:hover {
            color: #4ade80;
        }

        .sfx-tmdb-creds-steps b {
            color: #ffffff;
        }

        .sfx-tmdb-open-settings-action {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 8px;
            padding: 9px 18px;
            background: #30d158;
            color: #0b2210;
            font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
            font-size: 13px;
            font-weight: 600;
            border: none;
            border-radius: 980px;
            cursor: pointer;
            transition: background-color 0.2s, transform 0.15s, box-shadow 0.2s;
            align-self: center;
            margin-top: 4px;
        }

        .sfx-tmdb-open-settings-action:hover {
            background: #3ee268;
            transform: translateY(-1px);
            box-shadow: 0 4px 14px rgba(48, 209, 88, 0.4);
        }

        .sfx-tmdb-open-settings-action:active {
            transform: translateY(0);
        }



        /* --- BuzzHeavier Premium iOS 27 Single Card UI --- */
        .sfx-bh-single-card {
            background: rgba(255, 255, 255, 0.03) !important;
            border: 1px solid rgba(255, 255, 255, 0.08) !important;
            border-radius: 20px !important;
            padding: 20px !important;
            margin: 24px 0 !important;
            box-shadow: 0 10px 30px rgba(0, 0, 0, 0.3) !important;
            backdrop-filter: blur(20px) saturate(180%) !important;
            -webkit-backdrop-filter: blur(20px) saturate(180%) !important;
            font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif !important;
            color: #ffffff !important;
        }
        .sfx-bh-card-header {
            display: flex !important;
            justify-content: space-between !important;
            align-items: center !important;
            margin-bottom: 18px !important;
            flex-wrap: wrap !important;
            gap: 10px !important;
        }
        .sfx-bh-file-title {
            font-size: 17px !important;
            font-weight: 700 !important;
            letter-spacing: -0.3px !important;
            word-break: break-all !important;
            flex: 1 !important;
            min-width: 250px !important;
        }
        .sfx-bh-file-size {
            font-size: 14px !important;
            font-weight: 600 !important;
            background: rgba(255, 255, 255, 0.1) !important;
            padding: 4px 10px !important;
            border-radius: 20px !important;
            color: rgba(255, 255, 255, 0.9) !important;
        }
        .sfx-bh-servers-container {
            display: flex !important;
            flex-direction: column !important;
            gap: 2px !important;
            background: rgba(0, 0, 0, 0.2) !important;
            border-radius: 14px !important;
            border: 1px solid rgba(255, 255, 255, 0.04) !important;
            padding: 2px 0 !important;
        }
        .sfx-bh-server-row {
            display: flex !important;
            align-items: center !important;
            justify-content: space-between !important;
            padding: 12px 16px !important;
            gap: 12px !important;
            flex-wrap: wrap !important;
        }
        .sfx-bh-server-info {
            display: flex !important;
            align-items: center !important;
            gap: 10px !important;
        }
        .sfx-bh-server-dot {
            width: 8px !important;
            height: 8px !important;
            border-radius: 50% !important;
            display: inline-block !important;
            box-shadow: 0 0 8px currentColor !important;
        }
        .sfx-bh-server-dot.sfx-server1 {
            color: #6ba5f5 !important;
            background-color: #6ba5f5 !important;
        }
        .sfx-bh-server-dot.sfx-server2 {
            color: #5dba72 !important;
            background-color: #5dba72 !important;
        }
        .sfx-bh-server-name {
            font-size: 14px !important;
            font-weight: 600 !important;
            color: rgba(255, 255, 255, 0.9) !important;
        }
        .sfx-bh-server-actions {
            display: flex !important;
            align-items: center !important;
            gap: 8px !important;
        }
        .sfx-bh-action-btn {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 6px !important;
            padding: 6px 14px !important;
            border-radius: 10px !important;
            font-size: 13px !important;
            font-weight: 600 !important;
            cursor: pointer !important;
            transition: all 0.2s cubic-bezier(0.25, 0.8, 0.25, 1) !important;
            border: none !important;
            outline: none !important;
        }
        .sfx-bh-action-btn.sfx-download {
            background: #2563eb !important;
            color: #ffffff !important;
        }
        .sfx-bh-action-btn.sfx-download:hover {
            background: #1d4ed8 !important;
            transform: translateY(-1px) !important;
            box-shadow: 0 4px 12px rgba(37, 99, 235, 0.3) !important;
        }
        .sfx-bh-action-btn.sfx-copy {
            background: rgba(255, 255, 255, 0.08) !important;
            color: #ffffff !important;
            border: 1px solid rgba(255, 255, 255, 0.12) !important;
        }
        .sfx-bh-action-btn.sfx-copy:hover {
            background: rgba(255, 255, 255, 0.15) !important;
            border-color: rgba(255, 255, 255, 0.2) !important;
            transform: translateY(-1px) !important;
        }
        .sfx-bh-action-btn.bh-loading {
            background: rgba(255, 255, 255, 0.05) !important;
            color: rgba(255, 255, 255, 0.5) !important;
            border-color: rgba(255, 255, 255, 0.05) !important;
            cursor: not-allowed !important;
            transform: none !important;
            box-shadow: none !important;
        }
        .sfx-bh-action-btn.bh-loading svg {
            animation: sfx-spin 1s linear infinite !important;
        }
        .sfx-bh-action-btn svg {
            width: 14px !important;
            height: 14px !important;
        }
        .sfx-bh-divider {
            height: 0.5px !important;
            background: rgba(255, 255, 255, 0.06) !important;
            margin: 0 16px !important;
        }
        .sfx-bh-card-footer {
            margin-top: 14px !important;
            display: flex !important;
            justify-content: center !important;
        }
        .sfx-bh-preview-btn {
            background: transparent !important;
            border: 1px dashed rgba(255, 255, 255, 0.2) !important;
            color: rgba(255, 255, 255, 0.6) !important;
            display: inline-flex !important;
            align-items: center !important;
            gap: 8px !important;
            padding: 8px 16px !important;
            border-radius: 12px !important;
            font-size: 13px !important;
            font-weight: 500 !important;
            cursor: pointer !important;
            transition: all 0.2s !important;
        }
        .sfx-bh-preview-btn:hover {
            border-color: rgba(255, 255, 255, 0.4) !important;
            color: #ffffff !important;
            background: rgba(255, 255, 255, 0.03) !important;
        }
        .sfx-bh-preview-btn svg {
            width: 14px !important;
            height: 14px !important;
        }

        /* --- BuzzHeavier List Page Custom Capsule styling --- */
        .sfx-bh-row-capsule {
            position: absolute !important;
            right: 6px !important;
            top: 50% !important;
            transform: translateY(-50%) !important;
            display: inline-flex !important;
            align-items: center !important;
            background: rgba(255, 255, 255, 0.06) !important;
            border: 1px solid rgba(255, 255, 255, 0.1) !important;
            border-radius: 8px !important;
            padding: 1px 2px !important;
            gap: 0 !important;
            z-index: 5 !important;
            height: 22px !important;
            box-sizing: border-box !important;
        }
        .sfx-bh-row-btn {
            background: transparent !important;
            border: none !important;
            outline: none !important;
            cursor: pointer !important;
            padding: 0 6px !important;
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            color: rgba(255, 255, 255, 0.7) !important;
            font-size: 10px !important;
            font-weight: 600 !important;
            height: 18px !important;
            border-radius: 6px !important;
            transition: all 0.15s !important;
        }
        .sfx-bh-row-btn:hover {
            background: rgba(255, 255, 255, 0.1) !important;
            color: #ffffff !important;
        }
        .sfx-bh-row-btn svg {
            width: 10px !important;
            height: 10px !important;
            fill: currentColor !important;
        }
        .sfx-bh-row-divider {
            width: 1px !important;
            height: 12px !important;
            background: rgba(255, 255, 255, 0.12) !important;
        }

        /* --- Transfer.it: Hide top "Download all" icon in header --- */
        .grid-header .js-download-all,
        .info-header .js-download-all {
            display: none !important;
        }
        .grid-header .info-header:not(:has(.link-name:not(:empty))) {
            display: none !important;
        }

        /* --- Transfer.it Copy Button (Matches official .it-button.sm-size.ghost) --- */
        .sfx-ti-copy-btn {
            margin-right: 6px !important;
            cursor: pointer !important;
            flex-shrink: 0 !important;
            transition: color 0.15s ease, background-color 0.15s ease, transform 0.15s ease !important;
        }
        .sfx-ti-copy-btn:hover {
            transform: scale(1.08) !important;
        }
        .sfx-ti-copy-btn:active {
            transform: scale(0.95) !important;
        }
        .sfx-ti-copy-btn svg {
            width: 16px !important;
            height: 16px !important;
            fill: currentColor !important;
            display: block !important;
            pointer-events: none !important;
        }
        .sfx-ti-copy-btn.sfx-copied {
            color: #4ade80 !important;
        }

        /* --- Transfer.it Summary Card & Toolbar Actions --- */
        .sfx-ti-summary-actions {
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 12px !important;
            margin: 14px 0 !important;
            width: 100% !important;
        }
        .sfx-ti-summary-btn {
            display: inline-flex !important;
            align-items: center !important;
            justify-content: center !important;
            gap: 8px !important;
            padding: 9px 18px !important;
            border-radius: 10px !important;
            font-size: 13px !important;
            font-weight: 600 !important;
            cursor: pointer !important;
            border: 1px solid rgba(255, 255, 255, 0.15) !important;
            background: rgba(30, 41, 59, 0.85) !important;
            color: #e2e8f0 !important;
            transition: all 0.2s ease !important;
            backdrop-filter: blur(8px) !important;
            font-family: inherit !important;
        }
        .sfx-ti-summary-btn:hover {
            background: rgba(51, 65, 85, 0.95) !important;
            color: #ffffff !important;
            transform: translateY(-1px) !important;
            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25) !important;
        }
        .sfx-ti-summary-btn.sfx-copy-all:hover {
            border-color: rgba(96, 165, 250, 0.4) !important;
            color: #93c5fd !important;
        }
        .sfx-ti-summary-btn.sfx-copy-zip:hover {
            border-color: rgba(74, 222, 128, 0.4) !important;
            color: #86efac !important;
        }
        .sfx-ti-summary-btn svg {
            width: 15px !important;
            height: 15px !important;
            fill: currentColor !important;
        }

        /* --- BuzzHeavier Quality Split Tables (macOS-refined) --- */
        .sfx-quality-section {
            margin-bottom: 22px;
        }
        .sfx-quality-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            flex-wrap: wrap;
            min-height: 44px;
            margin: 18px 0 0 0;
            padding: 7px 12px 7px 14px;
            background: rgba(255, 255, 255, 0.045) !important;
            border: 1px solid rgba(255, 255, 255, 0.1) !important;
            border-bottom: 0 !important;
            border-radius: 12px 12px 0 0;
            backdrop-filter: blur(20px) saturate(160%);
            -webkit-backdrop-filter: blur(20px) saturate(160%);
            box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.07);
            box-sizing: border-box;
            font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
        }
        .sfx-quality-header.sfx-bh-toolbar {
            margin: 12px 0 10px 0;
            border-bottom: 1px solid rgba(255, 255, 255, 0.1) !important;
            border-radius: 12px;
        }
        .sfx-quality-badge {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 4px 10px;
            border-radius: 999px;
            font-size: 12px;
            font-weight: 650;
            letter-spacing: 0.01em;
            color: #e5e7eb;
            background: rgba(255, 255, 255, 0.1);
            border: 1px solid rgba(255, 255, 255, 0.16);
            font-variant-numeric: tabular-nums;
            box-shadow: none;
        }
        .sfx-quality-badge[data-quality="2160"] {
            color: #fcd34d;
            background: rgba(245, 158, 11, 0.15);
            border-color: rgba(245, 158, 11, 0.34);
        }
        .sfx-quality-badge[data-quality="1080"] {
            color: #7dd3fc;
            background: rgba(14, 165, 233, 0.16);
            border-color: rgba(56, 189, 248, 0.34);
        }
        .sfx-quality-badge[data-quality="720"] {
            color: #6ee7b7;
            background: rgba(16, 185, 129, 0.16);
            border-color: rgba(52, 211, 153, 0.34);
        }
        .sfx-quality-badge[data-quality="540"],
        .sfx-quality-badge[data-quality="480"],
        .sfx-quality-badge[data-quality="360"] {
            color: #cbd5e1;
            background: rgba(148, 163, 184, 0.14);
            border-color: rgba(148, 163, 184, 0.28);
        }
        .sfx-quality-badge svg {
            width: 13px;
            height: 13px;
            fill: currentColor;
            opacity: 0.9;
        }
        .sfx-quality-info {
            display: flex;
            align-items: center;
            gap: 10px;
            flex-wrap: wrap;
        }
        .sfx-quality-dot {
            width: 3px;
            height: 3px;
            border-radius: 50%;
            background: rgba(255, 255, 255, 0.28);
            display: inline-block;
        }
        .sfx-quality-meta {
            font-size: 12.5px;
            font-weight: 550;
            color: rgba(255, 255, 255, 0.86);
            font-variant-numeric: tabular-nums;
        }
        .sfx-quality-size {
            font-size: 12.5px;
            font-weight: 500;
            color: rgba(255, 255, 255, 0.56);
            font-variant-numeric: tabular-nums;
        }
        .sfx-bh-copy-all-btn,
        .sfx-bh-select-custom-btn,
        .sfx-bh-copy-dropdown-trigger {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            min-height: 28px;
            padding: 4px 11px;
            border-radius: 999px;
            font-size: 12px;
            font-weight: 550;
            cursor: pointer;
            background: rgba(255, 255, 255, 0.08) !important;
            border: 1px solid rgba(255, 255, 255, 0.14) !important;
            color: rgba(255, 255, 255, 0.94) !important;
            transition: background-color 0.16s ease, border-color 0.16s ease, transform 0.12s ease;
            outline: none;
        }
        .sfx-bh-copy-all-btn:hover,
        .sfx-bh-select-custom-btn:hover,
        .sfx-bh-copy-dropdown-trigger:hover {
            background: rgba(255, 255, 255, 0.15) !important;
            border-color: rgba(255, 255, 255, 0.24) !important;
        }
        .sfx-bh-copy-all-btn:active,
        .sfx-bh-select-custom-btn:active,
        .sfx-bh-copy-dropdown-trigger:active {
            transform: scale(0.97);
        }
        .sfx-bh-copy-all-btn svg,
        .sfx-bh-select-custom-btn svg,
        .sfx-bh-copy-dropdown-trigger svg {
            width: 12px;
            height: 12px;
            fill: currentColor;
        }

        /* --- Dropdown Menu --- */
        .sfx-copy-dropdown-container {
            position: relative;
            display: inline-block;
        }
        .sfx-dropdown-arrow {
            width: 10px !important;
            height: 10px !important;
            margin-left: 2px;
            fill: currentColor;
            opacity: 0.8;
            transition: transform 0.2s ease;
        }
        .sfx-copy-dropdown-container.sfx-active .sfx-dropdown-arrow {
            transform: rotate(180deg);
        }
        .sfx-copy-dropdown-menu {
            position: absolute;
            top: calc(100% + 6px);
            right: 0;
            background: rgba(25, 25, 30, 0.95) !important;
            border: 1px solid rgba(255, 255, 255, 0.1) !important;
            border-radius: 12px;
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
            backdrop-filter: blur(20px) saturate(180%);
            -webkit-backdrop-filter: blur(20px) saturate(180%);
            padding: 4px;
            min-width: 150px;
            z-index: 1000;
            display: flex;
            flex-direction: column;
            gap: 2px;
            opacity: 0;
            transform: translateY(-8px) scale(0.95);
            pointer-events: none;
            transition: all 0.2s cubic-bezier(0.25, 0.8, 0.25, 1);
        }
        .sfx-copy-dropdown-menu.sfx-show {
            opacity: 1;
            transform: translateY(0) scale(1);
            pointer-events: auto;
        }
        .sfx-dropdown-item {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 8px 12px;
            background: transparent !important;
            border: none !important;
            border-radius: 8px;
            color: rgba(255, 255, 255, 0.9) !important;
            font-size: 12px;
            font-weight: 500;
            text-align: left;
            cursor: pointer;
            width: 100%;
            transition: background 0.15s ease;
        }
        .sfx-dropdown-item:hover {
            background: rgba(255, 255, 255, 0.08) !important;
        }
        .sfx-dropdown-item svg {
            width: 14px;
            height: 14px;
            fill: currentColor;
            opacity: 0.8;
        }
        .sfx-dropdown-divider {
            height: 1px;
            background: rgba(255, 255, 255, 0.08);
            margin: 2px 4px;
        }
        .sfx-quality-section table.fs {
            margin-top: 0;
        }

        /* --- pst.moe Enhanced Layout --- */
        .sfx-pst-section {
            margin-bottom: 24px;
            background: rgba(255, 255, 255, 0.02) !important;
            border: 1px solid rgba(255, 255, 255, 0.05) !important;
            border-radius: 16px;
            padding: 16px;
            box-sizing: border-box;
        }
        .sfx-pst-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 12px;
            padding: 8px 12px 8px 16px;
            background: rgba(255, 255, 255, 0.03) !important;
            border: 1px solid rgba(255, 255, 255, 0.06) !important;
            border-radius: 16px;
            backdrop-filter: blur(20px) saturate(180%);
            -webkit-backdrop-filter: blur(20px) saturate(180%);
            box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
            box-sizing: border-box;
        }
        .sfx-pst-row {
            display: flex;
            align-items: center;
            padding: 6px 8px;
            border-radius: 8px;
            transition: background 0.2s ease;
            gap: 10px;
        }
        .sfx-pst-text-line {
            font-family: 'Roboto Mono', monospace;
            font-size: 13px;
            line-height: 1.5;
            color: rgba(255, 255, 255, 0.85);
            word-break: break-all;
            padding: 0 8px;
        }
        .sfx-pst-row:hover {
            background: rgba(255, 255, 255, 0.03);
        }
        .sfx-pst-checkbox-col {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 24px;
            flex-shrink: 0;
        }
        .sfx-pst-row-content {
            font-family: 'Roboto Mono', monospace;
            font-size: 13px;
            line-height: 1.5;
            color: rgba(255, 255, 255, 0.85);
            word-break: break-all;
        }

        @keyframes sfx-spin {
            from { transform: rotate(0deg); }
            to { transform: rotate(360deg); }
        }
    `;

    // Only apply border-radius, filter bar, and old-view styling on SinFlix pages (main or completed sub-sites)
    const sinflixCss = `
            /* 10px rounded corners for outer backgrounds */
            .col-12.long-words,
            .entry-text {
                border-radius: 10px !important;
                overflow: hidden !important;
            }

            /* 15px rounded corners for internal boxes/content elements */
            .admonition,
            .admonition-title,
            table,
            thead,
            tbody,
            tr,
            td,
            th,
            pre,
            code,
            img {
                border-radius: 15px !important;
            }

            /* --- Currently Airing Day/Schedule Headers (macOS editorial divider) --- */
            blockquote.sfx-day-header {
                border-left: none !important;
                border: none !important;
                background: transparent !important;
                box-shadow: none !important;
                backdrop-filter: none !important;
                -webkit-backdrop-filter: none !important;
                padding: 0 !important;
                margin: 26px 0 10px 0 !important;
                display: block !important;
                width: 100% !important;
                max-width: 100% !important;
                box-sizing: border-box !important;
            }

            .sfx-day-header-wrap {
                display: flex;
                align-items: center;
                gap: 12px;
                width: 100%;
                font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI", sans-serif;
            }

            .sfx-day-pill {
                display: inline-flex;
                align-items: center;
                gap: 7px;
                flex: 0 0 auto;
                padding: 5px 12px;
                border-radius: 999px;
                background: rgba(255, 255, 255, 0.08);
                border: 1px solid rgba(255, 255, 255, 0.14);
                box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.1);
                backdrop-filter: blur(18px) saturate(160%);
                -webkit-backdrop-filter: blur(18px) saturate(160%);
            }

            .sfx-day-icon {
                width: 14px;
                height: 14px;
                fill: none;
                stroke: #30d158;
                stroke-width: 2;
                stroke-linecap: round;
                stroke-linejoin: round;
                flex-shrink: 0;
            }

            .sfx-day-title {
                font-size: 12.5px;
                font-weight: 650;
                color: #f5f5f7;
                letter-spacing: 0.01em;
                text-transform: none;
            }

            .sfx-day-rule {
                flex: 1 1 auto;
                height: 1px;
                min-width: 18px;
                background: linear-gradient(90deg, rgba(255, 255, 255, 0.18), rgba(255, 255, 255, 0.03));
            }

            .sfx-day-note {
                flex: 0 1 auto;
                font-size: 12px;
                font-weight: 500;
                color: rgba(255, 255, 255, 0.52);
                letter-spacing: 0.005em;
            }

            html:not(.dark-mode) .sfx-day-pill {
                background: rgba(0, 0, 0, 0.045);
                border-color: rgba(0, 0, 0, 0.1);
                box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.6);
            }
            html:not(.dark-mode) .sfx-day-icon {
                stroke: #16a34a;
            }
            html:not(.dark-mode) .sfx-day-title {
                color: #1c1c1e;
            }
            html:not(.dark-mode) .sfx-day-rule {
                background: linear-gradient(90deg, rgba(0, 0, 0, 0.14), rgba(0, 0, 0, 0.02));
            }
            html:not(.dark-mode) .sfx-day-note {
                color: rgba(0, 0, 0, 0.52);
            }

            /* --- Completed Dramas macOS Segmented Control --- */
            .sfx-filter-container {
                display: inline-flex !important;
                flex-wrap: wrap !important;
                align-items: center !important;
                gap: 2px !important;
                margin: 10px 0 22px 0 !important;
                padding: 3px !important;
                background: rgba(118, 118, 128, 0.22) !important;
                border: 1px solid rgba(255, 255, 255, 0.09) !important;
                border-radius: 11px !important;
                backdrop-filter: blur(22px) saturate(160%) !important;
                -webkit-backdrop-filter: blur(22px) saturate(160%) !important;
                box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.18) !important;
            }
            .sfx-filter-chip {
                background: transparent !important;
                border: 1px solid transparent !important;
                color: rgba(255, 255, 255, 0.72) !important;
                padding: 5px 11px !important;
                border-radius: 8px !important;
                font-size: 12.5px !important;
                font-weight: 550 !important;
                font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif !important;
                cursor: pointer !important;
                user-select: none !important;
                display: inline-flex !important;
                align-items: center !important;
                justify-content: center !important;
                gap: 6px !important;
                transition: background-color 0.2s cubic-bezier(0.25, 0.8, 0.25, 1), color 0.18s ease, box-shadow 0.2s ease, transform 0.12s ease !important;
                outline: none !important;
                line-height: 1.2 !important;
                box-shadow: none !important;
                font-variant-numeric: tabular-nums !important;
            }
            .sfx-filter-chip:hover {
                color: #ffffff !important;
                background: rgba(255, 255, 255, 0.07) !important;
            }
            .sfx-filter-chip:active {
                transform: scale(0.97) !important;
            }
            .sfx-filter-chip.sfx-active {
                background: rgba(255, 255, 255, 0.16) !important;
                border-color: rgba(255, 255, 255, 0.14) !important;
                color: #ffffff !important;
                box-shadow: 0 2px 8px rgba(0, 0, 0, 0.26), inset 0 1px 0 rgba(255, 255, 255, 0.18) !important;
            }
            .sfx-filter-chip.sfx-active:hover {
                background: rgba(255, 255, 255, 0.2) !important;
                border-color: rgba(255, 255, 255, 0.2) !important;
            }
            .sfx-filter-chip-count {
                font-size: 11px !important;
                font-weight: 600 !important;
                padding: 1px 6px !important;
                border-radius: 999px !important;
                background: rgba(255, 255, 255, 0.08) !important;
                color: rgba(255, 255, 255, 0.5) !important;
                transition: background-color 0.18s ease, color 0.18s ease !important;
                line-height: 1.25 !important;
                font-variant-numeric: tabular-nums !important;
            }
            .sfx-filter-chip:hover .sfx-filter-chip-count {
                background: rgba(255, 255, 255, 0.13) !important;
                color: rgba(255, 255, 255, 0.8) !important;
            }
            .sfx-filter-chip.sfx-active .sfx-filter-chip-count {
                background: rgba(255, 255, 255, 0.18) !important;
                color: #ffffff !important;
            }
            html:not(.dark-mode) .sfx-filter-container {
                background: rgba(118, 118, 128, 0.12) !important;
                border-color: rgba(0, 0, 0, 0.07) !important;
                box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.06) !important;
            }
            html:not(.dark-mode) .sfx-filter-chip {
                color: rgba(0, 0, 0, 0.65) !important;
            }
            html:not(.dark-mode) .sfx-filter-chip:hover {
                color: #1c1c1e !important;
                background: rgba(0, 0, 0, 0.04) !important;
            }
            html:not(.dark-mode) .sfx-filter-chip.sfx-active {
                background: #ffffff !important;
                border-color: rgba(0, 0, 0, 0.06) !important;
                color: #111827 !important;
                box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12), 0 0 1px rgba(0, 0, 0, 0.08) !important;
            }
            html:not(.dark-mode) .sfx-filter-chip-count {
                background: rgba(0, 0, 0, 0.06) !important;
                color: rgba(0, 0, 0, 0.5) !important;
            }
            html:not(.dark-mode) .sfx-filter-chip.sfx-active .sfx-filter-chip-count {
                background: rgba(0, 0, 0, 0.08) !important;
                color: #111827 !important;
            }
            @media (max-width: 768px) {
                .sfx-filter-container {
                    display: flex !important;
                    flex-wrap: nowrap !important;
                    width: 100% !important;
                    max-width: 100% !important;
                    overflow-x: auto !important;
                    overflow-y: hidden !important;
                    gap: 7px !important;
                    margin: 14px 0 18px 0 !important;
                    padding: 6px !important;
                    border-radius: 16px !important;
                    box-sizing: border-box !important;
                    scroll-snap-type: x proximity !important;
                    overscroll-behavior-x: contain !important;
                    -webkit-overflow-scrolling: touch !important;
                    scrollbar-width: none !important;
                }
                .sfx-filter-container::-webkit-scrollbar {
                    display: none !important;
                }
                .sfx-filter-chip {
                    flex: 0 0 auto !important;
                    min-height: 38px !important;
                    padding: 8px 12px !important;
                    border-radius: 12px !important;
                    font-size: 12px !important;
                    scroll-snap-align: start !important;
                    touch-action: manipulation !important;
                    -webkit-tap-highlight-color: transparent !important;
                }
                .sfx-filter-chip-count {
                    min-width: 20px !important;
                    padding: 3px 6px !important;
                    text-align: center !important;
                }
            }
            @media (max-width: 480px) {
                .sfx-filter-container {
                    margin-left: -4px !important;
                    width: calc(100% + 8px) !important;
                    border-radius: 14px !important;
                }
                .sfx-filter-chip {
                    min-height: 40px !important;
                    padding: 8px 11px !important;
                }
            }

            .sfx-completed-drama-item {
                animation: sfx-fade-in 0.25s ease forwards !important;
            }
            @keyframes sfx-fade-in {
                from { opacity: 0; transform: translateY(4px); }
                to { opacity: 1; transform: translateY(0); }
            }

            /* --- Old Completed Dramas View Compact Capsule Bar --- */
            .sfx-old-view-bar {
                display: flex !important;
                flex-wrap: wrap !important;
                align-items: center !important;
                gap: 8px 12px !important;
                width: fit-content !important;
                max-width: 100% !important;
                margin: 12px 0 10px 0 !important;
                padding: 5px 7px 5px 12px !important;
                background: rgba(255, 255, 255, 0.055) !important;
                border: 1px solid rgba(255, 255, 255, 0.11) !important;
                border-radius: 999px !important;
                backdrop-filter: blur(22px) saturate(180%) !important;
                -webkit-backdrop-filter: blur(22px) saturate(180%) !important;
                box-shadow: 0 6px 20px rgba(0, 0, 0, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.1) !important;
                font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif !important;
                box-sizing: border-box !important;
            }
            .sfx-old-view-dot {
                width: 7px !important;
                height: 7px !important;
                border-radius: 50% !important;
                background: #30d158 !important;
                box-shadow: 0 0 8px rgba(48, 209, 88, 0.55) !important;
                flex-shrink: 0 !important;
            }
            .sfx-old-view-btn {
                display: inline-flex !important;
                align-items: center !important;
                justify-content: center !important;
                gap: 7px !important;
                min-height: 30px !important;
                padding: 5px 13px !important;
                border-radius: 999px !important;
                border: 1px solid rgba(48, 209, 88, 0.36) !important;
                background: rgba(48, 209, 88, 0.16) !important;
                color: #30d158 !important;
                font-size: 12.5px !important;
                font-weight: 600 !important;
                line-height: 1.2 !important;
                cursor: pointer !important;
                transition: background-color 0.18s ease, border-color 0.18s ease, transform 0.14s ease !important;
                outline: none !important;
            }
            .sfx-old-view-btn:hover:not(:disabled) {
                background: rgba(48, 209, 88, 0.24) !important;
                border-color: rgba(48, 209, 88, 0.52) !important;
            }
            .sfx-old-view-btn:active:not(:disabled) {
                transform: scale(0.97) !important;
            }
            .sfx-old-view-btn:disabled {
                opacity: 0.78 !important;
                cursor: wait !important;
            }
            .sfx-old-view-btn svg {
                width: 14px !important;
                height: 14px !important;
                flex-shrink: 0 !important;
            }
            .sfx-old-view-secondary-btn {
                display: inline-flex !important;
                align-items: center !important;
                justify-content: center !important;
                gap: 6px !important;
                min-height: 28px !important;
                padding: 4px 12px !important;
                border-radius: 999px !important;
                border: 1px solid rgba(255, 255, 255, 0.14) !important;
                background: rgba(255, 255, 255, 0.08) !important;
                color: rgba(255, 255, 255, 0.9) !important;
                font-size: 12px !important;
                font-weight: 550 !important;
                cursor: pointer !important;
                transition: background-color 0.16s ease, border-color 0.16s ease !important;
            }
            .sfx-old-view-secondary-btn:hover {
                background: rgba(255, 255, 255, 0.16) !important;
                border-color: rgba(255, 255, 255, 0.24) !important;
                color: #ffffff !important;
            }
            .sfx-old-view-meta {
                font-size: 12.5px !important;
                font-weight: 500 !important;
                color: rgba(255, 255, 255, 0.72) !important;
                line-height: 1.3 !important;
                font-variant-numeric: tabular-nums !important;
            }
            .sfx-old-view-error {
                width: 100% !important;
                font-size: 12px !important;
                color: #ff6961 !important;
                line-height: 1.4 !important;
            }
            html:not(.dark-mode) .sfx-old-view-bar {
                background: rgba(0, 0, 0, 0.035) !important;
                border-color: rgba(0, 0, 0, 0.09) !important;
                box-shadow: 0 3px 12px rgba(0, 0, 0, 0.06) !important;
            }
            html:not(.dark-mode) .sfx-old-view-dot {
                background: #16a34a !important;
                box-shadow: 0 0 6px rgba(22, 163, 74, 0.4) !important;
            }
            html:not(.dark-mode) .sfx-old-view-btn {
                background: rgba(22, 163, 74, 0.12) !important;
                border-color: rgba(22, 163, 74, 0.35) !important;
                color: #15803d !important;
            }
            html:not(.dark-mode) .sfx-old-view-btn:hover:not(:disabled) {
                background: rgba(22, 163, 74, 0.2) !important;
                border-color: rgba(22, 163, 74, 0.5) !important;
            }
            html:not(.dark-mode) .sfx-old-view-secondary-btn {
                background: rgba(0, 0, 0, 0.05) !important;
                border-color: rgba(0, 0, 0, 0.13) !important;
                color: #1f2937 !important;
            }
            html:not(.dark-mode) .sfx-old-view-secondary-btn:hover {
                background: rgba(0, 0, 0, 0.1) !important;
                color: #111827 !important;
            }
            html:not(.dark-mode) .sfx-old-view-meta {
                color: rgba(0, 0, 0, 0.65) !important;
            }
            html:not(.dark-mode) .sfx-old-view-error {
                color: #dc2626 !important;
            }
            @media (max-width: 600px) {
                .sfx-old-view-bar {
                    display: flex !important;
                    width: 100% !important;
                    padding: 8px 12px !important;
                    border-radius: 14px !important;
                }
                .sfx-old-view-btn {
                    width: 100% !important;
                    min-height: 38px !important;
                }
            }
        `;

    // Styles for buzzheavier.com pages
    const buzzheavierCss = `
            /* --- BuzzHeavier Site Adjustments --- */
            @media (prefers-color-scheme: dark) {
                table,
                thead,
                tbody,
                tr,
                th,
                td {
                    border-color: #000000 !important;
                    background: transparent !important;
                }
                .divide-y > * {
                    border-color: #000000 !important;
                    background: transparent !important;
                }
                /* Style file name, size, views, downloads and dateModified columns in the file list */
                table tbody tr td a,
                table tbody tr td:nth-child(2),
                table tbody tr td:nth-child(3),
                table tbody tr td:nth-child(4),
                table tbody tr td:nth-child(5) {
                    color: #b0b0b0 !important;
                }
            }
            .sfx-bh-table-wrap {
                width: 100%;
                overflow-x: auto;
                border: 1px solid rgba(255, 255, 255, 0.1);
                border-radius: 0 0 12px 12px;
                background: rgba(255, 255, 255, 0.02);
                box-sizing: border-box;
            }
            .sfx-bh-table-wrap table {
                margin: 0 !important;
                width: 100%;
            }
            .sfx-bh-row-capsule {
                background: rgba(255, 255, 255, 0.07) !important;
                border: 1px solid rgba(255, 255, 255, 0.12) !important;
                border-radius: 999px !important;
                padding: 1px 3px !important;
                backdrop-filter: blur(12px) !important;
                -webkit-backdrop-filter: blur(12px) !important;
            }
            @media (prefers-color-scheme: light) {
                .sfx-quality-header {
                    background: rgba(245, 245, 247, 0.9) !important;
                    border-color: rgba(0, 0, 0, 0.1) !important;
                    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.7);
                }
                .sfx-quality-header.sfx-bh-toolbar {
                    border-bottom-color: rgba(0, 0, 0, 0.1) !important;
                }
                .sfx-bh-table-wrap {
                    border-color: rgba(0, 0, 0, 0.1);
                    background: rgba(255, 255, 255, 0.85);
                }
                .sfx-quality-badge {
                    color: #374151 !important;
                    background: rgba(0, 0, 0, 0.06) !important;
                    border-color: rgba(0, 0, 0, 0.12) !important;
                }
                .sfx-quality-badge[data-quality="2160"] {
                    color: #92400e !important;
                    background: rgba(245, 158, 11, 0.16) !important;
                    border-color: rgba(217, 119, 6, 0.34) !important;
                }
                .sfx-quality-badge[data-quality="1080"] {
                    color: #0369a1 !important;
                    background: rgba(14, 165, 233, 0.14) !important;
                    border-color: rgba(2, 132, 199, 0.3) !important;
                }
                .sfx-quality-badge[data-quality="720"] {
                    color: #047857 !important;
                    background: rgba(16, 185, 129, 0.14) !important;
                    border-color: rgba(5, 150, 105, 0.3) !important;
                }
                .sfx-quality-badge[data-quality="540"],
                .sfx-quality-badge[data-quality="480"],
                .sfx-quality-badge[data-quality="360"] {
                    color: #475569 !important;
                    background: rgba(100, 116, 139, 0.12) !important;
                    border-color: rgba(100, 116, 139, 0.28) !important;
                }
                .sfx-quality-meta {
                    color: #1f2328 !important;
                }
                .sfx-quality-size {
                    color: #57606a !important;
                }
                .sfx-quality-dot {
                    background: rgba(0, 0, 0, 0.25) !important;
                }
                .sfx-bh-copy-all-btn,
                .sfx-bh-select-custom-btn,
                .sfx-bh-copy-dropdown-trigger {
                    background: rgba(255, 255, 255, 0.9) !important;
                    border-color: rgba(0, 0, 0, 0.14) !important;
                    color: #1f2328 !important;
                    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
                }
                .sfx-bh-copy-all-btn:hover,
                .sfx-bh-select-custom-btn:hover,
                .sfx-bh-copy-dropdown-trigger:hover {
                    background: #ffffff !important;
                    border-color: rgba(0, 0, 0, 0.22) !important;
                }
                .sfx-copy-dropdown-menu {
                    background: rgba(255, 255, 255, 0.98) !important;
                    border-color: rgba(0, 0, 0, 0.12) !important;
                    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14) !important;
                }
                .sfx-dropdown-item {
                    color: #1f2328 !important;
                }
                .sfx-dropdown-item:hover {
                    background: rgba(0, 0, 0, 0.06) !important;
                }
                .sfx-dropdown-divider {
                    background: rgba(0, 0, 0, 0.08) !important;
                }
                .sfx-bh-row-capsule {
                    background: rgba(0, 0, 0, 0.05) !important;
                    border-color: rgba(0, 0, 0, 0.12) !important;
                }
                .sfx-bh-row-btn {
                    color: #1f2328 !important;
                }
                .sfx-bh-row-btn:hover {
                    background: rgba(0, 0, 0, 0.1) !important;
                    color: #000000 !important;
                }
                .sfx-bh-row-divider {
                    background: rgba(0, 0, 0, 0.15) !important;
                }
                .sfx-bh-single-card {
                    background: rgba(255, 255, 255, 0.95) !important;
                    border-color: rgba(0, 0, 0, 0.12) !important;
                    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.08) !important;
                    color: #1f2328 !important;
                }
                .sfx-bh-file-size {
                    background: rgba(0, 0, 0, 0.06) !important;
                    color: #1f2328 !important;
                }
                .sfx-bh-servers-container {
                    background: rgba(0, 0, 0, 0.03) !important;
                    border-color: rgba(0, 0, 0, 0.08) !important;
                }
                .sfx-bh-server-name {
                    color: #1f2328 !important;
                }
                .sfx-bh-action-btn.sfx-copy {
                    background: rgba(0, 0, 0, 0.06) !important;
                    border-color: rgba(0, 0, 0, 0.14) !important;
                    color: #1f2328 !important;
                }
                .sfx-bh-preview-btn {
                    border-color: rgba(0, 0, 0, 0.2) !important;
                    color: #57606a !important;
                }
                .sfx-bh-preview-btn:hover {
                    border-color: rgba(0, 0, 0, 0.4) !important;
                    color: #1f2328 !important;
                }
            }
        `;

    // Styles for pst.moe, p.darklab.sh & 0g.gg paste pages
    const isPasteDomain = window.location.hostname.includes('pst.moe') ||
                          window.location.hostname.includes('darklab.sh') ||
                          window.location.hostname.includes('0g.gg') ||
                          window.location.href.includes('darklab.sh') ||
                          window.location.href.includes('0g.gg') ||
                          document.querySelector('#prettyprint, #prettymessage, #cleartext') !== null;
    const pasteCss = `
            /* --- pst.moe & PrivateBin Enhancements --- */
            .sfx-pst-container {
                width: 100%;
                margin-top: 8px;
                box-sizing: border-box;
            }
            .sfx-pst-container svg {
                display: inline-block !important;
                vertical-align: middle !important;
                flex-shrink: 0 !important;
            }
            .sfx-pst-intro {
                margin-bottom: 16px;
                padding: 12px 16px;
                background: rgba(255, 255, 255, 0.02) !important;
                border: 1px solid rgba(255, 255, 255, 0.05) !important;
                border-radius: 12px;
                box-sizing: border-box;
            }
            .sfx-pst-section {
                margin-bottom: 24px;
                background: rgba(255, 255, 255, 0.02) !important;
                border: 1px solid rgba(255, 255, 255, 0.05) !important;
                border-radius: 16px;
                padding: 16px;
                box-sizing: border-box;
            }
            .sfx-pst-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                margin-bottom: 12px;
                padding: 8px 12px 8px 16px;
                background: rgba(255, 255, 255, 0.03) !important;
                border: 1px solid rgba(255, 255, 255, 0.06) !important;
                border-radius: 16px;
                backdrop-filter: blur(20px) saturate(180%);
                -webkit-backdrop-filter: blur(20px) saturate(180%);
                box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
                box-sizing: border-box;
            }
            .sfx-quality-info {
                display: flex;
                align-items: center;
                gap: 12px;
                flex-wrap: wrap;
            }
            .sfx-quality-badge {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                padding: 6px 14px;
                border-radius: 10px;
                font-size: 13px;
                font-weight: 700;
                letter-spacing: 0.5px;
                color: #fff !important;
                background: linear-gradient(135deg, rgba(99,102,241,0.85), rgba(139,92,246,0.85));
                border: 1px solid rgba(255,255,255,0.12);
                box-shadow: 0 2px 8px rgba(99,102,241,0.25);
            }
            .sfx-quality-badge svg {
                width: 14px !important;
                height: 14px !important;
                max-width: 14px !important;
                max-height: 14px !important;
                fill: currentColor !important;
                opacity: 0.9;
            }
            .sfx-quality-meta {
                font-size: 13px;
                font-weight: 600;
                color: rgba(255, 255, 255, 0.85) !important;
            }
            .sfx-quality-dot {
                width: 4px;
                height: 4px;
                border-radius: 50%;
                background: rgba(255, 255, 255, 0.25);
                display: inline-block;
            }
            .sfx-quality-size {
                font-size: 13px;
                font-weight: 600;
                color: rgba(255, 255, 255, 0.55) !important;
            }
            .sfx-quality-actions {
                display: flex;
                align-items: center;
                gap: 8px;
            }
            .sfx-pst-content {
                display: flex;
                flex-direction: column;
                gap: 2px;
            }
            .sfx-pst-row {
                display: flex;
                align-items: center;
                padding: 6px 8px;
                border-radius: 8px;
                transition: background 0.2s ease;
                gap: 10px;
            }
            .sfx-pst-row:hover {
                background: rgba(255, 255, 255, 0.03);
            }
            .sfx-pst-row a {
                color: #60a5fa !important;
                text-decoration: none;
                transition: color 0.15s ease;
            }
            .sfx-pst-row a:hover {
                color: #93c5fd !important;
                text-decoration: underline;
            }
            body:not(.sfx-pst-dark):not(.dark-theme) .sfx-pst-row a {
                color: #2563eb !important;
            }
            body:not(.sfx-pst-dark):not(.dark-theme) .sfx-pst-row a:hover {
                color: #1d4ed8 !important;
            }
            .sfx-pst-row-content {
                font-family: 'Roboto Mono', monospace;
                font-size: 13px;
                line-height: 1.5;
                word-break: break-all;
            }
            .sfx-pst-text-line {
                font-family: 'Roboto Mono', monospace;
                font-size: 13px;
                line-height: 1.5;
                color: rgba(255, 255, 255, 0.85);
                word-break: break-all;
                padding: 4px 8px;
            }
            .sfx-pst-checkbox-col {
                display: flex;
                align-items: center;
                justify-content: center;
                width: 24px;
                flex-shrink: 0;
            }

            /* Copy button & dropdown menu styles for paste pages */
            .sfx-bh-copy-dropdown-trigger {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                padding: 6px 14px;
                border-radius: 12px;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                background: rgba(255, 255, 255, 0.08) !important;
                border: 1px solid rgba(255, 255, 255, 0.1) !important;
                color: #ffffff !important;
                transition: all 0.2s cubic-bezier(0.25, 0.8, 0.25, 1);
                outline: none;
            }
            .sfx-bh-copy-dropdown-trigger:hover {
                background: rgba(255, 255, 255, 0.15) !important;
                border-color: rgba(255, 255, 255, 0.18) !important;
                transform: translateY(-0.5px) scale(1.02);
            }
            .sfx-bh-copy-dropdown-trigger svg {
                width: 12px !important;
                height: 12px !important;
                max-width: 12px !important;
                max-height: 12px !important;
                fill: currentColor !important;
            }
            .sfx-copy-dropdown-container {
                position: relative;
                display: inline-block;
            }
            .sfx-dropdown-arrow {
                width: 10px !important;
                height: 10px !important;
                max-width: 10px !important;
                max-height: 10px !important;
                margin-left: 2px;
                fill: currentColor !important;
                opacity: 0.8;
                transition: transform 0.2s ease;
            }
            .sfx-copy-dropdown-container.sfx-active .sfx-dropdown-arrow {
                transform: rotate(180deg);
            }
            .sfx-copy-dropdown-menu {
                position: absolute;
                top: calc(100% + 6px);
                right: 0;
                background: rgba(25, 25, 30, 0.95) !important;
                border: 1px solid rgba(255, 255, 255, 0.1) !important;
                border-radius: 12px;
                box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
                backdrop-filter: blur(20px) saturate(180%);
                -webkit-backdrop-filter: blur(20px) saturate(180%);
                padding: 4px;
                min-width: 150px;
                z-index: 1000;
                display: flex;
                flex-direction: column;
                gap: 2px;
                opacity: 0;
                transform: translateY(-8px) scale(0.95);
                pointer-events: none;
                transition: all 0.2s cubic-bezier(0.25, 0.8, 0.25, 1);
            }
            .sfx-copy-dropdown-menu.sfx-show {
                opacity: 1 !important;
                transform: translateY(0) scale(1) !important;
                pointer-events: auto !important;
            }
            .sfx-dropdown-item {
                display: flex;
                align-items: center;
                gap: 8px;
                padding: 8px 12px;
                border-radius: 8px;
                font-size: 12px;
                font-weight: 500;
                color: rgba(255, 255, 255, 0.9) !important;
                background: transparent !important;
                border: none !important;
                cursor: pointer;
                transition: background 0.15s ease, color 0.15s ease;
                white-space: nowrap;
                width: 100%;
                text-align: left;
                box-sizing: border-box;
            }
            .sfx-dropdown-item:hover {
                background: rgba(255, 255, 255, 0.08) !important;
                color: #ffffff !important;
            }
            .sfx-dropdown-item svg {
                width: 14px !important;
                height: 14px !important;
                max-width: 14px !important;
                max-height: 14px !important;
                fill: currentColor !important;
                opacity: 0.85;
            }
            .sfx-dropdown-divider {
                height: 1px;
                background: rgba(255, 255, 255, 0.08);
                margin: 2px 4px;
            }

            .sinflix-res-header {
                display: inline-flex;
                align-items: center;
                gap: 10px;
                font-weight: bold;
                margin: 8px 0;
            }
            .sinflix-copy-btn {
                background: #2a2b2c;
                color: #e8eaed;
                border: 1px solid #5f6368;
                padding: 4px 10px;
                border-radius: 4px;
                cursor: pointer;
                font-size: 11px;
                font-family: inherit;
                transition: all 0.2s;
            }
            .sinflix-copy-btn:hover {
                background: #1a73e8;
                border-color: #1a73e8;
                color: white;
            }


            /* --- FileDitch download circle --- */
            .sinflix-fd-dl-circle {
                display: inline-block;
                width: 13px;
                height: 13px;
                border-radius: 50%;
                background: #f97316;
                cursor: pointer;
                vertical-align: middle;
                margin-left: 4px;
                opacity: 0.55;
                transition: opacity 0.2s ease, transform 0.2s ease, background 0.2s ease;
                flex-shrink: 0;
            }
            .sinflix-fd-dl-circle:hover { opacity: 1; transform: scale(1.3); background: #fb923c; }
            .sinflix-fd-dl-circle.fd-loading {
                opacity: 0.35;
                cursor: wait;
                animation: fd-pulse 0.9s ease-in-out infinite alternate;
            }
            @keyframes fd-pulse {
                from { opacity: 0.25; transform: scale(0.85); }
                to   { opacity: 0.65; transform: scale(1.05); }
            }

            /* --- pst.moe Dark Mode --- */
            body.sfx-pst-dark,
            body.sfx-pst-dark *:not(#sfx-island-wrap):not(#sfx-island-wrap *):not(.sfx-notification):not(.sfx-notification *):not([class^="sfx-"]):not([class*=" sfx-"]):not([id^="sfx-"]):not([class^="sinflix-"]):not([class*=" sinflix-"]) {
                transition: none !important;
            }
            body.sfx-pst-dark {
                background: #0f0f13 !important;
                color: #d4d4d8 !important;
            }
            body.sfx-pst-dark *:not(#sfx-island-wrap):not(#sfx-island-wrap *):not(.sfx-notification):not(.sfx-notification *):not([class^="sfx-"]):not([class*=" sfx-"]):not([id^="sfx-"]):not([class^="sinflix-"]):not([class*=" sinflix-"]) {
                color: #d4d4d8;
                border-color: rgba(255,255,255,0.08);
            }
            body.sfx-pst-dark pre:not(.sfx-pst-processed),
            body.sfx-pst-dark code,
            body.sfx-pst-dark textarea {
                background: #18181b !important;
                color: #e4e4e7 !important;
                border-color: rgba(255,255,255,0.1) !important;
            }
            body.sfx-pst-dark pre.sfx-pst-processed {
                background: transparent !important;
                border: none !important;
                padding: 0 !important;
            }

            /* --- Hyperlink Colors --- */
            body a {
                color: #4b5563 !important; /* dark grey in light mode */
            }
            body a:visited {
                color: #555566 !important;
            }
            body a:hover {
                color: #1f2937 !important;
            }

            body.sfx-pst-dark a {
                color: #9ca3af !important; /* medium-dark grey in dark mode to remain readable */
            }
            body.sfx-pst-dark a:visited {
                color: #78716c !important;
            }
            body.sfx-pst-dark a:hover {
                color: #d1d5db !important;
            }
            body.sfx-pst-dark header,
            body.sfx-pst-dark nav,
            body.sfx-pst-dark footer,
            body.sfx-pst-dark .header,
            body.sfx-pst-dark .nav,
            body.sfx-pst-dark .footer {
                background: #111115 !important;
                border-color: rgba(255,255,255,0.06) !important;
            }
            body.sfx-pst-dark input:not([class^="sfx-"]):not([class*=" sfx-"]):not([id^="sfx-"]),
            body.sfx-pst-dark select:not([class^="sfx-"]):not([class*=" sfx-"]):not([id^="sfx-"]),
            body.sfx-pst-dark button:not(#sfx-island-wrap button):not([class^="sfx-"]):not([class*=" sfx-"]):not([id^="sfx-"]) {
                background: #27272a !important;
                color: #e4e4e7 !important;
                border-color: rgba(255,255,255,0.12) !important;
            }
            body.sfx-pst-dark .sinflix-res-header {
                color: #a3e635 !important;
            }
        `;

    // Floating notifications (global, works on rentry and pst.moe)
    baseCss += `
        /* --- Floating Notification --- */
        .sfx-notification {
            position: fixed;
            top: 20px;
            left: 50%;
            transform: translateX(-50%) translateZ(0);
            background: rgba(0, 0, 0, 0.9);
            color: white;
            padding: 12px 20px;
            border-radius: 8px;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
            z-index: 10005;
            font-family: "Segoe UI", Tahoma, Geneva, Verdana, sans-serif;
            font-size: 14px;
            opacity: 0;
            transition: opacity 0.3s ease, transform 0.3s ease;
            pointer-events: none;
            backdrop-filter: blur(10px);
            border: 1px solid rgba(255, 255, 255, 0.1);
            will-change: transform;
        }
        .sfx-notification.show {
            opacity: 1;
            transform: translateX(-50%) translateY(10px);
        }
        .sfx-notification.success {
            background: rgba(34, 139, 34, 0.9);
            border-color: rgba(34, 139, 34, 0.3);
        }
        .sfx-notification.error {
            background: rgba(220, 20, 60, 0.9);
            border-color: rgba(220, 20, 60, 0.3);
        }
        .sfx-notification.info {
            background: rgba(30, 144, 255, 0.9);
            border-color: rgba(30, 144, 255, 0.3);
        }

        /* Complete media viewer — Apple TV / Apple Music & macOS Liquid Glass with dynamic artwork palette. */
        #sfx-tmdb-modal-backdrop {
            --sfx-view-surface: #141417;
            --sfx-surface-rgb: 20, 20, 23;
            --sfx-surface-elevated: #1d1d21;
            --sfx-surface-dialog: #202025;
            --sfx-glow-a: rgba(255, 255, 255, 0.06);
            --sfx-glow-b: rgba(255, 255, 255, 0.03);
            --sfx-accent-rgb: 255, 255, 255;
            color-scheme: dark;
            inset: 0;
            margin: auto;
            width: min(1020px, calc(100vw - 40px));
            height: min(940px, calc(100dvh - 40px));
            max-width: none;
            max-height: none;
            border: 1px solid rgba(255, 255, 255, 0.16);
            border-radius: 28px;
            background: var(--sfx-view-surface);
            box-shadow: 0 38px 120px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.14);
            overscroll-behavior: contain;
            transition: background-color 0.5s ease;
            container: sfx-view / inline-size;
            font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI", sans-serif;
        }
        #sfx-tmdb-modal-backdrop[open] { display: block; }
        #sfx-tmdb-modal-backdrop::backdrop {
            background: rgba(0, 0, 0, 0.34);
            backdrop-filter: none;
            -webkit-backdrop-filter: none;
            overflow: hidden;
            overscroll-behavior: contain;
        }
        #sfx-tmdb-modal-backdrop #sfx-tmdb-modal-card {
            position: relative;
            min-height: 100%;
            background: var(--sfx-view-surface);
            background-image: none;
            isolation: isolate;
            transition: background-color 0.5s ease;
        }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-ambient-bg {
            position: absolute;
            inset: 0 0 auto 0;
            width: 100%;
            height: 440px;
            background-size: cover;
            background-position: center 22%;
            background-repeat: no-repeat;
            filter: none;
            transform: scale(1.02);
            opacity: 0;
            transition: opacity 0.55s ease, transform 0.65s cubic-bezier(0.16, 1, 0.3, 1);
            pointer-events: none;
            z-index: 1;
        }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-ambient-bg.sfx-active {
            opacity: 0.92;
            transform: scale(1);
        }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-ambient-bg.sfx-poster-fallback-bg {
            filter: blur(44px) saturate(160%) brightness(0.78);
            transform: scale(1.18);
            opacity: 0.78;
        }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-ambient-mesh {
            position: absolute;
            inset: 0 0 auto 0;
            width: 100%;
            height: 620px;
            pointer-events: none;
            z-index: 0;
            background:
                radial-gradient(ellipse 75% 58% at 18% 20%, var(--sfx-glow-a), transparent 70%),
                radial-gradient(ellipse 68% 55% at 86% 28%, var(--sfx-glow-b), transparent 72%);
            transition: background 0.5s ease;
        }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-ambient-overlay {
            position: absolute;
            inset: 0 0 auto 0;
            width: 100%;
            height: 460px;
            pointer-events: none;
            z-index: 2;
            background: linear-gradient(
                180deg,
                rgba(var(--sfx-surface-rgb), 0.14) 0%,
                rgba(var(--sfx-surface-rgb), 0.04) 28%,
                rgba(var(--sfx-surface-rgb), 0.34) 58%,
                rgba(var(--sfx-surface-rgb), 0.84) 84%,
                var(--sfx-view-surface) 100%
            );
        }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-scroll-layer { overflow-x: clip; scroll-behavior: smooth; scrollbar-width: thin; scrollbar-color: rgba(255, 255, 255, 0.22) transparent; }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-header {
            position: sticky;
            top: 0;
            z-index: 40;
            display: block;
            padding: max(12px, env(safe-area-inset-top)) 18px 8px;
            border: 0;
            background: transparent;
            backdrop-filter: none;
            -webkit-backdrop-filter: none;
            pointer-events: none;
        }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-header-bar {
            display: flex;
            align-items: center;
            gap: 10px;
            min-height: 50px;
            padding: 6px 8px;
            border-radius: 999px;
            border: 1px solid transparent;
            background: transparent;
            box-shadow: none;
            backdrop-filter: none;
            -webkit-backdrop-filter: none;
            pointer-events: auto;
            transition: background-color 0.26s ease, border-color 0.26s ease, box-shadow 0.26s ease, backdrop-filter 0.26s ease;
        }
        #sfx-tmdb-modal-backdrop.sfx-header-scrolled .sfx-tmdb-header-bar {
            background: rgba(var(--sfx-surface-rgb), 0.72);
            backdrop-filter: blur(36px) saturate(210%);
            -webkit-backdrop-filter: blur(36px) saturate(210%);
            border-color: rgba(255, 255, 255, 0.18);
            box-shadow: 0 12px 36px rgba(0, 0, 0, 0.44), inset 0 1px 0 rgba(255, 255, 255, 0.24);
        }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-header-actions { display: contents; }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-title-group { flex: 1; min-width: 0; visibility: hidden; order: 0; display: flex; align-items: center; gap: 6px; padding-inline: 2px; }
        #sfx-tmdb-modal-backdrop.sfx-header-scrolled .sfx-tmdb-title-group,
        #sfx-tmdb-modal-backdrop.sfx-actor-mode.sfx-header-scrolled .sfx-tmdb-title-group { visibility: visible; }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-title,
        #sfx-tmdb-modal-backdrop #sfx-media-hero-title { cursor: pointer; transition: opacity 0.16s ease; }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-title:hover,
        #sfx-tmdb-modal-backdrop #sfx-media-hero-title:hover { opacity: 0.84; }
        #sfx-tmdb-modal-backdrop #sfx-tmdb-close { order: -3; }
        #sfx-tmdb-modal-backdrop #sfx-tmdb-back-btn { order: -2; }
        #sfx-tmdb-modal-backdrop .sfx-view-more { order: 2; flex: 0 0 auto; }
        #sfx-tmdb-modal-backdrop :is(.sfx-view-control, #sfx-tmdb-close, #sfx-tmdb-back-btn) {
            display: grid; place-items: center; width: 36px; height: 36px; min-width: 36px;
            padding: 0; border: 1px solid rgba(255, 255, 255, 0.18); border-radius: 50%;
            background: rgba(18, 18, 22, 0.52);
            backdrop-filter: blur(24px) saturate(180%);
            -webkit-backdrop-filter: blur(24px) saturate(180%);
            box-shadow: 0 4px 16px rgba(0, 0, 0, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.22);
            color: rgba(255, 255, 255, 0.94);
            cursor: pointer; list-style: none;
            transition: background-color 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease, transform 0.14s ease;
        }
        #sfx-tmdb-modal-backdrop.sfx-header-scrolled :is(.sfx-view-control, #sfx-tmdb-close, #sfx-tmdb-back-btn) {
            background: rgba(255, 255, 255, 0.08);
            border-color: rgba(255, 255, 255, 0.14);
            box-shadow: none;
            backdrop-filter: none;
            -webkit-backdrop-filter: none;
        }
        @media (pointer: coarse) {
            #sfx-tmdb-modal-backdrop :is(.sfx-view-control, #sfx-tmdb-close, #sfx-tmdb-back-btn) {
                width: 42px; height: 42px; min-width: 42px;
            }
        }
        #sfx-tmdb-modal-backdrop #sfx-tmdb-all-seasons-btn {
            order: -1;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            width: auto;
            min-width: 0;
            height: 36px;
            padding: 0 14px;
            border-radius: 999px;
            font-size: 12.5px;
            font-weight: 600;
            white-space: nowrap;
            flex-shrink: 0;
        }
        #sfx-tmdb-modal-backdrop #sfx-tmdb-all-seasons-btn svg {
            width: 15px;
            height: 15px;
            fill: none;
            stroke: currentColor;
            stroke-width: 1.9;
            stroke-linecap: round;
            stroke-linejoin: round;
            flex-shrink: 0;
        }
        #sfx-tmdb-modal-backdrop.sfx-loading #sfx-tmdb-all-seasons-btn,
        #sfx-tmdb-modal-backdrop.sfx-actor-mode #sfx-tmdb-all-seasons-btn {
            display: none !important;
        }
        @media (pointer: coarse) {
            #sfx-tmdb-modal-backdrop #sfx-tmdb-all-seasons-btn { height: 42px; padding: 0 16px; }
        }
        @container sfx-view (max-width: 600px) {
            #sfx-tmdb-modal-backdrop #sfx-tmdb-all-seasons-btn { padding: 0 10px; font-size: 12px; }
        }
        #sfx-tmdb-modal-backdrop .sfx-view-control::-webkit-details-marker { display: none; }
        #sfx-tmdb-modal-backdrop :is(.sfx-view-control, #sfx-tmdb-close, #sfx-tmdb-back-btn):hover {
            background: rgba(255, 255, 255, 0.16);
            border-color: rgba(255, 255, 255, 0.26);
            transform: none;
        }
        #sfx-tmdb-modal-backdrop :is(.sfx-view-control, #sfx-tmdb-close, #sfx-tmdb-back-btn):active {
            transform: scale(0.94);
        }
        #sfx-tmdb-modal-backdrop :is(.sfx-view-control, #sfx-tmdb-back-btn) svg {
            width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round;
        }
        #sfx-tmdb-modal-backdrop #sfx-tmdb-close svg { width: 17px; height: 17px; fill: currentColor; }
        #sfx-tmdb-modal-backdrop :is(button, summary, a, [role="button"]):focus,
        #sfx-tmdb-modal-backdrop :is(button, summary, a, [role="button"]):focus-visible,
        .sfx-drama-title:focus,
        .sfx-drama-title:focus-visible { outline: none !important; }
        #sfx-tmdb-modal-backdrop .sfx-view-menu {
            position: fixed; inset: auto; margin: 0; padding: 5px; z-index: 110;
            box-sizing: border-box; width: min(192px, 100vw - 16px); max-height: calc(100dvh - 16px); overflow: auto;
            background: rgba(38, 38, 42, .89); color: #f5f5f7;
            -webkit-backdrop-filter: blur(28px) saturate(160%);
            backdrop-filter: blur(28px) saturate(160%);
            border: 1px solid rgba(255,255,255,.22); border-radius: 12px;
            box-shadow: 0 0 0 1px #0004, 0 4px 10px #0002, 0 14px 36px #0005;
        }
        #sfx-tmdb-modal-backdrop .sfx-view-menu[hidden] { display: none; }
        #sfx-tmdb-modal-backdrop .sfx-view-menu.sfx-menu-open { display: block; }
        #sfx-tmdb-modal-backdrop.sfx-actor-mode #sfx-view-downloads { display: none; }
        #sfx-tmdb-modal-backdrop .sfx-view-menu button {
            display: flex; align-items: center; gap: 9px; box-sizing: border-box; width: 100%;
            min-height: 30px; padding: 5px 9px; text-align: left; color: inherit;
            font: 400 13px/1.35 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
            background: none; border: 0; border-radius: 6px; cursor: pointer;
        }
        #sfx-tmdb-modal-backdrop .sfx-view-menu button svg {
            flex: none; width: 16px; height: 16px; fill: none; stroke: currentColor;
            stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round;
        }
        #sfx-tmdb-modal-backdrop .sfx-view-menu [role="separator"] { height: 1px; margin: 4px 8px; background: #ffffff29; }
        #sfx-tmdb-modal-backdrop .sfx-view-menu button:is(:hover, :focus-visible) { background: #086ad8; color: white; }
        #sfx-tmdb-modal-backdrop .sfx-view-menu button:active { background: #0056b5; color: white; }
        @media (pointer: coarse) {
            #sfx-tmdb-modal-backdrop .sfx-view-menu button { min-height: 44px; }
        }
        #sfx-tmdb-modal-backdrop .sfx-view-toast {
            position: absolute; top: 16px; left: 50%; transform: translateX(-50%);
            max-width: calc(100% - 200px); padding: 8px 16px;
            border: 1px solid rgba(255, 255, 255, 0.22);
            border-radius: 999px;
            background: rgba(24, 24, 28, 0.84);
            backdrop-filter: blur(22px) saturate(180%);
            -webkit-backdrop-filter: blur(22px) saturate(180%);
            color: #fff; font-size: 13px; font-weight: 500; text-align: center;
            pointer-events: none;
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
        }
        #sfx-tmdb-modal-backdrop .sfx-view-toast:empty { display: none; }
        #sfx-tmdb-modal-backdrop .sfx-view-toast[data-tone="success"]::before { content: '✓'; color: #30d158; margin-right: 8px; }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-divider { display: none; }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-scroll-body { position: relative; z-index: 3; max-width: 100%; padding: 108px 36px 44px; gap: 30px; box-sizing: border-box; }
        #sfx-tmdb-modal-backdrop.sfx-actor-mode .sfx-tmdb-scroll-body { padding-top: 40px; }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-content { gap: 30px; animation: sfxViewReveal 0.3s cubic-bezier(0.22, 1, 0.36, 1); }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-person-view { animation: sfxViewReveal 0.3s cubic-bezier(0.22, 1, 0.36, 1); }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-section {
            border-top: 1px solid rgba(255, 255, 255, 0.08);
            padding-top: 24px;
            margin-top: 0;
        }
        #sfx-tmdb-modal-backdrop .sfx-media-hero-card { border: 0; border-radius: 0; box-shadow: none; background: none; overflow: visible; opacity: 1; transform: none; }
        #sfx-tmdb-modal-backdrop .sfx-media-hero-bg,
        #sfx-tmdb-modal-backdrop .sfx-media-hero-overlay { display: none; }
        #sfx-tmdb-modal-backdrop .sfx-media-hero-body { display: grid; grid-template-columns: 185px minmax(0, 1fr); gap: 18px 32px; padding: 0; align-items: end; }
        #sfx-tmdb-modal-backdrop .sfx-media-poster-wrap {
            grid-column: 1; grid-row: 1 / span 3; width: 100%; height: auto; aspect-ratio: 2 / 3;
            border-radius: 16px; border: 1px solid rgba(255, 255, 255, 0.2);
            background: linear-gradient(145deg, rgba(255, 255, 255, 0.12), rgba(0, 0, 0, 0.52));
            box-shadow: 0 24px 52px rgba(0, 0, 0, 0.55); position: relative;
        }
        #sfx-tmdb-modal-backdrop .sfx-media-poster-fallback { position: absolute; inset: 0; display: grid; place-items: center; padding: 20px; color: rgba(255, 255, 255, 0.34); background: transparent; pointer-events: none; opacity: 0; transition: opacity 0.2s ease; }
        #sfx-tmdb-modal-backdrop .sfx-media-poster-fallback svg { width: 42px; height: 42px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
        #sfx-tmdb-modal-backdrop .sfx-media-poster-wrap.sfx-img-empty .sfx-media-poster-fallback { opacity: 1; }
        #sfx-tmdb-modal-backdrop .sfx-media-poster-img { position: relative; z-index: 1; border-radius: 15px; width: 100%; height: 100%; object-fit: cover; }
        #sfx-tmdb-modal-backdrop .sfx-media-details { display: contents; text-align: left; }
        #sfx-tmdb-modal-backdrop .sfx-media-details > * { grid-column: 2; min-width: 0; }
        #sfx-tmdb-modal-backdrop .sfx-media-title-row { align-self: end; justify-content: flex-start; gap: 6px 12px; margin-top: 0; align-items: baseline; flex-wrap: wrap; }
        #sfx-tmdb-modal-backdrop .sfx-media-main-title { font-size: 34px; font-weight: 700; line-height: 1.1; letter-spacing: -0.025em; color: #ffffff; text-wrap: balance; overflow-wrap: anywhere; text-shadow: 0 2px 14px rgba(0, 0, 0, 0.35); }
        #sfx-tmdb-modal-backdrop .sfx-media-release-year { font-size: 24px; font-weight: 400; color: rgba(255, 255, 255, 0.58); letter-spacing: -0.015em; }
        #sfx-tmdb-modal-backdrop .sfx-media-meta-line { font-size: 14.5px; font-weight: 500; line-height: 1.5; color: rgba(255, 255, 255, 0.78); }
        #sfx-tmdb-modal-backdrop .sfx-media-chips { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 10px; }
        #sfx-tmdb-modal-backdrop .sfx-media-chips span {
            padding: 4px 11px;
            background: rgba(255, 255, 255, 0.1);
            border: 1px solid rgba(255, 255, 255, 0.14);
            backdrop-filter: blur(16px);
            -webkit-backdrop-filter: blur(16px);
            border-radius: 999px;
            font-size: 12px;
            font-weight: 600;
            color: rgba(255, 255, 255, 0.92);
        }
        #sfx-tmdb-modal-backdrop .sfx-media-scores-actions-row { align-self: start; display: flex; flex-wrap: wrap; overflow: visible; gap: 10px; padding: 2px 0 4px; align-items: stretch; }
        #sfx-tmdb-modal-backdrop .sfx-hero-search-actions { display: none; }
        #sfx-tmdb-modal-backdrop :is(.sfx-user-score-wrap, .sfx-hero-score-badge) {
            background: rgba(255, 255, 255, 0.07) !important;
            border: 1px solid rgba(255, 255, 255, 0.13) !important;
            backdrop-filter: blur(16px);
            -webkit-backdrop-filter: blur(16px);
            border-radius: 14px;
            padding: 7px 14px;
            min-height: 56px;
            box-sizing: border-box;
            display: inline-flex;
            align-items: center;
            gap: 10px;
            transition: background-color 0.18s ease, border-color 0.18s ease, transform 0.16s ease;
        }
        #sfx-tmdb-modal-backdrop :is(.sfx-user-score-wrap, .sfx-hero-score-badge):hover {
            background: rgba(255, 255, 255, 0.13) !important;
            border-color: rgba(255, 255, 255, 0.24) !important;
            transform: translateY(-1px);
        }
        #sfx-tmdb-modal-backdrop .sfx-user-score-circle { width: 42px; height: 42px; background: rgba(0, 0, 0, 0.35); box-shadow: none; }
        #sfx-tmdb-modal-backdrop .sfx-user-score-svg { width: 42px; height: 42px; transform: none; }
        #sfx-tmdb-modal-backdrop .sfx-user-score-val { font-size: 13px; font-weight: 700; }
        #sfx-tmdb-modal-backdrop .sfx-user-score-val .sfx-score-pct { font-size: 9px; }
        #sfx-tmdb-modal-backdrop .sfx-user-score-lbl { font-size: 11px; font-weight: 500; line-height: 1.3; color: rgba(255, 255, 255, 0.78); }
        #sfx-tmdb-modal-backdrop .sfx-hero-score-val { font-size: 16px; font-weight: 700; color: #fff; }
        #sfx-tmdb-modal-backdrop .sfx-rating-source { font-size: 10.5px; color: rgba(255, 255, 255, 0.65); font-weight: 500; }
        #sfx-tmdb-modal-backdrop .sfx-view-actions { grid-column: 1 / -1; display: flex; align-items: center; flex-wrap: wrap; gap: 10px; margin-block: 10px 6px; }
        #sfx-tmdb-modal-backdrop .sfx-view-action {
            display: inline-flex; align-items: center; justify-content: center; gap: 8px;
            height: 44px; min-height: 44px; padding: 0 18px; border-radius: 999px;
            border: 1px solid rgba(255, 255, 255, 0.16);
            background: rgba(255, 255, 255, 0.1);
            backdrop-filter: blur(20px) saturate(160%);
            -webkit-backdrop-filter: blur(20px) saturate(160%);
            color: #ffffff;
            font: 600 13.5px/1 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
            cursor: pointer; text-decoration: none;
            transition: background-color 0.18s ease, border-color 0.18s ease, transform 0.14s ease;
        }
        #sfx-tmdb-modal-backdrop .sfx-view-action:hover { background: rgba(255, 255, 255, 0.18); border-color: rgba(255, 255, 255, 0.3); }
        #sfx-tmdb-modal-backdrop .sfx-view-action:active { transform: scale(0.97); }
        #sfx-tmdb-modal-backdrop .sfx-view-action svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
        #sfx-tmdb-modal-backdrop .sfx-view-play {
            order: -1;
            width: auto;
            height: 44px;
            padding: 0 22px;
            border: 0;
            border-radius: 999px;
            background: #ffffff;
            color: #0e0e11;
            font-weight: 650;
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.34);
        }
        #sfx-tmdb-modal-backdrop .sfx-view-play:hover { background: rgba(255, 255, 255, 0.88); transform: translateY(-1px); box-shadow: 0 10px 28px rgba(0, 0, 0, 0.38); }
        #sfx-tmdb-modal-backdrop .sfx-view-play:active { transform: scale(0.97); }
        #sfx-tmdb-modal-backdrop .sfx-view-play svg { width: 17px; height: 17px; fill: currentColor; stroke: none; }
        #sfx-tmdb-modal-backdrop .sfx-view-play span { display: inline; font-size: 13.5px; letter-spacing: -0.01em; }
        #sfx-tmdb-modal-backdrop .sfx-view-action:disabled { opacity: .45; cursor: wait; }
        #sfx-tmdb-modal-backdrop .sfx-view-action[aria-disabled="true"] { opacity: .5; }
        #sfx-tmdb-modal-backdrop :is(.sfx-tmdb-trailer-modal-backdrop, .sfx-tmdb-bio-modal-backdrop, .sfx-tmdb-episode-modal-backdrop, .sfx-tmdb-image-modal-backdrop) { width: 100%; height: 100%; }
        #sfx-tmdb-modal-backdrop :is(.sfx-tmdb-trailer-modal-card, .sfx-tmdb-bio-modal-card, .sfx-tmdb-episode-modal-card) { max-width: calc(100% - 32px); max-height: calc(100% - 32px); }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-image-modal-card { max-width: calc(100% - 48px); max-height: calc(100% - 48px); }
        #sfx-tmdb-modal-backdrop .sfx-media-tagline {
            grid-column: 1 / -1;
            font-style: italic;
            font-size: 14.5px;
            color: rgba(var(--sfx-accent-rgb), 0.88);
            margin-top: 2px;
        }
        #sfx-tmdb-modal-backdrop .sfx-media-overview-wrap,
        #sfx-tmdb-modal-backdrop .sfx-media-crew { grid-column: 1 / -1; }
        #sfx-tmdb-modal-backdrop .sfx-media-overview-wrap { gap: 8px; }
        #sfx-tmdb-modal-backdrop .sfx-media-overview-heading { font-size: 20px; font-weight: 700; letter-spacing: -0.02em; color: #fff; margin: 0; }
        #sfx-tmdb-modal-backdrop .sfx-media-overview-text { font-size: 15px; line-height: 1.65; color: rgba(255, 255, 255, 0.8); text-wrap: pretty; max-width: 78ch; margin: 0; }
        #sfx-tmdb-modal-backdrop :is(.sfx-media-more-btn, .sfx-bio-more-btn) {
            appearance: none; background: transparent !important; border: 0 !important;
            box-shadow: none !important; border-radius: 0; padding: 0 0 0 4px;
            text-transform: none; color: rgb(var(--sfx-accent-rgb)); font: inherit; font-weight: 600; letter-spacing: 0; cursor: pointer;
        }
        #sfx-tmdb-modal-backdrop :is(.sfx-media-more-btn, .sfx-bio-more-btn):focus-visible { outline: none; text-decoration: underline; text-underline-offset: 3px; }
        #sfx-tmdb-modal-backdrop .sfx-overview-full { display: none; }
        #sfx-tmdb-modal-backdrop .sfx-media-crew { margin-top: 4px; padding-top: 0; border: 0; gap: 18px; flex-wrap: wrap; }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-section-title { font-size: 21px; font-weight: 700; letter-spacing: -0.022em; text-transform: none; color: #fff; opacity: 1; }
        #sfx-tmdb-modal-backdrop .sfx-trailers-section-count,
        #sfx-tmdb-modal-backdrop .sfx-season-section-count,
        #sfx-tmdb-modal-backdrop .sfx-episodes-section-count,
        #sfx-tmdb-modal-backdrop .sfx-rec-section-count {
            font-size: 13px; font-weight: 500; color: rgba(255, 255, 255, 0.5); margin-left: 6px;
        }
        #sfx-tmdb-modal-backdrop .sfx-crew-member { flex-direction: row; align-items: baseline; gap: 8px; }
        #sfx-tmdb-modal-backdrop .sfx-crew-name { font-size: 14px; font-weight: 600; color: rgba(255, 255, 255, 0.94); }
        #sfx-tmdb-modal-backdrop .sfx-crew-job { font-size: 13.5px; color: rgba(255, 255, 255, 0.55); }

        /* Trailers & Videos Shelf (Apple TV Style) */
        #sfx-tmdb-modal-backdrop .sfx-tmdb-trailers-scroll-container {
            overflow-x: auto;
            overflow-y: hidden;
            scrollbar-width: thin;
            padding: 4px 0 10px;
            -webkit-overflow-scrolling: touch;
        }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-trailers-list {
            display: flex;
            gap: 16px;
            align-items: stretch;
        }
        #sfx-tmdb-modal-backdrop .sfx-trailer-card {
            flex: 0 0 264px;
            display: flex;
            flex-direction: column;
            gap: 9px;
            cursor: pointer;
            outline: none;
            transition: transform 0.2s cubic-bezier(0.25, 0.8, 0.25, 1);
        }
        #sfx-tmdb-modal-backdrop .sfx-trailer-card:hover {
            transform: translateY(-2px);
        }
        #sfx-tmdb-modal-backdrop .sfx-trailer-thumb-wrap {
            position: relative;
            width: 100%;
            aspect-ratio: 16 / 9;
            border-radius: 14px;
            overflow: hidden;
            background: rgba(255, 255, 255, 0.06);
            border: 1px solid rgba(255, 255, 255, 0.14);
            box-shadow: 0 10px 26px rgba(0, 0, 0, 0.36);
        }
        #sfx-tmdb-modal-backdrop .sfx-trailer-thumb {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
            transition: transform 0.28s ease;
        }
        #sfx-tmdb-modal-backdrop .sfx-trailer-card:hover .sfx-trailer-thumb {
            transform: scale(1.04);
        }
        #sfx-tmdb-modal-backdrop .sfx-trailer-type-pill {
            position: absolute;
            top: 9px;
            left: 9px;
            padding: 3px 9px;
            border-radius: 999px;
            background: rgba(14, 14, 18, 0.68);
            backdrop-filter: blur(12px);
            -webkit-backdrop-filter: blur(12px);
            border: 1px solid rgba(255, 255, 255, 0.18);
            color: rgba(255, 255, 255, 0.94);
            font-size: 11px;
            font-weight: 600;
            letter-spacing: 0.01em;
        }
        #sfx-tmdb-modal-backdrop .sfx-trailer-play-badge {
            position: absolute;
            inset: 50% auto auto 50%;
            transform: translate(-50%, -50%);
            width: 48px;
            height: 48px;
            border-radius: 50%;
            display: grid;
            place-items: center;
            background: rgba(18, 18, 22, 0.62);
            backdrop-filter: blur(18px) saturate(180%);
            -webkit-backdrop-filter: blur(18px) saturate(180%);
            border: 1px solid rgba(255, 255, 255, 0.28);
            color: #ffffff;
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.42);
            transition: transform 0.2s ease, background-color 0.2s ease;
        }
        #sfx-tmdb-modal-backdrop .sfx-trailer-play-badge svg {
            width: 20px;
            height: 20px;
            fill: currentColor;
            margin-left: 2px;
        }
        #sfx-tmdb-modal-backdrop .sfx-trailer-card:hover .sfx-trailer-play-badge {
            transform: translate(-50%, -50%) scale(1.08);
            background: rgba(255, 255, 255, 0.92);
            color: #0e0e11;
        }
        #sfx-tmdb-modal-backdrop .sfx-trailer-info {
            display: flex;
            flex-direction: column;
            gap: 3px;
            padding: 0 2px;
            min-width: 0;
        }
        #sfx-tmdb-modal-backdrop .sfx-trailer-title {
            font-size: 13.5px;
            font-weight: 600;
            color: rgba(255, 255, 255, 0.95);
            line-height: 1.3;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
        }
        #sfx-tmdb-modal-backdrop .sfx-trailer-meta {
            font-size: 12px;
            color: rgba(255, 255, 255, 0.56);
        }

        /* Circular Apple TV+ Cast Portraits */
        #sfx-tmdb-modal-backdrop .sfx-tmdb-cast-item { min-width: 96px; max-width: 96px; }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-cast-photo {
            width: 92px; height: 92px; border-radius: 50% !important;
            border: 1px solid rgba(255, 255, 255, 0.16);
            box-shadow: 0 8px 20px rgba(0, 0, 0, 0.35);
            background-image: linear-gradient(145deg, rgba(255, 255, 255, 0.1), rgba(0, 0, 0, 0.48));
        }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-cast-char { color: rgba(255, 255, 255, 0.56); }

        /* Clip the portrait at the wrapper so host-page image styles cannot square it off. */
        #sfx-tmdb-modal-backdrop .sfx-person-photo-wrap {
            position: relative; width: 140px; height: 140px; aspect-ratio: 1;
            flex: 0 0 140px; border-radius: 50%; overflow: hidden;
            border: 1px solid rgba(255, 255, 255, 0.22); box-sizing: border-box;
            background: rgba(255, 255, 255, 0.08); box-shadow: 0 14px 34px rgba(0, 0, 0, 0.42);
        }
        #sfx-tmdb-modal-backdrop .sfx-person-photo {
            position: absolute; inset: 0; display: block;
            width: 100%; height: 100%; min-width: 0; max-width: none;
            border: 0; border-radius: 50%; box-shadow: none;
            object-fit: cover; object-position: center 20%;
        }
        #sfx-tmdb-modal-backdrop .sfx-person-avatar-fallback {
            position: absolute; inset: 0; display: grid; place-items: center;
            background: linear-gradient(145deg, var(--sfx-glow-a), rgba(0, 0, 0, 0.4));
            color: #fff; font-size: 42px; font-weight: 600;
        }
        #sfx-tmdb-modal-backdrop .sfx-view-details {
            margin: 0;
            border: 1px solid rgba(255, 255, 255, 0.1);
            border-radius: 18px;
            background: rgba(255, 255, 255, 0.04);
            backdrop-filter: blur(16px);
            -webkit-backdrop-filter: blur(16px);
        }
        #sfx-tmdb-modal-backdrop .sfx-view-details div { display: grid; grid-template-columns: minmax(100px, 1fr) minmax(0, 2fr); gap: 24px; padding: 14px 20px; }
        #sfx-tmdb-modal-backdrop .sfx-view-details div + div { border-top: 1px solid rgba(255, 255, 255, 0.08); }
        #sfx-tmdb-modal-backdrop .sfx-view-details dt { color: rgba(255, 255, 255, 0.56); font-size: 13.5px; }
        #sfx-tmdb-modal-backdrop .sfx-view-details dd { margin: 0; text-align: right; color: rgba(255, 255, 255, 0.94); font-size: 13.5px; overflow-wrap: anywhere; }
        #sfx-tmdb-modal-backdrop .sfx-text-dialog {
            position: fixed; inset: 0; margin: auto; padding: 0;
            box-sizing: border-box;
            width: min(640px, calc(100vw - 40px)); max-width: none;
            height: fit-content; max-height: calc(100dvh - 48px); overflow: auto;
            border: 1px solid rgba(255, 255, 255, 0.18); border-radius: 24px;
            background: var(--sfx-surface-dialog, #202025);
            backdrop-filter: blur(32px) saturate(180%);
            -webkit-backdrop-filter: blur(32px) saturate(180%);
            color: #f5f5f7; box-shadow: 0 28px 80px rgba(0, 0, 0, 0.62); overscroll-behavior: contain;
            font: 400 15.5px/1.7 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
        }
        #sfx-tmdb-modal-backdrop .sfx-text-dialog::backdrop {
            background: rgba(0, 0, 0, 0.55); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
            overflow: hidden; overscroll-behavior: contain;
        }
        #sfx-tmdb-modal-backdrop .sfx-text-card { position: relative; padding: 28px; }
        #sfx-tmdb-modal-backdrop .sfx-text-dialog .sfx-tmdb-bio-close { position: relative; top: auto; left: auto; width: 40px; height: 40px; margin-bottom: 16px; }
        #sfx-tmdb-modal-backdrop .sfx-text-dialog .sfx-tmdb-bio-title { margin: 0 0 14px; font-size: 24px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.25; overflow-wrap: anywhere; }
        #sfx-tmdb-modal-backdrop .sfx-text-dialog .sfx-tmdb-bio-content { max-height: none; overflow: visible; padding: 0; font-size: 15.5px; line-height: 1.72; color: rgba(255, 255, 255, 0.86); overflow-wrap: anywhere; }
        #sfx-tmdb-modal-backdrop .sfx-media-dialog {
            position: fixed; inset: 0; margin: auto; padding: 0; box-sizing: border-box;
            width: min(680px, calc(100vw - 32px)); max-width: none; height: fit-content;
            max-height: calc(100dvh - 40px); overflow: auto; overscroll-behavior: contain;
            border: 1px solid rgba(255, 255, 255, 0.18); border-radius: 24px;
            background: var(--sfx-surface-dialog, #202025);
            color: #f5f5f7;
            box-shadow: 0 28px 80px rgba(0, 0, 0, 0.62);
            font: 400 15px/1.65 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
        }
        #sfx-tmdb-modal-backdrop .sfx-media-dialog::backdrop { background: rgba(0, 0, 0, 0.58); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); overflow: hidden; overscroll-behavior: contain; }
        #sfx-tmdb-modal-backdrop .sfx-media-close {
            display: grid; place-items: center; flex: 0 0 40px; width: 40px; height: 40px; padding: 0;
            border: 1px solid rgba(255, 255, 255, 0.24); border-radius: 50%;
            background: rgba(18, 18, 22, 0.62); backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px);
            color: #fff; cursor: pointer;
        }
        #sfx-tmdb-modal-backdrop .sfx-media-close svg { width: 18px; height: 18px; fill: currentColor; }
        #sfx-tmdb-modal-backdrop .sfx-episode-dialog .sfx-media-close { position: absolute; top: 16px; right: 16px; z-index: 2; }
        #sfx-tmdb-modal-backdrop .sfx-episode-dialog .sfx-ep-modal-banner { height: 240px; border-radius: 0; }
        #sfx-tmdb-modal-backdrop .sfx-episode-dialog .sfx-ep-modal-banner-gradient { background: linear-gradient(0deg, var(--sfx-surface-dialog, #202025), transparent 55%); }
        #sfx-tmdb-modal-backdrop .sfx-episode-dialog .sfx-ep-modal-scroll { overflow: visible; padding: 20px 26px 24px; }
        #sfx-tmdb-modal-backdrop .sfx-episode-dialog .sfx-ep-modal-pill { background: rgba(255, 255, 255, 0.1); border: 1px solid rgba(255, 255, 255, 0.16); color: rgba(255, 255, 255, 0.92); text-transform: none; font-size: 12px; letter-spacing: 0; }
        #sfx-tmdb-modal-backdrop .sfx-episode-dialog .sfx-ep-modal-title { font-size: 26px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.25; margin-block: 14px; overflow-wrap: anywhere; }
        #sfx-tmdb-modal-backdrop .sfx-episode-dialog .sfx-ep-modal-meta-row { gap: 8px 18px; color: rgba(255, 255, 255, 0.72); flex-wrap: wrap; }
        #sfx-tmdb-modal-backdrop .sfx-episode-dialog .sfx-ep-modal-desc-heading { font-size: 18px; text-transform: none; letter-spacing: 0; color: #fff; margin-block: 22px 8px; }
        #sfx-tmdb-modal-backdrop .sfx-episode-dialog .sfx-ep-modal-desc { font-size: 15px; line-height: 1.72; color: rgba(255, 255, 255, 0.85); margin: 0; }
        #sfx-tmdb-modal-backdrop .sfx-episode-dialog .sfx-ep-modal-footer { padding: 18px 26px; border-top: 1px solid rgba(255, 255, 255, 0.1); background: none; gap: 12px; }
        #sfx-tmdb-modal-backdrop .sfx-media-dialog button:disabled { cursor: default; }
        #sfx-tmdb-modal-backdrop .sfx-image-dialog { width: min(900px, calc(100vw - 32px)); }
        #sfx-tmdb-modal-backdrop .sfx-image-toolbar { display: flex; align-items: center; gap: 16px; padding: 16px 20px; }
        #sfx-tmdb-modal-backdrop .sfx-image-toolbar h3 { margin: 0; font-size: 20px; color: #fff; }
        #sfx-tmdb-modal-backdrop .sfx-image-counter { margin-left: auto; color: rgba(255, 255, 255, 0.65); font-variant-numeric: tabular-nums; }
        #sfx-tmdb-modal-backdrop .sfx-image-stage { padding: 0 16px; }
        #sfx-tmdb-modal-backdrop .sfx-image-stage img { display: block; width: 100%; height: auto; max-height: calc(100dvh - 240px); object-fit: contain; border-radius: 14px; background: rgba(0, 0, 0, 0.35); }
        #sfx-tmdb-modal-backdrop .sfx-image-footer { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 10px; padding: 16px; }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-gallery-container { border: 0; background: none; overflow: visible; }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-gallery { padding: 4px 0 12px; gap: 14px; }
        #sfx-tmdb-modal-backdrop .sfx-gallery-button { display: block; flex: 0 0 min(280px, 70vw); padding: 0; border: 0; border-radius: 14px; background: transparent; cursor: zoom-in; }
        #sfx-tmdb-modal-backdrop .sfx-gallery-button img { display: block; width: 100%; height: auto; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 14px; box-sizing: border-box; border: 1px solid rgba(255, 255, 255, 0.14); }
        #sfx-tmdb-modal-backdrop .sfx-download-summary { margin: -4px 0 16px; color: rgba(255, 255, 255, 0.66); font-size: 13.5px; }
        #sfx-tmdb-modal-backdrop .sfx-download-sources { display: grid; grid-template-columns: repeat(auto-fill, minmax(265px, 1fr)); align-items: stretch; gap: 10px; width: 100%; }
        #sfx-tmdb-modal-backdrop .sfx-download-locate-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 12px; }
        .entry-text article .sfx-listing-highlight { background: rgba(140, 190, 255, 0.22) !important; outline: 2px solid rgba(140, 190, 255, 0.78); outline-offset: 3px; border-radius: 3px; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
        #sfx-tmdb-modal-backdrop .sfx-download-source { display: inline-flex; align-items: center; box-sizing: border-box; gap: 8px; min-height: 36px; padding: 7px 14px; border: 1px solid rgba(255, 255, 255, 0.15); border-radius: 999px; background: rgba(255, 255, 255, 0.06); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); color: rgba(255, 255, 255, 0.88); font-size: 12.5px; font-weight: 550; line-height: 1.3; text-decoration: none; overflow-wrap: anywhere; transition: background-color 0.16s ease, border-color 0.16s ease; }
        #sfx-tmdb-modal-backdrop .sfx-download-source:hover { background: rgba(255, 255, 255, 0.14); border-color: rgba(255, 255, 255, 0.28); color: #fff; }
        #sfx-tmdb-modal-backdrop .sfx-download-source svg { flex: 0 0 14px; width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
        @media (pointer: coarse) { #sfx-tmdb-modal-backdrop .sfx-download-source { min-height: 44px; } }
        #sfx-tmdb-modal-backdrop .sfx-download-option { display: flex; align-items: center; gap: 12px; min-width: 0; padding: 13px 14px; border: 1px solid rgba(255, 255, 255, 0.13); border-radius: 15px; background: rgba(255, 255, 255, 0.06); backdrop-filter: blur(18px) saturate(160%); -webkit-backdrop-filter: blur(18px) saturate(160%); color: #fff; text-decoration: none; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08); transition: background-color 0.18s ease, border-color 0.18s ease, transform 0.14s ease; }
        #sfx-tmdb-modal-backdrop .sfx-download-option:hover { border-color: rgba(255, 255, 255, 0.26); background: rgba(255, 255, 255, 0.12); transform: translateY(-1px); }
        #sfx-tmdb-modal-backdrop .sfx-download-option:active { transform: scale(0.98); }
        #sfx-tmdb-modal-backdrop .sfx-download-icon { display: grid; place-items: center; flex: 0 0 36px; width: 36px; height: 36px; border-radius: 10px; background: rgba(var(--sfx-accent-rgb), 0.18); border: 1px solid rgba(var(--sfx-accent-rgb), 0.3); color: rgba(255, 255, 255, 0.94); }
        #sfx-tmdb-modal-backdrop .sfx-download-icon svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
        #sfx-tmdb-modal-backdrop .sfx-download-copy { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 3px; }
        #sfx-tmdb-modal-backdrop .sfx-download-title-line { display: flex; align-items: center; gap: 7px; min-width: 0; }
        #sfx-tmdb-modal-backdrop .sfx-download-option strong { display: block; font-size: 13.5px; font-weight: 600; line-height: 1.3; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        #sfx-tmdb-modal-backdrop .sfx-download-quality-pill { flex: 0 0 auto; padding: 2px 7px; border-radius: 999px; font-size: 10.5px; font-weight: 650; letter-spacing: 0.01em; color: rgba(255, 255, 255, 0.92); background: rgba(255, 255, 255, 0.12); border: 1px solid rgba(255, 255, 255, 0.16); }
        #sfx-tmdb-modal-backdrop .sfx-download-option small { display: block; color: rgba(255, 255, 255, 0.56); font-size: 11.5px; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        #sfx-tmdb-modal-backdrop .sfx-download-option .sfx-download-arrow { flex: 0 0 auto; margin-left: 4px; font-size: 15px; color: rgba(255, 255, 255, 0.55); transition: transform 0.16s ease, color 0.16s ease; }
        #sfx-tmdb-modal-backdrop .sfx-download-option:hover .sfx-download-arrow { transform: translate(1px, -1px); color: #fff; }
        #sfx-tmdb-modal-backdrop .sfx-download-searches { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 16px; }
        #sfx-tmdb-modal-backdrop #sfx-tmdb-sinflix-msg { margin: 0; padding: 16px 18px; background: rgba(255, 255, 255, 0.05); border: 1px dashed rgba(255, 255, 255, 0.2); border-radius: 16px; color: rgba(255, 255, 255, 0.75); font-size: 14px; }
        #sfx-tmdb-modal-backdrop .sfx-tmdb-trailer-modal-card {
            border-radius: 20px;
            overflow: hidden;
            background: var(--sfx-surface-dialog, #141417);
            border: 1px solid rgba(255, 255, 255, 0.16);
            box-shadow: 0 32px 96px rgba(0, 0, 0, 0.75);
        }
        @media (max-width: 600px) {
            #sfx-tmdb-modal-backdrop .sfx-episode-dialog .sfx-ep-modal-banner { height: 180px; }
            #sfx-tmdb-modal-backdrop .sfx-episode-dialog .sfx-ep-modal-scroll { padding: 18px; }
            #sfx-tmdb-modal-backdrop .sfx-episode-dialog .sfx-ep-modal-footer { padding: 16px 18px; flex-wrap: wrap; }
            #sfx-tmdb-modal-backdrop .sfx-image-footer .sfx-view-action { flex: 1 1 90px; font-size: 12px; padding: 10px; }
        }
        #sfx-tmdb-modal-backdrop :is(.sfx-tmdb-trailer-modal-backdrop, .sfx-tmdb-episode-modal-backdrop, .sfx-tmdb-image-modal-backdrop) {
            background: rgba(0, 0, 0, 0.72); backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
        }
        @container sfx-view (max-width: 600px) {
            #sfx-tmdb-modal-backdrop .sfx-tmdb-ambient-bg { height: 300px; }
            #sfx-tmdb-modal-backdrop .sfx-tmdb-ambient-overlay { height: 320px; }
            #sfx-tmdb-modal-backdrop .sfx-tmdb-header { padding-inline: 16px; gap: 8px; }
            #sfx-tmdb-modal-backdrop .sfx-tmdb-scroll-body { padding: 88px 20px 32px; }
            #sfx-tmdb-modal-backdrop .sfx-media-hero-body { grid-template-columns: 108px minmax(0, 1fr); gap: 14px 18px; }
            #sfx-tmdb-modal-backdrop .sfx-media-poster-wrap { grid-row: 1 / span 2; border-radius: 12px; }
            #sfx-tmdb-modal-backdrop .sfx-media-poster-fallback { padding: 12px; font-size: 16px; }
            #sfx-tmdb-modal-backdrop .sfx-media-title-row { margin-top: 0; }
            #sfx-tmdb-modal-backdrop .sfx-media-main-title { font-size: 24px; }
            #sfx-tmdb-modal-backdrop .sfx-media-release-year { font-size: 18px; }
            #sfx-tmdb-modal-backdrop .sfx-media-meta-line { font-size: 13px; }
            #sfx-tmdb-modal-backdrop .sfx-media-chips { gap: 5px; margin-top: 8px; }
            #sfx-tmdb-modal-backdrop .sfx-media-chips span { padding: 3px 8px; font-size: 11px; }
            #sfx-tmdb-modal-backdrop .sfx-media-scores-actions-row { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); padding-bottom: 0; gap: 8px; align-items: stretch; }
            #sfx-tmdb-modal-backdrop :is(.sfx-user-score-wrap, .sfx-hero-score-badge) { flex-direction: column; justify-content: center; gap: 5px; text-align: center; padding: 8px 6px; }
            #sfx-tmdb-modal-backdrop .sfx-user-score-lbl { font-size: 10.5px; line-height: 1.25; }
            #sfx-tmdb-modal-backdrop .sfx-rating-source { font-size: 10px; }
            #sfx-tmdb-modal-backdrop .sfx-hero-score-details { gap: 2px; align-items: center; }
            #sfx-tmdb-modal-backdrop .sfx-view-actions { gap: 8px; }
            #sfx-tmdb-modal-backdrop .sfx-view-action { height: 42px; min-height: 42px; padding: 0 14px; font-size: 13px; }
            #sfx-tmdb-modal-backdrop .sfx-view-play { height: 42px; padding: 0 18px; }
            #sfx-tmdb-modal-backdrop .sfx-trailer-card { flex: 0 0 220px; }
            #sfx-tmdb-modal-backdrop .sfx-view-toast { top: 72px; max-width: calc(100% - 36px); width: max-content; }
            #sfx-tmdb-modal-backdrop .sfx-view-details div { padding: 12px 14px; gap: 12px; }
            #sfx-tmdb-modal-backdrop .sfx-media-crew { font-size: 13px; }
            #sfx-tmdb-modal-backdrop .sfx-person-photo-wrap { width: 88px; height: 88px; flex-basis: 88px; }
            #sfx-tmdb-modal-backdrop .sfx-person-avatar-fallback { font-size: 28px; }
        }
        @media (max-width: 600px) {
            #sfx-tmdb-modal-backdrop { width: calc(100vw - 16px); height: calc(100dvh - 24px); border-radius: 24px; }
        }

        /* --- macOS Liquid Glass Floating Utility Dock (Search | Chat | Settings) --- */
        #sfx-island-wrap.sfx-corner-controls {
            top: auto;
            left: auto;
            right: max(20px, env(safe-area-inset-right));
            bottom: max(20px, env(safe-area-inset-bottom));
            transform: none;
            width: auto;
            height: auto;
            padding: 0;
            border: 0;
            border-radius: 0;
            background: transparent;
            box-shadow: none;
            backdrop-filter: none;
            -webkit-backdrop-filter: none;
            overflow: visible;
            cursor: default;
            transition: none;
            will-change: auto;
            z-index: 9999;
            display: flex;
            flex-direction: column;
            align-items: flex-end;
        }
        #sfx-island-wrap.sfx-corner-controls .sfx-corner-actions {
            position: relative;
            display: inline-flex;
            align-items: center;
            gap: 2px;
            padding: 4px;
            border-radius: 999px;
            background: rgba(24, 24, 28, 0.74);
            backdrop-filter: blur(28px) saturate(190%);
            -webkit-backdrop-filter: blur(28px) saturate(190%);
            border: 1px solid rgba(255, 255, 255, 0.16);
            box-shadow: 0 12px 32px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.22);
        }
        #sfx-island-wrap.sfx-corner-controls .sfx-dock-sep {
            width: 1px;
            height: 20px;
            margin: 0 3px;
            background: rgba(255, 255, 255, 0.16);
            flex-shrink: 0;
        }
        #sfx-island-wrap.sfx-corner-controls .sfx-dock-btn,
        #sfx-island-wrap.sfx-corner-controls .sfx-corner-actions button {
            position: relative;
            display: grid;
            place-items: center;
            width: 38px;
            height: 38px;
            min-width: 38px;
            flex: 0 0 38px;
            margin: 0;
            padding: 0;
            border: 0;
            border-radius: 50%;
            color: rgba(255, 255, 255, 0.88);
            background: transparent;
            opacity: 1;
            transform: none;
            cursor: pointer;
            pointer-events: auto;
            transition: background-color 0.16s ease, color 0.16s ease, transform 0.12s ease;
        }
        @media (pointer: coarse) {
            #sfx-island-wrap.sfx-corner-controls .sfx-dock-btn,
            #sfx-island-wrap.sfx-corner-controls .sfx-corner-actions button {
                width: 42px;
                height: 42px;
                min-width: 42px;
                flex-basis: 42px;
            }
        }
        #sfx-island-wrap.sfx-corner-controls .sfx-corner-actions button:hover {
            background: rgba(255, 255, 255, 0.14);
            color: #ffffff;
        }
        #sfx-island-wrap.sfx-corner-controls .sfx-corner-actions button:active {
            transform: scale(0.92);
        }
        #sfx-island-wrap.sfx-corner-controls.sfx-search-open #sfx-dock-search-btn {
            background: rgba(255, 255, 255, 0.18);
            color: #ffffff;
        }
        #sfx-island-wrap.sfx-corner-controls .sfx-corner-actions svg {
            width: 18px;
            height: 18px;
            fill: currentColor;
        }
        #sfx-island-wrap.sfx-corner-controls .sfx-corner-actions svg.sfx-dock-stroke {
            fill: none;
            stroke: currentColor;
            stroke-width: 1.8;
            stroke-linecap: round;
            stroke-linejoin: round;
        }
        #sfx-island-wrap.sfx-corner-controls .sfx-corner-actions button[data-tooltip]::after {
            content: attr(data-tooltip);
            position: absolute;
            bottom: calc(100% + 10px);
            left: 50%;
            transform: translateX(-50%) translateY(4px);
            padding: 5px 10px;
            border-radius: 9px;
            background: rgba(24, 24, 28, 0.92);
            backdrop-filter: blur(20px);
            -webkit-backdrop-filter: blur(20px);
            border: 1px solid rgba(255, 255, 255, 0.16);
            box-shadow: 0 8px 20px rgba(0, 0, 0, 0.35);
            color: #f5f5f7;
            font: 500 11.5px/1.2 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
            white-space: nowrap;
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.16s ease, transform 0.16s ease;
        }
        #sfx-island-wrap.sfx-corner-controls .sfx-corner-actions button[data-tooltip]:is(:hover, :focus-visible)::after {
            opacity: 1;
            transform: translateX(-50%) translateY(0);
        }
        #sfx-island-wrap.sfx-corner-controls.sfx-search-open #sfx-dock-search-btn[data-tooltip]::after {
            opacity: 0 !important;
            visibility: hidden !important;
        }
        /* Expandable Inline Search Popover attached to dock */
        #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view {
            position: absolute;
            right: 0;
            bottom: calc(100% + 10px);
            display: flex !important;
            align-items: center;
            gap: 6px;
            width: min(330px, calc(100vw - 36px));
            height: 44px;
            padding: 0 8px 0 14px;
            border-radius: 999px;
            background: rgba(24, 24, 28, 0.86);
            backdrop-filter: blur(28px) saturate(190%);
            -webkit-backdrop-filter: blur(28px) saturate(190%);
            border: 1px solid rgba(255, 255, 255, 0.18);
            box-shadow: 0 16px 38px rgba(0, 0, 0, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.2);
            opacity: 0;
            visibility: hidden;
            transform: translateY(8px) scale(0.96);
            transform-origin: bottom right;
            pointer-events: none;
            transition: opacity 0.2s cubic-bezier(0.25, 1, 0.5, 1), transform 0.2s cubic-bezier(0.25, 1, 0.5, 1), visibility 0.2s;
            box-sizing: border-box;
        }
        #sfx-island-wrap.sfx-corner-controls.sfx-search-open #sfx-island-default-view {
            opacity: 1;
            visibility: visible;
            transform: translateY(0) scale(1);
            pointer-events: auto;
        }
        #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view #sfx-island-label {
            display: none !important;
        }
        #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view #sfx-island-search-icon {
            display: flex;
            align-items: center;
            color: rgba(255, 255, 255, 0.65);
            flex-shrink: 0;
            margin: 0;
        }
        #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view #sfx-island-search-icon svg {
            width: 15px;
            height: 15px;
            fill: currentColor;
        }
        #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view #sfx-island-input {
            flex: 1 1 auto !important;
            min-width: 0 !important;
            width: auto !important;
            max-width: none !important;
            opacity: 1 !important;
            pointer-events: auto !important;
            margin: 0 !important;
            padding: 0 4px !important;
            background: transparent !important;
            border: 0 !important;
            outline: none !important;
            color: #ffffff !important;
            font: 400 13.5px/1.2 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif !important;
        }
        #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view #sfx-island-input::placeholder {
            color: rgba(255, 255, 255, 0.48) !important;
        }
        #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view #sfx-island-count {
            opacity: 1 !important;
            max-width: none !important;
            font-size: 11.5px !important;
            color: rgba(255, 255, 255, 0.6) !important;
            font-variant-numeric: tabular-nums;
            margin: 0 2px !important;
            flex-shrink: 0;
        }
        #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view .sfx-island-nav,
        #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view #sfx-island-search-clear {
            opacity: 1 !important;
            transform: none !important;
            pointer-events: auto !important;
            width: 26px !important;
            height: 26px !important;
            flex: 0 0 26px !important;
            border-radius: 50%;
            color: rgba(255, 255, 255, 0.85);
            background: transparent;
            border: 0;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            padding: 0;
        }
        #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view #sfx-island-search-clear {
            display: none;
        }
        #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view .sfx-island-nav:hover:not(:disabled),
        #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view #sfx-island-search-clear:hover {
            background: rgba(255, 255, 255, 0.14);
        }
        #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view .sfx-island-nav:disabled {
            opacity: 0.32 !important;
            cursor: default;
        }
        /* Light mode Liquid Glass Floating Dock */
        html:not(.dark-mode) #sfx-island-wrap.sfx-corner-controls .sfx-corner-actions {
            background: rgba(250, 250, 252, 0.82);
            border-color: rgba(0, 0, 0, 0.1);
            box-shadow: 0 10px 28px rgba(0, 0, 0, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.9);
        }
        html:not(.dark-mode) #sfx-island-wrap.sfx-corner-controls .sfx-dock-sep {
            background: rgba(0, 0, 0, 0.12);
        }
        html:not(.dark-mode) #sfx-island-wrap.sfx-corner-controls .sfx-corner-actions button {
            color: #1c1c1e;
        }
        html:not(.dark-mode) #sfx-island-wrap.sfx-corner-controls .sfx-corner-actions button:hover {
            background: rgba(0, 0, 0, 0.07);
            color: #000000;
        }
        html:not(.dark-mode) #sfx-island-wrap.sfx-corner-controls.sfx-search-open #sfx-dock-search-btn {
            background: rgba(0, 0, 0, 0.1);
            color: #000000;
        }
        html:not(.dark-mode) #sfx-island-wrap.sfx-corner-controls .sfx-corner-actions button[data-tooltip]::after {
            background: rgba(255, 255, 255, 0.94);
            border-color: rgba(0, 0, 0, 0.1);
            color: #1c1c1e;
        }
        html:not(.dark-mode) #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view {
            background: rgba(250, 250, 252, 0.9);
            border-color: rgba(0, 0, 0, 0.12);
            box-shadow: 0 14px 34px rgba(0, 0, 0, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.95);
        }
        html:not(.dark-mode) #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view #sfx-island-input {
            color: #1c1c1e !important;
        }
        html:not(.dark-mode) #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view #sfx-island-input::placeholder {
            color: rgba(0, 0, 0, 0.45) !important;
        }
        html:not(.dark-mode) #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view #sfx-island-search-icon,
        html:not(.dark-mode) #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view #sfx-island-count,
        html:not(.dark-mode) #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view .sfx-island-nav,
        html:not(.dark-mode) #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view #sfx-island-search-clear {
            color: #1c1c1e !important;
        }
        html:not(.dark-mode) #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view .sfx-island-nav:hover:not(:disabled),
        html:not(.dark-mode) #sfx-island-wrap.sfx-corner-controls #sfx-island-default-view #sfx-island-search-clear:hover {
            background: rgba(0, 0, 0, 0.08);
        }
        .sfx-project-note-trigger { display: inline-grid; place-items: center; vertical-align: middle; width: 28px; height: 28px; margin: 0 0 0 6px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: #ffb545; cursor: pointer; }
        .sfx-project-note-trigger svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.8; }
        .sfx-project-note-trigger:focus, .sfx-project-note-trigger:focus-visible { outline: none !important; }
        .sfx-project-note { position: fixed; inset: auto; margin: 0; box-sizing: border-box; width: max-content; max-width: min(360px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); overflow: auto; padding: 14px 16px; border: 1px solid #ffb54555; border-radius: 14px; background: rgba(28, 28, 32, 0.92); backdrop-filter: blur(24px); -webkit-backdrop-filter: blur(24px); color: #ffb545; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45); font: 400 14px/1.6 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif; white-space: normal; overflow-wrap: anywhere; z-index: 30010; }
        .sfx-project-note[data-sfx-fallback]:not(.sfx-note-open) { display: none; }
        .sfx-project-note[data-sfx-fallback].sfx-note-open { display: block; }
        @media (hover: hover) { .sfx-project-note-trigger:hover { background: #ffb54518; } }
        @media (pointer: coarse) { .sfx-project-note-trigger { width: 44px; height: 44px; } }
        dialog[id^="sfx-"]:not([open]) { display: none !important; pointer-events: none !important; }
        #sfx-back-to-top:focus, #sfx-back-to-top:focus-visible { outline: none !important; box-shadow: 0 10px 28px rgba(0, 0, 0, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.2); }
        #sfx-island-wrap :is(button, a):focus, #sfx-island-wrap :is(button, a):focus-visible,
        .sfx-filter-chip:focus, .sfx-filter-chip:focus-visible,
        .sfx-old-view-btn:focus, .sfx-old-view-btn:focus-visible,
        .sfx-old-view-secondary-btn:focus, .sfx-old-view-secondary-btn:focus-visible,
        .sfx-bh-copy-dropdown-trigger:focus, .sfx-bh-copy-all-btn:focus, .sfx-bh-select-custom-btn:focus, .sfx-bh-row-btn:focus { outline: none !important; }
        @keyframes sfxSettingsPanelIn {
            from { opacity: 0; transform: translateY(8px); }
            to   { opacity: 1; transform: translateY(0); }
        }
        #sfx-settings-dialog {
            position: fixed; inset: 0; margin: auto; width: min(920px, calc(100vw - 40px)); height: min(680px, calc(100dvh - 44px));
            max-width: none; max-height: none; padding: 0;
            border: 1px solid rgba(255, 255, 255, 0.16);
            border-radius: 20px;
            background: rgba(30, 30, 34, 0.92);
            backdrop-filter: blur(44px) saturate(190%);
            -webkit-backdrop-filter: blur(44px) saturate(190%);
            color: #f5f5f7;
            box-shadow: 0 32px 90px rgba(0, 0, 0, 0.58), inset 0 1px 0 rgba(255, 255, 255, 0.18);
            overflow: hidden;
            overscroll-behavior: contain; color-scheme: dark; user-select: text;
            font: 400 13.5px/1.45 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
        }
        #sfx-settings-dialog::backdrop { background: rgba(0, 0, 0, 0.34); backdrop-filter: none; -webkit-backdrop-filter: none; overflow: hidden; overscroll-behavior: contain; }
        #sfx-settings-dialog *, #sfx-settings-dialog *::before { box-sizing: border-box; }
        #sfx-settings-dialog [hidden] { display: none !important; }
        #sfx-settings-dialog .sfx-settings-layout { display: grid; grid-template-columns: 248px minmax(0, 1fr); height: 100%; }
        #sfx-settings-dialog .sfx-settings-sidebar { display: flex; flex-direction: column; min-width: 0; padding: 16px 12px 14px; background: rgba(20, 20, 24, 0.72); border-right: 1px solid rgba(255, 255, 255, 0.08); }
        #sfx-settings-dialog .sfx-settings-search { position: relative; margin: 0 4px 12px; }
        #sfx-settings-dialog .sfx-settings-search svg { position: absolute; left: 10px; top: 50%; transform: translateY(-50%); width: 14px; height: 14px; fill: none; stroke: rgba(235, 235, 245, 0.52); stroke-width: 2; stroke-linecap: round; pointer-events: none; }
        #sfx-settings-dialog #sfx-settings-search-input { width: 100%; height: 30px; padding: 0 10px 0 30px; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.1); background: rgba(118, 118, 128, 0.24); color: #f5f5f7; font: inherit; font-size: 12.5px; outline: none; transition: border-color 0.16s ease, box-shadow 0.16s ease, background-color 0.16s ease; }
        #sfx-settings-dialog #sfx-settings-search-input::placeholder { color: rgba(235, 235, 245, 0.45); }
        #sfx-settings-dialog #sfx-settings-search-input:focus { border-color: #0a84ff; background: rgba(118, 118, 128, 0.32); box-shadow: 0 0 0 3px rgba(10, 132, 255, 0.28); outline: none !important; }
        #sfx-settings-dialog nav { display: flex; flex: 1; flex-direction: column; gap: 2px; overflow-y: auto; }
        #sfx-settings-dialog nav button { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 36px; padding: 5px 9px; border: 0; border-radius: 9px; color: rgba(235, 235, 245, 0.86); background: none; text-align: left; font: inherit; font-size: 13px; font-weight: 500; cursor: pointer; transition: background-color 0.15s ease, color 0.15s ease; }
        #sfx-settings-dialog nav button:hover { background: rgba(255, 255, 255, 0.08); color: #fff; }
        #sfx-settings-dialog nav button[aria-current="page"] { background: rgba(10, 132, 255, 0.24); color: #fff; font-weight: 580; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08); }
        #sfx-settings-dialog .sfx-settings-nav-icon { display: grid; place-items: center; width: 26px; height: 26px; flex: 0 0 26px; border-radius: 7px; color: #fff; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.34); }
        #sfx-settings-dialog .sfx-settings-nav-icon svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
        #sfx-settings-dialog .sfx-settings-main { min-width: 0; min-height: 0; width: 100%; height: 100%; max-height: none; padding: 30px 30px 34px; overflow: auto; scroll-behavior: smooth; overscroll-behavior: contain; scrollbar-width: thin; background: transparent; }
        #sfx-settings-dialog section.sfx-panel-active { animation: sfxSettingsPanelIn 0.24s cubic-bezier(0.22, 1, 0.36, 1); }
        #sfx-settings-dialog h2 { margin: 0 0 5px; font-size: 24px; line-height: 1.2; font-weight: 700; color: #f5f5f7; letter-spacing: -0.025em; }
        #sfx-settings-dialog .sfx-settings-intro { margin: 0 0 20px; color: rgba(235, 235, 245, 0.58); font-size: 13px; line-height: 1.45; }
        #sfx-settings-dialog h3 { margin: 18px 4px 7px; color: rgba(235, 235, 245, 0.55); font: 600 11.5px/1.3 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif; letter-spacing: 0.02em; }
        #sfx-settings-dialog .sfx-settings-group { padding: 0; margin-bottom: 14px; background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(255, 255, 255, 0.085); border-radius: 12px; overflow: hidden; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04); }
        #sfx-settings-dialog :is(.sfx-switch-row, .sfx-settings-select-row, .sfx-settings-input-row) { height: auto; min-height: 50px; padding: 11px 16px; gap: 18px; }
        #sfx-settings-dialog :is(.sfx-switch-label, .sfx-select-label, .sfx-input-label) { color: #f5f5f7; font: 500 13.5px/1.35 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif; }
        #sfx-settings-dialog .sfx-setting-copy { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
        #sfx-settings-dialog .sfx-setting-hint { color: rgba(235, 235, 245, 0.54); font-size: 12px; line-height: 1.4; }
        #sfx-settings-dialog .sfx-settings-row-divider { height: 1px; margin: 0 16px; background: rgba(255, 255, 255, 0.075); }
        #sfx-settings-dialog .sfx-switch { width: 42px; height: 24px; flex: 0 0 42px; }
        #sfx-settings-dialog .sfx-switch::after { content: ''; position: absolute; inset: -8px 0; }
        #sfx-settings-dialog .sfx-slider { background: rgba(120, 120, 128, 0.36); border: 0; transition: background-color 0.2s ease; }
        #sfx-settings-dialog .sfx-slider::before { width: 18px; height: 18px; left: 3px; bottom: 3px; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3); }
        #sfx-settings-dialog .sfx-switch input:checked + .sfx-slider { background: #30d158; }
        #sfx-settings-dialog .sfx-switch input:checked + .sfx-slider::before { transform: translateX(18px); }
        #sfx-settings-dialog .sfx-switch input:focus-visible + .sfx-slider { outline: none !important; }
        #sfx-settings-dialog select {
            width: 158px; max-width: 48%; min-width: 108px; height: 30px; flex-shrink: 0;
            padding: 0 28px 0 11px; color: #f5f5f7;
            background: rgba(118, 118, 128, 0.24) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23e5e5ea' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m7 15 5 5 5-5M7 9l5-5 5 5'/%3E%3C/svg%3E") no-repeat right 8px center;
            appearance: none; -webkit-appearance: none;
            border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 8px;
            font: 500 12.5px/1 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
            cursor: pointer; transition: border-color 0.15s ease, box-shadow 0.15s ease;
        }
        #sfx-settings-dialog select:focus, #sfx-settings-dialog select:focus-visible { border-color: rgba(255, 255, 255, 0.22); box-shadow: none; outline: none !important; }
        #sfx-settings-dialog #sfx-select-search-sources { width: auto; min-width: 176px; max-width: 55%; }
        #sfx-settings-dialog .sfx-settings-input-row { flex-direction: column; align-items: stretch; gap: 7px; }
        #sfx-settings-dialog .sfx-settings-input-row input { width: 100%; height: 34px; padding: 6px 11px; color: #fff; background: rgba(0, 0, 0, 0.28); border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 8px; font: inherit; font-size: 13px; transition: border-color 0.15s ease, box-shadow 0.15s ease; }
        #sfx-settings-dialog .sfx-settings-input-row input:focus { border-color: #0a84ff; box-shadow: 0 0 0 2px rgba(10, 132, 255, 0.24); outline: none !important; }
        #sfx-settings-dialog .sfx-settings-guide-card { background: none; padding: 14px 16px; }
        #sfx-settings-dialog .sfx-settings-guide-title { text-transform: none; letter-spacing: 0; font-size: 12.5px; font-weight: 600; }
        #sfx-settings-dialog .sfx-settings-guide-list { font-size: 12px; line-height: 1.75; color: rgba(235, 235, 245, 0.65); }
        #sfx-settings-dialog .sfx-settings-btn-row { padding: 4px 16px 14px; }
        #sfx-settings-dialog .sfx-settings-save-btn { border-radius: 8px; background: #0a84ff; border: 1px solid rgba(255, 255, 255, 0.18); color: #fff; font-weight: 600; }
        #sfx-settings-dialog .sfx-settings-save-btn:hover { background: #1e8fff; }
        #sfx-settings-dialog #sfx-island-settings-close { position: absolute; top: 14px; right: 14px; display: grid; place-items: center; width: 30px; height: 30px; padding: 0; border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 50%; color: rgba(235, 235, 245, 0.78); background: rgba(255, 255, 255, 0.08); opacity: 1; transform: none; cursor: pointer; transition: background-color 0.15s ease, color 0.15s ease; }
        #sfx-settings-dialog #sfx-island-settings-close:hover { background: rgba(255, 255, 255, 0.16); color: #fff; }
        #sfx-settings-dialog #sfx-island-settings-close svg { width: 14px; height: 14px; fill: currentColor; }
        #sfx-settings-dialog :is(button, a):focus, #sfx-settings-dialog :is(button, a):focus-visible { outline: none !important; }
        @keyframes sfx-settings-sheet-in { from { transform: translateY(100%); } }
        #sfx-settings-dialog .sfx-settings-about { padding: 18px 20px; border-radius: 14px; background: #ffffff0d; line-height: 1.7; }
        #sfx-settings-dialog .sfx-settings-about a { color: #8ecaff; }
        #sfx-settings-dialog .sfx-settings-empty { padding: 48px 20px; text-align: center; color: rgba(235, 235, 245, 0.55); font-size: 13.5px; }
        #sfx-corner-status {
            position: fixed;
            right: max(20px, env(safe-area-inset-right));
            bottom: calc(max(20px, env(safe-area-inset-bottom)) + 112px);
            top: auto;
            max-width: min(340px, calc(100vw - 40px));
            padding: 12px 16px;
            border: 1px solid rgba(255, 255, 255, 0.16);
            border-radius: 14px;
            color: #f5f5f7;
            background: rgba(24, 24, 28, 0.86);
            backdrop-filter: blur(28px) saturate(190%);
            -webkit-backdrop-filter: blur(28px) saturate(190%);
            box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
            font: 400 13px/1.5 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
            z-index: 30000;
        }
        #sfx-corner-status button { margin: 8px 4px 0 0; padding: 7px 12px; border: 1px solid rgba(255, 255, 255, 0.2); border-radius: 8px; background: rgba(255, 255, 255, 0.1); color: #fff; cursor: pointer; }
        @media (max-width: 680px) {
            #sfx-settings-dialog { width: 100%; max-width: 100%; height: min(92dvh, 820px); margin: auto 0 0; border-radius: 20px 20px 0 0; border-bottom: 0; }
            #sfx-settings-dialog[open] { animation: sfx-settings-sheet-in .3s cubic-bezier(.2, .9, .3, 1); }
            #sfx-settings-dialog .sfx-settings-layout { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
            #sfx-settings-dialog .sfx-settings-sidebar { padding: 14px 12px 10px; }
            #sfx-settings-dialog nav { flex: none; flex-direction: row; overflow-x: auto; gap: 6px; padding-bottom: 4px; }
            #sfx-settings-dialog nav button { width: auto; flex: 0 0 auto; min-height: 44px; padding: 7px 10px; font-size: 12px; }
            #sfx-settings-dialog .sfx-settings-nav-icon { width: 24px; height: 24px; flex-basis: 24px; border-radius: 7px; }
            #sfx-settings-dialog .sfx-settings-main { padding: 24px 16px 28px; }
            #sfx-settings-dialog h2 { font-size: 26px; }
            #sfx-settings-dialog :is(.sfx-switch-row, .sfx-settings-select-row, .sfx-settings-input-row) { padding: 14px; gap: 12px; }
            #sfx-settings-dialog select { width: 120px; min-width: 90px; }
        }
        /* --- Normal Search: Completed Dramas Prompt --- */
        #sfx-search-completed-prompt {
            position: absolute;
            right: 0;
            bottom: calc(100% + 62px);
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            width: min(330px, calc(100vw - 36px));
            padding: 9px 12px;
            border-radius: 14px;
            background: rgba(24, 24, 28, 0.9);
            backdrop-filter: blur(28px) saturate(190%);
            -webkit-backdrop-filter: blur(28px) saturate(190%);
            border: 1px solid rgba(255, 255, 255, 0.16);
            box-shadow: 0 14px 34px rgba(0, 0, 0, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.16);
            color: rgba(245, 245, 247, 0.9);
            font: 400 12px/1.35 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
            box-sizing: border-box;
            pointer-events: auto;
            z-index: 10002;
        }
        #sfx-search-completed-prompt[hidden] { display: none !important; }
        #sfx-search-completed-msg {
            min-width: 0;
            flex: 1 1 auto;
            color: rgba(235, 235, 245, 0.8);
        }
        #sfx-search-completed-btn {
            flex: 0 0 auto;
            padding: 6px 10px;
            border: 1px solid rgba(10, 132, 255, 0.55);
            border-radius: 9px;
            background: rgba(10, 132, 255, 0.24);
            color: #d6ebff;
            font: 600 11.5px/1.2 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
            cursor: pointer;
            white-space: nowrap;
            transition: background-color 0.15s ease, border-color 0.15s ease;
        }
        #sfx-search-completed-btn:hover:not(:disabled) {
            background: rgba(10, 132, 255, 0.38);
            border-color: rgba(56, 152, 255, 0.85);
            color: #ffffff;
        }
        #sfx-search-completed-btn:disabled { opacity: 0.65; cursor: wait; }
        #sfx-search-completed-btn[hidden] { display: none !important; }
        html:not(.dark-mode) #sfx-search-completed-prompt {
            background: rgba(250, 250, 252, 0.94);
            border-color: rgba(0, 0, 0, 0.12);
            box-shadow: 0 12px 30px rgba(0, 0, 0, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.95);
            color: #1c1c1e;
        }
        html:not(.dark-mode) #sfx-search-completed-msg { color: rgba(28, 28, 30, 0.78); }
        html:not(.dark-mode) #sfx-search-completed-btn {
            background: rgba(10, 132, 255, 0.12);
            border-color: rgba(10, 132, 255, 0.42);
            color: #0066cc;
        }
        html:not(.dark-mode) #sfx-search-completed-btn:hover:not(:disabled) {
            background: rgba(10, 132, 255, 0.2);
            color: #004999;
        }

        /* --- Command Palette (macOS Spotlight / Apple Music Liquid Glass) --- */
        @keyframes sfxCmdIn {
            from { opacity: 0; transform: translateY(-12px) scale(0.975); }
            to { opacity: 1; transform: translateY(0) scale(1); }
        }
        #sfx-cmd-palette {
            position: fixed;
            inset: 0;
            margin: min(14vh, 120px) auto auto;
            width: min(680px, calc(100vw - 28px));
            max-width: none;
            max-height: min(74dvh, 620px);
            padding: 0;
            border: 1px solid rgba(255, 255, 255, 0.2);
            border-radius: 22px;
            background: linear-gradient(180deg, rgba(44, 46, 56, 0.66) 0%, rgba(28, 30, 38, 0.72) 100%);
            backdrop-filter: blur(56px) saturate(210%);
            -webkit-backdrop-filter: blur(56px) saturate(210%);
            color: #f5f5f7;
            box-shadow:
                0 36px 96px rgba(0, 0, 0, 0.56),
                0 8px 24px rgba(0, 0, 0, 0.28),
                inset 0 1px 0 rgba(255, 255, 255, 0.28),
                inset 0 -1px 0 rgba(255, 255, 255, 0.06);
            overflow: hidden;
            color-scheme: dark;
            font: 400 13.5px/1.4 -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Segoe UI", sans-serif;
            display: flex;
            flex-direction: column;
        }
        #sfx-cmd-palette[open] {
            animation: sfxCmdIn 0.2s cubic-bezier(0.22, 1, 0.36, 1);
        }
        #sfx-cmd-palette::backdrop {
            background: rgba(0, 0, 0, 0.22);
            backdrop-filter: none;
            -webkit-backdrop-filter: none;
        }
        #sfx-cmd-palette *, #sfx-cmd-palette *::before, #sfx-cmd-palette *::after {
            box-sizing: border-box;
        }
        #sfx-cmd-palette [hidden] { display: none !important; }
        #sfx-cmd-palette.sfx-cmd-idle #sfx-cmd-results,
        #sfx-cmd-palette.sfx-cmd-idle .sfx-cmd-footer {
            display: none !important;
        }
        #sfx-cmd-palette.sfx-cmd-idle .sfx-cmd-header {
            border-bottom-color: transparent;
        }
        .sfx-cmd-header {
            display: flex;
            align-items: center;
            gap: 12px;
            padding: 15px 16px 15px 19px;
            border-bottom: 1px solid rgba(255, 255, 255, 0.1);
            flex-shrink: 0;
            transition: border-color 0.16s ease;
        }
        .sfx-cmd-search-icon {
            width: 20px;
            height: 20px;
            flex: 0 0 20px;
            fill: none;
            stroke: rgba(245, 245, 250, 0.62);
            stroke-width: 1.9;
            stroke-linecap: round;
            stroke-linejoin: round;
        }
        #sfx-cmd-input {
            flex: 1 1 auto;
            min-width: 0;
            border: 0;
            background: transparent;
            color: #ffffff;
            font: 400 17px/1.3 -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI", sans-serif;
            letter-spacing: -0.015em;
            outline: none !important;
            padding: 2px 0;
            appearance: none;
            -webkit-appearance: none;
        }
        #sfx-cmd-input::-webkit-search-cancel-button,
        #sfx-cmd-input::-webkit-search-decoration,
        #sfx-cmd-input::-ms-clear {
            display: none;
            -webkit-appearance: none;
        }
        #sfx-cmd-input::placeholder { color: rgba(235, 235, 245, 0.42); }
        #sfx-cmd-clear {
            display: grid;
            place-items: center;
            width: 22px;
            height: 22px;
            flex: 0 0 22px;
            padding: 0;
            border: 0;
            border-radius: 50%;
            background: rgba(255, 255, 255, 0.18);
            color: rgba(255, 255, 255, 0.88);
            cursor: pointer;
            transition: background-color 0.14s ease, color 0.14s ease, transform 0.12s ease;
        }
        #sfx-cmd-clear:hover {
            background: rgba(255, 255, 255, 0.28);
            color: #ffffff;
        }
        #sfx-cmd-clear:active { transform: scale(0.92); }
        #sfx-cmd-clear svg {
            width: 11px;
            height: 11px;
            fill: none;
            stroke: currentColor;
            stroke-width: 2.3;
            stroke-linecap: round;
        }
        #sfx-cmd-status {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 9px 19px;
            font-size: 12.5px;
            line-height: 1.35;
            border-bottom: 1px solid rgba(255, 255, 255, 0.08);
            flex-shrink: 0;
        }
        #sfx-cmd-status[data-tone="progress"] { background: rgba(10, 132, 255, 0.12); color: #b9ddff; }
        #sfx-cmd-status[data-tone="success"] { background: rgba(48, 209, 88, 0.12); color: #96ebb0; }
        #sfx-cmd-status[data-tone="error"] { background: rgba(255, 69, 58, 0.16); color: #ffb4ae; }
        #sfx-cmd-status[data-tone="info"] { background: rgba(255, 255, 255, 0.05); color: rgba(235, 235, 245, 0.84); }
        #sfx-cmd-results {
            flex: 1 1 auto;
            min-height: 0;
            overflow-y: auto;
            padding: 8px 10px 10px;
            overscroll-behavior: contain;
            scrollbar-width: thin;
        }
        .sfx-cmd-empty {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 6px;
            padding: 32px 20px;
            text-align: center;
            color: rgba(235, 235, 245, 0.56);
            font-size: 13px;
            line-height: 1.45;
        }
        .sfx-cmd-empty strong { color: rgba(245, 245, 247, 0.92); font-weight: 600; font-size: 13.5px; }
        .sfx-cmd-actor-banner {
            display: flex;
            align-items: center;
            padding: 6px 12px 7px;
            color: rgba(235, 235, 245, 0.48);
            font-size: 11px;
            font-weight: 600;
            letter-spacing: 0.03em;
            text-transform: uppercase;
        }
        .sfx-cmd-item {
            display: grid;
            grid-template-columns: 44px minmax(0, 1fr) auto;
            align-items: center;
            gap: 14px;
            padding: 9px 12px;
            border-radius: 13px;
            border: 0;
            cursor: pointer;
            transition: background-color 0.14s ease, box-shadow 0.14s ease;
        }
        .sfx-cmd-item + .sfx-cmd-item { margin-top: 2px; }
        .sfx-cmd-item:hover {
            background: rgba(255, 255, 255, 0.07);
        }
        .sfx-cmd-item.sfx-cmd-active {
            background: rgba(255, 255, 255, 0.115);
            box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12), inset 0 0 0 0.5px rgba(255, 255, 255, 0.08);
        }
        .sfx-cmd-poster {
            width: 44px;
            height: 64px;
            border-radius: 8px;
            overflow: hidden;
            background: rgba(255, 255, 255, 0.08);
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.34), inset 0 0 0 0.5px rgba(255, 255, 255, 0.16);
            display: grid;
            place-items: center;
            color: rgba(235, 235, 245, 0.38);
            font-size: 11px;
            font-weight: 700;
            letter-spacing: 0.02em;
        }
        .sfx-cmd-poster img {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
        }
        .sfx-cmd-info {
            min-width: 0;
            display: flex;
            flex-direction: column;
            gap: 3px;
        }
        .sfx-cmd-title-row {
            display: flex;
            align-items: baseline;
            gap: 7px;
            min-width: 0;
            flex-wrap: wrap;
        }
        .sfx-cmd-title {
            font-size: 15px;
            font-weight: 600;
            letter-spacing: -0.015em;
            color: #ffffff;
            line-height: 1.25;
        }
        .sfx-cmd-year {
            font-size: 12.5px;
            font-weight: 400;
            color: rgba(235, 235, 245, 0.5);
            flex-shrink: 0;
        }
        .sfx-cmd-page-indicator {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            font-size: 11px;
            font-weight: 500;
            color: rgba(74, 222, 128, 0.88);
            white-space: nowrap;
        }
        .sfx-cmd-page-indicator::before {
            content: '';
            width: 5px;
            height: 5px;
            border-radius: 50%;
            background: currentColor;
            flex-shrink: 0;
        }
        .sfx-cmd-missing-indicator {
            display: inline-flex;
            align-items: center;
            font-size: 11px;
            font-weight: 500;
            color: rgba(255, 138, 128, 0.92);
            white-space: nowrap;
        }
        .sfx-cmd-meta {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 5px;
            font-size: 12.5px;
            color: rgba(235, 235, 245, 0.6);
            line-height: 1.3;
        }
        .sfx-cmd-sep { opacity: 0.45; }
        .sfx-cmd-rating {
            color: rgba(248, 212, 92, 0.9);
            font-weight: 500;
        }
        .sfx-cmd-source-caption {
            color: rgba(235, 235, 245, 0.4);
            font-size: 11.5px;
        }
        .sfx-cmd-cast {
            font-size: 12px;
            color: rgba(235, 235, 245, 0.44);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            line-height: 1.3;
        }
        .sfx-cmd-actions {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            flex-shrink: 0;
            opacity: 0.72;
            transition: opacity 0.14s ease;
        }
        .sfx-cmd-item:hover .sfx-cmd-actions,
        .sfx-cmd-item.sfx-cmd-active .sfx-cmd-actions,
        .sfx-cmd-actions:focus-within {
            opacity: 1;
        }
        .sfx-cmd-action-btn {
            display: inline-flex;
            align-items: center;
            gap: 4.5px;
            height: 28px;
            padding: 0 10px;
            border-radius: 999px;
            border: 1px solid transparent;
            background: rgba(255, 255, 255, 0.06);
            color: rgba(235, 235, 245, 0.66);
            font: 500 11.5px/1 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
            cursor: pointer;
            white-space: nowrap;
            transition: background-color 0.14s ease, color 0.14s ease, transform 0.1s ease;
        }
        .sfx-cmd-action-btn svg {
            width: 12px;
            height: 12px;
            fill: none;
            stroke: currentColor;
            stroke-width: 1.9;
            stroke-linecap: round;
            stroke-linejoin: round;
            flex-shrink: 0;
            opacity: 0.85;
        }
        .sfx-cmd-action-btn:hover:not(:disabled) {
            background: rgba(255, 255, 255, 0.16);
            color: #ffffff;
        }
        .sfx-cmd-action-btn:active:not(:disabled) {
            transform: scale(0.95);
        }
        .sfx-cmd-action-btn.sfx-cmd-copied {
            background: rgba(48, 209, 88, 0.2);
            color: #8df0a8;
        }
        .sfx-cmd-action-btn:disabled { opacity: 0.55; cursor: wait; }
        .sfx-cmd-footer {
            display: flex;
            align-items: center;
            justify-content: flex-start;
            gap: 12px;
            padding: 8px 18px;
            border-top: 1px solid rgba(255, 255, 255, 0.08);
            background: rgba(0, 0, 0, 0.14);
            color: rgba(235, 235, 245, 0.44);
            font-size: 11px;
            flex-shrink: 0;
        }
        .sfx-cmd-hints {
            display: inline-flex;
            align-items: center;
            gap: 12px;
            flex-wrap: wrap;
        }
        .sfx-cmd-footer kbd {
            display: inline-block;
            padding: 1px 5px;
            margin-right: 4px;
            border-radius: 4px;
            background: rgba(255, 255, 255, 0.09);
            border: 0;
            color: rgba(245, 245, 247, 0.72);
            font: 500 10px/1.35 ui-monospace, SFMono-Regular, Menlo, monospace;
        }
        /* Vivid Normal-Search-Style Highlight for Command Palette Navigation */
        .entry-text article .sfx-cmd-match-highlight {
            background-color: rgba(0, 230, 118, 0.92) !important;
            color: #000000 !important;
            border-radius: 3px;
            padding: 1px 4px;
            font-weight: 600;
            box-shadow: 0 0 10px rgba(0, 230, 118, 0.85) !important;
            text-shadow: none !important;
            transition: none !important;
            box-decoration-break: clone;
            -webkit-box-decoration-break: clone;
        }
        /* Command Palette Light Mode (macOS Liquid Glass) */
        html:not(.dark-mode) #sfx-cmd-palette {
            background: linear-gradient(180deg, rgba(255, 255, 255, 0.78) 0%, rgba(244, 245, 249, 0.82) 100%);
            border-color: rgba(255, 255, 255, 0.78);
            color: #1c1c1e;
            color-scheme: light;
            box-shadow:
                0 32px 84px rgba(0, 0, 0, 0.18),
                0 0 0 0.5px rgba(0, 0, 0, 0.08),
                inset 0 1px 0 rgba(255, 255, 255, 0.95);
        }
        html:not(.dark-mode) #sfx-cmd-palette::backdrop {
            background: rgba(0, 0, 0, 0.12);
        }
        html:not(.dark-mode) .sfx-cmd-header,
        html:not(.dark-mode) #sfx-cmd-status { border-bottom-color: rgba(0, 0, 0, 0.07); }
        html:not(.dark-mode) #sfx-cmd-palette.sfx-cmd-idle .sfx-cmd-header { border-bottom-color: transparent; }
        html:not(.dark-mode) #sfx-cmd-input { color: #111113; }
        html:not(.dark-mode) #sfx-cmd-input::placeholder { color: rgba(28, 28, 30, 0.42); }
        html:not(.dark-mode) .sfx-cmd-search-icon { stroke: rgba(28, 28, 30, 0.5); }
        html:not(.dark-mode) #sfx-cmd-clear {
            background: rgba(0, 0, 0, 0.12);
            color: rgba(28, 28, 30, 0.78);
        }
        html:not(.dark-mode) #sfx-cmd-clear:hover {
            background: rgba(0, 0, 0, 0.2);
            color: #000000;
        }
        html:not(.dark-mode) .sfx-cmd-item:hover { background: rgba(0, 0, 0, 0.045); }
        html:not(.dark-mode) .sfx-cmd-item.sfx-cmd-active {
            background: rgba(0, 0, 0, 0.075);
            box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.06);
        }
        html:not(.dark-mode) .sfx-cmd-poster {
            background: rgba(0, 0, 0, 0.06);
            box-shadow: 0 3px 10px rgba(0, 0, 0, 0.12), inset 0 0 0 0.5px rgba(0, 0, 0, 0.08);
            color: rgba(28, 28, 30, 0.44);
        }
        html:not(.dark-mode) .sfx-cmd-title { color: #111113; }
        html:not(.dark-mode) .sfx-cmd-year { color: rgba(28, 28, 30, 0.5); }
        html:not(.dark-mode) .sfx-cmd-page-indicator { color: #1a8a3d; }
        html:not(.dark-mode) .sfx-cmd-missing-indicator { color: #c0281e; }
        html:not(.dark-mode) .sfx-cmd-meta { color: rgba(28, 28, 30, 0.62); }
        html:not(.dark-mode) .sfx-cmd-rating { color: #9c7200; }
        html:not(.dark-mode) .sfx-cmd-source-caption { color: rgba(28, 28, 30, 0.42); }
        html:not(.dark-mode) .sfx-cmd-cast { color: rgba(28, 28, 30, 0.5); }
        html:not(.dark-mode) .sfx-cmd-empty { color: rgba(28, 28, 30, 0.58); }
        html:not(.dark-mode) .sfx-cmd-empty strong { color: #111113; }
        html:not(.dark-mode) .sfx-cmd-actor-banner { color: rgba(28, 28, 30, 0.5); }
        html:not(.dark-mode) .sfx-cmd-action-btn {
            background: rgba(0, 0, 0, 0.055);
            color: rgba(28, 28, 30, 0.72);
        }
        html:not(.dark-mode) .sfx-cmd-action-btn:hover:not(:disabled) {
            background: rgba(0, 0, 0, 0.11);
            color: #000000;
        }
        html:not(.dark-mode) .sfx-cmd-action-btn.sfx-cmd-copied {
            background: rgba(52, 199, 89, 0.16);
            color: #1c7d36;
        }
        html:not(.dark-mode) .sfx-cmd-footer {
            background: rgba(0, 0, 0, 0.035);
            border-top-color: rgba(0, 0, 0, 0.07);
            color: rgba(28, 28, 30, 0.52);
        }
        html:not(.dark-mode) .sfx-cmd-footer kbd {
            background: rgba(0, 0, 0, 0.07);
            color: rgba(28, 28, 30, 0.78);
        }
        html:not(.dark-mode) #sfx-cmd-status[data-tone="progress"] { background: rgba(10, 132, 255, 0.08); color: #0055b3; }
        html:not(.dark-mode) #sfx-cmd-status[data-tone="success"] { background: rgba(52, 199, 89, 0.1); color: #1c7d36; }
        html:not(.dark-mode) #sfx-cmd-status[data-tone="error"] { background: rgba(255, 59, 48, 0.09); color: #b81d13; }
        html:not(.dark-mode) #sfx-cmd-status[data-tone="info"] { background: rgba(0, 0, 0, 0.04); color: #3a3a3c; }
        @media (max-width: 680px) {
            #sfx-cmd-palette {
                margin: auto 0 0;
                width: 100%;
                max-height: 86dvh;
                border-radius: 22px 22px 0 0;
                border-bottom: 0;
            }
            .sfx-cmd-footer { display: none; }
        }
        @media (max-width: 520px) {
            .sfx-cmd-item {
                grid-template-columns: 44px minmax(0, 1fr);
                align-items: start;
                gap: 8px 12px;
            }
            .sfx-cmd-actions {
                grid-column: 2;
                opacity: 1;
            }
        }
        @media (prefers-reduced-motion: reduce) {
            #sfx-tmdb-modal-backdrop, #sfx-tmdb-modal-backdrop *, #sfx-tmdb-modal-backdrop *::before,
            #sfx-settings-dialog, #sfx-settings-dialog *,
            #sfx-cmd-palette, #sfx-cmd-palette *,
            .sfx-apple-spinner, .sfx-apple-spinner span, .sfx-img-skeleton,
            .sfx-old-view-bar, .sfx-filter-container *, .sfx-day-header * { animation: none !important; transition: none !important; scroll-behavior: auto !important; }
        }
    `;

    // Append styles safely once per CSS block (prevents touching unrelated rentry.co/text.is pages)
    const injectedStyleBlocks = { base: false, sinflix: false, buzzheavier: false, paste: false };

    function appendStyleText(styleText) {
        if (!styleText) return;
        if (typeof GM_addStyle !== 'undefined') {
            GM_addStyle(styleText);
        } else {
            const style = document.createElement('style');
            style.textContent = styleText;
            const target = document.head || document.documentElement;
            if (target) {
                target.appendChild(style);
            } else {
                const observer = new MutationObserver(() => {
                    const root = document.documentElement;
                    if (root) {
                        root.appendChild(style);
                        observer.disconnect();
                    }
                });
                observer.observe(document, { childList: true, subtree: true });
            }
        }
    }

    function ensureStylesInjected({ sinflix = false, buzzheavier = false, paste = false } = {}) {
        let combined = '';
        if (!injectedStyleBlocks.base) {
            combined += baseCss;
            injectedStyleBlocks.base = true;
        }
        if (sinflix && !injectedStyleBlocks.sinflix) {
            combined += sinflixCss;
            injectedStyleBlocks.sinflix = true;
        }
        if (buzzheavier && !injectedStyleBlocks.buzzheavier) {
            combined += buzzheavierCss;
            injectedStyleBlocks.buzzheavier = true;
        }
        if (paste && !injectedStyleBlocks.paste) {
            combined += pasteCss;
            injectedStyleBlocks.paste = true;
        }
        if (combined) {
            appendStyleText(combined);
        }
    }

    {
        const initHost = (window.location.hostname || '').toLowerCase();
        const isKnownSinFlix = isSinFlixSiteUrl(window.location.href);
        // Capture before page handlers can cancel the browser's native context menu.
        window.addEventListener('contextmenu', event => {
            if (isKnownSinFlix || (isActiveSinFlixPage && !isLocalFile)) event.stopImmediatePropagation();
        }, true);
        const isKnownBuzz = initHost.includes('buzzheavier.com');
        const isKnownOtherCompanion = initHost.includes('transfer.it') ||
            initHost.includes('mega.nz') ||
            initHost.includes('fetchrr.io') ||
            initHost.includes('fileditchfiles.me');
        const isLocalFile = window.location.protocol === 'file:' || /\.mhtml?$/i.test(window.location.pathname || '');
        if (isKnownSinFlix || isKnownBuzz || isPasteDomain || isKnownOtherCompanion || isLocalFile) {
            ensureStylesInjected({
                sinflix: isKnownSinFlix || isLocalFile,
                buzzheavier: isKnownBuzz,
                paste: isPasteDomain
            });
        }
    }

    // --- Dynamic Island logic ---
    let matches = [];
    let activeMatchIndex = -1;
    let lastSearchedQuery = '';

    function escapeRegex(string) {
        return string.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
    }

    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function highlightActiveMatch() {
        matches.forEach((m, idx) => {
            if (idx === activeMatchIndex) {
                m.classList.add('sfx-current-match');
                m.scrollIntoView({ behavior: 'smooth', block: 'center' });
            } else {
                m.classList.remove('sfx-current-match');
            }
        });
    }

    function updateCounter(current, total) {
        const countEl = document.getElementById('sfx-island-count');
        const prevBtn = document.getElementById('sfx-island-prev');
        const nextBtn = document.getElementById('sfx-island-next');
        if (!countEl) return;

        if (total > 0) {
            countEl.textContent = `${current}/${total}`;
            prevBtn.disabled = false;
            nextBtn.disabled = false;
        } else {
            countEl.textContent = '0/0';
            prevBtn.disabled = true;
            nextBtn.disabled = true;
        }
    }

    function performSearch(query) {
        clearHighlights();
        lastSearchedQuery = query || '';
        if (!query || query.length < 2) {
            updateCounter(0, 0);
            return;
         }

         const contentArea = document.querySelector('.entry-text article');
         if (!contentArea) return;

         const textNodes = [];
         const walker = document.createTreeWalker(contentArea, NodeFilter.SHOW_TEXT, {
             acceptNode: (n) => {
                 if (n.parentNode.closest('script, style, #sfx-island-wrap, .kdrama-circle-container')) return NodeFilter.FILTER_REJECT;
                 return NodeFilter.FILTER_ACCEPT;
             }
         });
         let node;
         while (node = walker.nextNode()) {
             textNodes.push(node);
         }

         const regex = new RegExp(escapeRegex(query), 'gi');
         matches = [];

         textNodes.forEach(node => {
             const val = node.nodeValue;
             regex.lastIndex = 0;
             const fragment = document.createDocumentFragment();
             let lastIndex = 0;
             let match;
             while ((match = regex.exec(val)) !== null) {
                 fragment.appendChild(document.createTextNode(val.slice(lastIndex, match.index)));
                 const highlight = document.createElement('span');
                 highlight.className = 'sfx-search-highlight';
                 highlight.textContent = match[0];
                 fragment.appendChild(highlight);
                 matches.push(highlight);
                 lastIndex = match.index + match[0].length;
             }
             if (lastIndex > 0) {
                 fragment.appendChild(document.createTextNode(val.slice(lastIndex)));
                 node.parentNode.replaceChild(fragment, node);
             }
         });

         activeMatchIndex = -1;
         if (matches.length > 0) {
             activeMatchIndex = 0;
             highlightActiveMatch();
         }
         updateCounter(activeMatchIndex + 1, matches.length);
         updateNormalSearchCompletedPrompt(lastSearchedQuery, matches.length);
    }

    function updateNormalSearchCompletedPrompt(query, matchCount, extraMsg = '', showButton = true) {
        const prompt = document.getElementById('sfx-search-completed-prompt');
        if (!prompt) return;
        const wrap = document.getElementById('sfx-island-wrap');
        const msgEl = document.getElementById('sfx-search-completed-msg');
        const btnEl = document.getElementById('sfx-search-completed-btn');
        const searchOpen = !!wrap && wrap.classList.contains('sfx-search-open');
        const integrationEnabled = getSetting('sfx-search-integration-enabled', false);
        const q = String(query || '').trim();
        const canOfferCompleted = !!completedDramasApi && completedDramasApi.hasSubsites() && !completedDramasApi.isLoaded();

        if (!searchOpen || integrationEnabled || q.length < 2 || matchCount > 0) {
            prompt.hidden = true;
            return;
        }
        if (extraMsg) {
            if (msgEl) msgEl.textContent = extraMsg;
            if (btnEl) {
                btnEl.hidden = !showButton;
                btnEl.disabled = false;
            }
            prompt.hidden = false;
            return;
        }
        if (!canOfferCompleted) {
            prompt.hidden = true;
            return;
        }
        if (msgEl) msgEl.textContent = 'No matches on this page';
        if (btnEl) {
            btnEl.hidden = false;
            btnEl.disabled = false;
            btnEl.textContent = 'Search in Completed Dramas';
        }
        prompt.hidden = false;
    }

    function clearHighlights() {
        const highlights = document.querySelectorAll('.sfx-search-highlight');
        highlights.forEach(hl => {
            const text = document.createTextNode(hl.textContent);
            hl.parentNode.replaceChild(text, hl);
        });
        const contentArea = document.querySelector('.entry-text article');
        if (contentArea) contentArea.normalize();
        matches = [];
        activeMatchIndex = -1;
    }

    function getSetting(key, defaultValue) {
        if (sfxSettingCache.has(key)) {
            const cached = sfxSettingCache.get(key);
            return sfxIsBlank(cached) ? defaultValue : cached;
        }
        let val, fromGM = false, fromLS = false;
        if (typeof GM_getValue !== 'undefined') {
            try { val = GM_getValue(key); fromGM = !sfxIsBlank(val); }
            catch (e) { console.warn('SinFlixModifier GM_getValue error:', e); }
        }
        if (sfxIsBlank(val)) {
            try {
                const lsVal = localStorage.getItem(key);
                if (!sfxIsBlank(lsVal)) {
                    try { val = JSON.parse(lsVal); } catch (e) { val = lsVal; }
                    fromLS = !sfxIsBlank(val);
                }
            } catch (e) { console.warn('SinFlixModifier localStorage error:', e); }
        }
        let finalVal = (val !== undefined && val !== null && val !== '') ? val : defaultValue;
        if (typeof defaultValue === 'boolean' && typeof finalVal === 'string') {
            if (finalVal.toLowerCase() === 'true') finalVal = true;
            else if (finalVal.toLowerCase() === 'false') finalVal = false;
        }
        if (fromGM) {
            try {
                const serialized = JSON.stringify(finalVal);
                if (localStorage.getItem(key) !== serialized) {
                    localStorage.setItem(key, serialized);
                }
            } catch (e) {}
        } else if (fromLS && !fromGM && typeof GM_setValue !== 'undefined') {
            try { GM_setValue(key, finalVal); } catch (e) {}
        }
        sfxSettingCache.set(key, sfxIsBlank(val) ? undefined : finalVal);
        return finalVal;
    }

    function setSetting(key, value) {
        sfxSettingCache.set(key, value);
        if (typeof GM_setValue !== 'undefined') {
            try { GM_setValue(key, value); } catch (e) { console.warn('SinFlixModifier GM_setValue error:', e); }
        }
        try { localStorage.setItem(key, JSON.stringify(value)); }
        catch (e) { console.warn('SinFlixModifier localStorage.setItem error:', e); }
    }

    let sfxBackToTopShown = null;
    function updateBackToTopVisibility() {
        const topBtn = document.getElementById('sfx-back-to-top');
        const show = !!topBtn && getSetting('sfx-back-to-top-enabled', true) && window.scrollY > 300;
        if (show === sfxBackToTopShown) return;
        sfxBackToTopShown = show;
        if (topBtn) topBtn.classList.toggle('sfx-show', show);
        // Lifts the chat/settings stack above the back-to-top button.
        document.documentElement.classList.toggle('sfx-btt-visible', show);
    }

    function downloadHostLabel(href) {
        try {
            const host = new URL(href, location.href).hostname.replace(/^www\./i, '');
            const parts = host.split('.');
            if (parts.length < 2 || /^\d+(?:\.\d+){3}$/.test(host)) return host;
            const suffix = parts.slice(-2).join('.');
            const compoundSuffixes = new Set(['co.uk', 'com.au', 'co.in', 'co.nz', 'co.za', 'co.jp', 'com.br']);
            const domainParts = compoundSuffixes.has(suffix) ? parts.slice(-3) : parts.slice(-2);
            return domainParts[0].length <= 2 ? domainParts.join('.') : domainParts[0];
        } catch (_) { return href; }
    }

    function getArticleSectionHeading(element) {
        const article = element.closest('.entry-text article');
        if (!article) return null;
        while (element.parentElement !== article) element = element.parentElement;
        for (let sibling = element.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
            if (sibling.matches('h1,h2,h3,h4,h5,h6')) return sibling;
        }
        return null;
    }

    function isDownloadListingLink(anchor, includeSideProjects = false) {
        if (anchor.closest('.admonition, blockquote, .sfx-project-note, h1,h2,h3,h4,h5,h6')) return false;
        const heading = getArticleSectionHeading(anchor);
        if (!includeSideProjects && heading && /side\s*projects?/i.test(heading.textContent)) return false;
        const row = anchor.closest('p,li,tr,.sfx-completed-drama-item');
        return !!row && (!!row.querySelector('.sfx-drama-title') || /\[[^\]]*\b(?:\d{3,4}p|4k)\b/i.test(row.textContent));
    }

    function refreshDownloadLinkLabels(root = document.querySelector('.entry-text article')) {
        if (!root) return;
        const compact = getSetting('sfx-compact-download-links', true);
        const anchors = root.matches && root.matches('a[href]') ? [root] : [...root.querySelectorAll('a[href]')];
        for (const anchor of anchors) {
            if (anchor.childElementCount || !/^https?:$/i.test(anchor.protocol)) continue;
            if (!isDownloadListingLink(anchor)) {
                if (anchor.hasAttribute('data-sfx-link-original')) {
                    anchor.textContent = anchor.dataset.sfxLinkOriginal;
                    if (anchor.dataset.sfxLinkOriginalTitle) anchor.title = anchor.dataset.sfxLinkOriginalTitle;
                    else anchor.removeAttribute('title');
                    delete anchor.dataset.sfxLinkOriginal;
                    delete anchor.dataset.sfxLinkOriginalTitle;
                }
                continue;
            }
            const text = anchor.textContent.trim();
            if (!anchor.hasAttribute('data-sfx-link-original')) {
                const bareUrl = anchor.href.replace(/^https?:\/\//i, '').replace(/\/$/, '');
                if (!/^(?:https?:\/\/|www\.)/i.test(text) && text.replace(/\/$/, '') !== bareUrl) continue;
                anchor.dataset.sfxLinkOriginal = anchor.textContent;
                anchor.dataset.sfxLinkOriginalTitle = anchor.getAttribute('title') || '';
            }
            const label = compact ? downloadHostLabel(anchor.href) : anchor.dataset.sfxLinkOriginal;
            if (anchor.textContent !== label) anchor.textContent = label;
            const title = compact ? anchor.href : anchor.dataset.sfxLinkOriginalTitle;
            if (title) anchor.title = title;
            else anchor.removeAttribute('title');
        }
    }

    let sfxActiveNote = null;
    let sfxNoteListenersBound = false;
    function bindProjectNoteListeners() {
        if (sfxNoteListenersBound) return;
        sfxNoteListenersBound = true;
        document.addEventListener('keydown', e => { if (e.key === 'Escape' && sfxActiveNote && sfxActiveNote.isOpen()) { sfxActiveNote.close(); e.preventDefault(); } });
        document.addEventListener('pointerdown', e => { const n = sfxActiveNote; if (n && n.isOpen() && !n.trigger.contains(e.target) && !n.tip.contains(e.target)) n.close(); });
        window.addEventListener('resize', () => { if (sfxActiveNote && sfxActiveNote.isOpen()) sfxActiveNote.position(); });
        window.addEventListener('scroll', () => {
            const n = sfxActiveNote;
            if (!n || !n.isOpen()) return;
            const r = n.trigger.getBoundingClientRect();
            if (r.bottom < 0 || r.top > innerHeight) n.close(); else n.position();
        }, { passive: true });
    }

    function enhanceProjectNotes(root) {
        if (!root) return;
        bindProjectNoteListeners();
        let index = document.querySelectorAll('.sfx-project-note').length;
        for (const note of root.querySelectorAll('span[style]')) {
            if (note.closest('.sfx-project-note') || note.style.color !== 'orange') continue;
            const heading = getArticleSectionHeading(note);
            if (!heading || !/side\s*projects?/i.test(heading.textContent)) continue;
            // Only per-title notes follow a download row. Keep section-wide notices inline.
            let boundary = note.previousSibling;
            const indentation = [];
            while (boundary && boundary.nodeType === Node.TEXT_NODE && !boundary.textContent.trim()) {
                indentation.push(boundary);
                boundary = boundary.previousSibling;
            }
            if (!boundary || boundary.nodeName !== 'BR') continue;
            const rowNodes = [];
            for (let node = boundary.previousSibling; node && node.nodeName !== 'BR'; node = node.previousSibling) rowNodes.unshift(node);
            const rowText = rowNodes.map(node => node.textContent).join('');
            if (!/\[[^\]]*\b(?:\d{3,4}p|4k)\b/i.test(rowText)) continue;
            const title = rowText.split('[')[0].trim();
            const trigger = document.createElement('button');
            trigger.type = 'button';
            trigger.className = 'sfx-project-note-trigger';
            trigger.setAttribute('aria-label', `Project note for ${title}`);
            trigger.setAttribute('aria-expanded', 'false');
            trigger.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 10v7M12 7v1"/></svg>';
            const tip = document.createElement('span');
            tip.id = `sfx-project-note-${++index}`;
            tip.className = 'sfx-project-note';
            tip.setAttribute('role', 'tooltip');
            tip.setAttribute('popover', 'hint');
            const nativePopover = 'popover' in HTMLElement.prototype;
            if (!nativePopover) tip.dataset.sfxFallback = '';
            else if (tip.popover !== 'hint') tip.setAttribute('popover', 'auto');
            trigger.setAttribute('popovertarget', tip.id);
            trigger.setAttribute('popovertargetaction', 'show');
            const nativeInterest = nativePopover && 'interestForElement' in HTMLButtonElement.prototype;
            if (nativeInterest) trigger.setAttribute('interestfor', tip.id);
            // Keep the note in reading order and preserve its orange styling and links.
            let following = note.nextSibling;
            while (following && following.nodeType === Node.TEXT_NODE && !following.textContent.trim()) following = following.nextSibling;
            if (following && following.nodeName === 'BR') following.remove();
            indentation.forEach(node => node.remove());
            tip.append(note);
            boundary.before(trigger, tip);
            let closeTimer;
            const isOpen = () => nativePopover ? tip.matches(':popover-open') : tip.classList.contains('sfx-note-open');
            const position = () => {
                const r = trigger.getBoundingClientRect(), t = tip.getBoundingClientRect();
                tip.style.left = `${Math.max(12, Math.min(r.right - t.width, innerWidth - t.width - 12))}px`;
                const below = r.bottom + 6 + t.height <= innerHeight - 12;
                tip.style.top = `${Math.max(12, below ? r.bottom + 6 : r.top - t.height - 6)}px`;
            };
            const close = () => {
                clearTimeout(closeTimer);
                if (nativePopover && isOpen()) tip.hidePopover();
                tip.classList.remove('sfx-note-open');
                trigger.setAttribute('aria-expanded', 'false');
            };
            const noteApi = { trigger, tip, isOpen, close, position };
            const show = () => {
                if (sfxActiveNote && sfxActiveNote !== noteApi) sfxActiveNote.close();
                sfxActiveNote = noteApi;
                clearTimeout(closeTimer);
                if (nativePopover && !isOpen()) tip.showPopover();
                else if (!nativePopover) tip.classList.add('sfx-note-open');
                trigger.setAttribute('aria-expanded', 'true');
                position();
            };
            const scheduleClose = () => { closeTimer = setTimeout(() => { if (!trigger.matches(':hover,:focus') && !tip.matches(':hover')) close(); }, 180); };
            if (!nativeInterest) {
                trigger.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') show(); });
                trigger.addEventListener('focus', show);
                trigger.addEventListener('pointerleave', scheduleClose);
                trigger.addEventListener('blur', scheduleClose);
                tip.addEventListener('pointerenter', () => clearTimeout(closeTimer));
                tip.addEventListener('pointerleave', scheduleClose);
            }
            trigger.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); show(); });
            tip.addEventListener('toggle', () => {
                trigger.setAttribute('aria-expanded', String(isOpen()));
                if (isOpen()) { sfxActiveNote = noteApi; position(); }
            });
        }
    }

    function openSettingsDialog(page = 'general') {
        const dialog = document.getElementById('sfx-settings-dialog');
        if (!dialog) return;
        const wrap = document.getElementById('sfx-island-wrap');
        wrap.classList.add('sfx-settings-open');
        const button = [...dialog.querySelectorAll('[data-settings-page]')].find(el => el.dataset.settingsPage === page);
        if (button) button.click();
        if (!dialog.open) {
            const credentials = getTmdbCredentials();
            dialog.querySelector('#sfx-input-tmdb-read-token').value = credentials.readToken;
            dialog.querySelector('#sfx-input-tmdb-api-key').value = credentials.apiKey;
            dialog.showModal();
        }
    }

    function createAppleSpinner(size = 18) {
        const blades = '<span></span>'.repeat(12);
        return `<span class="sfx-apple-spinner" style="--sfx-spin-size:${size}px" aria-hidden="true">${blades}</span>`;
    }

    function buildSettingsDialog(wrap) {
        const oldView = wrap.querySelector('#sfx-island-settings-view');
        const groups = [...oldView.querySelectorAll('.sfx-settings-section-title')].map(heading => ({ name: heading.textContent.trim(), group: heading.nextElementSibling }));
        const close = oldView.querySelector('#sfx-island-settings-close');
        close.setAttribute('aria-label', 'Close settings');
        close.setAttribute('type', 'button');
        const pages = [
            ['general', 'General', 'Everyday browsing, navigation, and chat preferences.', '<rect x="4" y="6" width="16" height="4" rx="2"/><circle cx="9" cy="8" r="1.4" fill="currentColor" stroke="none"/><rect x="4" y="14" width="16" height="4" rx="2"/><circle cx="15" cy="16" r="1.4" fill="currentColor" stroke="none"/>', 'linear-gradient(145deg,#9ea4b0,#6b707a)'],
            ['links', 'Links & downloads', 'Choose how download links look and open.', '<path d="M10 13a5 5 0 0 0 7.07 0l2.43-2.43a5 5 0 0 0-7.07-7.07L11 4.93"/><path d="M14 11a5 5 0 0 0-7.07 0L4.5 13.43a5 5 0 0 0 7.07 7.07L13 19.07"/>', 'linear-gradient(145deg,#38bdf8,#0a84ff)'],
            ['drama', 'Drama actions', 'Control what happens when you click a drama title.', '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9.5 5 2.5-5 2.5z" fill="currentColor" stroke="none"/>', 'linear-gradient(145deg,#a78bfa,#5e5ce6)'],
            ['tmdb', 'TheMovieDB', 'Connect posters, ratings, trailers, cast, and episodes.', '<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6-5.4-2.8-5.4 2.8 1-6-4.4-4.3 6.1-.9z"/>', 'linear-gradient(145deg,#ff6482,#ff2d55)'],
            ['hosts', 'Download hosts', 'Customize BuzzHeavier, Transfer.it, pst.moe, and PrivateBin.', '<path d="M12 3v12m-4.5-4.5L12 15l4.5-4.5M4 17.5V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1.5"/>', 'linear-gradient(145deg,#ffb340,#ff9500)'],
            ['about', 'About', 'SinFlix Modifier and helpful links.', '<path d="M12 11v6m0-10h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0"/>', '#6e8995']
        ];
        const version = (typeof GM_info !== 'undefined' && GM_info.script && GM_info.script.version) || '26.12.28';
        const dialog = document.createElement('dialog');
        dialog.id = 'sfx-settings-dialog';
        dialog.setAttribute('closedby', 'any');
        dialog.setAttribute('aria-label', 'SinFlix Settings');
        dialog.innerHTML = `<div class="sfx-settings-layout">
            <aside class="sfx-settings-sidebar">
                <div class="sfx-settings-search">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>
                    <input type="search" id="sfx-settings-search-input" placeholder="Search settings" aria-label="Search settings" autocomplete="off" />
                </div>
                <nav aria-label="Settings categories">${pages.map(([id, label, , iconMarkup, bg]) => `<button type="button" data-settings-page="${id}"><span class="sfx-settings-nav-icon" style="background:${bg}"><svg viewBox="0 0 24 24" aria-hidden="true">${iconMarkup}</svg></span><span>${label}</span></button>`).join('')}</nav>
            </aside>
            <div class="sfx-settings-scroll-container sfx-settings-main">${pages.map(([id, label, description]) => `<section data-settings-panel="${id}" hidden><h2>${label}</h2><p class="sfx-settings-intro">${description}</p></section>`).join('')}<div class="sfx-settings-empty" id="sfx-settings-empty" hidden>No matching settings found.</div></div>
        </div>`;
        dialog.appendChild(close);
        const aboutBody = document.createElement('div');
        aboutBody.className = 'sfx-settings-about';
        aboutBody.innerHTML = `<p>SinFlix Modifier <strong>${escapeHtml(version)}</strong></p><p>Drama previews and download tools, in one userscript.</p><a href="https://github.com/mthlpbs/sinflix-modifier" target="_blank" rel="noopener noreferrer">View project on GitHub</a>`;
        dialog.querySelector('[data-settings-panel="about"]').appendChild(aboutBody);

        const mapping = { 'General Layout': 'general', 'Search Integration': 'general', 'Drama Title Click Options': 'drama', 'TheMovieDB': 'tmdb', 'Download Enhancements': 'links' };
        for (const { name, group } of groups) {
            const panel = dialog.querySelector(`[data-settings-panel="${mapping[name] || 'hosts'}"]`);
            const heading = document.createElement('h3');
            heading.textContent = name === 'General Layout' ? 'Page & navigation' : name.replace(/ Options$/, '');
            panel.append(heading, group);
        }

        const linkGroup = document.createElement('div');
        linkGroup.className = 'sfx-settings-group';
        linkGroup.innerHTML = `<div class="sfx-switch-row"><span class="sfx-switch-label">Show host names for download links</span><label class="sfx-switch"><input type="checkbox" id="sfx-toggle-compact-download-links"><span class="sfx-slider"></span></label></div>`;
        const linkPanel = dialog.querySelector('[data-settings-panel="links"]');
        linkPanel.insertBefore(linkGroup, linkPanel.querySelector('h3'));
        const appearanceHeading = document.createElement('h3');
        appearanceHeading.textContent = 'Link appearance';
        linkGroup.before(appearanceHeading);
        const descriptions = {
            'sfx-toggle-back-to-top': 'Quickly return to the top of long pages.',
            'sfx-toggle-move-ongoing': 'Show ongoing dramas before completed titles.',
            'sfx-toggle-completed-old-view': 'Show a button to load all completed dramas from the split pages directly on SinFlix.',
            'sfx-toggle-search-integration': 'Open Search as a Korean-only command palette powered by IMDb and MyDramaList, including actor and actress TV series.',
            'sfx-select-search-sources': 'Choose which providers power Korean title and cast results in the command palette.',
            'sfx-select-chat-style': 'Open SinFlix Chat in a popup window or a new browser tab.',
            'sfx-toggle-drama-search': 'Open drama details or quick actions when you click a title.',
            'sfx-toggle-tmdb-enabled': 'Show artwork, ratings, trailers, cast, and episode details.',
            'sfx-toggle-compact-download-links': 'Replace long URLs with host names. Short names keep their suffix, such as x.gd.',
            'sfx-toggle-buzzheavier': 'Turn plain BuzzHeavier IDs into clickable links.',
            'sfx-toggle-buzzheavier-ui': 'Enable the redesigned BuzzHeavier download card and row action capsules.',
            'sfx-toggle-buzzheavier-split': 'Group BuzzHeavier files into separate sections by video quality.',
            'sfx-toggle-buzzheavier-copy-all': 'Show a button to copy all direct download links in a section.',
            'sfx-toggle-buzzheavier-custom-select': 'Choose specific episodes before copying links.',
            'sfx-toggle-transferit-ui': 'Enable enhanced copy buttons and summary actions on Transfer.it.',
            'sfx-toggle-transferit-copy-all': 'Show a Copy All action for Transfer.it folder listings.',
            'sfx-toggle-pst-dark': 'Apply a dark reading theme on pst.moe.',
            'sfx-toggle-pst-copy-options': 'Group links by quality with copy actions on pst.moe.',
            'sfx-toggle-pst-same-tab': 'Open pst.moe links in the current tab.',
            'sfx-toggle-darklab-dark': 'Apply a dark reading theme on p.darklab.sh and 0g.gg.',
            'sfx-toggle-darklab-copy-options': 'Group links by quality with copy actions on PrivateBin pages.',
            'sfx-toggle-darklab-same-tab': 'Open PrivateBin links in the current tab.'
        };
        for (const input of dialog.querySelectorAll('input:not(#sfx-settings-search-input), select')) {
            const row = input.closest('.sfx-switch-row, .sfx-settings-select-row, .sfx-settings-input-row');
            const label = row && row.querySelector('.sfx-switch-label, .sfx-select-label, .sfx-input-label');
            if (!label) continue;
            input.setAttribute('aria-label', label.textContent);
            if (descriptions[input.id]) {
                const copy = document.createElement('div');
                copy.className = 'sfx-setting-copy';
                label.before(copy);
                copy.appendChild(label);
                const hint = document.createElement('span');
                hint.className = 'sfx-setting-hint';
                hint.id = `${input.id}-hint`;
                hint.textContent = descriptions[input.id];
                copy.appendChild(hint);
                input.setAttribute('aria-describedby', hint.id);
            }
        }
        const searchInput = dialog.querySelector('#sfx-settings-search-input');
        const emptyEl = dialog.querySelector('#sfx-settings-empty');
        let currentPageId = 'general';

        const resetSearchVisibility = () => {
            dialog.querySelectorAll('.sfx-settings-group, .sfx-settings-group h3, [data-settings-panel] h3, .sfx-switch-row, .sfx-settings-select-row, .sfx-settings-input-row, .sfx-settings-row-divider, .sfx-settings-btn-row, .sfx-settings-guide-card').forEach(el => {
                el.hidden = false;
            });
            emptyEl.hidden = true;
        };

        const selectPage = id => {
            currentPageId = id;
            if (searchInput) {
                searchInput.value = '';
                resetSearchVisibility();
            }
            for (const panel of dialog.querySelectorAll('[data-settings-panel]')) {
                const active = panel.dataset.settingsPanel === id;
                panel.hidden = !active;
                panel.classList.remove('sfx-panel-active');
                if (active) {
                    void panel.offsetWidth;
                    panel.classList.add('sfx-panel-active');
                }
            }
            for (const button of dialog.querySelectorAll('[data-settings-page]')) {
                if (button.dataset.settingsPage === id) button.setAttribute('aria-current', 'page');
                else button.removeAttribute('aria-current');
            }
            dialog.querySelector('.sfx-settings-main').scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
        };

        if (searchInput) {
            dialog.addEventListener('keydown', e => {
                if (e.key === '/' && !e.target.matches('input, select, textarea')) {
                    e.preventDefault();
                    searchInput.focus();
                }
            });
            dialog.addEventListener('cancel', e => {
                if (searchInput.value) {
                    e.preventDefault();
                    selectPage(currentPageId);
                    searchInput.blur();
                }
            });
            searchInput.addEventListener('input', () => {
                const q = searchInput.value.trim().toLowerCase();
                if (!q) {
                    selectPage(currentPageId);
                    return;
                }
                let totalMatches = 0;
                for (const panel of dialog.querySelectorAll('[data-settings-panel]')) {
                    let panelMatches = 0;
                    const groupsInPanel = panel.querySelectorAll('.sfx-settings-group');
                    groupsInPanel.forEach(group => {
                        const rows = [...group.querySelectorAll('.sfx-switch-row, .sfx-settings-select-row, .sfx-settings-input-row')];
                        const heading = group.previousElementSibling;
                        const headingHit = heading?.tagName === 'H3' && heading.textContent.toLowerCase().includes(q);
                        let groupMatches = 0;
                        rows.forEach(row => {
                            const match = headingHit || row.textContent.toLowerCase().includes(q);
                            row.hidden = !match;
                            if (match) groupMatches++;
                        });
                        group.querySelectorAll('.sfx-settings-row-divider').forEach(div => { div.hidden = true; });
                        group.querySelectorAll('.sfx-settings-btn-row, .sfx-settings-guide-card').forEach(extra => {
                            extra.hidden = groupMatches === 0 || !extra.textContent.toLowerCase().includes(q);
                        });
                        group.hidden = groupMatches === 0;
                        const prevHeading = group.previousElementSibling;
                        if (prevHeading && prevHeading.tagName === 'H3') prevHeading.hidden = groupMatches === 0;
                        panelMatches += groupMatches;
                    });
                    panel.hidden = panelMatches === 0;
                    panel.classList.toggle('sfx-panel-active', panelMatches > 0);
                    totalMatches += panelMatches;
                }
                emptyEl.hidden = totalMatches > 0;
                for (const button of dialog.querySelectorAll('[data-settings-page]')) {
                    button.removeAttribute('aria-current');
                }
            });
        }

        for (const button of dialog.querySelectorAll('[data-settings-page]')) button.addEventListener('click', () => selectPage(button.dataset.settingsPage));
        selectPage('general');
        oldView.replaceWith(dialog);
        if (!('closedBy' in HTMLDialogElement.prototype)) {
            const outside = e => { const r = dialog.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
            let pressedOutside = false;
            dialog.addEventListener('pointerdown', e => { pressedOutside = e.button === 0 && outside(e); });
            dialog.addEventListener('pointerup', e => { if (e.button === 0 && pressedOutside && outside(e)) dialog.close(); });
        }
    }

    function mountCornerControls(wrap) {
        // Keep this class: the status toasts and island-state logic depend on it.
        wrap.classList.add('sfx-corner-controls');
        const actions = document.createElement('div');
        actions.id = 'sfx-corner-actions';
        actions.className = 'sfx-corner-actions';
        actions.setAttribute('role', 'toolbar');
        actions.setAttribute('aria-label', 'SinFlix quick actions');

        const searchToggle = document.createElement('button');
        searchToggle.id = 'sfx-dock-search-btn';
        searchToggle.className = 'sfx-dock-btn';
        searchToggle.type = 'button';
        searchToggle.setAttribute('aria-label', 'Search page');
        searchToggle.setAttribute('aria-expanded', 'false');
        searchToggle.setAttribute('aria-controls', 'sfx-island-default-view');
        searchToggle.dataset.tooltip = 'Search';
        searchToggle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" class="sfx-dock-stroke"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>';

        const sep = document.createElement('span');
        sep.className = 'sfx-dock-sep';
        sep.setAttribute('aria-hidden', 'true');

        const chatBtn = wrap.querySelector('#sfx-island-chat');
        chatBtn.type = 'button';
        chatBtn.classList.add('sfx-dock-btn');
        chatBtn.setAttribute('aria-label', 'Open SinFlix Chat');
        chatBtn.dataset.tooltip = 'SinFlix Chat';
        chatBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" class="sfx-dock-stroke"><path d="M5 5.5h14A2.5 2.5 0 0 1 21.5 8v7a2.5 2.5 0 0 1-2.5 2.5h-7.2L7 21v-3.5H5A2.5 2.5 0 0 1 2.5 15V8A2.5 2.5 0 0 1 5 5.5Z"/><path d="M7.5 10h9M7.5 13.5h5.5"/></svg>';

        const settingsBtn = wrap.querySelector('#sfx-island-settings');
        settingsBtn.type = 'button';
        settingsBtn.classList.add('sfx-dock-btn');
        settingsBtn.setAttribute('aria-label', 'Open settings');
        settingsBtn.dataset.tooltip = 'Settings';
        settingsBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" class="sfx-dock-stroke"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>';

        // Remove unused inline divider left behind in default view
        const oldDivider = wrap.querySelector('#sfx-island-default-view .sfx-island-divider');
        if (oldDivider) oldDivider.remove();

        actions.append(searchToggle, sep, chatBtn, settingsBtn);
        wrap.append(actions);

        const searchInput = wrap.querySelector('#sfx-island-input');
        const closeSearch = () => {
            wrap.classList.remove('sfx-search-open');
            searchToggle.setAttribute('aria-expanded', 'false');
            const completedPrompt = wrap.querySelector('#sfx-search-completed-prompt');
            if (completedPrompt) completedPrompt.hidden = true;
        };
        searchToggle.addEventListener('click', (e) => {
            e.stopPropagation();
            if (getSetting('sfx-search-integration-enabled', false) && typeof openCommandPaletteFn === 'function') {
                closeSearch();
                openCommandPaletteFn();
                return;
            }
            const open = wrap.classList.toggle('sfx-search-open');
            searchToggle.setAttribute('aria-expanded', String(open));
            if (open && searchInput) {
                setTimeout(() => searchInput.focus(), 40);
                if (searchInput.value.trim().length >= 2) {
                    updateNormalSearchCompletedPrompt(searchInput.value.trim(), matches.length);
                }
            } else {
                const completedPrompt = wrap.querySelector('#sfx-search-completed-prompt');
                if (completedPrompt) completedPrompt.hidden = true;
            }
        });
        document.addEventListener('keydown', (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && isActiveSinFlixPage) {
                const settingsOpen = document.getElementById('sfx-settings-dialog')?.open;
                const tmdbOpen = document.getElementById('sfx-tmdb-modal-backdrop')?.open;
                if (!settingsOpen && !tmdbOpen) {
                    e.preventDefault();
                    if (getSetting('sfx-search-integration-enabled', false) && typeof openCommandPaletteFn === 'function') {
                        closeSearch();
                        openCommandPaletteFn();
                    } else {
                        if (!wrap.classList.contains('sfx-search-open')) {
                            wrap.classList.add('sfx-search-open');
                            searchToggle.setAttribute('aria-expanded', 'true');
                        }
                        if (searchInput) {
                            searchInput.focus();
                            searchInput.select();
                        }
                    }
                    return;
                }
            }
            if (e.key === 'Escape' && wrap.classList.contains('sfx-search-open')) {
                closeSearch();
                searchToggle.focus();
            }
        });
        document.addEventListener('pointerdown', (e) => {
            if (e.button === 0 && wrap.classList.contains('sfx-search-open') && !wrap.contains(e.target)) {
                closeSearch();
            }
        });
        buildSettingsDialog(wrap);
    }

    function setupIslandEvents(wrap) {
        const input = wrap.querySelector('#sfx-island-input');
        const prevBtn = wrap.querySelector('#sfx-island-prev');
        const nextBtn = wrap.querySelector('#sfx-island-next');
        const chatBtn = document.getElementById('sfx-island-chat');
        const settingsBtn = document.getElementById('sfx-island-settings');
        const settingsCloseBtn = wrap.querySelector('#sfx-island-settings-close');
        const toggleInput = wrap.querySelector('#sfx-toggle-back-to-top');
        const toggleBuzzheavier = wrap.querySelector('#sfx-toggle-buzzheavier');
        const toggleBuzzheavierUI = wrap.querySelector('#sfx-toggle-buzzheavier-ui');
        const toggleBuzzheavierSplit = wrap.querySelector('#sfx-toggle-buzzheavier-split');
        const toggleBuzzheavierCopyAll = wrap.querySelector('#sfx-toggle-buzzheavier-copy-all');
        const toggleBuzzheavierCustomSelect = wrap.querySelector('#sfx-toggle-buzzheavier-custom-select');
        const selectDownloadStyle = wrap.querySelector('#sfx-select-download-style');
        const toggleDramaSearch = wrap.querySelector('#sfx-toggle-drama-search');
        const toggleMoveOngoing = wrap.querySelector('#sfx-toggle-move-ongoing');
        const toggleCompletedOldView = wrap.querySelector('#sfx-toggle-completed-old-view');
        const toggleSearchIntegration = wrap.querySelector('#sfx-toggle-search-integration');
        const selectSearchSources = wrap.querySelector('#sfx-select-search-sources');
        const completedPromptBtn = wrap.querySelector('#sfx-search-completed-btn');
        const toggleMegaFetchrr = wrap.querySelector('#sfx-toggle-mega-fetchrr');
        const selectMegaFetchrrStyle = wrap.querySelector('#sfx-select-mega-fetchrr-style');
        const selectChatStyle = wrap.querySelector('#sfx-select-chat-style');
        const selectDramaStyle = wrap.querySelector('#sfx-select-drama-style');
        const selectFileDitchStyle = wrap.querySelector('#sfx-select-fileditch-style');
        const inputGoogleSuffix = wrap.querySelector('#sfx-input-google-suffix');
        const toggleTmdbEnabled = wrap.querySelector('#sfx-toggle-tmdb-enabled');
        const inputTmdbReadToken = wrap.querySelector('#sfx-input-tmdb-read-token');
        const inputTmdbApiKey = wrap.querySelector('#sfx-input-tmdb-api-key');
        const btnSaveTmdb = wrap.querySelector('#sfx-save-tmdb-btn');
        const btnSaveTmdbText = wrap.querySelector('#sfx-save-tmdb-btn-text');
        const togglePstDark = wrap.querySelector('#sfx-toggle-pst-dark');
        const togglePstCopyOptions = wrap.querySelector('#sfx-toggle-pst-copy-options');
        const togglePstSameTab = wrap.querySelector('#sfx-toggle-pst-same-tab');
        const toggleDarklabDark = wrap.querySelector('#sfx-toggle-darklab-dark');
        const toggleDarklabCopyOptions = wrap.querySelector('#sfx-toggle-darklab-copy-options');
        const toggleDarklabSameTab = wrap.querySelector('#sfx-toggle-darklab-same-tab');
        const toggleTransferItUI = wrap.querySelector('#sfx-toggle-transferit-ui');
        const toggleTransferItCopyAll = wrap.querySelector('#sfx-toggle-transferit-copy-all');
        const clearBtn = wrap.querySelector('#sfx-island-search-clear');
        const settingsDialog = wrap.querySelector('#sfx-settings-dialog');
        const compactLinks = wrap.querySelector('#sfx-toggle-compact-download-links');
        if (compactLinks) {
            compactLinks.checked = getSetting('sfx-compact-download-links', true);
            compactLinks.addEventListener('change', () => {
                setSetting('sfx-compact-download-links', compactLinks.checked);
                refreshDownloadLinkLabels();
            });
        }
        if (settingsDialog) settingsDialog.addEventListener('close', () => {
            saveTmdbCredentials(false);
            wrap.classList.remove('sfx-settings-open');
        });

        let isFocused = false;
        let isHovered = false;
        let isScrolled = false;

        function updateIslandState() {
            if (wrap.classList.contains('sfx-corner-controls')) { wrap.classList.remove('sfx-collapsed'); return; }
            if (wrap.classList.contains('sfx-settings-open') || wrap.classList.contains('sfx-progress-mode')) {
                wrap.classList.remove('sfx-collapsed');
                return;
            }
            if (isFocused || isHovered || !isScrolled) {
                wrap.classList.remove('sfx-collapsed');
            } else {
                wrap.classList.add('sfx-collapsed');
            }
        }

        // Scroll listener (at most once per animation frame)
        let scrollTick = false;
        window.addEventListener('scroll', () => {
            if (scrollTick) return;
            scrollTick = true;
            requestAnimationFrame(() => {
                scrollTick = false;
                const scrolled = window.scrollY > 80;
                if (scrolled !== isScrolled) {
                    isScrolled = scrolled;
                    updateIslandState();
                }
                updateBackToTopVisibility();
            });
        }, { passive: true });

        // Hover listeners
        wrap.addEventListener('mouseenter', () => {
            isHovered = true;
            updateIslandState();
        });

        wrap.addEventListener('mouseleave', () => {
            isHovered = false;
            updateIslandState();
        });

        // Focus listeners
        input.addEventListener('focus', () => {
            isFocused = true;
            updateIslandState();
        });

        input.addEventListener('blur', () => {
            isFocused = false;
            updateIslandState();
        });

        // Click collapsed control -> expand and focus
        wrap.addEventListener('click', (e) => {
            if (wrap.classList.contains('sfx-collapsed')) {
                e.preventDefault();
                e.stopPropagation();
                wrap.classList.remove('sfx-collapsed');
                setTimeout(() => input.focus(), 150);
            }
        });

        // Prev / Next actions
        prevBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (matches.length === 0) return;
            activeMatchIndex = (activeMatchIndex - 1 + matches.length) % matches.length;
            highlightActiveMatch();
            updateCounter(activeMatchIndex + 1, matches.length);
        });

        nextBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (matches.length === 0) return;
            activeMatchIndex = (activeMatchIndex + 1) % matches.length;
            highlightActiveMatch();
            updateCounter(activeMatchIndex + 1, matches.length);
        });

        // Search text input handler
        let debounceTimer;
        input.addEventListener('input', () => {
            clearBtn.style.display = input.value ? 'flex' : 'none';
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(() => {
                performSearch(input.value.trim());
            }, 250);
        });

        input.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            e.stopPropagation();
            clearTimeout(debounceTimer);
            const q = input.value.trim();
            if (!q) {
                performSearch('');
                return;
            }
            if (q !== lastSearchedQuery || matches.length === 0) {
                performSearch(q);
            } else {
                activeMatchIndex = e.shiftKey
                    ? (activeMatchIndex - 1 + matches.length) % matches.length
                    : (activeMatchIndex + 1) % matches.length;
                highlightActiveMatch();
                updateCounter(activeMatchIndex + 1, matches.length);
            }
        });

        clearBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            input.value = '';
            lastSearchedQuery = '';
            clearBtn.style.display = 'none';
            performSearch('');
            updateNormalSearchCompletedPrompt('', 0);
            input.focus();
        });

        if (completedPromptBtn) {
            completedPromptBtn.addEventListener('click', async (e) => {
                e.stopPropagation();
                if (!completedDramasApi || !completedDramasApi.hasSubsites()) return;
                const msgEl = wrap.querySelector('#sfx-search-completed-msg');
                completedPromptBtn.disabled = true;
                completedPromptBtn.textContent = 'Loading completed dramas...';
                if (msgEl) msgEl.textContent = 'Enabling & loading Completed Dramas...';
                const res = await completedDramasApi.enableAndLoad();
                const q = input.value.trim();
                if (res && res.ok) {
                    performSearch(q);
                    if (matches.length === 0 && q.length >= 2) {
                        updateNormalSearchCompletedPrompt(q, 0, 'No matches found in Completed Dramas', false);
                    }
                } else {
                    updateNormalSearchCompletedPrompt(q, 0, (res && res.errorMsg) || 'Failed to load completed dramas.', true);
                    completedPromptBtn.disabled = false;
                    completedPromptBtn.textContent = 'Retry Completed Dramas';
                }
            });
        }

        // Action buttons listeners
        chatBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const rawStyle = getSetting('sfx-chat-open-style', 'popup');
            const style = rawStyle === 'tab' ? 'tab' : 'popup';
            const chatUrl = 'https://my.cbox.ws/sin-flix';
            if (style === 'tab') {
                window.open(chatUrl, '_blank', 'noopener,noreferrer');
            } else {
                const w = 520, h = 720;
                const left = Math.max(0, Math.round((screen.width - w) / 2));
                const top = Math.max(0, Math.round((screen.height - h) / 2));
                window.open(chatUrl, 'sinflix_chat', `popup=yes,width=${w},height=${h},left=${left},top=${top},menubar=no,toolbar=no,status=no,resizable=yes,scrollbars=yes`);
            }
        });

        settingsBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            wrap.classList.add('sfx-settings-open');
            openSettingsDialog();
        });

        settingsCloseBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (typeof saveTmdbCredentials === 'function') {
                saveTmdbCredentials(false);
            }
            wrap.classList.remove('sfx-settings-open');
            if (settingsDialog && settingsDialog.open) settingsDialog.close();
            updateIslandState();
        });

        // Initialize toggle states
        toggleInput.checked = getSetting('sfx-back-to-top-enabled', true);
        toggleInput.addEventListener('change', () => {
            setSetting('sfx-back-to-top-enabled', toggleInput.checked);
            updateBackToTopVisibility();
        });

        toggleBuzzheavier.checked = getSetting('sfx-buzzheavier-convert', true);
        toggleBuzzheavier.addEventListener('change', () => {
            setSetting('sfx-buzzheavier-convert', toggleBuzzheavier.checked);
            if (toggleBuzzheavier.checked) {
                const content = document.querySelector('.entry-text article');
                if (content) {
                    enhancePageContent(content);
                }
            }
        });

        toggleBuzzheavierUI.checked = getSetting('sfx-buzzheavier-ui-enhancements', true);
        toggleBuzzheavierUI.addEventListener('change', () => {
            setSetting('sfx-buzzheavier-ui-enhancements', toggleBuzzheavierUI.checked);
            if (window.location.hostname.includes('buzzheavier.com')) {
                if (typeof bhRunEnhance === 'function') bhRunEnhance();
                else enhanceBuzzheavierContent();
            }
        });

        for (const [toggle, key] of [
            [toggleBuzzheavierSplit, 'sfx-bh-quality-split'],
            [toggleBuzzheavierCopyAll, 'sfx-bh-copy-all'],
            [toggleBuzzheavierCustomSelect, 'sfx-bh-custom-select']
        ]) {
            if (!toggle) continue;
            toggle.checked = getSetting(key, true);
            toggle.addEventListener('change', () => {
                setSetting(key, toggle.checked);
                if (window.location.hostname.includes('buzzheavier.com')) {
                    if (typeof bhRunEnhance === 'function') bhRunEnhance();
                    else enhanceBuzzheavierContent();
                }
            });
        }

        if (toggleTransferItUI) {
            toggleTransferItUI.checked = getSetting('sfx-transferit-ui-enhancements', true);
            toggleTransferItUI.addEventListener('change', () => {
                setSetting('sfx-transferit-ui-enhancements', toggleTransferItUI.checked);
                if (window.location.hostname.includes('transfer.it')) {
                    if (typeof tiRunEnhance === 'function') tiRunEnhance();
                    else enhanceTransferItContent();
                }
            });
        }

        if (toggleTransferItCopyAll) {
            toggleTransferItCopyAll.checked = getSetting('sfx-transferit-copy-all', true);
            toggleTransferItCopyAll.addEventListener('change', () => {
                setSetting('sfx-transferit-copy-all', toggleTransferItCopyAll.checked);
                if (window.location.hostname.includes('transfer.it')) {
                    if (typeof tiRunEnhance === 'function') tiRunEnhance();
                    else enhanceTransferItContent();
                }
            });
        }

        selectDownloadStyle.value = getDownloadLinkStyle();
        selectDownloadStyle.addEventListener('change', () => {
            setSetting('sfx-download-link-style', selectDownloadStyle.value);
        });

        toggleDramaSearch.checked = getSetting('sfx-drama-search-enabled', true);
        toggleDramaSearch.addEventListener('change', () => {
            setSetting('sfx-drama-search-enabled', toggleDramaSearch.checked);
            if (toggleDramaSearch.checked) {
                const content = document.querySelector('.entry-text article');
                if (content) {
                    enhancePageContent(content);
                }
            } else {
                // Instantly unwrap and restore drama titles on page
                document.querySelectorAll('.sfx-drama-title').forEach(el => {
                    const parent = el.parentNode;
                    if (parent) {
                        const textNode = document.createTextNode(el.textContent);
                        parent.replaceChild(textNode, el);
                    }
                });
                const contentArea = document.querySelector('.entry-text article');
                if (contentArea) contentArea.normalize();
            }
        });

        toggleMoveOngoing.checked = getSetting('sfx-move-ongoing-top', false);
        toggleMoveOngoing.addEventListener('change', () => {
            setSetting('sfx-move-ongoing-top', toggleMoveOngoing.checked);
            if (toggleMoveOngoing.checked) {
                reorderSections();
            } else {
                if (confirm('Restoring section order requires a page reload. Reload now?')) {
                    window.location.reload();
                }
            }
        });

        if (toggleCompletedOldView) {
            toggleCompletedOldView.checked = getSetting('sfx-completed-old-view', true);
            toggleCompletedOldView.addEventListener('change', () => {
                setSetting('sfx-completed-old-view', toggleCompletedOldView.checked);
                if (typeof syncCompletedOldViewFn === 'function') {
                    syncCompletedOldViewFn();
                }
            });
        }

        if (toggleSearchIntegration) {
            toggleSearchIntegration.checked = getSetting('sfx-search-integration-enabled', false);
            toggleSearchIntegration.addEventListener('change', () => {
                setSetting('sfx-search-integration-enabled', toggleSearchIntegration.checked);
                wrap.classList.remove('sfx-search-open');
                const searchToggle = wrap.querySelector('#sfx-dock-search-btn');
                if (searchToggle) searchToggle.setAttribute('aria-expanded', 'false');
                const completedPrompt = wrap.querySelector('#sfx-search-completed-prompt');
                if (completedPrompt) completedPrompt.hidden = true;
                if (typeof closeCommandPaletteFn === 'function') closeCommandPaletteFn();
            });
        }

        if (selectSearchSources) {
            const rawSources = getSetting('sfx-search-integration-sources', 'both');
            selectSearchSources.value = ['both', 'imdb', 'mydramalist'].includes(rawSources) ? rawSources : 'both';
            selectSearchSources.addEventListener('change', () => {
                setSetting('sfx-search-integration-sources', selectSearchSources.value);
                if (typeof clearIntegratedSearchCacheFn === 'function') clearIntegratedSearchCacheFn();
            });
        }

        if (toggleMegaFetchrr) {
            toggleMegaFetchrr.checked = getSetting('sfx-mega-fetchrr-enabled', true);
            toggleMegaFetchrr.addEventListener('change', () => {
                setSetting('sfx-mega-fetchrr-enabled', toggleMegaFetchrr.checked);
                if (window.location.hostname.includes('mega.nz')) showMegaFetchrrPill();
            });
        }

        if (selectMegaFetchrrStyle) {
            selectMegaFetchrrStyle.value = getSetting('sfx-mega-fetchrr-open-style', 'tab');
            selectMegaFetchrrStyle.addEventListener('change', () => {
                setSetting('sfx-mega-fetchrr-open-style', selectMegaFetchrrStyle.value);
            });
        }

        if (selectChatStyle) {
            const storedChatStyle = getSetting('sfx-chat-open-style', 'popup');
            const normalizedChatStyle = storedChatStyle === 'tab' ? 'tab' : 'popup';
            selectChatStyle.value = normalizedChatStyle;
            selectChatStyle.addEventListener('change', () => {
                setSetting('sfx-chat-open-style', selectChatStyle.value);
            });
        }

        selectDramaStyle.value = getSetting('sfx-drama-search-open-style', 'tab');
        selectDramaStyle.addEventListener('change', () => {
            setSetting('sfx-drama-search-open-style', selectDramaStyle.value);
        });

        if (selectFileDitchStyle) {
            selectFileDitchStyle.value = getSetting('sfx-fileditch-open-style', 'popup');
            selectFileDitchStyle.addEventListener('change', () => {
                setSetting('sfx-fileditch-open-style', selectFileDitchStyle.value);
            });
        }

        inputGoogleSuffix.value = getSetting('sfx-google-search-suffix', 'TV Series');
        inputGoogleSuffix.addEventListener('input', () => {
            setSetting('sfx-google-search-suffix', inputGoogleSuffix.value.trim());
        });

        if (toggleTmdbEnabled) {
            toggleTmdbEnabled.checked = getSetting('sfx-tmdb-enabled', false);
            toggleTmdbEnabled.addEventListener('change', () => {
                setSetting('sfx-tmdb-enabled', toggleTmdbEnabled.checked);
            });
        }

        function saveTmdbCredentials(showFeedback = true) {
            let readVal = inputTmdbReadToken ? inputTmdbReadToken.value.trim() : '';
            let apiVal = inputTmdbApiKey ? inputTmdbApiKey.value.trim() : '';
            if (readVal.toLowerCase().startsWith('bearer ')) {
                readVal = readVal.slice(7).trim();
                if (inputTmdbReadToken) inputTmdbReadToken.value = readVal;
            }
            setSetting('sfx-tmdb-read-token', readVal);
            setSetting('sfx-tmdb-api-key', apiVal);

            if (showFeedback && btnSaveTmdb && btnSaveTmdbText) {
                btnSaveTmdb.classList.add('sfx-saved');
                btnSaveTmdbText.textContent = 'Saved \u2713';
                setTimeout(() => {
                    btnSaveTmdb.classList.remove('sfx-saved');
                    btnSaveTmdbText.textContent = 'Save Credentials';
                }, 2000);
            }
        }

        let tmdbSaveTimer;
        const saveTmdbNow = (feedback) => { clearTimeout(tmdbSaveTimer); saveTmdbCredentials(feedback); };
        for (const [el, key] of [[inputTmdbReadToken, 'readToken'], [inputTmdbApiKey, 'apiKey']]) {
            if (!el) continue;
            el.value = getTmdbCredentials()[key];
            el.addEventListener('input', () => { clearTimeout(tmdbSaveTimer); tmdbSaveTimer = setTimeout(() => saveTmdbCredentials(false), 300); });
            el.addEventListener('change', () => saveTmdbNow(false));
            el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); saveTmdbNow(true); } });
        }

        if (btnSaveTmdb) {
            btnSaveTmdb.addEventListener('click', (e) => {
                e.preventDefault();
                saveTmdbCredentials(true);
            });
        }

        window.addEventListener('beforeunload', () => {
            saveTmdbCredentials(false);
        });

        if (togglePstDark) {
            togglePstDark.checked = getSetting('sfx-pst-dark-mode', false);
            togglePstDark.addEventListener('change', () => {
                setSetting('sfx-pst-dark-mode', togglePstDark.checked);
                applyPstDarkMode(togglePstDark.checked);
            });
        }

        if (togglePstCopyOptions) {
            togglePstCopyOptions.checked = getSetting('sfx-pst-copy-options', true);
            togglePstCopyOptions.addEventListener('change', () => {
                setSetting('sfx-pst-copy-options', togglePstCopyOptions.checked);
                if (window.location.hostname.includes('pst.moe')) {
                    window.location.reload();
                }
            });
        }

        if (togglePstSameTab) {
            togglePstSameTab.checked = getSetting('sfx-pst-open-same-tab', true);
            togglePstSameTab.addEventListener('change', () => {
                setSetting('sfx-pst-open-same-tab', togglePstSameTab.checked);
            });
        }

        const isDarklabPage = window.location.hostname.includes('darklab.sh') ||
                              window.location.hostname.includes('0g.gg') ||
                              window.location.href.includes('darklab.sh') ||
                              window.location.href.includes('0g.gg') ||
                              (document.querySelector('#prettyprint, #prettymessage, #cleartext') !== null && !window.location.hostname.includes('pst.moe'));

        if (toggleDarklabDark) {
            toggleDarklabDark.checked = getSetting('sfx-darklab-dark-mode', false);
            toggleDarklabDark.addEventListener('change', () => {
                setSetting('sfx-darklab-dark-mode', toggleDarklabDark.checked);
                if (isDarklabPage) {
                    applyPstDarkMode(toggleDarklabDark.checked);
                }
            });
        }

        if (toggleDarklabCopyOptions) {
            toggleDarklabCopyOptions.checked = getSetting('sfx-darklab-copy-options', true);
            toggleDarklabCopyOptions.addEventListener('change', () => {
                setSetting('sfx-darklab-copy-options', toggleDarklabCopyOptions.checked);
                if (isDarklabPage) {
                    window.location.reload();
                }
            });
        }

        if (toggleDarklabSameTab) {
            toggleDarklabSameTab.checked = getSetting('sfx-darklab-open-same-tab', true);
            toggleDarklabSameTab.addEventListener('change', () => {
                setSetting('sfx-darklab-open-same-tab', toggleDarklabSameTab.checked);
            });
        }
    }

    function applyPstDarkMode(enabled) {
        if (enabled) {
            document.body.classList.add('sfx-pst-dark');
        } else {
            document.body.classList.remove('sfx-pst-dark');
        }
    }

    function reorderSections() {
        const content = document.querySelector('.entry-text article');
        if (!content) return;
        if (content.dataset.sectionsReordered === 'true') return;

        try {
            const headers = Array.from(content.querySelectorAll('h4'));
            let currentlyAiringHeader = null;
            let insertBeforeHeader = null;

            for (const header of headers) {
                if (header.textContent.trim().toLowerCase().includes('currently airing')) {
                    currentlyAiringHeader = header;
                    break;
                }
            }

            if (!currentlyAiringHeader) {
                headers.forEach(h => h.classList.add('sinflix-visible'));
                content.dataset.sectionsReordered = 'true';
                return;
            }

            const firstH4 = headers[0];
            for (const header of headers) {
                if (header === firstH4) continue;
                if (header === currentlyAiringHeader) continue;
                insertBeforeHeader = header;
                break;
            }

            if (!insertBeforeHeader) {
                headers.forEach(h => h.classList.add('sinflix-visible'));
                content.dataset.sectionsReordered = 'true';
                return;
            }

            const airingIndex = headers.indexOf(currentlyAiringHeader);
            const insertIndex = headers.indexOf(insertBeforeHeader);

            if (airingIndex < insertIndex) {
                content.dataset.sectionsReordered = 'true';
                headers.forEach(h => h.classList.add('sinflix-visible'));
                return;
            }

            const currentlyAiringContent = [];
            let currentElement = currentlyAiringHeader.nextElementSibling;
            while (currentElement && currentElement.tagName !== 'H4') {
                currentlyAiringContent.push(currentElement);
                currentElement = currentElement.nextElementSibling;
            }

            currentlyAiringHeader.remove();
            currentlyAiringContent.forEach(el => el.remove());

            const parentElement = insertBeforeHeader.parentNode;
            parentElement.insertBefore(currentlyAiringHeader, insertBeforeHeader);

            let insertAfter = currentlyAiringHeader;
            currentlyAiringContent.forEach(el => {
                parentElement.insertBefore(el, insertAfter.nextSibling);
                insertAfter = el;
            });

            if (insertAfter.nextSibling && insertAfter.nextSibling.tagName !== 'HR') {
                const separator = document.createElement('hr');
                parentElement.insertBefore(separator, insertAfter.nextSibling);
            }

            content.dataset.sectionsReordered = 'true';
            content.querySelectorAll('h4').forEach(h => h.classList.add('sinflix-visible'));
        } catch (error) {
            console.error('Sinflix Modifier: Error reordering sections:', error);
            content.querySelectorAll('h4').forEach(h => h.classList.add('sinflix-visible'));
        }
    }

    function enhanceDayHeaders(root) {
        if (!root) return;
        const blockquotes = root.querySelectorAll('blockquote');
        const dayRegex = /daily|monday|tuesday|wednesday|thursday|friday|saturday|sunday/i;
        const toTitleCase = str => str.toLowerCase().replace(/\b([a-z])/g, m => m.toUpperCase());
        blockquotes.forEach(bq => {
            if (bq.classList.contains('sfx-day-header')) return;
            const p = bq.querySelector('p');
            if (!p) return;
            const text = p.textContent.trim();
            if (dayRegex.test(text)) {
                bq.classList.add('sfx-day-header');

                let titleText = text;
                let noteText = '';
                const openParenIdx = text.indexOf('(');
                if (openParenIdx !== -1) {
                    titleText = text.slice(0, openParenIdx).trim();
                    noteText = text.slice(openParenIdx).trim().replace(/^\(+|\)+$/g, '').trim();
                    if (/^note\s*:/i.test(noteText)) {
                        noteText = '';
                    }
                }
                const displayTitle = toTitleCase(titleText);

                bq.innerHTML = `
                    <div class="sfx-day-header-wrap">
                        <span class="sfx-day-pill">
                            <svg class="sfx-day-icon" viewBox="0 0 24 24" aria-hidden="true">
                                <rect x="3" y="5" width="18" height="16" rx="3"/>
                                <path d="M16 3v4M8 3v4M3 10h18"/>
                            </svg>
                            <span class="sfx-day-title">${escapeHtml(displayTitle)}</span>
                        </span>
                        <span class="sfx-day-rule" aria-hidden="true"></span>
                        ${noteText ? `<span class="sfx-day-note">${escapeHtml(noteText)}</span>` : ''}
                    </div>
                `;
            }
        });
    }

    function renderCompletedDramasList(items, insertParent, insertBeforeNode) {
        if (!insertParent) return null;
        insertParent.querySelectorAll('#sfx-completed-dramas-container, .sfx-filter-container').forEach(el => el.remove());

        const container = document.createElement('div');
        container.id = 'sfx-completed-dramas-container';

        items.forEach(item => {
            if (!item || !item.nodes || item.nodes.length === 0) return;
            const itemDiv = document.createElement('div');
            itemDiv.className = 'sfx-completed-drama-item';
            itemDiv.style.marginBottom = '6px';
            if (item.episodes !== null && !isNaN(item.episodes)) {
                itemDiv.dataset.episodes = item.episodes;
            }
            item.nodes.forEach(node => {
                if (node) itemDiv.appendChild(node);
            });
            container.appendChild(itemDiv);
        });

        // Calculate counts for each range dynamically
        const dramaItems = container.querySelectorAll('.sfx-completed-drama-item');
        const counts = { all: dramaItems.length, '12': 0, '16': 0, '20': 0, '30': 0, '50': 0, '100': 0, '100+': 0 };
        dramaItems.forEach(item => {
            const episodes = parseInt(item.dataset.episodes, 10);
            if (!isNaN(episodes)) {
                if (episodes <= 12) counts['12']++;
                else if (episodes <= 16) counts['16']++;
                else if (episodes <= 20) counts['20']++;
                else if (episodes <= 30) counts['30']++;
                else if (episodes <= 50) counts['50']++;
                else if (episodes <= 100) counts['100']++;
                else counts['100+']++;
            }
        });

        const filterContainer = document.createElement('div');
        filterContainer.className = 'sfx-filter-container';

        const filterRanges = [
            { label: 'All', key: 'all' },
            { label: '1–12', key: '12' },
            { label: '13–16', key: '16' },
            { label: '17–20', key: '20' },
            { label: '21–30', key: '30' },
            { label: '31–50', key: '50' },
            { label: '51–100', key: '100' },
            { label: '100+', key: '100+' }
        ];

        function filterCompletedDramas(rangeKey) {
            const itemsToFilter = container.querySelectorAll('.sfx-completed-drama-item');
            itemsToFilter.forEach(item => {
                const episodes = parseInt(item.dataset.episodes, 10);
                let visible = false;
                if (rangeKey === 'all') {
                    visible = true;
                } else if (isNaN(episodes)) {
                    visible = false;
                } else {
                    switch (rangeKey) {
                        case '12': visible = (episodes <= 12); break;
                        case '16': visible = (episodes > 12 && episodes <= 16); break;
                        case '20': visible = (episodes > 16 && episodes <= 20); break;
                        case '30': visible = (episodes > 20 && episodes <= 30); break;
                        case '50': visible = (episodes > 30 && episodes <= 50); break;
                        case '100': visible = (episodes > 50 && episodes <= 100); break;
                        case '100+': visible = (episodes > 100); break;
                    }
                }
                item.style.display = visible ? '' : 'none';
            });
        }

        filterRanges.forEach(range => {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'sfx-filter-chip';
            if (range.key === 'all') chip.classList.add('sfx-active');

            const labelSpan = document.createElement('span');
            labelSpan.textContent = range.label;
            chip.appendChild(labelSpan);

            const countVal = counts[range.key];
            if (countVal !== undefined) {
                const countSpan = document.createElement('span');
                countSpan.className = 'sfx-filter-chip-count';
                countSpan.textContent = countVal;
                chip.appendChild(countSpan);
            }

            chip.dataset.key = range.key;
            chip.addEventListener('click', () => {
                filterContainer.querySelectorAll('.sfx-filter-chip').forEach(c => c.classList.remove('sfx-active'));
                chip.classList.add('sfx-active');
                filterCompletedDramas(range.key);
            });

            filterContainer.appendChild(chip);
        });

        insertParent.insertBefore(filterContainer, insertBeforeNode || null);
        insertParent.insertBefore(container, insertBeforeNode || null);
        return { container, filterContainer, count: dramaItems.length };
    }

    function setupCompletedDramasFilter(content) {
        if (!content) return;
        const { header, contentEls } = extractCompletedSectionElements(content);
        if (!header || contentEls.length === 0) return;

        const items = extractDramaItemsFromElements(contentEls);
        const hasDramaItems = items.some(i => i.hasListingMarker);
        const parent = contentEls[0].parentNode;
        if (!parent) return;

        // Case A: Direct drama listing (e.g. completed-drama sub-sites or main site if dramas are listed directly)
        if (hasDramaItems) {
            const anchor = contentEls[0];
            renderCompletedDramasList(items, parent, anchor);
            contentEls.forEach(el => el.remove());
            syncCompletedOldViewFn = null;
            completedDramasApi = null;
            return;
        }

        // Case B: Split-links mode (main page links to separate completed-drama pages)
        const subsiteLinks = extractCompletedSubsiteLinksFromDoc(document, window.location.href);
        if (subsiteLinks.length === 0) {
            // Do not render an empty/useless episode filter bar
            syncCompletedOldViewFn = null;
            completedDramasApi = null;
            return;
        }

        // Dynamically sync discovered sub-site URLs into storage (never hardcoded)
        const discoveredUrls = subsiteLinks.map(l => l.url);
        const cachedUrls = getCachedCompletedSubsiteUrls();
        const cachedNorm = cachedUrls.map(u => normalizePageUrl(u)).sort().join('|');
        const discoveredNorm = discoveredUrls.map(u => normalizePageUrl(u)).sort().join('|');
        const lastUpdated = Number(getSetting(COMPLETED_SUBSITE_UPDATED_AT_KEY, 0)) || 0;
        if (cachedNorm !== discoveredNorm || Date.now() - lastUpdated >= COMPLETED_SUBSITE_REFRESH_MS) {
            saveCompletedSubsiteUrls(discoveredUrls);
        }

        const state = {
            loaded: false,
            loading: false,
            errorMsg: '',
            failedCount: 0,
            succeededCount: 0,
            loadedCount: 0
        };
        let activeLoadPromise = null;

        const createSpinnerIcon = () => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="animation: sfx-spin 1s linear infinite;"><path d="M12 4V2A10 10 0 0 0 2 12h2a8 8 0 0 1 8-8z"/></svg>`;
        const createLoadIcon = () => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;

        function clearLoadedOldView() {
            parent.querySelectorAll('#sfx-completed-dramas-container, .sfx-filter-container').forEach(el => el.remove());
            contentEls.forEach(el => { el.style.display = ''; });
            state.loaded = false;
            state.loadedCount = 0;
            state.succeededCount = 0;
            state.failedCount = 0;
        }

        function loadAllSubsiteDramas() {
            if (state.loading && activeLoadPromise) return activeLoadPromise;
            state.loading = true;
            state.errorMsg = '';
            renderOldViewBar();

            activeLoadPromise = (async () => {
                try {
                    const total = subsiteLinks.length;
                    let completed = 0;
                    const results = new Array(total).fill(null);

                    const updateProgress = () => {
                        const btn = parent.querySelector('#sfx-load-old-view-btn');
                        if (btn) {
                            btn.innerHTML = `${createSpinnerIcon()}<span>Loading completed dramas (${completed}/${total})...</span>`;
                        }
                    };
                    updateProgress();

                    await Promise.all(subsiteLinks.map(async (link, idx) => {
                        try {
                            const html = await makeSfxRequest(link.url);
                            const doc = new DOMParser().parseFromString(html, 'text/html');
                            const parsedArticle = doc.querySelector('.entry-text article') || doc.querySelector('article') || doc.body;
                            const { contentEls: remoteContentEls } = extractCompletedSectionElements(parsedArticle);
                            const remoteItems = extractDramaItemsFromElements(remoteContentEls);
                            const validItems = remoteItems.filter(i => i.hasListingMarker);
                            results[idx] = { ok: validItems.length > 0, items: validItems, url: link.url };
                        } catch (_) {
                            results[idx] = { ok: false, items: [], url: link.url };
                        } finally {
                            completed++;
                            updateProgress();
                        }
                    }));

                    const combinedItems = [];
                    let succeeded = 0;
                    let failed = 0;
                    for (const res of results) {
                        if (res && res.ok) {
                            succeeded++;
                            for (const item of res.items) {
                                const importedNodes = [];
                                for (const n of item.nodes) {
                                    const cloned = document.importNode(n, true);
                                    const clean = sanitizeImportedNode(cloned);
                                    if (clean) importedNodes.push(clean);
                                }
                                if (importedNodes.length > 0) {
                                    combinedItems.push({
                                        nodes: importedNodes,
                                        text: item.text,
                                        episodes: item.episodes,
                                        hasListingMarker: item.hasListingMarker
                                    });
                                }
                            }
                        } else {
                            failed++;
                        }
                    }

                    state.loading = false;
                    if (!getSetting('sfx-completed-old-view', true)) {
                        syncCompletedOldView();
                        return { ok: false, count: 0, errorMsg: 'Completed dramas view is disabled.' };
                    }

                    if (combinedItems.length === 0) {
                        state.errorMsg = `Could not load completed dramas from the ${total} linked page${total === 1 ? '' : 's'}. Check your connection or try again.`;
                        renderOldViewBar();
                        return { ok: false, count: 0, errorMsg: state.errorMsg };
                    }

                    contentEls.forEach(el => { el.style.display = 'none'; });
                    const rendered = renderCompletedDramasList(combinedItems, parent, contentEls[0]);
                    state.loaded = true;
                    state.succeededCount = succeeded;
                    state.failedCount = failed;
                    state.loadedCount = rendered ? rendered.count : combinedItems.length;
                    state.errorMsg = failed > 0 ? `Loaded partial list (${failed} of ${total} page${total === 1 ? '' : 's'} failed to load).` : '';

                    renderOldViewBar();

                    if (rendered && rendered.container) {
                        await enhancePageContent(rendered.container);
                        refreshDownloadLinkLabels(rendered.container);
                    }
                    return { ok: true, count: state.loadedCount, errorMsg: state.errorMsg };
                } finally {
                    state.loading = false;
                    activeLoadPromise = null;
                }
            })();

            return activeLoadPromise;
        }

        function renderOldViewBar() {
            const oldBar = parent.querySelector('#sfx-old-view-bar');
            if (oldBar) oldBar.remove();

            if (!getSetting('sfx-completed-old-view', true)) {
                return;
            }

            const bar = document.createElement('div');
            bar.id = 'sfx-old-view-bar';
            bar.className = 'sfx-old-view-bar';

            if (!state.loaded) {
                const btn = document.createElement('button');
                btn.id = 'sfx-load-old-view-btn';
                btn.type = 'button';
                btn.className = 'sfx-old-view-btn';
                btn.disabled = state.loading;
                if (state.loading) {
                    btn.innerHTML = `${createSpinnerIcon()}<span>Loading completed dramas (0/${subsiteLinks.length})...</span>`;
                } else {
                    const label = state.errorMsg ? 'Retry Loading Completed Dramas' : 'Load Completed Dramas';
                    btn.innerHTML = `${createLoadIcon()}<span>${label}</span>`;
                }
                btn.addEventListener('click', loadAllSubsiteDramas);
                bar.appendChild(btn);

                const meta = document.createElement('span');
                meta.className = 'sfx-old-view-meta';
                meta.textContent = `From ${subsiteLinks.length} linked page${subsiteLinks.length === 1 ? '' : 's'}`;
                bar.appendChild(meta);
            } else {
                const dot = document.createElement('span');
                dot.className = 'sfx-old-view-dot';
                dot.setAttribute('aria-hidden', 'true');
                bar.appendChild(dot);

                const meta = document.createElement('span');
                meta.className = 'sfx-old-view-meta';
                meta.textContent = `${state.loadedCount} dramas · ${state.succeededCount}/${subsiteLinks.length} pages`;
                bar.appendChild(meta);

                const collapseBtn = document.createElement('button');
                collapseBtn.id = 'sfx-collapse-old-view-btn';
                collapseBtn.type = 'button';
                collapseBtn.className = 'sfx-old-view-secondary-btn';
                collapseBtn.textContent = 'Show Links Only';
                collapseBtn.addEventListener('click', () => {
                    clearLoadedOldView();
                    state.errorMsg = '';
                    renderOldViewBar();
                });
                bar.appendChild(collapseBtn);

                if (state.failedCount > 0) {
                    const retryBtn = document.createElement('button');
                    retryBtn.id = 'sfx-load-old-view-btn';
                    retryBtn.type = 'button';
                    retryBtn.className = 'sfx-old-view-secondary-btn';
                    retryBtn.textContent = 'Retry';
                    retryBtn.addEventListener('click', () => {
                        clearLoadedOldView();
                        loadAllSubsiteDramas();
                    });
                    bar.appendChild(retryBtn);
                }
            }

            if (state.errorMsg) {
                const errEl = document.createElement('div');
                errEl.className = 'sfx-old-view-error';
                errEl.textContent = state.errorMsg;
                bar.appendChild(errEl);
            }

            const insertRef = parent.querySelector('.sfx-filter-container') || contentEls[0];
            parent.insertBefore(bar, insertRef);
        }

        function syncCompletedOldView() {
            if (!getSetting('sfx-completed-old-view', true)) {
                const oldBar = parent.querySelector('#sfx-old-view-bar');
                if (oldBar) oldBar.remove();
                clearLoadedOldView();
                state.errorMsg = '';
                return;
            }
            renderOldViewBar();
        }

        syncCompletedOldViewFn = syncCompletedOldView;
        completedDramasApi = {
            hasSubsites: () => subsiteLinks.length > 0,
            isLoaded: () => state.loaded,
            isLoading: () => state.loading,
            getSubsiteCount: () => subsiteLinks.length,
            enableAndLoad: async () => {
                if (!getSetting('sfx-completed-old-view', true)) {
                    setSetting('sfx-completed-old-view', true);
                    const toggle = document.getElementById('sfx-toggle-completed-old-view');
                    if (toggle) toggle.checked = true;
                    syncCompletedOldView();
                }
                if (state.loaded) {
                    return { ok: true, alreadyLoaded: true, count: state.loadedCount, errorMsg: '' };
                }
                return await loadAllSubsiteDramas();
            }
        };
        syncCompletedOldView();
    }

    function enhancePageContent(root) {
        if (!root) return Promise.resolve();
        const convertBuzz = getSetting('sfx-buzzheavier-convert', true);
        const searchEnabled = getSetting('sfx-drama-search-enabled', true);

        if (!convertBuzz && !searchEnabled) return Promise.resolve();

        const buzzRegex = /\b(?![a-zA-Z]{12}\b)([a-zA-Z0-9]{12})\b/g;
        const dramaPatterns = [
            /^(?:\(reup\)|\(redo\))?\s*([^[]+?)\s*\[/,
            /^(?:\(reup\)|\(redo\))?\s*([^([]+?)\s*[\[(][^\])]*[\])][\s\S]*?\((?:e?\d+(?:\s+of\s+\d+)?|\d+)ep\)\s*-/i,
            /^([a-zA-Z0-9][^[]*?)\s*\[/,
            /^(?:\(reup\)|\(redo\))?\s*([^-]+?)\s*-\s*coming\s+soon/i,
            /^(?:\(reup\)|\(redo\))?\s*([^-]+?)\s*-\s*$/,
            /^(?:\(reup\)|\(redo\))?\s*([^[]+?)\s*\[.*?\]\s*\((?:e?\d+(?:\s+of\s+\d+)?|\d+)ep\)\s*-/i,
            /^(?:\(reup\)|\(redo\))?\s*([^[]+?(?:\s+S\d+)?)\s*\[.*?\]\s*\(\d+ep\)\s*-/i,
            /^(?:\(reup\)|\(redo\))?\s*([^[]+?)\s*\[.*?\]\s*\(e\d+\s+of\s+\d+\)\s*-/i,
            /^(?:\(reup\)|\(redo\))?\s*([^[]+?)\s*\[.*?\]\s*\(.*?ep.*?\)\s*-/i,
            /^(?:\(reup\)|\(redo\))?\s*([^[]+?)\s*\[.*?\]\s*\((?:e?\d+(?:\s+of\s+\d+)?|\d+)ep\)/i
        ];

        function getDramaMatch(line) {
            if (!searchEnabled) return null;
            const cleanText = line.trim();
            if (cleanText.length < 10) return null;

            const lower = cleanText.toLowerCase();
            if (!cleanText.includes('[') && !cleanText.includes('(') && !cleanText.includes('-') && !lower.includes('soon')) {
                return null;
            }

            for (const pattern of dramaPatterns) {
                const match = line.match(pattern);
                if (match && match[1]) {
                    const dramaName = match[1].trim().replace(/:$/, '').trim().replace(/\s+/g, ' ');
                    if (dramaName.length > 0 && dramaName.length < 200) {
                        const rawText = match[1];
                        const startIndex = line.indexOf(rawText);
                        if (startIndex !== -1) {
                            return {
                                name: dramaName,
                                start: startIndex,
                                length: rawText.length
                            };
                        }
                    }
                }
            }
            return null;
        }

        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
            acceptNode: function(n) {
                const parent = n.parentNode;
                if (!parent) return NodeFilter.FILTER_REJECT;
                const tag = parent.tagName;
                if (['A', 'SCRIPT', 'STYLE', 'NOSCRIPT'].includes(tag)) return NodeFilter.FILTER_REJECT;
                if (parent.closest('a, .sfx-drama-title, .sfx-project-note, .sfx-project-note-trigger')) return NodeFilter.FILTER_REJECT;
                return n.nodeValue.trim().length > 0 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
            }
        });

        const textNodes = [];
        let node;
        while (node = walker.nextNode()) {
            textNodes.push(node);
        }

        let idx = 0;
        let resolveEnhance = null;
        const enhanceDone = new Promise(resolve => { resolveEnhance = resolve; });
        function processBatch() {
            const batchSize = 80;
            const end = Math.min(idx + batchSize, textNodes.length);
            for (; idx < end; idx++) {
                const textNode = textNodes[idx];
                const parent = textNode.parentNode;
                if (!parent) continue;

                const text = textNode.nodeValue;
                buzzRegex.lastIndex = 0;
                const hasBuzzId = convertBuzz && buzzRegex.test(text);
                const mightHaveDrama = searchEnabled && (text.includes('[') || text.includes('(') || text.includes('-') || text.toLowerCase().includes('soon'));

                if (!hasBuzzId && !mightHaveDrama) continue;

                const lines = text.split('\n');
                const fragment = document.createDocumentFragment();
                let modified = false;

                lines.forEach((line, lineIdx) => {
                    const lineFrag = document.createDocumentFragment();
                    buzzRegex.lastIndex = 0;
                    const dramaMatch = getDramaMatch(line);

                    if (dramaMatch) {
                        modified = true;
                        // Prefix before drama name
                        if (dramaMatch.start > 0) {
                            lineFrag.appendChild(document.createTextNode(line.slice(0, dramaMatch.start)));
                        }

                        // Drama name title span
                        const titleSpan = document.createElement('span');
                        titleSpan.className = 'sfx-drama-title';
                        titleSpan.setAttribute('data-name', dramaMatch.name);
                        titleSpan.setAttribute('role', 'button');
                        titleSpan.setAttribute('tabindex', '0');
                        titleSpan.setAttribute('aria-haspopup', 'dialog');
                        titleSpan.textContent = line.slice(dramaMatch.start, dramaMatch.start + dramaMatch.length);
                        lineFrag.appendChild(titleSpan);

                        // Suffix after drama name
                        const suffix = line.slice(dramaMatch.start + dramaMatch.length);
                        if (suffix.length > 0) {
                            if (convertBuzz) {
                                lineFrag.appendChild(convertTextWithLinks(suffix, buzzRegex));
                            } else {
                                lineFrag.appendChild(document.createTextNode(suffix));
                            }
                        }
                    } else {
                        // Just regular text (maybe convert BuzzHeavier)
                        if (convertBuzz && buzzRegex.test(line)) {
                            modified = true;
                            lineFrag.appendChild(convertTextWithLinks(line, buzzRegex));
                        } else {
                            lineFrag.appendChild(document.createTextNode(line));
                        }
                    }

                    fragment.appendChild(lineFrag);
                    if (lineIdx < lines.length - 1) {
                        fragment.appendChild(document.createTextNode('\n'));
                    }
                });

                if (modified) {
                    parent.replaceChild(fragment, textNode);
                }
            }

            if (idx < textNodes.length) {
                setTimeout(processBatch, 0);
            } else if (resolveEnhance) {
                resolveEnhance();
            }
        }

        function convertTextWithLinks(text, regex) {
            regex.lastIndex = 0;
            const frag = document.createDocumentFragment();
            let lastIdx = 0;
            let match;
            while ((match = regex.exec(text)) !== null) {
                if (match.index > lastIdx) {
                    frag.appendChild(document.createTextNode(text.slice(lastIdx, match.index)));
                }
                const link = document.createElement('a');
                link.href = 'https://buzzheavier.com/' + match[1];
                link.textContent = link.href;
                const dlStyle = getSetting('sfx-download-link-style', 'tab');
                if (dlStyle === 'popup') {
                    link.addEventListener('click', function(e) {
                        e.preventDefault();
                        e.stopPropagation();
                        sfxOpenPopup(this.href);
                    });
                    link.removeAttribute('target');
                } else {
                    link.target = '_blank';
                }
                frag.appendChild(link);
                lastIdx = match.index + match[0].length;
            }
            if (lastIdx < text.length) {
                frag.appendChild(document.createTextNode(text.slice(lastIdx)));
            }
            return frag;
        }

        processBatch();
        return enhanceDone;
    }

    function sfxOpenPopup(url) {
        const pw = 950;
        const ph = 700;
        const pl = Math.round((screen.width - pw) / 2);
        const pt = Math.round((screen.height - ph) / 2);
        const name = "sfx_popup_" + Math.random().toString(36).substring(2, 9);
        const w = window.open(url, name, `popup=yes,width=${pw},height=${ph},left=${pl},top=${pt},menubar=no,toolbar=no,status=no,location=yes,resizable=yes,scrollbars=yes`);
        if (!w) {
            showNotification('Popup blocked! Allow popups for this site.', 'error', 6000);
        }
        return w;
    }

    function getDownloadLinkStyle() {
        const style = getSetting('sfx-download-link-style', 'tab');
        return ['tab', 'popup', 'self'].includes(style) ? style : 'tab';
    }

    function openDownloadLink(url, style = getDownloadLinkStyle(), reservedPopup = null) {
        if (style === 'self') window.location.assign(url);
        else if (style === 'popup') {
            if (reservedPopup) {
                if (!reservedPopup.closed) reservedPopup.location.href = url;
            } else sfxOpenPopup(url);
        } else if (typeof GM_openInTab === 'function') GM_openInTab(url, { active: true, insert: true });
        else window.open(url, '_blank', 'noopener,noreferrer');
    }

    let downloadNavigationBound = false;
    function setupDownloadNavigation() {
        if (downloadNavigationBound) return;
        downloadNavigationBound = true;
        // Capture existing and later-added links before page handlers or stale per-link handlers.
        document.addEventListener('click', e => {
            if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
            const anchor = e.target.closest('a[href]');
            if (!anchor || !/^https?:$/.test(anchor.protocol) || anchor.hasAttribute('hx-get')) return;
            const articleLink = anchor.closest('.entry-text article') && isDownloadListingLink(anchor, true);
            const pasteLink = anchor.closest('.sfx-pst-container, #prettyprint, #prettymessage, #cleartext, pre');
            const buzzFile = /(^|\.)buzzheavier\.com$/i.test(anchor.hostname) && /^\/[a-zA-Z0-9]{12}\/?$/.test(anchor.pathname) && anchor.closest('table, .sfx-quality-section');
            const searchLink = anchor.matches('#sfx-tmdb-dl-dramaday, #sfx-tmdb-dl-extto');
            if (!articleLink && !pasteLink && !buzzFile && !searchLink) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            openDownloadLink(anchor.href);
        }, true);
    }

    function showNotification(message, type = 'info', duration = 3000) {
        const existing = document.querySelector('.sfx-notification');
        if (existing) existing.remove();

        const notification = document.createElement('div');
        notification.className = `sfx-notification ${type}`;
        notification.textContent = message;

        document.body.appendChild(notification);

        setTimeout(() => {
            notification.classList.add('show');
        }, 10);

        setTimeout(() => {
            notification.classList.remove('show');
            setTimeout(() => {
                if (notification.parentNode) notification.remove();
            }, 300);
        }, duration);
    }


    function openMegaInFetchrr(megaUrl, openStyle) {
        const style = openStyle || getSetting('sfx-mega-fetchrr-open-style', 'tab');
        if (typeof GM_setValue !== 'undefined') {
            GM_setValue('pendingMegaLink', megaUrl);
        } else {
            localStorage.setItem('pendingMegaLink', megaUrl);
        }
        const fetchrrUrl = 'https://fetchrr.io/';
        if (style === 'self') {
            window.location.href = fetchrrUrl;
        } else if (style === 'popup') {
            const w = 900, h = 700;
            const left = Math.round((screen.width  - w) / 2);
            const top  = Math.round((screen.height - h) / 2);
            window.open(fetchrrUrl, 'sfx_fetchrr',
                `width=${w},height=${h},left=${left},top=${top},menubar=no,toolbar=no,location=yes,status=no`);
        } else {
            window.open(fetchrrUrl, '_blank');
        }
    }

    function handleFetchrrPage() {
        let pending = '';
        if (typeof GM_getValue !== 'undefined') {
            pending = GM_getValue('pendingMegaLink', '');
            if (pending) GM_setValue('pendingMegaLink', '');
        } else {
            pending = localStorage.getItem('pendingMegaLink') || '';
            if (pending) localStorage.removeItem('pendingMegaLink');
        }

        if (!pending) return;

        function fillAndParse() {
            const input = document.getElementById('mega-link');
            if (!input) return false;

            const nativeSetter = Object.getOwnPropertyDescriptor(
                window.HTMLInputElement.prototype, 'value'
            ).set;
            nativeSetter.call(input, pending);

            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));

            setTimeout(() => {
                const btn = document.querySelector('button.cds--btn--primary:not([disabled])');
                if (btn) {
                    btn.click();
                } else {
                    setTimeout(() => {
                        const btn2 = document.querySelector('button.cds--btn--primary');
                        if (btn2) btn2.click();
                    }, 300);
                }
            }, 150);
            return true;
        }

        let attempts = 0;
        const t = setInterval(() => {
            if (fillAndParse() || ++attempts > 20) clearInterval(t);
        }, 200);
    }

    function handleFileDitchPage() {
        if (!window.opener) return;

        function tryClick() {
            const btn = document.querySelector('a.btn.btn-main[download], a.btn-main[download]');
            if (!btn || !btn.href) return false;
            btn.click();
            setTimeout(() => { try { window.close(); } catch(_) {} }, 3000);
            return true;
        }

        if (!tryClick()) {
            const obs = new MutationObserver(() => {
                if (tryClick()) obs.disconnect();
            });
            obs.observe(document.body || document.documentElement, { childList: true, subtree: true });
            setTimeout(() => { obs.disconnect(); try { window.close(); } catch(_) {} }, 15000);
        }
    }

    function showMegaFetchrrPill() {
        if (!getSetting('sfx-mega-fetchrr-enabled', true)) {
            const existingPill = document.getElementById('sfx-fetchrr-pill');
            if (existingPill) existingPill.remove();
            return;
        }
        const isMegaPage = window.location.href.includes('/file/') || window.location.href.includes('/folder/');
        if (!isMegaPage || document.getElementById('sfx-fetchrr-pill')) return;

        GM_addStyle(`
            #sfx-fetchrr-pill {
                position: fixed;
                bottom: 28px;
                left: 50%;
                transform: translateX(-50%) scale(0.85) translateZ(0);
                z-index: 99999;
                display: inline-flex;
                align-items: center;
                gap: 10px;
                padding: 0 22px;
                height: 50px;
                border-radius: 25px;
                border: 1px solid rgba(0, 178, 89, 0.5);
                background: rgba(18, 18, 18, 0.94);
                backdrop-filter: blur(20px) saturate(1.6);
                -webkit-backdrop-filter: blur(20px) saturate(1.6);
                color: #e8e8e8;
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                font-size: 14px;
                font-weight: 600;
                letter-spacing: 0.15px;
                cursor: pointer;
                white-space: nowrap;
                box-shadow: 0 6px 32px rgba(0,0,0,0.6),
                            0 0 0 1px rgba(255,255,255,0.04) inset,
                            0 1px 0 rgba(255,255,255,0.08) inset;
                transition: transform 0.28s cubic-bezier(0.34, 1.56, 0.64, 1),
                            border-color 0.2s ease,
                            box-shadow 0.2s ease,
                            background 0.2s ease;
                user-select: none;
                will-change: transform;
                opacity: 0;
                pointer-events: none;
            }
            #sfx-fetchrr-pill.sfx-pill-visible {
                opacity: 1;
                pointer-events: auto;
                transform: translateX(-50%) scale(1) translateZ(0);
            }
            #sfx-fetchrr-pill:hover {
                border-color: rgba(0, 210, 100, 0.85);
                background: rgba(0, 40, 20, 0.92);
                box-shadow: 0 8px 36px rgba(0,180,80,0.28), 0 2px 8px rgba(0,0,0,0.5);
                transform: translateX(-50%) scale(1.03) translateY(-2px) translateZ(0);
            }
            #sfx-fetchrr-pill:active {
                transform: translateX(-50%) scale(0.97) translateY(0px) translateZ(0);
            }
            #sfx-fetchrr-pill .sfx-pill-logo {
                width: 22px;
                height: 22px;
                border-radius: 6px;
                background: linear-gradient(135deg, #00c261 0%, #007a40 100%);
                display: flex;
                align-items: center;
                justify-content: center;
                flex-shrink: 0;
                box-shadow: 0 2px 6px rgba(0,180,80,0.4);
            }
            #sfx-fetchrr-pill .sfx-pill-logo svg {
                width: 13px;
                height: 13px;
                fill: #fff;
            }
            #sfx-fetchrr-pill .sfx-pill-text {
                display: flex;
                flex-direction: column;
                gap: 1px;
                line-height: 1;
            }
            #sfx-fetchrr-pill .sfx-pill-label {
                font-size: 13px;
                font-weight: 600;
                color: #fff;
            }
            #sfx-fetchrr-pill .sfx-pill-sub {
                font-size: 10px;
                font-weight: 500;
                color: rgba(255,255,255,0.45);
                letter-spacing: 0.3px;
            }
            #sfx-fetchrr-pill .sfx-pill-arrow {
                margin-left: 2px;
                opacity: 0.5;
                font-size: 16px;
            }
        `);

        const pill = document.createElement('button');
        pill.id = 'sfx-fetchrr-pill';
        pill.title = 'Mirror this MEGA link via Fetchrr.io — unlimited direct download';
        pill.innerHTML = `
            <div class="sfx-pill-logo">
                <svg viewBox="0 0 24 24"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg>
            </div>
            <div class="sfx-pill-text">
                <span class="sfx-pill-label">Mirror on Fetchrr</span>
                <span class="sfx-pill-sub">Direct · Unthrottled</span>
            </div>
            <span class="sfx-pill-arrow">›</span>
        `;

        const appendPill = () => {
            if (!getSetting('sfx-mega-fetchrr-enabled', true) || !document.body || document.getElementById('sfx-fetchrr-pill')) return;
            document.body.appendChild(pill);
            requestAnimationFrame(() => requestAnimationFrame(() => pill.classList.add('sfx-pill-visible')));
        };
        if (document.body) appendPill();
        else document.addEventListener('DOMContentLoaded', appendPill);
        pill.addEventListener('click', () => {
            openMegaInFetchrr(window.location.href);
        });
    }

    function linkifyAndSetupAnchors(container, openSameTab) {
        if (!container) return;

        container.querySelectorAll('a[href]').forEach(a => {
            if (openSameTab) a.target = '_self';
            a.rel = 'noopener noreferrer';
        });

        const linkRegex = /(https?:\/\/[^\s<>"']+)/g;
        const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null, false);
        const nodesToReplace = [];
        let textNode;
        while ((textNode = walker.nextNode())) {
            if (textNode.parentNode && textNode.parentNode.tagName === 'A') continue;
            linkRegex.lastIndex = 0;
            if (linkRegex.test(textNode.nodeValue)) {
                nodesToReplace.push(textNode);
            }
        }

        nodesToReplace.forEach(node => {
            const parent = node.parentNode;
            if (!parent) return;
            const text = node.nodeValue;
            const fragment = document.createDocumentFragment();
            let lastIdx = 0;
            linkRegex.lastIndex = 0;
            let m;
            while ((m = linkRegex.exec(text)) !== null) {
                if (m.index > lastIdx) {
                    fragment.appendChild(document.createTextNode(text.slice(lastIdx, m.index)));
                }
                const a = document.createElement('a');
                a.href = m[0];
                a.textContent = m[0];
                if (openSameTab) a.target = '_self';
                else a.target = '_blank';
                a.rel = 'noopener noreferrer';
                fragment.appendChild(a);
                lastIdx = m.index + m[0].length;
            }
            if (lastIdx < text.length) {
                fragment.appendChild(document.createTextNode(text.slice(lastIdx)));
            }
            parent.replaceChild(fragment, node);
        });
    }

    function enhancePstMoeContent(targetPre) {
        const isDarklab = window.location.hostname.includes('darklab.sh') ||
                          window.location.hostname.includes('0g.gg') ||
                          window.location.href.includes('darklab.sh') ||
                          window.location.href.includes('0g.gg') ||
                          (document.querySelector('#prettyprint, #prettymessage, #cleartext') !== null && !window.location.hostname.includes('pst.moe'));
        const settingKey = isDarklab ? 'sfx-darklab-copy-options' : 'sfx-pst-copy-options';
        const sameTabKey = isDarklab ? 'sfx-darklab-open-same-tab' : 'sfx-pst-open-same-tab';
        const isEnhancedEnabled = getSetting(settingKey, true);
        const isOpenSameTab = getSetting(sameTabKey, true);

        const preElement = targetPre || document.querySelector('#prettyprint, #cleartext, pre');
        if (!preElement) return false;

        const rawText = preElement.textContent || '';
        const hasMega = rawText.includes('mega.nz');

        // On 0g.gg / darklab: quality-wise UI and quality-wise partition MUST show ONLY for mega links
        if (isDarklab && !hasMega) {
            preElement.style.display = '';
            if (preElement.parentElement) {
                preElement.parentElement.classList.remove('hidden');
                preElement.parentElement.style.display = 'block';
                const existingContainer = preElement.parentElement.querySelector('.sfx-pst-container');
                if (existingContainer) existingContainer.remove();
            }
            linkifyAndSetupAnchors(preElement, isOpenSameTab);
            return true;
        }

        const hasTransferIt = rawText.includes('transfer.it');
        if (hasTransferIt) {
            preElement.style.display = '';
            if (preElement.parentElement) {
                preElement.parentElement.classList.remove('hidden');
                preElement.parentElement.style.display = 'block';
                const existingContainer = preElement.parentElement.querySelector('.sfx-pst-container');
                if (existingContainer) existingContainer.remove();
            }
            linkifyAndSetupAnchors(preElement, isOpenSameTab);
            return true;
        }

        // Prevent duplicate container if already processed and ready
        if (preElement.parentElement && preElement.parentElement.querySelector('.sfx-pst-container.sfx-ready')) return true;
        if (preElement.querySelector && preElement.querySelector('.sfx-pst-section')) return true;

        // Clean up any stale or unready container from previous runs or saved mhtml
        if (preElement.parentElement) {
            preElement.parentElement.querySelectorAll('.sfx-pst-container:not(.sfx-ready)').forEach(el => el.remove());
        }

        // Determine if we should perform quality split:
        // - On 0g.gg/darklab: ONLY when hasMega is true
        // - On pst.moe: when hasMega is true or isEnhancedEnabled
        const shouldQualitySplit = isDarklab ? hasMega : (hasMega || isEnhancedEnabled);

        if (shouldQualitySplit) {
            const selectCustomForPstGroup = (sectionEl, sectionLines) => {
                cancelActiveSelection();

                const rows = sectionEl.querySelectorAll('.sfx-pst-row');
                rows.forEach(row => {
                    if (!row.querySelector('.sfx-pst-checkbox-col')) {
                        const cbCol = document.createElement('div');
                        cbCol.className = 'sfx-pst-checkbox-col';
                        cbCol.innerHTML = `<input type="checkbox" class="sfx-pst-row-checkbox" style="cursor: pointer; width: 16px; height: 16px; border-radius: 4px;">`;
                        row.insertBefore(cbCol, row.firstChild);

                        cbCol.querySelector('.sfx-pst-row-checkbox').addEventListener('change', () => {
                            updatePstSelectionCount();
                        });
                    }
                });

                const removePstCheckboxes = () => {
                    sectionEl.querySelectorAll('.sfx-pst-checkbox-col').forEach(el => el.remove());
                };

                const handlePstCancel = () => {
                    removePstCheckboxes();
                    const island = document.getElementById('sfx-island-wrap');
                    if (island) {
                        const actions = island.querySelector('.sfx-island-selection-actions');
                        if (actions) actions.remove();
                        hideProgressIsland(island);
                    }
                };

                const handlePstConfirm = () => {
                    const selectedCbs = Array.from(sectionEl.querySelectorAll('.sfx-pst-row-checkbox')).filter(cb => cb.checked);
                    if (selectedCbs.length === 0) {
                        showProgressIsland("No items selected", "error");
                        removePstCheckboxes();
                        return;
                    }

                    removePstCheckboxes();

                    const fileUrls = [];
                    selectedCbs.forEach(cb => {
                        const row = cb.closest('.sfx-pst-row');
                        if (row) {
                            row.querySelectorAll('a[href]').forEach(a => {
                                fileUrls.push(a.href);
                            });
                        }
                    });

                    if (fileUrls.length > 0) {
                        GM_setClipboard(fileUrls.join('\n'), 'text');
                        showProgressIsland(`Copied ${fileUrls.length} link${fileUrls.length !== 1 ? 's' : ''} successfully!`, 'success');
                    } else {
                        showProgressIsland("No links resolved", "error");
                    }
                };

                const updatePstSelectionCount = () => {
                    const count = Array.from(sectionEl.querySelectorAll('.sfx-pst-row-checkbox')).filter(cb => cb.checked).length;
                    showProgressIsland(`Selected: ${count} item${count !== 1 ? 's' : ''}`, 'selection', handlePstConfirm, handlePstCancel);
                };

                updatePstSelectionCount();
            };

            const text = preElement.textContent || '';
            const lines = text.split('\n');

            function parseSizeStr(sizeStr) {
                if (!sizeStr) return 0;
                const match = sizeStr.match(/^([\d.]+)\s*([a-zA-Z]+)/);
                if (!match) return 0;
                const val = parseFloat(match[1]);
                const unit = match[2].toUpperCase();
                if (unit.startsWith('G')) return val * 1024 * 1024 * 1024;
                if (unit.startsWith('M')) return val * 1024 * 1024;
                if (unit.startsWith('K')) return val * 1024;
                return val;
            }

            function formatSizeStr(bytes) {
                if (!bytes || isNaN(bytes)) return '';
                if (bytes >= 1024 * 1024 * 1024) return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
                if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
                if (bytes >= 1024) return (bytes / 1024).toFixed(1) + ' KB';
                return bytes + ' B';
            }

            const headerRegex = /^---\s+(.*?)(?:\s+\[(.*?)\])?\s+---/;
            const linkRegex = /(https?:\/\/[^\s]+)/g;

            let rawSections = [];
            let currentSection = {
                title: 'General',
                label: 'General',
                sizeText: '',
                lines: []
            };

            lines.forEach(line => {
                const trimmed = line.trim();
                const match = trimmed.match(headerRegex);
                if (match) {
                    if (currentSection.lines.length > 0 || currentSection.label !== 'General') {
                        rawSections.push(currentSection);
                    }
                    currentSection = {
                        title: trimmed,
                        label: match[1].trim(),
                        sizeText: match[2] ? match[2].trim() : '',
                        lines: []
                    };
                } else {
                    currentSection.lines.push(line);
                }
            });
            if (currentSection.lines.length > 0 || currentSection.label !== 'General') {
                rawSections.push(currentSection);
            }

            // Auto-partition lines by quality like BuzzHeavier if no '---' header was found
            if (rawSections.length === 1 && rawSections[0].label === 'General') {
                const introLines = [];
                const qualityMap = new Map();

                rawSections[0].lines.forEach(line => {
                    const trimmed = line.trim();
                    if (!trimmed) return;
                    linkRegex.lastIndex = 0;
                    const hasLink = linkRegex.test(trimmed);
                    if (!hasLink) {
                        introLines.push(line);
                    } else {
                        const qMatch = trimmed.match(/(\d{3,4})p/i);
                        const qKey = qMatch ? `${qMatch[1]}p` : 'Other';
                        if (!qualityMap.has(qKey)) qualityMap.set(qKey, []);
                        qualityMap.get(qKey).push(line);
                    }
                });

                if (qualityMap.size > 0) {
                    const newSections = [];
                    if (introLines.length > 0) {
                        newSections.push({
                            title: 'General',
                            label: 'General',
                            sizeText: '',
                            lines: introLines
                        });
                    }
                    qualityMap.forEach((qLines, qLabel) => {
                        newSections.push({
                            title: qLabel,
                            label: qLabel,
                            sizeText: '',
                            lines: qLines
                        });
                    });
                    rawSections = newSections;
                }
            }

            // Separate intro metadata section (General with NO URLs) and quality sections
            const introSections = [];
            const qualitySections = [];

            rawSections.forEach(sec => {
                let hasUrl = false;
                sec.lines.forEach(line => {
                    linkRegex.lastIndex = 0;
                    if (linkRegex.test(line)) hasUrl = true;
                });
                if (sec.label === 'General' && !hasUrl) {
                    introSections.push(sec);
                } else {
                    qualitySections.push(sec);
                }
            });

            // Sort quality sections descending by resolution (e.g. 1080p -> 720p -> 540p -> Other) like BuzzHeavier
            const getResolutionNumber = (label) => {
                const m = (label || '').match(/(\d{3,4})/);
                return m ? parseInt(m[1], 10) : 0;
            };

            qualitySections.sort((a, b) => {
                const aRes = getResolutionNumber(a.label);
                const bRes = getResolutionNumber(b.label);
                if (aRes === 0) return 1;
                if (bRes === 0) return -1;
                return bRes - aRes;
            });

            const sections = [...introSections, ...qualitySections];

            let targetMount = preElement;
            if (isDarklab || preElement.id === 'prettyprint') {
                const parent = preElement.parentElement || document.body;
                parent.classList.remove('hidden');
                parent.style.display = 'block';

                let container = parent.querySelector('.sfx-pst-container');
                if (!container) {
                    container = document.createElement('div');
                    container.className = 'sfx-pst-container sfx-ready';
                    parent.appendChild(container);
                } else {
                    container.className = 'sfx-pst-container sfx-ready';
                }
                container.innerHTML = '';
                preElement.style.display = 'none';
                targetMount = container;
            } else {
                preElement.innerHTML = '';
                preElement.style.background = 'transparent';
                preElement.style.border = 'none';
                preElement.style.padding = '0';
                preElement.classList.add('sfx-pst-processed');
            }

            const allPageUrls = [];
            sections.forEach(s => {
                s.lines.forEach(line => {
                    let m;
                    linkRegex.lastIndex = 0;
                    while ((m = linkRegex.exec(line)) !== null) {
                        allPageUrls.push(m[0]);
                    }
                });
            });

            const totalQualitySections = sections.filter(s => {
                let count = 0;
                s.lines.forEach(line => {
                    let m;
                    linkRegex.lastIndex = 0;
                    while ((m = linkRegex.exec(line)) !== null) {
                        count++;
                    }
                });
                return count > 0;
            }).length;

            sections.forEach(section => {
                const sectionUrls = [];
                section.lines.forEach(line => {
                    let match;
                    linkRegex.lastIndex = 0;
                    while ((match = linkRegex.exec(line)) !== null) {
                        sectionUrls.push(match[0]);
                    }
                });

                // If section is General/intro metadata and has NO URLs, render cleanly without quality badge
                if (section.label === 'General' && sectionUrls.length === 0) {
                    const introEl = document.createElement('div');
                    introEl.className = 'sfx-pst-intro';
                    section.lines.forEach(line => {
                        const trimmed = line.trim();
                        if (!trimmed) return;
                        const lineDiv = document.createElement('div');
                        lineDiv.className = 'sfx-pst-text-line';
                        lineDiv.textContent = trimmed;
                        introEl.appendChild(lineDiv);
                    });
                    if (introEl.children.length > 0) {
                        targetMount.appendChild(introEl);
                    }
                    return;
                }

                const sectionEl = document.createElement('div');
                sectionEl.className = 'sfx-quality-section sfx-pst-section';

                const header = document.createElement('div');
                header.className = 'sfx-quality-header sfx-pst-header';

                let copyBtnHtml = '';
                // Quality-wise copy options enabled when copy options setting is active
                const allowCopy = isEnhancedEnabled && sectionUrls.length > 0;
                if (allowCopy) {
                    const copySectionLabel = section.label && section.label !== 'General' ? ` ${escapeHtml(section.label)}` : '';
                    const copyAllQualitiesHtml = totalQualitySections > 1 ? `
                                <div class="sfx-dropdown-divider"></div>
                                <button class="sfx-dropdown-item sfx-copy-all-qualities-item">
                                   <span>Copy All Qualities (${allPageUrls.length})</span>
                                </button>
                    ` : '';

                    copyBtnHtml = `
                        <div class="sfx-copy-dropdown-container">
                            <button class="sfx-bh-copy-dropdown-trigger" title="Copy options${copySectionLabel ? ` for${copySectionLabel}` : ''}">
                                <span>Copy</span>
                            </button>
                            <div class="sfx-copy-dropdown-menu">
                                <button class="sfx-dropdown-item sfx-copy-all-item">
                                   <span>Copy ${section.label !== 'General' ? escapeHtml(section.label) : 'All'} Links (${sectionUrls.length})</span>
                                </button>
                                <div class="sfx-dropdown-divider"></div>
                                <button class="sfx-dropdown-item sfx-custom-select-item">
                                   <span>Select Custom</span>
                                </button>
                                ${copyAllQualitiesHtml}
                            </div>
                        </div>
                    `;
                }

                // Calculate size if not provided in header
                let displaySize = section.sizeText || '';
                if (!displaySize && sectionUrls.length > 0) {
                    let totalBytes = 0;
                    section.lines.forEach(line => {
                        const sm = line.match(/\[([\d.]+\s*[a-zA-Z]+)\]/);
                        if (sm) {
                            totalBytes += parseSizeStr(sm[1]);
                        }
                    });
                    if (totalBytes > 0) {
                        displaySize = formatSizeStr(totalBytes);
                    }
                }

                const epCountText = sectionUrls.length > 0 ? `${sectionUrls.length} Ep${sectionUrls.length !== 1 ? 's' : ''}` : '';
                const sizeBadgeHtml = displaySize ? `
                    <span class="sfx-quality-dot"></span>
                    <span class="sfx-quality-size">${escapeHtml(displaySize)}</span>
                ` : '';

                header.innerHTML = `
                    <div class="sfx-quality-info">
                        <span class="sfx-quality-badge">${escapeHtml(section.label)}</span>
                        ${epCountText ? `<span class="sfx-quality-meta">${epCountText}</span>` : ''}
                        ${sizeBadgeHtml}
                    </div>
                    ${copyBtnHtml ? `<div class="sfx-quality-actions">${copyBtnHtml}</div>` : ''}
                `;
                sectionEl.appendChild(header);

                if (allowCopy) {
                    const dropdownContainer = header.querySelector('.sfx-copy-dropdown-container');
                    if (dropdownContainer) {
                        const trigger = dropdownContainer.querySelector('.sfx-bh-copy-dropdown-trigger');
                        const menu = dropdownContainer.querySelector('.sfx-copy-dropdown-menu');

                        trigger.addEventListener('click', (e) => {
                            e.preventDefault();
                            e.stopPropagation();

                            const isShown = menu.classList.contains('sfx-show');
                            document.querySelectorAll('.sfx-copy-dropdown-menu.sfx-show').forEach(m => {
                                m.classList.remove('sfx-show');
                                m.parentElement.classList.remove('sfx-active');
                            });

                            if (!isShown) {
                                menu.classList.add('sfx-show');
                                dropdownContainer.classList.add('sfx-active');
                            }
                        });

                        const copyAllItem = menu.querySelector('.sfx-copy-all-item');
                        if (copyAllItem) {
                            copyAllItem.addEventListener('click', (e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                menu.classList.remove('sfx-show');
                                dropdownContainer.classList.remove('sfx-active');

                                if (sectionUrls.length > 0) {
                                    GM_setClipboard(sectionUrls.join('\n'), 'text');
                                    const labelDesc = section.label !== 'General' ? `${section.label} ` : '';
                                    showProgressIsland(`Copied ${sectionUrls.length} ${labelDesc}link${sectionUrls.length !== 1 ? 's' : ''} successfully!`, 'success');
                                }
                            });
                        }

                        const customSelectItem = menu.querySelector('.sfx-custom-select-item');
                        if (customSelectItem) {
                            customSelectItem.addEventListener('click', (e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                menu.classList.remove('sfx-show');
                                dropdownContainer.classList.remove('sfx-active');
                                selectCustomForPstGroup(sectionEl, section.lines);
                            });
                        }

                        const copyAllQualitiesItem = menu.querySelector('.sfx-copy-all-qualities-item');
                        if (copyAllQualitiesItem) {
                            copyAllQualitiesItem.addEventListener('click', (e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                menu.classList.remove('sfx-show');
                                dropdownContainer.classList.remove('sfx-active');

                                if (allPageUrls.length > 0) {
                                    GM_setClipboard(allPageUrls.join('\n'), 'text');
                                    showProgressIsland(`Copied all ${allPageUrls.length} links successfully!`, 'success');
                                }
                            });
                        }
                    }
                }

                const contentDiv = document.createElement('div');
                contentDiv.className = 'sfx-pst-content';
                contentDiv.style.display = 'flex';
                contentDiv.style.flexDirection = 'column';

                section.lines.forEach(line => {
                    if (!line.trim()) {
                        const spacer = document.createElement('div');
                        spacer.style.height = '8px';
                        contentDiv.appendChild(spacer);
                        return;
                    }

                    const hasLink = /(https?:\/\/[^\s]+)/.test(line);
                    const row = document.createElement('div');
                    row.className = hasLink ? 'sfx-pst-row' : 'sfx-pst-text-line';

                    const contentSpan = document.createElement('span');
                    if (hasLink) {
                        contentSpan.className = 'sfx-pst-row-content';
                    }

                    linkRegex.lastIndex = 0;
                    let lastIndex = 0;
                    let match;
                    while ((match = linkRegex.exec(line)) !== null) {
                        if (match.index > lastIndex) {
                            contentSpan.appendChild(document.createTextNode(line.slice(lastIndex, match.index)));
                        }

                        const rawUrl = match[0];
                        const cleanUrl = rawUrl.replace(/"/g, '%22');

                        const anchor = document.createElement('a');
                        anchor.href = cleanUrl;
                        if (isOpenSameTab) {
                            anchor.target = '_self';
                            anchor.addEventListener('click', function(e) {
                                if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
                                e.preventDefault();
                                window.location.href = this.href;
                            });
                        } else {
                            const pstDlStyle = getSetting('sfx-download-link-style', 'tab');
                            if (pstDlStyle === 'popup') {
                                anchor.addEventListener('click', function(e) {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    sfxOpenPopup(this.href);
                                });
                                anchor.removeAttribute('target');
                            } else {
                                anchor.target = '_blank';
                            }
                        }
                        anchor.rel = 'noopener noreferrer';
                        anchor.textContent = rawUrl;
                        contentSpan.appendChild(anchor);


                        if (cleanUrl.includes('fileditchfiles.me')) {
                            const dlCircle = document.createElement('span');
                            dlCircle.className = 'sinflix-fd-dl-circle';
                            dlCircle.title = '\u2b07 Download via FileDitch (auto-clicks download & closes)';
                            dlCircle.dataset.fdUrl = cleanUrl;
                            contentSpan.appendChild(dlCircle);
                        }

                        lastIndex = match.index + match[0].length;
                    }

                    if (lastIndex < line.length) {
                        contentSpan.appendChild(document.createTextNode(line.slice(lastIndex)));
                    }

                    row.appendChild(contentSpan);
                    contentDiv.appendChild(row);
                });

                sectionEl.appendChild(contentDiv);
                targetMount.appendChild(sectionEl);
            });
        } else {
            preElement.classList.remove('sfx-pst-processed');
            // Original rendering
            let currentResolution = null;
            const linkRegex = /(https?:\/\/[^\s]+)/g;

            function processTextContent(text) {
                const fragment = document.createDocumentFragment();
                const lines = text.split('\n');

                lines.forEach((line, lineIdx) => {
                    const resMatch = line.trim().match(/^---\s+(.*?)\s+---/);
                    if (resMatch) {
                        currentResolution = resMatch[1];
                        const resSpan = document.createElement('span');
                        resSpan.className = 'sinflix-res-header';

                        const textNode = document.createTextNode(line.trim() + ' ');
                        resSpan.appendChild(textNode);

                        fragment.appendChild(resSpan);
                        fragment.appendChild(document.createTextNode('\n'));
                        return;
                    }

                    linkRegex.lastIndex = 0;
                    let lastIndex = 0;
                    let match;
                    while ((match = linkRegex.exec(line)) !== null) {
                        if (match.index > lastIndex) {
                            fragment.appendChild(document.createTextNode(line.slice(lastIndex, match.index)));
                        }

                        const rawUrl = match[0];
                        const cleanUrl = rawUrl.replace(/"/g, '%22');

                        const anchor = document.createElement('a');
                        anchor.href = cleanUrl;
                        if (isOpenSameTab) {
                            anchor.target = '_self';
                            anchor.addEventListener('click', function(e) {
                                if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
                                e.preventDefault();
                                window.location.href = this.href;
                            });
                        } else {
                            const pstDlStyle = getSetting('sfx-download-link-style', 'tab');
                            if (pstDlStyle === 'popup') {
                                anchor.addEventListener('click', function(e) {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    sfxOpenPopup(this.href);
                                });
                                anchor.removeAttribute('target');
                            } else {
                                anchor.target = '_blank';
                            }
                        }
                        anchor.rel = 'noopener noreferrer';
                        anchor.textContent = rawUrl;
                        fragment.appendChild(anchor);


                        if (cleanUrl.includes('fileditchfiles.me')) {
                            const dlCircle = document.createElement('span');
                            dlCircle.className = 'sinflix-fd-dl-circle';
                            dlCircle.title = '\u2b07 Download via FileDitch (auto-clicks download & closes)';
                            dlCircle.dataset.fdUrl = cleanUrl;
                            fragment.appendChild(dlCircle);
                        }

                        lastIndex = match.index + match[0].length;
                    }

                    if (lastIndex < line.length) {
                        fragment.appendChild(document.createTextNode(line.slice(lastIndex)));
                    }

                    if (lineIdx < lines.length - 1) {
                        fragment.appendChild(document.createTextNode('\n'));
                    }
                });

                return fragment;
            }

            const childNodes = Array.from(preElement.childNodes);
            for (const node of childNodes) {
                if (node.nodeType === Node.TEXT_NODE) {
                    const fragment = processTextContent(node.textContent);
                    preElement.replaceChild(fragment, node);
                }
            }
        }

        // Shared click events setup for generated circles
        document.querySelectorAll('.sinflix-fd-dl-circle').forEach(circle => {
            if (circle.dataset.sfxListener) return;
            circle.dataset.sfxListener = 'true';
            circle.addEventListener('click', (e) => {
                e.stopPropagation();
                if (circle.classList.contains('fd-loading')) return;
                circle.classList.add('fd-loading');
                const style = getSetting('sfx-fileditch-open-style', 'popup');
                const url = circle.dataset.fdUrl + '#sfx=dl';
                let w;
                if (style === 'tab') {
                    w = window.open(url, '_blank');
                } else {
                    const wWidth = 900, wHeight = 650;
                    const left = Math.round((screen.width  - wWidth) / 2);
                    const top  = Math.round((screen.height - wHeight) / 2);
                    w = window.open(url, '_blank',
                        `width=${wWidth},height=${wHeight},left=${left},top=${top},menubar=no,toolbar=no,status=no,location=yes`);
                }
                showProgressIsland('Opening FileDitch... will auto-download & close.', 'info', 5000);
                setTimeout(() => circle.classList.remove('fd-loading'), 18000);
                if (!w) showNotification('Popup blocked! Allow popups/tabs for paste service.', 'error', 6000);
            });
        });


        if (!window.sfxDropdownInit) {
            window.sfxDropdownInit = true;
            document.addEventListener('click', () => {
                document.querySelectorAll('.sfx-copy-dropdown-menu.sfx-show').forEach(m => {
                    m.classList.remove('sfx-show');
                    m.parentElement.classList.remove('sfx-active');
                });
            });
        }
        return true;
    }

    /* --- BuzzHeavier Enhancements & Retry Fallback --- */
    const buzzDownloadUrlsCache = new Map();

    function showProgressIsland(message, statusType = 'progress', onConfirm = null, onCancel = null) {
        let island = document.getElementById('sfx-island-wrap');
        if (island && island.classList.contains('sfx-corner-controls')) {
            let notice = document.getElementById('sfx-corner-status');
            if (!notice) { notice = document.createElement('div'); notice.id = 'sfx-corner-status'; notice.setAttribute('role', 'status'); document.body.appendChild(notice); }
            clearTimeout(notice.sfxHideTimer);
            notice.replaceChildren(document.createTextNode(message));
            notice.hidden = false;
            for (const [label, callback] of [['Continue', onConfirm], ['Cancel', onCancel]]) if (callback) {
                const button = document.createElement('button');
                button.type = 'button'; button.textContent = label;
                button.addEventListener('click', () => { notice.hidden = true; callback(); });
                notice.appendChild(button);
            }
            if (statusType !== 'progress' && !onConfirm && !onCancel) notice.sfxHideTimer = setTimeout(() => { notice.hidden = true; }, 3000);
            return;
        }
        if (!island) {
            island = document.createElement('div');
            island.id = 'sfx-island-wrap';
            island.innerHTML = `
                <div id="sfx-island-default-view">
                    <div id="sfx-island-search-icon"></div>
                    <span id="sfx-island-label"></span>
                </div>
            `;
            document.body.appendChild(island);
        }

        // Clean up selection actions if switching to other modes
        if (statusType !== 'selection') {
            const actions = island.querySelector('.sfx-island-selection-actions');
            if (actions) actions.remove();
        }

        // Set class and styles
        island.className = 'sfx-progress-mode';
        island.style.display = 'flex';
        // Force reflow
        island.offsetHeight;
        island.style.opacity = '1';
        island.style.transform = 'translateX(-50%) scale(1)';

        const label = island.querySelector('#sfx-island-label');
        const iconContainer = island.querySelector('#sfx-island-search-icon');

        if (label) label.textContent = message;

        // Reset styling for iOS style popups
        island.style.borderColor = 'rgba(255, 255, 255, 0.12)';
        island.style.background = 'rgba(15, 15, 20, 0.85)';

        if (statusType === 'progress') {
            if (iconContainer) {
                iconContainer.innerHTML = `
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="animation: sfx-spin 1s linear infinite; width: 16px; height: 16px; color: #30d158;"><path d="M12 4V2A10 10 0 0 0 2 12h2a8 8 0 0 1 8-8z"/></svg>
                `;
            }
        } else if (statusType === 'success') {
            island.style.borderColor = 'rgba(48, 209, 88, 0.3)';
            island.style.background = 'rgba(10, 30, 15, 0.9)';
            if (iconContainer) {
                iconContainer.innerHTML = `
                    <svg viewBox="0 0 24 24" style="width: 16px; height: 16px; fill: #30d158;"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
                `;
            }
            setTimeout(() => hideProgressIsland(island), 2500);
        } else if (statusType === 'error') {
            island.style.borderColor = 'rgba(255, 69, 58, 0.3)';
            island.style.background = 'rgba(35, 10, 10, 0.9)';
            if (iconContainer) {
                iconContainer.innerHTML = `
                    <svg viewBox="0 0 24 24" style="width: 16px; height: 16px; fill: #ff453a;"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
                `;
            }
            setTimeout(() => hideProgressIsland(island), 3000);
        } else if (statusType === 'warning') {
            island.style.borderColor = 'rgba(255, 159, 10, 0.3)';
            island.style.background = 'rgba(30, 20, 10, 0.9)';
            if (iconContainer) {
                iconContainer.innerHTML = `
                    <svg viewBox="0 0 24 24" style="width: 16px; height: 16px; fill: #ff9f0a;"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/></svg>
                `;
            }
            setTimeout(() => hideProgressIsland(island), 8000);
        } else if (statusType === 'selection') {
            island.style.borderColor = 'rgba(10, 132, 255, 0.3)';
            island.style.background = 'rgba(15, 20, 35, 0.9)';
            if (iconContainer) {
                iconContainer.innerHTML = `
                    <svg viewBox="0 0 24 24" style="width: 16px; height: 16px; fill: #0a84ff;"><path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-9 14l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>
                `;
            }

            let actionsWrap = island.querySelector('.sfx-island-selection-actions');
            if (!actionsWrap) {
                actionsWrap = document.createElement('div');
                actionsWrap.className = 'sfx-island-selection-actions';
                actionsWrap.style.cssText = 'display: flex; align-items: center; gap: 8px; margin-left: 12px;';
                actionsWrap.innerHTML = `
                    <button class="sfx-island-confirm-btn" style="background: rgba(48, 209, 88, 0.2); border: 1px solid rgba(48, 209, 88, 0.4); color: #30d158; width: 24px; height: 24px; border-radius: 12px; display: flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; transition: all 0.2s;" title="Confirm selection">
                        <svg viewBox="0 0 24 24" style="width: 14px; height: 14px; fill: currentColor;"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
                    </button>
                    <button class="sfx-island-cancel-btn" style="background: rgba(255, 69, 58, 0.2); border: 1px solid rgba(255, 69, 58, 0.4); color: #ff453a; width: 24px; height: 24px; border-radius: 12px; display: flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; transition: all 0.2s;" title="Cancel selection">
                        <svg viewBox="0 0 24 24" style="width: 14px; height: 14px; fill: currentColor;"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
                    </button>
                `;
                island.appendChild(actionsWrap);
            }

            const confirmBtn = actionsWrap.querySelector('.sfx-island-confirm-btn');
            const cancelBtn = actionsWrap.querySelector('.sfx-island-cancel-btn');

            const newConfirmBtn = confirmBtn.cloneNode(true);
            const newCancelBtn = cancelBtn.cloneNode(true);
            confirmBtn.parentNode.replaceChild(newConfirmBtn, confirmBtn);
            cancelBtn.parentNode.replaceChild(newCancelBtn, cancelBtn);

            newConfirmBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (onConfirm) onConfirm();
            });
            newCancelBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (onCancel) onCancel();
            });
        }
    }

    function hideProgressIsland(island) {
        if (!island) return;
        if (island.classList.contains('sfx-corner-controls')) {
            const notice = document.getElementById('sfx-corner-status');
            if (notice) notice.hidden = true;
            return;
        }

        const isMainPage = isActiveSinFlixPage || isSinFlixSiteUrl(window.location.href);

        if (isMainPage) {
            // Restore search bar state
            island.classList.remove('sfx-progress-mode');

            // Restore original search icon
            const iconContainer = island.querySelector('#sfx-island-search-icon');
            if (iconContainer) {
                iconContainer.innerHTML = `<svg viewBox="0 0 24 24"><path d="M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>`;
            }

            // Restore label
            const label = island.querySelector('#sfx-island-label');
            if (label) label.textContent = 'Search';

            // Restore styles
            island.style.borderColor = '';
            island.style.background = '';

            // Re-evaluate collapsed state based on scroll/hover/focus
            const input = island.querySelector('#sfx-island-input');
            const isFocused = input === document.activeElement;
            const isScrolled = window.scrollY > 80;

            if (isFocused || !isScrolled) {
                island.classList.remove('sfx-collapsed');
            } else {
                island.classList.add('sfx-collapsed');
            }
        } else {
            // On other pages, just hide it completely
            island.style.opacity = '0';
            island.style.transform = 'translateX(-50%) scale(0.9)';
            setTimeout(() => {
                if (island.style.opacity === '0') {
                    island.style.display = 'none';
                }
            }, 300);
        }
    }

    function cancelActiveSelection() {
        document.querySelectorAll('.sfx-checkbox-header-col, .sfx-checkbox-col, .sfx-pst-checkbox-col').forEach(el => el.remove());
        const island = document.getElementById('sfx-island-wrap');
        if (island) {
            const actions = island.querySelector('.sfx-island-selection-actions');
            if (actions) actions.remove();
            if (island.className.includes('sfx-progress-mode')) {
                const label = island.querySelector('#sfx-island-label');
                if (label && label.textContent.startsWith('Selected:')) {
                    hideProgressIsland(island);
                }
            }
        }
    }

    function resolveBuzzDownloadUrlsFromDoc(doc, baseUrl) {
        const base = (baseUrl && baseUrl.startsWith('http')) ? baseUrl : 'https://buzzheavier.com';
        let anchors = Array.from(doc.querySelectorAll('[hx-get*="/download"]'));
        const seen = new Set();
        anchors = anchors.filter(a => {
            const v = a.getAttribute('hx-get');
            if (!v || seen.has(v)) return false;
            seen.add(v);
            return true;
        });
        return anchors
            .map(anchor => anchor.getAttribute('hx-get'))
            .map(endpoint => endpoint?.replace(/&amp;/g, '&'))
            .map(endpoint => {
                try {
                    return new URL(endpoint, base).href;
                } catch {
                    return null;
                }
            })
            .filter(Boolean)
            .slice(0, 2);
    }

    function resolveBuzzDownloadUrls(pageUrl, callback) {
        if (buzzDownloadUrlsCache.has(pageUrl)) {
            callback(buzzDownloadUrlsCache.get(pageUrl));
            return;
        }

        const currentUrl = window.location.href.split('?')[0].split('#')[0].replace(/\/$/, '');
        const normalizedPageUrl = pageUrl.split('?')[0].split('#')[0].replace(/\/$/, '');

        if (normalizedPageUrl === currentUrl || !pageUrl.startsWith('http')) {
            const urls = resolveBuzzDownloadUrlsFromDoc(document, pageUrl);
            if (urls.length > 0) {
                buzzDownloadUrlsCache.set(pageUrl, urls);
                callback(urls);
                return;
            }
        }

        GM_xmlhttpRequest({
            method: "GET",
            url: pageUrl,
            onload: function(response) {
                try {
                    const doc = new DOMParser().parseFromString(response.responseText, 'text/html');
                    const urls = resolveBuzzDownloadUrlsFromDoc(doc, pageUrl);
                    if (urls.length > 0) {
                        buzzDownloadUrlsCache.set(pageUrl, urls);
                        callback(urls);
                    } else {
                        const hxMatches = Array.from(response.responseText.matchAll(/hx-get="([^"]*\/download\?t=[^"]+)"/g));
                        const urlsFallback = hxMatches.map(m => {
                            try {
                                return new URL(m[1].replace(/&amp;/g, '&'), pageUrl).href;
                            } catch {
                                return null;
                            }
                        }).filter(Boolean).slice(0, 2);

                        if (urlsFallback.length > 0) {
                            buzzDownloadUrlsCache.set(pageUrl, urlsFallback);
                            callback(urlsFallback);
                        } else {
                            callback([]);
                        }
                    }
                } catch (e) {
                    console.error("Error parsing Buzzheavier page:", e);
                    callback([]);
                }
            },
            onerror: function(err) {
                console.error("Network error fetching Buzzheavier page:", err);
                callback([]);
            }
        });
    }

    function fetchDirectLink(pageUrl, serverIndex, callback) {
        resolveBuzzDownloadUrls(pageUrl, (urls) => {
            const downloadUrl = urls[serverIndex] || urls[0];
            if (!downloadUrl) {
                callback(null);
                return;
            }

            const htmxHeaders = {
                "HX-Request": "true",
                "hx-request": "true",
                "HX-Current-URL": pageUrl,
                "hx-current-url": pageUrl,
                "Referer": pageUrl
            };

            function extractRedirect(response) {
                const headers = response.responseHeaders || '';
                const m = headers.match(/hx-redirect:\s*([^\r\n]+)/i)
                       || headers.match(/location:\s*([^\r\n]+)/i);
                if (m && m[1]) return m[1].trim();
                const body = response.responseText || '';
                const bodyM = body.match(/["']?hx-redirect["']?\s*:\s*["']([^"']+)["']/i)
                           || body.match(/window\.location(?:\.href)?\s*=\s*["']([^"']+)["']/i);
                if (bodyM && bodyM[1]) return bodyM[1].trim();
                if (response.finalUrl && response.finalUrl !== downloadUrl && !response.finalUrl.includes('/download')) {
                    return response.finalUrl;
                }
                return null;
            }

            GM_xmlhttpRequest({
                method: "HEAD",
                url: downloadUrl,
                headers: htmxHeaders,
                onload: function(response) {
                    const redirect = extractRedirect(response);
                    if (redirect) {
                        callback(redirect);
                    } else {
                        GM_xmlhttpRequest({
                            method: "GET",
                            url: downloadUrl,
                            headers: htmxHeaders,
                            onload: function(getResponse) {
                                const getRedirect = extractRedirect(getResponse);
                                if (getRedirect) {
                                    callback(getRedirect);
                                } else {
                                    callback(null);
                                }
                            },
                            onerror: function() {
                                callback(null);
                            }
                        });
                    }
                },
                onerror: function() {
                    GM_xmlhttpRequest({
                        method: "GET",
                        url: downloadUrl,
                        headers: htmxHeaders,
                        onload: function(getResponse) {
                            const getRedirect = extractRedirect(getResponse);
                            if (getRedirect) {
                                  callback(getRedirect);
                            } else {
                                  callback(null);
                            }
                        },
                        onerror: function() {
                            callback(null);
                        }
                    });
                }
            });
        });
    }

    function resolveWithFallback(pageUrl, startServerIndex, type, elementToReset = null) {
        let currentSrv = startServerIndex;
        let attempt = 1;
        const maxAttempts = 6;
        const downloadStyle = getDownloadLinkStyle();
        // Reserve the popup during the user's click, before asynchronous host resolution.
        const downloadPopup = type === 'dl' && downloadStyle === 'popup' ? sfxOpenPopup('about:blank') : null;
        if (type === 'dl' && downloadStyle === 'popup' && !downloadPopup) return;

        const restoreBtn = () => {
            if (elementToReset) {
                elementToReset.disabled = false;
                elementToReset.classList.remove('bh-loading');
                if (elementToReset.dataset.origHtml) {
                    elementToReset.innerHTML = elementToReset.dataset.origHtml;
                }
            }
        };

        if (elementToReset) {
            elementToReset.disabled = true;
            elementToReset.classList.add('bh-loading');
            if (!elementToReset.dataset.origHtml) {
                elementToReset.dataset.origHtml = elementToReset.innerHTML;
            }
            elementToReset.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="animation: sfx-spin 1s linear infinite; width: 14px; height: 14px;"><path d="M12 4V2A10 10 0 0 0 2 12h2a8 8 0 0 1 8-8z"/></svg> Loading...`;
        }

        showProgressIsland(`Resolving file links...`, 'progress');

        function tryResolve() {
            if (attempt > maxAttempts) {
                if (downloadPopup && !downloadPopup.closed) downloadPopup.close();
                showProgressIsland(`Failed: All servers offline`, 'error');
                restoreBtn();
                return;
            }

            const serverLabel = currentSrv === 0 ? "Server 1" : "Server 2";
            const cycleText = attempt > 2 ? ` (Retry ${Math.floor((attempt - 1) / 2)})` : "";
            showProgressIsland(`Trying ${serverLabel}...${cycleText}`, 'progress');

            fetchDirectLink(pageUrl, currentSrv, (directUrl) => {
                if (directUrl) {
                    if (type === 'copy') {
                        GM_setClipboard(directUrl, 'text');
                        showProgressIsland(`${serverLabel} — Copied!`, 'success');
                        restoreBtn();
                        if (elementToReset) {
                            elementToReset.innerHTML = `<svg viewBox="0 0 24 24" style="width: 14px; height: 14px; fill: #4ade80;"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg> Copied!`;
                            setTimeout(restoreBtn, 2000);
                        }
                    } else if (type === 'dl') {
                        showProgressIsland(`Starting download...`, 'success');
                        openDownloadLink(directUrl, downloadStyle, downloadPopup);
                        restoreBtn();
                    }
                } else {
                    attempt++;
                    currentSrv = 1 - currentSrv;
                    setTimeout(tryResolve, 500);
                }
            });
        }

        tryResolve();
    }


    function enhanceBuzzheavierContent() {
        try {
            if (!document.body) return;
            // ALWAYS add the styling class to body on buzzheavier.com since table styling has no on/off toggle
            document.body.classList.add('sfx-bh-enhanced');

            const isEnhance = getSetting('sfx-buzzheavier-ui-enhancements', true);

            const isFileAnchor = (a) => {
                if (!a || !a.href) return false;
                const path = a.getAttribute('href') || '';
                const href = a.href || '';
                if (href.includes('/help') || href.includes('/contact') || href.includes('/proxy') || href.includes('/faq') || href.includes('/terms') || href.includes('/privacy') || href.includes('/blog') || href.includes('/pricing') || href.includes('/speedtest') || href.includes('/developers')) {
                    return false;
                }
                return href.includes('buzzheavier.com/') || path.startsWith('/') || !path.includes('://');
            };

            const hasSingleDownload = !!document.querySelector('[hx-get*="/download"]');

            // Try by ID first (live BuzzHeavier page uses id="tbody"), fallback to first non-sfx tbody with file links
            let tbody = document.getElementById('tbody');
            if (!tbody && !hasSingleDownload) {
                // find the first table tbody that isn't one of our quality sub-tbodies
                // and isn't nested inside a td (BuzzHeavier rows have nested tables)
                const allTbodies = Array.from(document.querySelectorAll('table.fs > tbody, .mx-auto > div > table > tbody'));
                tbody = allTbodies.find(tb => !tb.id.startsWith('sfx-tbody') && Array.from(tb.children).some(tr => tr.tagName === 'TR')) || null;
                if (!tbody) {
                    const fallbackTbodies = Array.from(document.querySelectorAll('table > tbody'));
                    tbody = fallbackTbodies.find(tb => {
                        if (tb.id.startsWith('sfx-tbody') || tb.closest('td')) return false;
                        return Array.from(tb.children).some(tr => tr.tagName === 'TR' && Array.from(tr.querySelectorAll('a[href]')).some(isFileAnchor));
                    }) || null;
                }
            }
            const isListPage = tbody !== null && Array.from(tbody.children).some(el => el.tagName === 'TR');
            const isSinglePage = !isListPage && hasSingleDownload;

            const addCapsuleToRow = (row, link) => {
                const td = link.closest('td') || link.parentNode;
                if (td && !row.querySelector('.sfx-bh-row-capsule')) {
                    td.style.position = 'relative';
                    td.style.overflow = 'hidden';
                    td.style.paddingRight = '68px';

                    link.style.display = 'inline-block';
                    link.style.minWidth = '0';
                    link.style.flex = '1 1 auto';
                    link.style.overflow = 'hidden';
                    link.style.textOverflow = 'ellipsis';
                    link.style.whiteSpace = 'nowrap';
                    link.style.verticalAlign = 'middle';

                    const capsule = document.createElement('span');
                    capsule.className = 'sfx-bh-row-capsule';
                    capsule.innerHTML = `
                        <button class="sfx-bh-row-btn sfx-bh-copy" title="Copy Direct Link (Auto-Fallback)">
                            <svg viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
                        </button>
                        <span class="sfx-bh-row-divider"></span>
                        <button class="sfx-bh-row-btn sfx-bh-dl" title="Download File (Auto-Fallback)">
                            <svg viewBox="0 0 24 24"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg>
                        </button>
                    `;

                    capsule.querySelector('.sfx-bh-copy').addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        resolveWithFallback(link.href, 0, 'copy');
                    });

                    capsule.querySelector('.sfx-bh-dl').addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        resolveWithFallback(link.href, 0, 'dl');
                    });

                    td.appendChild(capsule);
                }
            };

            const removeCapsules = () => {
                document.querySelectorAll('.sfx-bh-row-capsule').forEach(el => el.remove());
                document.querySelectorAll('table tbody tr td').forEach(td => {
                    if (td.style.paddingRight === '68px') td.style.paddingRight = '';
                });
                document.querySelectorAll('table tbody tr td a').forEach(link => {
                    link.style.display = '';
                    link.style.minWidth = '';
                    link.style.flex = '';
                    link.style.overflow = '';
                    link.style.textOverflow = '';
                    link.style.whiteSpace = '';
                    link.style.verticalAlign = '';
                });
            };

            // --- Quality split helpers ---
            const extractQuality = (filename) => {
                const m = filename.match(/(\d{3,4})p/i);
                if (m) return parseInt(m[1], 10);
                if (/\b4k\b/i.test(filename)) return 2160;
                return null;
            };

            const removeQualitySplit = () => {
                cancelActiveSelection();
                document.querySelectorAll('.sfx-quality-section, .sfx-bh-toolbar').forEach(el => el.remove());
                // Show the original table again
                const origTable = document.getElementById('tbody') ? document.getElementById('tbody').closest('table') : document.querySelector('table.fs') || document.querySelector('table');
                if (origTable) {
                    origTable.style.display = '';
                    if (origTable.parentElement && origTable.parentElement.dataset.sfxOverflowAdjusted) {
                        origTable.parentElement.style.overflow = '';
                        delete origTable.parentElement.dataset.sfxOverflowAdjusted;
                    }
                }
            };

            const selectCustomForGroup = (table, groupRows, labelText) => {
                cancelActiveSelection();

                // Add header checkbox
                const thead = table.querySelector('thead');
                const theadTr = thead ? Array.from(thead.children).find(el => el.tagName === 'TR') : null;
                if (theadTr && !theadTr.querySelector('.sfx-checkbox-header-col')) {
                    const th = document.createElement('th');
                    th.className = 'sfx-checkbox-header-col';
                    th.style.width = '40px';
                    th.style.textAlign = 'center';
                    th.innerHTML = `<input type="checkbox" class="sfx-select-all-checkbox" style="cursor: pointer; width: 16px; height: 16px; border-radius: 4px; vertical-align: middle;">`;
                    theadTr.insertBefore(th, theadTr.firstChild);

                    th.querySelector('.sfx-select-all-checkbox').addEventListener('change', (e) => {
                        const checked = e.target.checked;
                        const tbody = table.querySelector('tbody');
                        const outerRows = tbody ? Array.from(tbody.children).filter(el => el.tagName === 'TR') : [];
                        outerRows.forEach(tr => {
                            const cb = tr.querySelector('.sfx-row-checkbox');
                            if (cb) cb.checked = checked;
                        });
                        updateSelectionCount();
                    });
                }

                // Add row checkboxes
                const tbody = table.querySelector('tbody');
                const tbodyTrs = tbody ? Array.from(tbody.children).filter(el => el.tagName === 'TR') : [];
                tbodyTrs.forEach(tr => {
                    if (!tr.querySelector('.sfx-checkbox-col')) {
                        const td = document.createElement('td');
                        td.className = 'sfx-checkbox-col';
                        td.style.textAlign = 'center';
                        td.style.verticalAlign = 'middle';
                        td.innerHTML = `<input type="checkbox" class="sfx-row-checkbox" style="cursor: pointer; width: 16px; height: 16px; border-radius: 4px; vertical-align: middle;">`;
                        tr.insertBefore(td, tr.firstChild);

                        td.querySelector('.sfx-row-checkbox').addEventListener('change', () => {
                            updateSelectionCount();
                        });
                    }
                });

                const removeCheckboxes = () => {
                    table.querySelectorAll('.sfx-checkbox-header-col, .sfx-checkbox-col').forEach(el => el.remove());
                };

                const handleCancel = () => {
                    removeCheckboxes();
                    const island = document.getElementById('sfx-island-wrap');
                    if (island) {
                        const actions = island.querySelector('.sfx-island-selection-actions');
                        if (actions) actions.remove();
                        hideProgressIsland(island);
                    }
                };

                const handleConfirm = () => {
                    const tbody = table.querySelector('tbody');
                    const outerRows = tbody ? Array.from(tbody.children).filter(el => el.tagName === 'TR') : [];
                    const selectedRows = outerRows.filter(tr => {
                        const cb = tr.querySelector('.sfx-row-checkbox');
                        return cb && cb.checked;
                    });

                    if (selectedRows.length === 0) {
                        showProgressIsland("No items selected", "error");
                        removeCheckboxes();
                        return;
                    }

                    removeCheckboxes();

                    const fileUrls = [];
                    selectedRows.forEach(row => {
                        const link = Array.from(row.querySelectorAll('a[href]')).find(isFileAnchor);
                        if (link && link.href) {
                            fileUrls.push(link.href);
                        }
                    });

                    const total = fileUrls.length;
                    let resolvedCount = 0;
                    const results = new Array(total);

                    showProgressIsland(`Resolving links: 0/${total}`, 'progress');

                    fileUrls.forEach((url, index) => {
                        fetchDirectLink(url, 0, (directUrl) => {
                            resolvedCount++;
                            results[index] = directUrl;

                            showProgressIsland(`Resolving links: ${resolvedCount}/${total}`, 'progress');

                            if (resolvedCount === total) {
                                const validLinks = results.filter(Boolean);
                                if (validLinks.length > 0) {
                                    GM_setClipboard(validLinks.join('\n'), 'text');
                                    showProgressIsland(`Copied ${validLinks.length}/${total} links!`, 'success');
                                } else {
                                    showProgressIsland(`Failed to resolve any links`, 'error');
                                }
                            }
                        });
                    });
                };

                const updateSelectionCount = () => {
                    const tbody = table.querySelector('tbody');
                    const outerRows = tbody ? Array.from(tbody.children).filter(el => el.tagName === 'TR') : [];
                    const selectedCount = outerRows.filter(tr => {
                        const cb = tr.querySelector('.sfx-row-checkbox');
                        return cb && cb.checked;
                    }).length;
                    showProgressIsland(`Selected: ${selectedCount} item${selectedCount !== 1 ? 's' : ''}`, 'selection', handleConfirm, handleCancel);
                };

                updateSelectionCount();
            };

            const parseSize = (sizeStr) => {
                const match = sizeStr.match(/^([\d.]+)\s*([a-zA-Z]+)/);
                if (!match) return 0;
                const val = parseFloat(match[1]);
                const unit = match[2].toUpperCase();
                if (unit.startsWith('G')) return val * 1024 * 1024 * 1024;
                if (unit.startsWith('M')) return val * 1024 * 1024;
                if (unit.startsWith('K')) return val * 1024;
                return val;
            };

            const formatSize = (bytes) => {
                if (bytes >= 1024 * 1024 * 1024) {
                    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
                }
                if (bytes >= 1024 * 1024) {
                    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
                }
                if (bytes >= 1024) {
                    return (bytes / 1024).toFixed(1) + ' KB';
                }
                return bytes + ' B';
            };

            const copyAllLinksForGroup = (groupRows, labelText) => {
                const fileUrls = [];
                groupRows.forEach(row => {
                    const link = Array.from(row.querySelectorAll('a[href]')).find(isFileAnchor);
                    if (link && link.href) {
                        fileUrls.push(link.href);
                    }
                });

                if (fileUrls.length === 0) {
                    showProgressIsland("No links found", "error");
                    return;
                }

                const total = fileUrls.length;
                let resolvedCount = 0;
                const results = new Array(total);

                showProgressIsland(`Resolving ${labelText} links: 0/${total}`, 'progress');

                fileUrls.forEach((url, index) => {
                    fetchDirectLink(url, 0, (directUrl) => {
                        resolvedCount++;
                        results[index] = directUrl;

                        showProgressIsland(`Resolving ${labelText} links: ${resolvedCount}/${total}`, 'progress');

                        if (resolvedCount === total) {
                            const validLinks = results.filter(Boolean);
                            if (validLinks.length > 0) {
                                GM_setClipboard(validLinks.join('\n'), 'text');
                                showProgressIsland(`Copied ${validLinks.length}/${total} links!`, 'success');
                            } else {
                                showProgressIsland(`Failed to resolve any links`, 'error');
                            }
                        }
                    });
                });
            };

            let rows = [];
            if (isListPage) {
                // First, remove any previous quality split sections and restore the original table
                removeQualitySplit();
                // Clear any existing capsules to avoid copying dead event listeners
                removeCapsules();

                rows = Array.from(tbody.children).filter(el => el.tagName === 'TR');

            // --- Quality-based table splitting ---
            const qualityGroups = new Map();
            let shouldApplyQualitySplit = false;

            if (getSetting('sfx-bh-quality-split', true)) {
                rows.forEach(row => {
                    const link = Array.from(row.querySelectorAll('a[href]')).find(isFileAnchor);
                    const filename = link ? link.textContent.trim() : '';
                    const quality = extractQuality(filename);
                    const key = quality || 0;
                    if (!qualityGroups.has(key)) qualityGroups.set(key, []);
                    qualityGroups.get(key).push(row);
                });
                shouldApplyQualitySplit = qualityGroups.size > 0;
            }

            const createBuzzQualityHeader = ({ label, qualityKey, groupRows, table, isCopyAllEnabled, isCustomSelectEnabled }) => {
                // Calculate total size for this group
                let totalBytes = 0;
                groupRows.forEach(row => {
                    let sizeCell = row.children ? row.children[1] : null;
                    if (sizeCell && !/^\d+(\.\d+)?\s*[a-zA-Z]+$/.test(sizeCell.textContent.trim())) {
                        sizeCell = Array.from(row.children).find(child => /^\d+(\.\d+)?\s*[a-zA-Z]+$/.test(child.textContent.trim()));
                    }
                    if (sizeCell) {
                        totalBytes += parseSize(sizeCell.textContent.trim());
                    }
                });
                const totalSizeFormatted = formatSize(totalBytes);

                const header = document.createElement('div');
                header.className = 'sfx-quality-header';

                let copyBtnHtml = '';
                if (isCopyAllEnabled && isCustomSelectEnabled) {
                    copyBtnHtml = `
                        <div class="sfx-copy-dropdown-container">
                            <button class="sfx-bh-copy-dropdown-trigger" title="Copy options">
                                <svg viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
                                <span>Copy</span>
                                <svg viewBox="0 0 24 24" class="sfx-dropdown-arrow"><path d="M7 10l5 5 5-5z"/></svg>
                            </button>
                            <div class="sfx-copy-dropdown-menu">
                                <button class="sfx-dropdown-item sfx-copy-all-item">
                                    <svg viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
                                    <span>Copy All Links</span>
                                </button>
                                <div class="sfx-dropdown-divider"></div>
                                <button class="sfx-dropdown-item sfx-custom-select-item">
                                    <svg viewBox="0 0 24 24"><path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-9 14l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>
                                    <span>Select Custom</span>
                                </button>
                            </div>
                        </div>
                    `;
                } else if (isCopyAllEnabled) {
                    copyBtnHtml = `
                        <button class="sfx-bh-copy-all-btn" title="Resolve and copy all direct links for ${escapeHtml(label)}">
                            <svg viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
                            Copy All
                        </button>
                    `;
                } else if (isCustomSelectEnabled) {
                    copyBtnHtml = `
                        <button class="sfx-bh-select-custom-btn" title="Select custom links for ${escapeHtml(label)}">
                            <svg viewBox="0 0 24 24"><path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-9 14l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>
                            Select
                        </button>
                    `;
                }

                header.innerHTML = `
                    <div class="sfx-quality-info">
                        <span class="sfx-quality-badge" data-quality="${escapeHtml(qualityKey || 'other')}">
                            <svg viewBox="0 0 24 24"><path d="M21 3H3c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H3V5h18v14zM5 15h14v3H5z"/></svg>
                            ${escapeHtml(label)}
                        </span>
                        <span class="sfx-quality-meta">${groupRows.length} Ep${groupRows.length !== 1 ? 's' : ''}</span>
                        <span class="sfx-quality-dot"></span>
                        <span class="sfx-quality-size">${totalSizeFormatted}</span>
                    </div>
                    <div class="sfx-quality-actions" style="display: flex; align-items: center; gap: 8px;">
                        ${copyBtnHtml}
                    </div>
                `;

                if (isCopyAllEnabled && isCustomSelectEnabled) {
                    const ddContainer = header.querySelector('.sfx-copy-dropdown-container');
                    const trigger = ddContainer.querySelector('.sfx-bh-copy-dropdown-trigger');
                    const menu = ddContainer.querySelector('.sfx-copy-dropdown-menu');

                    trigger.addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();

                        const isShown = menu.classList.contains('sfx-show');
                        document.querySelectorAll('.sfx-copy-dropdown-menu.sfx-show').forEach(m => {
                            m.classList.remove('sfx-show');
                            m.parentElement.classList.remove('sfx-active');
                        });

                        if (!isShown) {
                            menu.classList.add('sfx-show');
                            ddContainer.classList.add('sfx-active');
                        }
                    });

                    menu.querySelector('.sfx-copy-all-item').addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        menu.classList.remove('sfx-show');
                        ddContainer.classList.remove('sfx-active');
                        copyAllLinksForGroup(groupRows, label);
                    });

                    menu.querySelector('.sfx-custom-select-item').addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        menu.classList.remove('sfx-show');
                        ddContainer.classList.remove('sfx-active');
                        selectCustomForGroup(table, groupRows, label);
                    });
                } else if (isCopyAllEnabled) {
                    const btn = header.querySelector('.sfx-bh-copy-all-btn');
                    if (btn) {
                        btn.addEventListener('click', (e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            copyAllLinksForGroup(groupRows, label);
                        });
                    }
                } else if (isCustomSelectEnabled) {
                    const btn = header.querySelector('.sfx-bh-select-custom-btn');
                    if (btn) {
                        btn.addEventListener('click', (e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            selectCustomForGroup(table, groupRows, label);
                        });
                    }
                }

                return header;
            };

            const ensureDropdownDismissInit = () => {
                if (!window.sfxDropdownInit) {
                    window.sfxDropdownInit = true;
                    document.addEventListener('click', () => {
                        document.querySelectorAll('.sfx-copy-dropdown-menu.sfx-show').forEach(m => {
                            m.classList.remove('sfx-show');
                            m.parentElement.classList.remove('sfx-active');
                        });
                    });
                }
            };

            const isCopyAllEnabled = getSetting('sfx-bh-copy-all', true);
            const isCustomSelectEnabled = getSetting('sfx-bh-custom-select', true);
            const origTable = tbody.closest('table');

            if (shouldApplyQualitySplit) {
                // Sort qualities descending (highest first), unknown (0) last
                const sortedQualities = Array.from(qualityGroups.keys()).sort((a, b) => {
                    if (a === 0) return 1;
                    if (b === 0) return -1;
                    return b - a;
                });

                if (origTable) {
                    const container = origTable.parentElement;
                    const thead = origTable.querySelector('thead');

                    if (container) {
                        container.style.overflow = 'visible';
                        container.dataset.sfxOverflowAdjusted = '1';
                    }

                    sortedQualities.forEach(quality => {
                        const groupRows = qualityGroups.get(quality);
                        const table = document.createElement('table');
                        table.className = origTable.className;

                        if (thead) {
                            const newThead = thead.cloneNode(true);
                            newThead.querySelectorAll('a').forEach(a => {
                                const span = a.querySelector('span');
                                if (span) a.parentNode.replaceChild(span, a);
                            });
                            table.appendChild(newThead);
                        }

                        const newTbody = document.createElement('tbody');
                        newTbody.id = `sfx-tbody-${quality}`;
                        groupRows.forEach(row => {
                            newTbody.appendChild(row.cloneNode(true));
                        });
                        table.appendChild(newTbody);

                        const section = document.createElement('div');
                        section.className = 'sfx-quality-section';

                        const label = quality === 0 ? 'Other' : `${quality}p`;
                        const header = createBuzzQualityHeader({
                            label,
                            qualityKey: quality === 0 ? 'other' : String(quality),
                            groupRows,
                            table,
                            isCopyAllEnabled,
                            isCustomSelectEnabled
                        });
                        section.appendChild(header);

                        const tableWrap = document.createElement('div');
                        tableWrap.className = 'sfx-bh-table-wrap';
                        tableWrap.style.overflowX = 'auto';
                        tableWrap.appendChild(table);
                        section.appendChild(tableWrap);

                        if (container) container.insertBefore(section, origTable);
                    });

                    ensureDropdownDismissInit();

                    // Hide the original table
                    origTable.style.display = 'none';
                    console.log(`SinFlix Modifier: Split table into ${qualityGroups.size} quality groups.`);
                }
            } else {
                if (origTable && (isCopyAllEnabled || isCustomSelectEnabled)) {
                    const container = origTable.parentElement;
                    if (container) {
                        container.style.overflow = 'visible';
                        container.dataset.sfxOverflowAdjusted = '1';
                        const toolbar = createBuzzQualityHeader({
                            label: 'All Files',
                            qualityKey: 'all',
                            groupRows: rows,
                            table: origTable,
                            isCopyAllEnabled,
                            isCustomSelectEnabled
                        });
                        toolbar.classList.add('sfx-bh-toolbar');
                        container.insertBefore(toolbar, origTable);
                        ensureDropdownDismissInit();
                    }
                }
                console.log(`SinFlix Modifier: Not splitting table. Found ${qualityGroups.size} qualities.`);
            }

            // --- Capsule enhancements (respects isEnhance toggle) ---
            if (!isEnhance) {
                removeCapsules();
            } else {
                // Add capsules to visible outer rows only (never nested inner table rows)
                const splitTables = document.querySelectorAll('.sfx-quality-section table');
                const targetRows = splitTables.length > 0
                    ? Array.from(splitTables).flatMap(tbl => {
                        const tb = Array.from(tbl.children).find(el => el.tagName === 'TBODY');
                        return tb ? Array.from(tb.children).filter(el => el.tagName === 'TR') : [];
                    })
                    : rows;

                targetRows.forEach(row => {
                    const link = Array.from(row.querySelectorAll('a[href]')).find(isFileAnchor);
                    if (link) {
                        addCapsuleToRow(row, link);
                    }
                });
            }
        } else if (isSinglePage) {
            const downloadRow = document.querySelector('.download-row');
            const s1Btn = document.querySelector('[hx-get*="/download"]:not([hx-get*="alt=true"])');
            const s2Btn = document.querySelector('[hx-get*="/download"][hx-get*="alt=true"]');
            const previewBtn = document.querySelector('[hx-get*="/preview"]');

            const s1Hx = s1Btn ? s1Btn.getAttribute('hx-get') : '';
            const s2Hx = s2Btn ? s2Btn.getAttribute('hx-get') : '';
            const previewHx = previewBtn ? previewBtn.getAttribute('hx-get') : '';

            let fileUrl = window.location.href;
            if (!fileUrl.includes('buzzheavier.com')) {
                const match = (s1Hx || '').match(/\/([a-zA-Z0-9_-]+)\/download/);
                if (match) {
                    fileUrl = `https://buzzheavier.com/${match[1]}`;
                }
            }

            if (!isEnhance) {
                if (downloadRow) {
                    downloadRow.style.display = '';

                    // Ensure native BuzzHeavier buttons work reliably even if native HTMX is blocked
                    const dlBtn = downloadRow.querySelector('.download-btn');
                    if (dlBtn && !dlBtn.dataset.sfxBound) {
                        dlBtn.dataset.sfxBound = 'true';
                        dlBtn.addEventListener('click', function(e) {
                            e.preventDefault();
                            e.stopPropagation();
                            resolveWithFallback(fileUrl, 0, 'dl', this);
                        });
                    }

                    const mirrorBtn = downloadRow.querySelector('[hx-get*="alt=true"]');
                    if (mirrorBtn && !mirrorBtn.dataset.sfxBound) {
                        mirrorBtn.dataset.sfxBound = 'true';
                        mirrorBtn.addEventListener('click', function(e) {
                            e.preventDefault();
                            e.stopPropagation();
                            resolveWithFallback(fileUrl, 1, 'dl', this);
                        });
                    }

                    const copyBtn = downloadRow.querySelector('.copy');
                    if (copyBtn && !copyBtn.dataset.sfxBound) {
                        copyBtn.dataset.sfxBound = 'true';
                        copyBtn.addEventListener('click', function(e) {
                            e.preventDefault();
                            e.stopPropagation();
                            resolveWithFallback(fileUrl, 0, 'copy', this);
                        });
                    }
                }
                const card = document.querySelector('.sfx-bh-single-card');
                if (card) card.remove();
            } else {
                if (downloadRow && !document.querySelector('.sfx-bh-single-card')) {
                    const sizeSpan = downloadRow.querySelector('.download-btn .size');
                    const fileSize = sizeSpan ? sizeSpan.textContent.trim() : 'Unknown Size';

                    const fileNameEl = document.querySelector('.file-name');
                    const fileName = fileNameEl ? fileNameEl.textContent.trim() : 'File Download';

                    downloadRow.style.display = 'none';

                    const card = document.createElement('div');
                    card.className = 'sfx-bh-single-card';

                    let serversHtml = `
                        <div class="sfx-bh-servers-container">
                            <div class="sfx-bh-server-row">
                                <div class="sfx-bh-server-info">
                                    <span class="sfx-bh-server-dot sfx-server1"></span>
                                    <span class="sfx-bh-server-name">Server 1 (High Speed)</span>
                                </div>
                                <div class="sfx-bh-server-actions">
                                    <button class="sfx-bh-action-btn sfx-download" id="sfx-s1-dl" title="Download from Server 1">
                                        <svg viewBox="0 0 24 24"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" fill="currentColor"/></svg>
                                        Download
                                    </button>
                                    <button class="sfx-bh-action-btn sfx-copy" id="sfx-s1-copy" title="Copy Server 1 Link">
                                        <svg viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z" fill="currentColor"/></svg>
                                        Copy
                                    </button>
                                </div>
                            </div>
                    `;

                    if (s2Hx) {
                        serversHtml += `
                            <div class="sfx-bh-divider"></div>
                            <div class="sfx-bh-server-row">
                                <div class="sfx-bh-server-info">
                                    <span class="sfx-bh-server-dot sfx-server2"></span>
                                    <span class="sfx-bh-server-name">Server 2 (Mirror)</span>
                                </div>
                                <div class="sfx-bh-server-actions">
                                    <button class="sfx-bh-action-btn sfx-download" id="sfx-s2-dl" title="Download from Server 2">
                                        <svg viewBox="0 0 24 24"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z" fill="currentColor"/></svg>
                                        Download
                                    </button>
                                    <button class="sfx-bh-action-btn sfx-copy" id="sfx-s2-copy" title="Copy Server 2 Link">
                                        <svg viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z" fill="currentColor"/></svg>
                                        Copy
                                    </button>
                                </div>
                            </div>
                        `;
                    }

                    serversHtml += `</div>`;

                    let footerHtml = '';
                    if (previewHx) {
                        footerHtml = `
                            <div class="sfx-bh-card-footer">
                                <button class="sfx-bh-preview-btn" id="sfx-preview-btn">
                                    <svg viewBox="0 0 24 24"><path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z" fill="currentColor"/></svg>
                                    Open in browser instead
                                </button>
                            </div>
                        `;
                    }

                    card.innerHTML = `
                        <div class="sfx-bh-card-header">
                            <span class="sfx-bh-file-title"></span>
                            <span class="sfx-bh-file-size"></span>
                        </div>
                        ${serversHtml}
                        ${footerHtml}
                    `;

                    card.querySelector('.sfx-bh-file-title').textContent = fileName;
                    card.querySelector('.sfx-bh-file-size').textContent = fileSize;
                    downloadRow.parentNode.insertBefore(card, downloadRow);

                    card.querySelector('#sfx-s1-dl').addEventListener('click', function(e) {
                        e.preventDefault();
                        resolveWithFallback(fileUrl, 0, 'dl', this);
                    });
                    card.querySelector('#sfx-s1-copy').addEventListener('click', function(e) {
                        e.preventDefault();
                        resolveWithFallback(fileUrl, 0, 'copy', this);
                    });

                    if (s2Hx) {
                        card.querySelector('#sfx-s2-dl').addEventListener('click', function(e) {
                            e.preventDefault();
                            resolveWithFallback(fileUrl, 1, 'dl', this);
                        });
                        card.querySelector('#sfx-s2-copy').addEventListener('click', function(e) {
                            e.preventDefault();
                            resolveWithFallback(fileUrl, 1, 'copy', this);
                        });
                    }

                    if (previewHx && card.querySelector('#sfx-preview-btn')) {
                        card.querySelector('#sfx-preview-btn').addEventListener('click', () => {
                            const previewUrl = new URL(previewHx, fileUrl).href;
                            window.location.assign(previewUrl);
                        });
                    }
                }
            }
        }
    } catch (e) {
        console.error('SinFlixModifier error inside enhanceBuzzheavierContent:', e);
        // Render a user-visible error banner on the page for debugging
        const errBanner = document.createElement('div');
        errBanner.style.cssText = 'background: #fee2e2; color: #991b1b; padding: 12px; margin: 10px 0; border: 1px solid #f87171; border-radius: 6px; font-family: monospace; font-size: 14px; z-index: 9999; position: relative;';
        errBanner.innerHTML = `<strong>SinFlix Modifier Error:</strong> ${e.message}<br><small>${e.stack.replace(/\\n/g, '<br>').substring(0, 500)}</small>`;
        const container = document.querySelector('.mx-auto') || document.body;
        if (container) container.insertBefore(errBanner, container.firstChild);
    }
}

    /* --- Transfer.it Enhancements & Link Resolution --- */
    const transferItFilesCache = new Map();
    const transferItLinksCache = new Map();

    function getTransferItHandle() {
        const pathM = window.location.pathname.match(/\/t\/([a-zA-Z0-9_-]+)/);
        if (pathM) return pathM[1];
        const hrefM = window.location.href.match(/\/t\/([a-zA-Z0-9_-]+)/);
        if (hrefM) return hrefM[1];
        const canonical = document.querySelector('link[rel="canonical"], meta[property="og:url"]');
        if (canonical) {
            const cMatch = (canonical.href || canonical.content || '').match(/\/t\/([a-zA-Z0-9_-]+)/);
            if (cMatch) return cMatch[1];
        }
        return null;
    }

    function fetchTransferItFiles(xh, callback) {
        if (transferItFilesCache.has(xh)) {
            callback(transferItFilesCache.get(xh));
            return;
        }
        const seq = Math.floor(Math.random() * 1000000);
        GM_xmlhttpRequest({
            method: "POST",
            url: `https://bt7.api.mega.co.nz/cs?id=${seq}&x=${xh}`,
            headers: { "Content-Type": "application/json" },
            data: JSON.stringify([{ a: "f", c: 1, r: 1 }]),
            onload: function(res) {
                try {
                    const json = JSON.parse(res.responseText);
                    if (Array.isArray(json) && json[0] && Array.isArray(json[0].f)) {
                        const allNodes = json[0].f;
                        const fileNodes = allNodes.filter(n => n.t === 0);
                        const rootNode = allNodes.find(n => n.t === 1);
                        const result = { files: fileNodes, root: rootNode };
                        transferItFilesCache.set(xh, result);
                        callback(result);
                    } else {
                        callback(null);
                    }
                } catch (e) {
                    console.error("Error parsing Transfer.it files:", e);
                    callback(null);
                }
            },
            onerror: function(err) {
                console.error("Network error fetching Transfer.it files:", err);
                callback(null);
            }
        });
    }

    function formatTransferItDirectUrl(baseUrl, filename) {
        if (!baseUrl) return '';
        if (!filename || filename === 'File') return baseUrl;
        const cleanName = filename.replace(/[\/\\]/g, '_').trim();
        const cleanBase = baseUrl.replace(/\/+$/, '');
        const encodedName = encodeURIComponent(cleanName);
        if (cleanBase.endsWith('/' + encodedName) || cleanBase.endsWith('/' + cleanName)) {
            return cleanBase;
        }
        return `${cleanBase}/${encodedName}`;
    }

    function getTransferItFilename(itemOrHandle) {
        if (itemOrHandle) {
            let el = null;
            if (typeof itemOrHandle === 'string') {
                el = document.getElementById(itemOrHandle) || document.querySelector(`.it-grid-item[id="${itemOrHandle}"]`);
            } else if (itemOrHandle.nodeType) {
                el = itemOrHandle;
            }
            if (el) {
                const nameEl = el.querySelector('.item-name, .md-font-size, .file-name, .title, .truncate');
                if (nameEl && nameEl.textContent.trim()) {
                    return nameEl.textContent.trim();
                }
            }
        }
        const readyBox = document.querySelector('.ready-to-download-box, .link-info');
        if (readyBox) {
            const titleEl = readyBox.querySelector('.title, .item-name');
            if (titleEl && titleEl.textContent.trim()) {
                return titleEl.textContent.trim();
            }
        }
        return '';
    }

    function resolveTransferItDirectLink(xh, nodeHandle, callback, filename) {
        const cacheKey = `${xh}:${nodeHandle}`;
        const targetFilename = filename || getTransferItFilename(nodeHandle);

        const attachName = (rawUrl) => {
            return formatTransferItDirectUrl(rawUrl, targetFilename);
        };

        if (transferItLinksCache.has(cacheKey)) {
            const cachedUrl = transferItLinksCache.get(cacheKey);
            callback(attachName(cachedUrl));
            return;
        }
        const seq = Math.floor(Math.random() * 1000000);
        GM_xmlhttpRequest({
            method: "POST",
            url: `https://bt7.api.mega.co.nz/cs?id=${seq}&x=${xh}`,
            headers: { "Content-Type": "application/json" },
            data: JSON.stringify([{ a: "g", g: 1, ssl: 1, n: nodeHandle }]),
            onload: function(res) {
                try {
                    const json = JSON.parse(res.responseText);
                    if (Array.isArray(json) && json[0] && json[0].g) {
                        const directUrl = json[0].g;
                        transferItLinksCache.set(cacheKey, directUrl);
                        callback(attachName(directUrl));
                    } else {
                        const fallbackName = targetFilename || 'download';
                        const fallbackUrl = `https://bt7.api.mega.co.nz/cs/g?x=${xh}&n=${nodeHandle}&fn=${encodeURIComponent(fallbackName)}`;
                        callback(fallbackUrl);
                    }
                } catch (e) {
                    const fallbackName = targetFilename || 'download';
                    const fallbackUrl = `https://bt7.api.mega.co.nz/cs/g?x=${xh}&n=${nodeHandle}&fn=${encodeURIComponent(fallbackName)}`;
                    callback(fallbackUrl);
                }
            },
            onerror: function() {
                const fallbackName = targetFilename || 'download';
                const fallbackUrl = `https://bt7.api.mega.co.nz/cs/g?x=${xh}&n=${nodeHandle}&fn=${encodeURIComponent(fallbackName)}`;
                callback(fallbackUrl);
            }
        });
    }

    function resolveTransferItZipLink(xh, title, callback) {
        const cacheKey = `${xh}:zip`;
        if (transferItLinksCache.has(cacheKey)) {
            callback(transferItLinksCache.get(cacheKey));
            return;
        }
        const seq = Math.floor(Math.random() * 1000000);
        GM_xmlhttpRequest({
            method: "POST",
            url: `https://bt7.api.mega.co.nz/cs?id=${seq}&x=${xh}`,
            headers: { "Content-Type": "application/json" },
            data: JSON.stringify([{ a: "xi", xh: xh }]),
            onload: function(res) {
                try {
                    const json = JSON.parse(res.responseText);
                    const info = Array.isArray(json) ? json[0] : json;
                    if (info && info.z) {
                        const zipNode = info.z;
                        const zipName = encodeURIComponent((title || xh) + '.zip');
                        const zipUrl = `https://bt7.api.mega.co.nz/cs/g?x=${xh}&n=${zipNode}&fn=${zipName}`;
                        transferItLinksCache.set(cacheKey, zipUrl);
                        callback(zipUrl);
                    } else {
                        callback(null);
                    }
                } catch (e) {
                    console.error("Error resolving Transfer.it zip link:", e);
                    callback(null);
                }
            },
            onerror: function(err) {
                console.error("Network error resolving Transfer.it zip link:", err);
                callback(null);
            }
        });
    }

    function copyAllTransferItLinks(xh) {
        showProgressIsland("Fetching Transfer.it files...", "progress");
        fetchTransferItFiles(xh, (data) => {
            if (!data || !data.files || data.files.length === 0) {
                showProgressIsland("No files found in transfer", "error");
                return;
            }
            const files = data.files;
            const total = files.length;
            showProgressIsland(`Resolving links: 0/${total}`, "progress");

            const seq = Math.floor(Math.random() * 1000000);
            const batchReq = files.map(f => ({ a: "g", g: 1, ssl: 1, n: f.h }));

            GM_xmlhttpRequest({
                method: "POST",
                url: `https://bt7.api.mega.co.nz/cs?id=${seq}&x=${xh}`,
                headers: { "Content-Type": "application/json" },
                data: JSON.stringify(batchReq),
                onload: function(res) {
                    try {
                        const responses = JSON.parse(res.responseText);
                        const urls = [];
                        if (Array.isArray(responses)) {
                            responses.forEach((item, idx) => {
                                const fileObj = files[idx];
                                const nodeHandle = fileObj.h;
                                const fn = getTransferItFilename(nodeHandle) || `file_${idx + 1}`;
                                if (item && item.g) {
                                    transferItLinksCache.set(`${xh}:${nodeHandle}`, item.g);
                                    urls.push(formatTransferItDirectUrl(item.g, fn));
                                } else {
                                    urls.push(`https://bt7.api.mega.co.nz/cs/g?x=${xh}&n=${nodeHandle}&fn=${encodeURIComponent(fn)}`);
                                }
                            });
                        }
                        if (urls.length > 0) {
                            GM_setClipboard(urls.join('\n'), 'text');
                            showProgressIsland(`Copied ${urls.length} links successfully!`, "success");
                        } else {
                            showProgressIsland("Failed to resolve links", "error");
                        }
                    } catch (e) {
                        showProgressIsland("Error resolving bulk links", "error");
                    }
                },
                onerror: function() {
                    showProgressIsland("Network error resolving links", "error");
                }
            });
        });
    }

    function copyZippedTransferItLink(xh) {
        const titleEl = document.querySelector('.ready-to-download-box .title, .link-info .title');
        const title = titleEl ? titleEl.textContent.trim() : 'Transfer';
        showProgressIsland("Resolving Zip link...", "progress");
        resolveTransferItZipLink(xh, title, (zipUrl) => {
            if (zipUrl) {
                GM_setClipboard(zipUrl, 'text');
                showProgressIsland("Copied Zip download link!", "success");
            } else {
                showProgressIsland("No Zip link available", "error");
            }
        });
    }

    function handleTransferItCopyAction(xh, nodeHandle, filename, btnEl) {
        const safeName = filename || getTransferItFilename(nodeHandle) || 'File';
        showProgressIsland(`Resolving link: ${safeName}...`, "progress");
        resolveTransferItDirectLink(xh, nodeHandle, (directUrl) => {
            if (directUrl) {
                GM_setClipboard(directUrl, 'text');
                showProgressIsland(`Copied link: ${safeName}`, "success");
                if (btnEl) {
                    btnEl.classList.add('sfx-copied');
                    const origSvg = btnEl.innerHTML;
                    btnEl.innerHTML = `<svg viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>`;
                    setTimeout(() => {
                        btnEl.classList.remove('sfx-copied');
                        btnEl.innerHTML = origSvg;
                    }, 1500);
                }
            } else {
                showProgressIsland("Failed to resolve link", "error");
            }
        }, safeName);
    }

    function enhanceTransferItContent() {
        const xh = getTransferItHandle();
        if (!xh) return;

        const isEnhance = getSetting('sfx-transferit-ui-enhancements', true);
        const isCopyAll = getSetting('sfx-transferit-copy-all', true);

        if (!isEnhance) {
            document.querySelectorAll('.sfx-ti-copy-btn, .sfx-ti-summary-actions, .sfx-ti-row-capsule').forEach(el => el.remove());
            return;
        }

        // Remove top "download all" icon in header
        const topDownloadAllBtns = document.querySelectorAll('.grid-header .js-download-all, .info-header .js-download-all');
        topDownloadAllBtns.forEach(btn => {
            const parentHeader = btn.closest('.info-header');
            btn.remove();
            if (parentHeader) {
                const linkName = parentHeader.querySelector('.link-name');
                if (!linkName || !linkName.textContent.trim()) {
                    parentHeader.style.display = 'none';
                }
            }
        });

        // 1. Summary Card Enhancement
        const readyBox = document.querySelector('.ready-to-download-box');
        if (readyBox) {
            const footer = readyBox.querySelector('footer');
            if (footer && !readyBox.querySelector('.sfx-ti-summary-actions')) {
                const summaryActions = document.createElement('div');
                summaryActions.className = 'sfx-ti-summary-actions';
                summaryActions.innerHTML = `
                    ${isCopyAll ? `
                    <button class="sfx-ti-summary-btn sfx-copy-all" title="Copy All Direct Links">
                        <svg viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
                        Copy All Links
                    </button>` : ''}
                    <button class="sfx-ti-summary-btn sfx-copy-zip" title="Copy Zipped Link">
                        <svg viewBox="0 0 24 24"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg>
                        Copy Zipped Link
                    </button>
                `;

                const copyAllBtn = summaryActions.querySelector('.sfx-copy-all');
                if (copyAllBtn) {
                    copyAllBtn.addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        copyAllTransferItLinks(xh);
                    });
                }

                const copyZipBtn = summaryActions.querySelector('.sfx-copy-zip');
                if (copyZipBtn) {
                    copyZipBtn.addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        copyZippedTransferItLink(xh);
                    });
                }

                footer.parentNode.insertBefore(summaryActions, footer.nextSibling);
            }
        }

        // 2. File Listing View: Toolbar above grid if present
        const scrollArea = document.querySelector('.desktop-scroll-area');
        const grid = scrollArea ? scrollArea.querySelector('.it-grid') : null;
        if (grid && !scrollArea.querySelector('.sfx-ti-summary-actions')) {
            const gridToolbar = document.createElement('div');
            gridToolbar.className = 'sfx-ti-summary-actions';
            gridToolbar.innerHTML = `
                ${isCopyAll ? `
                <button class="sfx-ti-summary-btn sfx-copy-all" title="Copy All Direct Links">
                    <svg viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
                    Copy All Links
                </button>` : ''}
                <button class="sfx-ti-summary-btn sfx-copy-zip" title="Copy Zipped Link">
                    <svg viewBox="0 0 24 24"><path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/></svg>
                    Copy Zipped Link
                </button>
            `;

            gridToolbar.querySelector('.sfx-copy-all')?.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                copyAllTransferItLinks(xh);
            });

            gridToolbar.querySelector('.sfx-copy-zip')?.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                copyZippedTransferItLink(xh);
            });

            grid.parentNode.insertBefore(gridToolbar, grid);
        }

        // 3. File Grid Items Enhancement: Single Copy Button matching official Download UI
        const gridItems = document.querySelectorAll('.it-grid-item');
        gridItems.forEach(item => {
            if (item.querySelector('.sfx-ti-copy-btn')) return;

            const nodeHandle = item.id;
            if (!nodeHandle) return;

            const filename = getTransferItFilename(item) || 'File';
            const dlBtn = item.querySelector('.js-download');
            const dataBody = item.querySelector('.item-data-body') || item;

            const copyBtn = document.createElement('button');
            copyBtn.className = 'it-button sm-size ghost sfx-ti-copy-btn';
            copyBtn.setAttribute('aria-label', 'Copy Link');
            copyBtn.title = `Copy Direct Link: ${filename}`;
            copyBtn.innerHTML = `
                <svg viewBox="0 0 24 24">
                    <path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/>
                </svg>
            `;

            copyBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const currentName = getTransferItFilename(item) || filename;
                handleTransferItCopyAction(xh, nodeHandle, currentName, copyBtn);
            });

            if (dlBtn && dlBtn.parentNode) {
                dlBtn.parentNode.insertBefore(copyBtn, dlBtn);
            } else {
                dataBody.appendChild(copyBtn);
            }
        });
    }

    function init() {
        setupDownloadNavigation();
        const host = window.location.hostname;
        const isBuzzheavier = host.includes('buzzheavier.com') ||
                              document.querySelector('meta[name="application-name"][content="buzzheavier.com"]') !== null ||
                              document.querySelector('[hx-get*="/download"]') !== null ||
                              ((window.location.protocol === 'file:' || /\.mhtml?$/i.test(window.location.pathname || '')) && document.querySelector('table.fs #tbody') !== null);

        if (isBuzzheavier) {
            try {
                ensureStylesInjected({ buzzheavier: true });
                let bhObserver = null;
                let bhDebounce = null;
                let bhListenersBound = false;

                function observeRoot() {
                    if (bhObserver && document.documentElement) {
                        bhObserver.observe(document.documentElement, { childList: true, subtree: true });
                    }
                }

                function runEnhance() {
                    if (!document.body) return;
                    if (bhObserver) bhObserver.disconnect();
                    try {
                        enhanceBuzzheavierContent();
                    } catch(e) {
                        console.error('SinFlixModifier error on buzzheavier.com:', e);
                    } finally {
                        observeRoot();
                    }
                }

                function scheduleEnhance(delay = 120) {
                    clearTimeout(bhDebounce);
                    bhDebounce = setTimeout(runEnhance, delay);
                }

                // Expose runEnhance so settings toggles can call it
                bhRunEnhance = runEnhance;

                bhObserver = new MutationObserver((mutations) => {
                    const ignore = mutations.every(m => {
                        const target = m.target;
                        const el = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
                        if (!el) return false;

                        if (target === document.body || target === document.documentElement) {
                            const nodes = Array.from(m.addedNodes).concat(Array.from(m.removedNodes));
                            const allIgnored = nodes.every(node => {
                                if (node.nodeType !== Node.ELEMENT_NODE) return true;
                                return node.id === 'sfx-island-wrap' ||
                                       node.id === 'sfx-corner-status' ||
                                       node.id === 'sfx-back-to-top' ||
                                       node.classList.contains('sfx-quality-section') ||
                                       node.classList.contains('sfx-bh-toolbar') ||
                                       node.classList.contains('sfx-bh-table-wrap') ||
                                       node.classList.contains('sfx-bh-single-card') ||
                                       node.classList.contains('sfx-notification');
                            });
                            if (allIgnored) return true;
                        }

                        return el.closest('#sfx-island-wrap') ||
                               el.closest('#sfx-corner-status') ||
                               el.closest('#sfx-back-to-top') ||
                               el.closest('.sfx-quality-section') ||
                               el.closest('.sfx-bh-toolbar') ||
                               el.closest('.sfx-bh-table-wrap') ||
                               el.closest('.sfx-bh-single-card') ||
                               el.closest('.sfx-bh-row-capsule') ||
                               el.closest('.sfx-notification');
                    });
                    if (ignore) return;

                    scheduleEnhance(120);
                });

                if (!bhListenersBound) {
                    bhListenersBound = true;
                    ['htmx:afterSwap', 'htmx:afterSettle', 'htmx:load', 'pageshow', 'load'].forEach(evt => {
                        document.addEventListener(evt, () => scheduleEnhance(80));
                        if (evt === 'pageshow' || evt === 'load') {
                            window.addEventListener(evt, () => scheduleEnhance(80));
                        }
                    });
                }

                if (document.body) {
                    runEnhance();
                    setTimeout(() => {
                        const hasUi = document.querySelector('.sfx-quality-section, .sfx-bh-toolbar, .sfx-bh-row-capsule, .sfx-bh-single-card');
                        if (!hasUi) runEnhance();
                    }, 350);
                } else {
                    observeRoot();
                    document.addEventListener('DOMContentLoaded', () => runEnhance(), { once: true });
                }

                // First time visit notice
                const alertSeen = getSetting('sfx-bh-alert-seen', false);
                if (!alertSeen) {
                    setSetting('sfx-bh-alert-seen', true);
                    setTimeout(() => {
                        alert("Notice: If you are using uBlock Origin or other adblockers, please consider disabling them on BuzzHeavier to get the full experience (preventing API request blocks)!");
                        showProgressIsland("Adblock Notice: Disable uBlock Origin for best experience", "warning");
                    }, 1000);
                }
            } catch(e) {
                console.error('SinFlixModifier error on buzzheavier.com:', e);
            }
            return;
        }

        const isTransferIt = host.includes('transfer.it') ||
                             document.querySelector('meta[name="apple-mobile-web-app-title"][content*="Transfer"]') !== null;

        if (isTransferIt) {
            try {
                let tiObserver = null;
                let tiDebounce = null;

                function runEnhance() {
                    if (tiObserver) tiObserver.disconnect();
                    try {
                        enhanceTransferItContent();
                    } catch(e) {
                        console.error('SinFlixModifier error on transfer.it:', e);
                    } finally {
                        if (tiObserver) {
                            tiObserver.observe(document.body, { childList: true, subtree: true });
                        }
                    }
                }

                tiRunEnhance = runEnhance;

                tiObserver = new MutationObserver((mutations) => {
                    const ignore = mutations.every(m => {
                        const target = m.target;
                        const el = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
                        if (!el) return false;

                        if (target === document.body) {
                            const nodes = Array.from(m.addedNodes).concat(Array.from(m.removedNodes));
                            const allIgnored = nodes.every(node => {
                                if (node.nodeType !== Node.ELEMENT_NODE) return true;
                                return node.id === 'sfx-island-wrap' ||
                                       node.classList?.contains('sfx-ti-copy-btn') ||
                                       node.classList?.contains('sfx-ti-summary-actions');
                            });
                            if (allIgnored) return true;
                        }

                        return el.closest('#sfx-island-wrap') ||
                               el.closest('.sfx-ti-copy-btn') ||
                               el.closest('.sfx-ti-summary-actions');
                    });
                    if (ignore) return;

                    clearTimeout(tiDebounce);
                    tiDebounce = setTimeout(runEnhance, 120);
                });

                runEnhance();
                tiObserver.observe(document.body, { childList: true, subtree: true });
            } catch(e) {
                console.error('SinFlixModifier error on transfer.it:', e);
            }
            return;
        }


        if (host.includes('pst.moe')) {
            try {
                if (getSetting('sfx-pst-open-same-tab', true)) {
                    document.addEventListener('click', (e) => {
                        if (!getSetting('sfx-pst-open-same-tab', true)) return;
                        if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;

                        const anchor = e.target.closest('a[href]');
                        if (!anchor) return;

                        const rawHref = anchor.getAttribute('href');
                        if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) return;

                        anchor.target = '_self';
                        e.preventDefault();
                        e.stopPropagation();
                        window.location.href = anchor.href;
                    }, true);
                }

                enhancePstMoeContent();
                // Apply dark mode on load if enabled
                if (getSetting('sfx-pst-dark-mode', false)) applyPstDarkMode(true);
            } catch(e) { console.error('SinFlixModifier error on pst.moe:', e); }
            return;
        }

        const isDarklabSite = host.includes('darklab.sh') || host.includes('0g.gg') ||
                              window.location.href.includes('darklab.sh') || window.location.href.includes('0g.gg') ||
                              (document.querySelector('#prettyprint, #prettymessage, #cleartext') !== null && !host.includes('pst.moe'));

        if (isDarklabSite) {
            try {
                if (getSetting('sfx-darklab-dark-mode', false)) applyPstDarkMode(true);

                if (getSetting('sfx-darklab-open-same-tab', true)) {
                    document.addEventListener('click', (e) => {
                        if (!getSetting('sfx-darklab-open-same-tab', true)) return;
                        if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;

                        const anchor = e.target.closest('a[href]');
                        if (!anchor) return;

                        const rawHref = anchor.getAttribute('href');
                        if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) return;

                        anchor.target = '_self';
                        e.preventDefault();
                        e.stopPropagation();
                        window.location.href = anchor.href;
                    }, true);
                }

                function tryEnhancePrivateBin() {
                    const pre = document.querySelector('#prettyprint, #cleartext, pre');
                    if (!pre) return false;

                    const text = (pre.textContent || '').trim();
                    if (!text || text === '+++ no document text +++') return false;

                    const hasMega = text.includes('mega.nz');

                    if (!hasMega) {
                        // On 0g.gg / darklab: quality-wise UI and partition must show ONLY for mega links!
                        // If no mega links: show original view with linkified URLs and same-tab opening
                        if (getSetting('sfx-darklab-dark-mode', false)) {
                            applyPstDarkMode(true);
                        }
                        const parent = pre.parentElement;
                        if (parent) {
                            parent.classList.remove('hidden');
                            parent.style.display = 'block';
                            const existing = parent.querySelector('.sfx-pst-container');
                            if (existing) existing.remove();
                        }
                        pre.style.display = '';
                        linkifyAndSetupAnchors(pre, getSetting('sfx-darklab-open-same-tab', true));
                        return true;
                    }

                    if (document.querySelector('.sfx-pst-container.sfx-ready')) return true;

                    const ok = enhancePstMoeContent(pre);
                    if (ok && getSetting('sfx-darklab-dark-mode', false)) {
                        applyPstDarkMode(true);
                    }
                    return ok;
                }

                if (!tryEnhancePrivateBin()) {
                    const observer = new MutationObserver(() => {
                        tryEnhancePrivateBin();
                    });
                    observer.observe(document.body || document.documentElement, { childList: true, subtree: true, characterData: true });

                    let attempts = 0;
                    const interval = setInterval(() => {
                        attempts++;
                        if (tryEnhancePrivateBin() || attempts > 60) {
                            if (attempts > 60) {
                                clearInterval(interval);
                            }
                        }
                    }, 250);
                }
            } catch(e) { console.error('SinFlixModifier error on darklab.sh / 0g.gg:', e); }
            return;
        }

        if (host.includes('fileditchfiles.me')) {
            try { handleFileDitchPage(); } catch(e) { console.error('SinFlixModifier error on fileditchfiles.me:', e); }
            return;
        }

        if (host.includes('fetchrr.io')) {
            try { handleFetchrrPage(); } catch(e) { console.error('SinFlixModifier error on fetchrr.io:', e); }
            return;
        }

        if (host.includes('mega.nz')) {
            try { showMegaFetchrrPill(); } catch(e) { console.error('SinFlixModifier error on mega.nz:', e); }
            return;
        }

        const isMain = isMainSinFlixUrl(window.location.href);
        const isCachedSub = !isMain && isCachedCompletedSubsiteUrl(window.location.href);
        const isLocal = window.location.protocol === 'file:' || /\.mhtml?$/i.test(window.location.pathname || '');

        if (!isMain && !isCachedSub && !isLocal) {
            if (!isPotentialSinFlixCompletedSubsite(document)) {
                return;
            }
            // Newly discovered or changed SinFlix completed sub-site URL: refresh cache asynchronously
            refreshCompletedSubsiteUrls({ force: true }).catch(() => {});
        } else if (isCachedSub) {
            // Twice-weekly background refresh when visiting a known completed sub-site
            refreshCompletedSubsiteUrls({ force: false }).catch(() => {});
        }

        isActiveSinFlixPage = true;
        ensureStylesInjected({ sinflix: true });

        const content = document.querySelector('.entry-text article');
        if (content) {
            if (getSetting('sfx-move-ongoing-top', false)) {
                reorderSections();
            }
            enhanceDayHeaders(content);
            enhanceProjectNotes(content);
            setupCompletedDramasFilter(content);
            enhancePageContent(content);
        }
        // Create and append the dynamic island wrap
        const wrap = document.createElement('div');
        wrap.id = 'sfx-island-wrap';
        wrap.innerHTML = `
            <!-- Normal Search Completed Dramas Prompt -->
            <div id="sfx-search-completed-prompt" hidden>
                <span id="sfx-search-completed-msg">No matches on this page</span>
                <button type="button" id="sfx-search-completed-btn">Search in Completed Dramas</button>
            </div>
            <!-- Default View -->
            <div id="sfx-island-default-view">
                <div id="sfx-island-search-icon">
                    <svg viewBox="0 0 24 24"><path d="M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>
                </div>
                <span id="sfx-island-label">Search</span>
                <input id="sfx-island-input" type="text" placeholder="Search page..." autocomplete="off" spellcheck="false" />
                <button id="sfx-island-search-clear" title="Clear search">
                    <svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
                </button>
                <span id="sfx-island-count">0/0</span>
                <button class="sfx-island-nav" id="sfx-island-prev" title="Previous match" disabled>
                    <svg viewBox="0 0 24 24"><path d="M15.41 16.59L10.83 12l4.58-4.59L14 6l-6 6 6 6 1.41-1.41z"/></svg>
                </button>
                <button class="sfx-island-nav" id="sfx-island-next" title="Next match" disabled>
                    <svg viewBox="0 0 24 24"><path d="M8.59 16.58L13.17 12 8.59 7.41 10 6l6 6-6 6-1.41-1.42z"/></svg>
                </button>
                <div class="sfx-island-divider"></div>
                <button class="sfx-island-action" id="sfx-island-chat" title="SinFlix Chat">
                    <svg viewBox="0 0 24 24"><path d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 9h12v2H6V9zm8 5H6v-2h8v2zm4-6H6V6h12v2z"/></svg>
                </button>
                <button class="sfx-island-action" id="sfx-island-settings" title="Settings">
                    <svg viewBox="0 0 24 24"><path d="M19.43 12.98c.04-.32.07-.64.07-.98s-.03-.66-.07-.98l2.11-1.65c.19-.15.24-.42.12-.64l-2-3.46c-.12-.22-.39-.3-.61-.22l-2.49 1c-.52-.4-1.08-.73-1.69-.98l-.38-2.65C14.46 2.18 14.25 2 14 2h-4c-.25 0-.46.18-.49.42l-.38 2.65c-.61.25-1.17.59-1.69.98l-2.49-1c-.23-.09-.49 0-.61.22l-2 3.46c-.13.22-.07.49.12.64l2.11 1.65c-.04.32-.07.65-.07.98s.03.66.07.98l-2.11 1.65c-.19.15-.24.42-.12.64l2 3.46c.12.22.39.3.61.22l2.49 1c.52.4 1.08.73 1.69.98l.38 2.65c.03.24.24.42.49.42h4c.25 0 .46-.18.49-.42l.38-2.65c.61-.25 1.17-.59 1.69-.98l2.49 1c.23.09.49 0 .61-.22l2-3.46c.12-.22.07-.49-.12-.64l-2.11-1.65zM12 15.5c-1.93 0-3.5-1.57-3.5-3.5s1.57-3.5 3.5-3.5 3.5 1.57 3.5 3.5-1.57 3.5-3.5 3.5z"/></svg>
                </button>
            </div>

            <!-- Settings View -->
            <div id="sfx-island-settings-view">
                <div class="sfx-settings-header">
                    <span>Settings</span>
                    <button class="sfx-island-action" id="sfx-island-settings-close" title="Close Settings">
                        <svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
                    </button>
                </div>
                <div class="sfx-settings-divider"></div>
                <div class="sfx-settings-scroll-container">
                    <!-- SECTION: GENERAL -->
                    <div class="sfx-settings-section-title">General Layout</div>
                    <div class="sfx-settings-group">
                        <div class="sfx-switch-row">
                            <span class="sfx-switch-label">Back to Top Button</span>
                            <label class="sfx-switch">
                                <input type="checkbox" id="sfx-toggle-back-to-top">
                                <span class="sfx-slider"></span>
                            </label>
                        </div>
                        <div class="sfx-settings-row-divider"></div>
                        <div class="sfx-switch-row">
                            <span class="sfx-switch-label">Move Ongoing to Top</span>
                            <label class="sfx-switch">
                                <input type="checkbox" id="sfx-toggle-move-ongoing">
                                <span class="sfx-slider"></span>
                            </label>
                        </div>
                        <div class="sfx-settings-row-divider"></div>
                        <div class="sfx-switch-row">
                            <span class="sfx-switch-label">Old Completed Dramas View</span>
                            <label class="sfx-switch">
                                <input type="checkbox" id="sfx-toggle-completed-old-view">
                                <span class="sfx-slider"></span>
                            </label>
                        </div>
                        <div class="sfx-settings-row-divider"></div>
                        <div class="sfx-settings-select-row">
                            <span class="sfx-select-label">Chat Box Style</span>
                            <select id="sfx-select-chat-style">
                                <option value="popup">Popup Window</option>
                                <option value="tab">New Tab</option>
                            </select>
                        </div>
                    </div>

                    <!-- SECTION: SEARCH INTEGRATION -->
                    <div class="sfx-settings-section-title">Search Integration</div>
                    <div class="sfx-settings-group">
                        <div class="sfx-switch-row">
                            <span class="sfx-switch-label">IMDb &amp; MyDramaList Search</span>
                            <label class="sfx-switch">
                                <input type="checkbox" id="sfx-toggle-search-integration">
                                <span class="sfx-slider"></span>
                            </label>
                        </div>
                        <div class="sfx-settings-row-divider"></div>
                        <div class="sfx-settings-select-row">
                            <span class="sfx-select-label">Search Sources</span>
                            <select id="sfx-select-search-sources">
                                <option value="both">IMDb &amp; MyDramaList</option>
                                <option value="imdb">IMDb Only</option>
                                <option value="mydramalist">MyDramaList Only</option>
                            </select>
                        </div>
                    </div>

                    <!-- SECTION: DRAMA OPTIONS -->
                    <div class="sfx-settings-section-title">Drama Title Click Options</div>
                    <div class="sfx-settings-group">
                        <div class="sfx-switch-row">
                            <span class="sfx-switch-label">Enable Options Popover</span>
                            <label class="sfx-switch">
                                <input type="checkbox" id="sfx-toggle-drama-search">
                                <span class="sfx-slider"></span>
                            </label>
                        </div>
                        <div class="sfx-settings-row-divider"></div>
                        <div class="sfx-settings-select-row">
                            <span class="sfx-select-label">Search Option Style</span>
                            <select id="sfx-select-drama-style">
                                <option value="tab">New Tab</option>
                                <option value="popup">Popup Window</option>
                            </select>
                        </div>
                        <div class="sfx-settings-row-divider"></div>
                        <div class="sfx-settings-input-row">
                            <span class="sfx-input-label">Google Search Suffix</span>
                            <input type="text" id="sfx-input-google-suffix" placeholder="e.g. TV Series" />
                        </div>
                    </div>

                    <!-- SECTION: THEMOVIEDB -->
                    <div class="sfx-settings-section-title">TheMovieDB</div>
                    <div class="sfx-settings-group" id="sfx-settings-group-tmdb">
                        <div class="sfx-switch-row">
                            <span class="sfx-switch-label">Enable TheMovieDB</span>
                            <label class="sfx-switch">
                                <input type="checkbox" id="sfx-toggle-tmdb-enabled">
                                <span class="sfx-slider"></span>
                            </label>
                        </div>
                        <div class="sfx-settings-row-divider"></div>
                        <div class="sfx-settings-input-row sfx-input-wide">
                            <span class="sfx-input-label">Read Access Token</span>
                            <input type="password" id="sfx-input-tmdb-read-token" placeholder="Bearer eyJhbGciOi..." title="API Read Access Token (v4 auth)" />
                        </div>
                        <div class="sfx-settings-row-divider"></div>
                        <div class="sfx-settings-input-row sfx-input-wide">
                            <span class="sfx-input-label">API Key</span>
                            <input type="text" id="sfx-input-tmdb-api-key" placeholder="API Key (v3 auth)" title="API Key (v3 auth)" />
                        </div>
                        <div class="sfx-settings-row-divider"></div>
                        <div class="sfx-settings-btn-row">
                            <button class="sfx-settings-save-btn" id="sfx-save-tmdb-btn" type="button" title="Save TMDb credentials immediately">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path>
                                    <polyline points="17 21 17 13 7 13 7 21"></polyline>
                                    <polyline points="7 3 7 8 15 8"></polyline>
                                </svg>
                                <span id="sfx-save-tmdb-btn-text">Save Credentials</span>
                            </button>
                        </div>
                        <div class="sfx-settings-row-divider"></div>
                        <div class="sfx-settings-guide-card">
                            <div class="sfx-settings-guide-title">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                    <circle cx="12" cy="12" r="10"></circle>
                                    <line x1="12" y1="16" x2="12" y2="12"></line>
                                    <line x1="12" y1="8" x2="12.01" y2="8"></line>
                                </svg>
                                <span>How to get credentials</span>
                            </div>
                            <ol class="sfx-settings-guide-list">
                                <li>Create a free account on <a href="https://www.themoviedb.org/" target="_blank" rel="noopener noreferrer">themoviedb.org</a></li>
                                <li>Go to <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener noreferrer">themoviedb.org/settings/api</a> to request or view your credentials</li>
                                <li>Paste your <b>API Read Access Token</b> or <b>API Key</b> above</li>
                            </ol>
                        </div>
                    </div>

                    <!-- SECTION: DOWNLOADS -->
                    <div class="sfx-settings-section-title">Download Enhancements</div>
                    <div class="sfx-settings-group">
                        <div class="sfx-settings-select-row">
                            <span class="sfx-select-label">Download Link Style</span>
                            <select id="sfx-select-download-style">
                                <option value="tab">New Tab</option>
                                <option value="popup">Popup Window</option>
                                <option value="self">Same Page</option>
                            </select>
                        </div>
                    </div>

                    <!-- SECTION: BUZZHEAVIER OPTIONS -->
                    <div class="sfx-settings-section-title">BuzzHeavier Options</div>
                    <div class="sfx-settings-group">
                        <div class="sfx-switch-row">
                            <span class="sfx-switch-label">BuzzHeavier Link Conversion</span>
                            <label class="sfx-switch">
                                <input type="checkbox" id="sfx-toggle-buzzheavier">
                                <span class="sfx-slider"></span>
                            </label>
                        </div>
                        <div class="sfx-settings-row-divider"></div>
                        <div class="sfx-switch-row">
                            <span class="sfx-switch-label">BuzzHeavier Download UI</span>
                            <label class="sfx-switch">
                                <input type="checkbox" id="sfx-toggle-buzzheavier-ui">
                                <span class="sfx-slider"></span>
                            </label>
                        </div>
                        <div class="sfx-settings-row-divider"></div>
                        <div class="sfx-switch-row">
                            <span class="sfx-switch-label">BuzzHeavier Quality Split</span>
                            <label class="sfx-switch">
                                <input type="checkbox" id="sfx-toggle-buzzheavier-split">
                                <span class="sfx-slider"></span>
                            </label>
                        </div>
                        <div class="sfx-settings-row-divider"></div>
                        <div class="sfx-switch-row">
                            <span class="sfx-switch-label">BuzzHeavier Copy All Links</span>
                            <label class="sfx-switch">
                                <input type="checkbox" id="sfx-toggle-buzzheavier-copy-all">
                                <span class="sfx-slider"></span>
                            </label>
                        </div>
                        <div class="sfx-settings-row-divider"></div>
                        <div class="sfx-switch-row">
                            <span class="sfx-switch-label">BuzzHeavier Custom Select</span>
                            <label class="sfx-switch">
                                <input type="checkbox" id="sfx-toggle-buzzheavier-custom-select">
                                <span class="sfx-slider"></span>
                            </label>
                        </div>
                        <div class="sfx-settings-row-divider"></div>
                        <div class="sfx-settings-notice" style="padding: 10px; margin: 8px; border-radius: 8px; background: rgba(255, 159, 10, 0.08); border: 1px solid rgba(255, 159, 10, 0.15); font-size: 11px; color: #ff9f0a; line-height: 1.4; text-align: left;">
                            <strong>Adblock Notice:</strong> If you use uBlock Origin or other adblockers, please consider turning them off on BuzzHeavier / SinFlix to get the full experience (prevents extension-blocking of API requests).
                        </div>
                    </div>

                    <!-- SECTION: TRANSFER.IT OPTIONS -->
                    <div class="sfx-settings-section-title">Transfer.it Options</div>
                    <div class="sfx-settings-group">
                        <div class="sfx-switch-row">
                            <span class="sfx-switch-label">Transfer.it Copy Buttons</span>
                            <label class="sfx-switch">
                                <input type="checkbox" id="sfx-toggle-transferit-ui" checked>
                                <span class="sfx-slider"></span>
                            </label>
                        </div>
                        <div class="sfx-settings-row-divider"></div>
                        <div class="sfx-switch-row">
                            <span class="sfx-switch-label">Transfer.it Copy All Links</span>
                            <label class="sfx-switch">
                                <input type="checkbox" id="sfx-toggle-transferit-copy-all" checked>
                                <span class="sfx-slider"></span>
                            </label>
                        </div>
                    </div>

                    <!-- SECTION: PST.MOE OPTIONS -->
                    <div class="sfx-settings-section-title">pst.moe Options</div>
                    <div class="sfx-settings-group">
                        <div class="sfx-switch-row">
                            <span class="sfx-switch-label">Dark Background</span>
                            <label class="sfx-switch">
                                <input type="checkbox" id="sfx-toggle-pst-dark">
                                <span class="sfx-slider"></span>
                            </label>
                        </div>
                        <div class="sfx-settings-row-divider"></div>
                        <div class="sfx-switch-row">
                            <span class="sfx-switch-label">pst.moe Copy Options</span>
                            <label class="sfx-switch">
                                <input type="checkbox" id="sfx-toggle-pst-copy-options" checked>
                                <span class="sfx-slider"></span>
                            </label>
                        </div>
                        <div class="sfx-settings-row-divider"></div>
                        <div class="sfx-switch-row">
                            <span class="sfx-switch-label">Open Links in Same Tab</span>
                            <label class="sfx-switch">
                                <input type="checkbox" id="sfx-toggle-pst-same-tab" checked>
                                <span class="sfx-slider"></span>
                            </label>
                        </div>
                    </div>

                    <!-- SECTION: DARKLAB OPTIONS -->
                    <div class="sfx-settings-section-title">p.darklab.sh / 0g.gg Options</div>
                    <div class="sfx-settings-group">
                        <div class="sfx-switch-row">
                            <span class="sfx-switch-label">Dark Background</span>
                            <label class="sfx-switch">
                                <input type="checkbox" id="sfx-toggle-darklab-dark">
                                <span class="sfx-slider"></span>
                            </label>
                        </div>
                        <div class="sfx-settings-row-divider"></div>
                        <div class="sfx-switch-row">
                            <span class="sfx-switch-label">p.darklab.sh / 0g.gg Copy Options</span>
                            <label class="sfx-switch">
                                <input type="checkbox" id="sfx-toggle-darklab-copy-options" checked>
                                <span class="sfx-slider"></span>
                            </label>
                        </div>
                        <div class="sfx-settings-row-divider"></div>
                        <div class="sfx-switch-row">
                            <span class="sfx-switch-label">Open Links in Same Tab</span>
                            <label class="sfx-switch">
                                <input type="checkbox" id="sfx-toggle-darklab-same-tab" checked>
                                <span class="sfx-slider"></span>
                            </label>
                        </div>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(wrap);
        mountCornerControls(wrap);
        setupIslandEvents(wrap);
        if (content) {
            refreshDownloadLinkLabels(content);
            const linkObserver = new MutationObserver(mutations => {
                for (const mutation of mutations) for (const node of mutation.addedNodes) {
                    if (node.nodeType === Node.ELEMENT_NODE) refreshDownloadLinkLabels(node);
                }
            });
            linkObserver.observe(content, { childList: true, subtree: true });
        }

        // Create and append the popover menu to body
        const popover = document.createElement('div');
        popover.id = 'sfx-popover-menu';
        popover.setAttribute('role', 'dialog');
        popover.setAttribute('aria-labelledby', 'sfx-popover-title');
        const nativeTitlePopover = 'popover' in HTMLElement.prototype;
        if (nativeTitlePopover) popover.setAttribute('popover', 'auto');
        popover.innerHTML = `
            <div class="sfx-popover-header">
                <h2 class="sfx-popover-title" id="sfx-popover-title">Title actions</h2>
                <button class="sfx-popover-close" id="sfx-popover-close" type="button" aria-label="Close title actions"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
            </div>
            <div class="sfx-popover-search-row" role="group" aria-labelledby="sfx-popover-search-label">
                <span class="sfx-popover-search-label" id="sfx-popover-search-label">Search</span>
                <div class="sfx-popover-icons">
                    <button class="sfx-popover-icon-btn" id="sfx-popover-google" type="button" aria-label="Search Google" title="Search Google"><svg aria-hidden="true" viewBox="-3 0 262 262" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid"><path d="M255.878 133.451c0-10.734-.871-18.567-2.756-26.69H130.55v48.448h71.947c-1.45 12.04-9.283 30.172-26.69 42.356l-.244 1.622 38.755 30.023 2.685.268c24.659-22.774 38.875-56.282 38.875-96.027" fill="#4285F4"/><path d="M130.55 261.1c35.248 0 64.839-11.605 86.453-31.622l-41.196-31.913c-11.024 7.688-25.82 13.055-45.257 13.055-34.523 0-63.824-22.773-74.269-54.25l-1.531.13-40.298 31.187-.527 1.465C35.393 231.798 79.49 261.1 130.55 261.1" fill="#34A853"/><path d="M56.281 156.37c-2.756-8.123-4.351-16.827-4.351-25.82 0-8.994 1.595-17.697 4.206-25.82l-.073-1.73L15.26 71.312l-1.335.635C5.077 89.644 0 109.517 0 130.55s5.077 40.905 13.925 58.602l42.356-32.782" fill="#FBBC05"/><path d="M130.55 50.479c24.514 0 41.05 10.589 50.479 19.438l36.844-35.974C195.245 12.91 165.798 0 130.55 0 79.49 0 35.393 29.301 13.925 71.947l42.211 32.783c10.59-31.477 39.891-54.251 74.414-54.251" fill="#EB4335"/></svg><span>Google</span></button>
                    <button class="sfx-popover-icon-btn" id="sfx-popover-mdl" type="button" aria-label="Search MyDramaList" title="Search MyDramaList"><svg aria-hidden="true" viewBox="0 0 48 48" fill="none" stroke="#3b82f6" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path fill="none" d="M38.5 5.5h-29a4 4 0 0 0-4 4v29a4 4 0 0 0 4 4h29a4 4 0 0 0 4-4v-29a4 4 0 0 0-4-4"/><path fill="none" d="M9.5 29.591V18.396l5.604 11.208l5.604-11.191v11.191m2.382 0V18.396h2.521a4.903 4.903 0 0 1 4.903 4.904v1.4a4.903 4.903 0 0 1-4.903 4.904zm9.806-11.208v11.208H38.5"/></svg><span>MyDramaList</span></button>
                    <button class="sfx-popover-icon-btn" id="sfx-popover-imdb" type="button" aria-label="Search IMDb" title="Search IMDb"><svg aria-hidden="true" viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg" aria-label="IMDb" role="img"><rect width="512" height="512" rx="15%" fill="#f5c518"/><path fill="#000000" d="M104 328V184H64v144zM189 184l-9 67-5-36-5-31h-50v144h34v-95l14 95h25l13-97v97h34V184zM256 328V184h62c15 0 26 11 26 25v94c0 14-11 25-26 25zm47-118l-9-1v94c5 0 9-1 10-3 2-2 2-8 2-18v-56-12l-3-4zM419 220h3c14 0 26 11 26 25v58c0 14-12 25-26 25h-3c-8 0-16-4-21-11l-2 9h-36V184h38v46c5-6 13-10 21-10zm-8 70v-34l-1-11c-1-2-4-3-6-3s-5 1-6 3v57c1 2 4 3 6 3s6-1 6-3l1-12z"/></svg><span>IMDb</span></button>
                </div>
            </div>
            <div class="sfx-popover-copy-actions" role="group" aria-label="Copy">
                <button class="sfx-popover-copy-btn" id="sfx-popover-mdl-copy" type="button" aria-label="Copy MyDramaList link" title="Copy MyDramaList link"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 13 4-4M8 15l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 3 1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0"/></svg><span>Copy MDL link</span></button>
                <button class="sfx-popover-copy-btn" id="sfx-popover-copy" type="button" aria-label="Copy title" title="Copy title"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3"/></svg><span>Copy title</span></button>
            </div>
            <p class="sfx-popover-status" role="status" aria-live="polite" aria-atomic="true"></p>
        `;
        document.body.appendChild(popover);

        let activeDramaName = '';
        let activeDramaElement = null;
        let popoverTrigger = null;
        let pointerToggleTitle = null;
        let popoverGeneration = 0;
        let popoverNoticeTimer;
        let lastPopoverNotice = '';

        function isTitlePopoverOpen() {
            return nativeTitlePopover ? popover.matches(':popover-open') : popover.classList.contains('sfx-show');
        }

        function positionTitlePopover() {
            if (!isTitlePopoverOpen() || !popoverTrigger?.isConnected) return;
            const rect = popoverTrigger.getBoundingClientRect();
            const box = popover.getBoundingClientRect();
            const below = rect.bottom + box.height + 8 <= innerHeight - 12;
            popover.style.left = `${Math.max(12, Math.min(rect.left + (rect.width - box.width) / 2, innerWidth - box.width - 12))}px`;
            popover.style.top = `${Math.max(12, Math.min(below ? rect.bottom + 8 : rect.top - box.height - 8, innerHeight - box.height - 12))}px`;
        }

        function resetPopoverCopyState() {
            const button = popover.querySelector('#sfx-popover-mdl-copy');
            button.removeAttribute('aria-busy');
            button.removeAttribute('aria-disabled');
            popover.querySelector('.sfx-popover-status').textContent = '';
            clearTimeout(popoverNoticeTimer);
        }

        function hidePopover(restoreFocus = false) {
            popoverGeneration++;
            if (nativeTitlePopover && isTitlePopoverOpen()) popover.hidePopover();
            popover.classList.remove('sfx-show');
            popoverTrigger?.setAttribute('aria-expanded', 'false');
            resetPopoverCopyState();
            if (restoreFocus && popoverTrigger?.isConnected) popoverTrigger.focus({ preventScroll: true });
        }

        function showTitlePopover(trigger, keyboard = false) {
            popoverGeneration++;
            popoverTrigger?.setAttribute('aria-expanded', 'false');
            popoverTrigger = trigger;
            trigger.setAttribute('aria-controls', popover.id);
            trigger.setAttribute('aria-expanded', 'true');
            resetPopoverCopyState();
            popover.querySelector('.sfx-popover-title').textContent = activeDramaName;
            popover.classList.add('sfx-show');
            if (nativeTitlePopover && !isTitlePopoverOpen()) popover.showPopover({ source: trigger });
            positionTitlePopover();
            if (keyboard) popover.querySelector('#sfx-popover-google').focus({ preventScroll: true });
        }

        function showPopoverNotice(message, tone = 'info') {
            const notice = popover.querySelector('.sfx-popover-status');
            clearTimeout(popoverNoticeTimer);
            if (message === lastPopoverNotice) message += '\u00a0';
            lastPopoverNotice = message;
            notice.textContent = message;
            notice.dataset.tone = tone;
            positionTitlePopover();
            if (tone !== 'progress') popoverNoticeTimer = setTimeout(() => { notice.textContent = ''; }, 4200);
        }

        async function writePopoverClipboard(text) {
            if (typeof GM_setClipboard === 'function') await GM_setClipboard(text, 'text');
            else if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
            else if (!copyTextToClipboard(text)) throw new Error('Clipboard unavailable');
        }

        if (nativeTitlePopover) {
            popover.addEventListener('beforetoggle', e => {
                if (e.newState !== 'closed') return;
                popoverGeneration++;
                popover.classList.remove('sfx-show');
                popoverTrigger?.setAttribute('aria-expanded', 'false');
                resetPopoverCopyState();
            });
        }
        popover.querySelector('#sfx-popover-close').addEventListener('click', () => hidePopover(true));
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape' && isTitlePopoverOpen()) { e.preventDefault(); hidePopover(true); }
        });
        document.addEventListener('pointerdown', e => {
            if (e.button !== 0) return;
            // Native light-dismiss may close the popup before the title's click arrives.
            pointerToggleTitle = isTitlePopoverOpen() && e.target.closest('.sfx-drama-title') === popoverTrigger ? popoverTrigger : null;
            if (isTitlePopoverOpen() && !popover.contains(e.target) && !e.target.closest('.sfx-drama-title')) hidePopover();
        });
        popover.addEventListener('focusout', e => {
            if (e.relatedTarget && !popover.contains(e.relatedTarget) && e.relatedTarget !== popoverTrigger) hidePopover();
        });
        window.addEventListener('resize', positionTitlePopover, { passive: true });
        window.addEventListener('scroll', () => { if (isTitlePopoverOpen()) hidePopover(); }, { passive: true });

        function openSearchLink(url) {
            const style = getSetting('sfx-drama-search-open-style', 'tab');
            if (style === 'popup') {
                const w = 900, h = 650;
                const left = Math.round((screen.width - w) / 2);
                const top = Math.round((screen.height - h) / 2);
                window.open(url, '_blank', `width=${w},height=${h},left=${left},top=${top},menubar=no,toolbar=no,status=no,location=yes`);
            } else {
                window.open(url, '_blank');
            }
        }

        popover.querySelector('#sfx-popover-google').addEventListener('click', (e) => {
            e.stopPropagation();
            const suffix = getSetting('sfx-google-search-suffix', 'TV Series');
            const query = (activeDramaName + ' ' + suffix).trim();
            openSearchLink('https://www.google.com/search?q=' + encodeURIComponent(query));
            hidePopover();
        });

        popover.querySelector('#sfx-popover-mdl').addEventListener('click', (e) => {
            e.stopPropagation();
            openSearchLink('https://mydramalist.com/search?q=' + encodeURIComponent(activeDramaName) + '&adv=titles&ty=68&co=3&so=relevance');
            hidePopover();
        });

        popover.querySelector('#sfx-popover-imdb').addEventListener('click', (e) => {
            e.stopPropagation();
            openSearchLink('https://www.imdb.com/find?q=' + encodeURIComponent(activeDramaName));
            hidePopover();
        });

        popover.querySelector('#sfx-popover-copy').addEventListener('click', async (e) => {
            e.stopPropagation();
            const generation = popoverGeneration;
            try {
                await writePopoverClipboard(activeDramaName);
                if (generation === popoverGeneration && isTitlePopoverOpen()) showPopoverNotice('Title copied', 'success');
            } catch (_) {
                if (generation === popoverGeneration && isTitlePopoverOpen()) showPopoverNotice('Couldn’t copy the title. Try again.', 'error');
            }
        });

        popover.querySelector('#sfx-popover-mdl-copy').addEventListener('click', async e => {
            e.stopPropagation();
            const button = e.currentTarget;
            if (button.getAttribute('aria-disabled') === 'true') return;
            const title = activeDramaName;
            const year = (title.match(/\b(19\d\d|20\d\d)\b/) || [])[1] || '';
            const generation = popoverGeneration;
            const isCurrent = () => generation === popoverGeneration && isTitlePopoverOpen();
            button.setAttribute('aria-busy', 'true');
            button.setAttribute('aria-disabled', 'true');
            showPopoverNotice('Finding MyDramaList link…', 'progress');
            try {
                const result = await resolveMdlDrama(title, year);
                if (!isCurrent()) return;
                const url = result?.matched?.url;
                if (!url || !/^https:\/\/(?:www\.)?mydramalist\.com\/\d+(?:[-/]|$)/i.test(url)) {
                    showPopoverNotice('No matching link found. Search MyDramaList to choose the title.', 'error');
                    return;
                }
                await writePopoverClipboard(url);
                if (isCurrent()) showPopoverNotice('MyDramaList link copied', 'success');
            } catch (_) {
                if (isCurrent()) showPopoverNotice('Couldn’t copy the link. Open MyDramaList to try again.', 'error');
            } finally {
                if (isCurrent()) { button.removeAttribute('aria-busy'); button.removeAttribute('aria-disabled'); }
            }
        });

        // ==========================================
        // TheMovieDB Glassmorphism Modal Integration
        // ==========================================
        const tmdbDataCache = new Map();
        const tmdbPersonCache = new Map();
        let tmdbModalEl = null;
        let activeTmdbCopyText = '';
        let currentMediaData = null;
        let activeSeasonNumber = null;
        let currentSeasonData = null;
        let mediaRenderGeneration = 0;

        function getRegularSeasons(data) {
            return (data && Array.isArray(data.seasons))
                ? data.seasons.filter(s => s && s.season_number > 0)
                : [];
        }

        function parseSeasonFromDramaName(rawName) {
            const stripped = String(rawName || '')
                .replace(/\(\d{4}\)/g, '')
                .replace(/\[.*?\]/g, '')
                .trim();
            if (!stripped) return { season: null, isRange: false, trailingOnly: false, baseName: '' };

            // Multi-season bundle like "Best Mistake S1-3", "Cafe Midnight S01-S03", "Hope or Dope Season 1-2"
            const rangeMatch = stripped.match(/^(.*?)\s+(?:s|season\s*)0*(\d+)\s*[-–~]\s*(?:s|season\s*)?0*(\d+)$/i);
            if (rangeMatch && rangeMatch[1].trim()) {
                return { season: null, isRange: true, trailingOnly: false, baseName: rangeMatch[1].trim() };
            }

            // Explicit single season like "Alchemy of Souls S2", "High Kick S03", "Love Cells Season 2"
            const explicitMatch = stripped.match(/^(.*?)\s+(?:s|season\s*)0*(\d+)$/i);
            if (explicitMatch && explicitMatch[1].trim()) {
                const sNum = parseInt(explicitMatch[2], 10);
                if (sNum > 0 && sNum <= 50) {
                    return { season: sNum, isRange: false, trailingOnly: false, baseName: explicitMatch[1].trim() };
                }
            }

            // Trailing sequel number like "Taxi Driver 2" or "Penthouse 3"
            const trailingMatch = stripped.match(/^(.*?)\s+0*([2-9]|1\d|20)$/);
            if (trailingMatch && trailingMatch[1].trim()) {
                const sNum = parseInt(trailingMatch[2], 10);
                return { season: sNum, isRange: false, trailingOnly: true, baseName: trailingMatch[1].trim() };
            }

            return { season: null, isRange: false, trailingOnly: false, baseName: stripped };
        }
        let mediaNoticeTimer = null;
        let currentPersonData = null;
        const tmdbNavStack = [];
        let activeTmdbIsPerson = false;
        let activeEpisodeList = [];
        let activeEpisodeIdx = 0;
        let activeSeasonName = '';
        let activeImageList = [];
        let activeImageIdx = 0;

        const K_DRAMA_ALIASES = {
            'goblin': 'Guardian: The Lonely and Great God',
            'moon lovers': 'Moon Lovers: Scarlet Heart Ryeo',
            'scarlet heart ryeo': 'Moon Lovers: Scarlet Heart Ryeo',
            'scarlet heart: ryeo': 'Moon Lovers: Scarlet Heart Ryeo',
            'dp': 'D.P.',
            'd.p': 'D.P.',
            'd.p.': 'D.P.',
            'the penthouse': 'The Penthouse: War in Life',
            'penthouse': 'The Penthouse: War in Life'
        };

        function stripPunct(s) {
            return (s || '').toLowerCase().replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim();
        }

        function stripThe(s) {
            return (s || '').replace(/^the\s+/, '');
        }

        function isExactTitleMatch(item, query) {
            if (!item) return false;
            const n = (item.name || item.title || '');
            const o = (item.original_name || item.original_title || '');
            const nNorm = stripPunct(n);
            const oNorm = stripPunct(o);
            const qNorm = stripPunct(query);
            if (nNorm === qNorm || oNorm === qNorm) return true;
            if (stripThe(nNorm) === stripThe(qNorm)) return true;
            return false;
        }

        function isItemKorean(item) {
            if (!item) return false;
            return (Array.isArray(item.origin_country) && item.origin_country.includes('KR')) ||
                   item.original_language === 'ko';
        }

        function scoreTmdbItem(item, query, targetYear) {
            if (!item) return -1;
            const name = (item.name || item.title || '').trim().toLowerCase();
            const cleanQuery = query.trim().toLowerCase();

            let score = 0;
            const isKorean = isItemKorean(item);
            if (isKorean) score += 2000;
            else score -= 500;

            if (isExactTitleMatch(item, query)) {
                score += 1000;
            } else if (name.startsWith(cleanQuery + ' ') || name.endsWith(' ' + cleanQuery)) {
                score += 300;
            } else if (name.includes(cleanQuery)) {
                score += 150;
            }

            const releaseDate = item.first_air_date || item.release_date || '';
            const itemYear = releaseDate.slice(0, 4);
            if (targetYear && itemYear) {
                if (itemYear === targetYear) score += 500;
                else if (Math.abs(parseInt(itemYear, 10) - parseInt(targetYear, 10)) <= 1) score += 150;
                else score -= 100;
            }

            if (item.media_type === 'tv' || (!item.media_type && item.first_air_date)) score += 50;
            score += Math.min(item.popularity || 0, 80);
            return score;
        }

        function pickBestKoreanMatch(results, query, year) {
            if (!Array.isArray(results) || results.length === 0) return null;
            const scored = results.map(r => ({ item: r, score: scoreTmdbItem(r, query, year) }));
            scored.sort((a, b) => b.score - a.score);
            return scored[0] && scored[0].score > 0 ? scored[0].item : null;
        }

        function findBestTrailer(videos) {
            if (!Array.isArray(videos) || videos.length === 0) return null;
            const ytVideos = videos.filter(v => v.site === 'YouTube' && v.key);
            if (ytVideos.length === 0) return null;
            const officialTrailer = ytVideos.find(v => v.type === 'Trailer' && v.official);
            if (officialTrailer) return officialTrailer;
            const anyTrailer = ytVideos.find(v => v.type === 'Trailer');
            if (anyTrailer) return anyTrailer;
            const officialTeaser = ytVideos.find(v => v.type === 'Teaser' && v.official);
            if (officialTeaser) return officialTeaser;
            const anyTeaser = ytVideos.find(v => v.type === 'Teaser');
            if (anyTeaser) return anyTeaser;
            return ytVideos[0];
        }

        function collectSortedVideos(videos) {
            if (!Array.isArray(videos) || videos.length === 0) return [];
            const seen = new Set();
            const ytVideos = videos.filter(v => {
                if (!v || v.site !== 'YouTube' || !v.key || seen.has(v.key)) return false;
                seen.add(v.key);
                return true;
            });
            const rank = (v) => {
                const t = String(v.type || '').toLowerCase();
                if (t === 'trailer') return v.official ? 0 : 1;
                if (t === 'teaser') return v.official ? 2 : 3;
                if (t === 'clip') return 4;
                if (t === 'opening credits') return 5;
                if (t === 'featurette' || t === 'behind the scenes') return 6;
                return 7;
            };
            ytVideos.sort((a, b) => {
                const diff = rank(a) - rank(b);
                if (diff !== 0) return diff;
                const ta = a.published_at ? Date.parse(a.published_at) || 0 : 0;
                const tb = b.published_at ? Date.parse(b.published_at) || 0 : 0;
                return tb - ta;
            });
            return ytVideos.slice(0, 12);
        }

        // Dynamic Artwork-Adaptive Color Engine (Apple TV / Apple Music palette)
        const artworkPaletteCache = new Map();
        const DEFAULT_ARTWORK_PALETTE = {
            surface: '#141417',
            surfaceRgb: '20, 20, 23',
            elevated: '#1d1d21',
            dialog: '#202025',
            glowA: 'rgba(255, 255, 255, 0.06)',
            glowB: 'rgba(255, 255, 255, 0.03)',
            accentRgb: '255, 255, 255'
        };

        function clampNum(v, min, max) {
            return Math.min(max, Math.max(min, v));
        }

        function rgbToHsl(r, g, b) {
            const rn = r / 255, gn = g / 255, bn = b / 255;
            const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
            const l = (max + min) / 2;
            let h = 0, s = 0;
            if (max !== min) {
                const d = max - min;
                s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
                switch (max) {
                    case rn: h = (gn - bn) / d + (gn < bn ? 6 : 0); break;
                    case gn: h = (bn - rn) / d + 2; break;
                    case bn: h = (rn - gn) / d + 4; break;
                }
                h /= 6;
            }
            return [h * 360, s, l];
        }

        function hslToRgb(h, s, l) {
            const hn = (((h % 360) + 360) % 360) / 360;
            if (s === 0) {
                const g = Math.round(l * 255);
                return [g, g, g];
            }
            const hue2rgb = (p, q, t) => {
                let tt = t;
                if (tt < 0) tt += 1;
                if (tt > 1) tt -= 1;
                if (tt < 1 / 6) return p + (q - p) * 6 * tt;
                if (tt < 1 / 2) return q;
                if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
                return p;
            };
            const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
            const p = 2 * l - q;
            return [
                Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
                Math.round(hue2rgb(p, q, hn) * 255),
                Math.round(hue2rgb(p, q, hn - 1 / 3) * 255)
            ];
        }

        function rgbToHex(r, g, b) {
            return '#' + [r, g, b].map(c => clampNum(Math.round(c), 0, 255).toString(16).padStart(2, '0')).join('');
        }

        function applyModalPalette(modalWrap, palette) {
            if (!modalWrap) return;
            const p = palette || DEFAULT_ARTWORK_PALETTE;
            modalWrap.style.setProperty('--sfx-view-surface', p.surface);
            modalWrap.style.setProperty('--sfx-surface-rgb', p.surfaceRgb);
            modalWrap.style.setProperty('--sfx-surface-elevated', p.elevated);
            modalWrap.style.setProperty('--sfx-surface-dialog', p.dialog);
            modalWrap.style.setProperty('--sfx-glow-a', p.glowA);
            modalWrap.style.setProperty('--sfx-glow-b', p.glowB);
            modalWrap.style.setProperty('--sfx-accent-rgb', p.accentRgb);
        }

        function extractArtworkPalette(imageUrl) {
            if (!imageUrl) return Promise.resolve(DEFAULT_ARTWORK_PALETTE);
            if (artworkPaletteCache.has(imageUrl)) {
                return Promise.resolve(artworkPaletteCache.get(imageUrl));
            }
            return new Promise((resolve) => {
                const img = new Image();
                img.crossOrigin = 'anonymous';
                img.onload = () => {
                    try {
                        const size = 28;
                        const canvas = document.createElement('canvas');
                        canvas.width = size;
                        canvas.height = size;
                        const ctx = canvas.getContext('2d', { willReadFrequently: true });
                        if (!ctx) {
                            resolve(DEFAULT_ARTWORK_PALETTE);
                            return;
                        }
                        ctx.drawImage(img, 0, 0, size, size);
                        const data = ctx.getImageData(0, 0, size, size).data;

                        const buckets = Array.from({ length: 12 }, () => ({ weight: 0, sinSum: 0, cosSum: 0, sSum: 0 }));
                        let totalPixels = 0;
                        let satSum = 0;

                        for (let i = 0; i < data.length; i += 4) {
                            const a = data[i + 3];
                            if (a < 180) continue;
                            const [h, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
                            if (l < 0.08 || l > 0.92) continue;
                            totalPixels++;
                            satSum += s;
                            if (s < 0.14) continue;
                            const bucketIdx = Math.floor(h / 30) % 12;
                            const weight = s * 1.6 + 0.25;
                            const rad = (h * Math.PI) / 180;
                            buckets[bucketIdx].weight += weight;
                            buckets[bucketIdx].sinSum += Math.sin(rad) * weight;
                            buckets[bucketIdx].cosSum += Math.cos(rad) * weight;
                            buckets[bucketIdx].sSum += s * weight;
                        }

                        const avgSat = totalPixels > 0 ? satSum / totalPixels : 0;
                        const ranked = buckets
                            .map((b, idx) => ({ idx, ...b }))
                            .filter(b => b.weight > 0)
                            .sort((a, b) => b.weight - a.weight);

                        if (avgSat < 0.12 || ranked.length === 0) {
                            const mono = {
                                surface: '#151518',
                                surfaceRgb: '21, 21, 24',
                                elevated: '#1e1e23',
                                dialog: '#222227',
                                glowA: 'rgba(255, 255, 255, 0.07)',
                                glowB: 'rgba(255, 255, 255, 0.035)',
                                accentRgb: '235, 235, 240'
                            };
                            artworkPaletteCache.set(imageUrl, mono);
                            resolve(mono);
                            return;
                        }

                        const primary = ranked[0];
                        const primaryHue = ((Math.atan2(primary.sinSum, primary.cosSum) * 180) / Math.PI + 360) % 360;
                        const primarySat = primary.sSum / primary.weight;

                        const circularDist = (a, b) => {
                            const d = Math.abs(a - b);
                            return Math.min(d, 12 - d);
                        };
                        const secondaryBucket = ranked.find(b => circularDist(b.idx, primary.idx) >= 2);
                        const secondaryHue = secondaryBucket
                            ? ((Math.atan2(secondaryBucket.sinSum, secondaryBucket.cosSum) * 180) / Math.PI + 360) % 360
                            : (primaryHue + 32) % 360;
                        const secondarySat = secondaryBucket ? secondaryBucket.sSum / secondaryBucket.weight : primarySat * 0.9;

                        const surfaceRgbArr = hslToRgb(primaryHue, clampNum(primarySat * 0.55, 0.24, 0.44), 0.105);
                        const elevatedRgbArr = hslToRgb(primaryHue, clampNum(primarySat * 0.5, 0.20, 0.38), 0.155);
                        const dialogRgbArr = hslToRgb(primaryHue, clampNum(primarySat * 0.45, 0.18, 0.34), 0.175);
                        const glowARgbArr = hslToRgb(primaryHue, clampNum(primarySat * 0.95, 0.55, 0.78), 0.42);
                        const glowBRgbArr = hslToRgb(secondaryHue, clampNum(secondarySat * 0.9, 0.48, 0.72), 0.36);
                        const accentRgbArr = hslToRgb(primaryHue, clampNum(primarySat * 0.95, 0.58, 0.82), 0.72);

                        const palette = {
                            surface: rgbToHex(...surfaceRgbArr),
                            surfaceRgb: surfaceRgbArr.join(', '),
                            elevated: rgbToHex(...elevatedRgbArr),
                            dialog: rgbToHex(...dialogRgbArr),
                            glowA: `rgba(${glowARgbArr.join(', ')}, 0.38)`,
                            glowB: `rgba(${glowBRgbArr.join(', ')}, 0.26)`,
                            accentRgb: accentRgbArr.join(', ')
                        };
                        artworkPaletteCache.set(imageUrl, palette);
                        resolve(palette);
                    } catch (_) {
                        resolve(DEFAULT_ARTWORK_PALETTE);
                    }
                };
                img.onerror = () => resolve(DEFAULT_ARTWORK_PALETTE);
                img.src = imageUrl;
            });
        }

        async function fetchTmdbDetails(dramaName) {
            if (tmdbDataCache.has(dramaName)) {
                return tmdbDataCache.get(dramaName);
            }

            const { readToken, apiKey } = getTmdbCredentials();

            if (!readToken && !apiKey) {
                throw new Error('Missing TheMovieDB credentials');
            }

            const headers = { 'Accept': 'application/json' };
            if (readToken) {
                headers['Authorization'] = `Bearer ${readToken}`;
            }

            // Extract year if present in dramaName, e.g., "(2024)"
            let cleanName = dramaName.trim();
            const yearMatch = cleanName.match(/\((\d{4})\)/);
            const year = yearMatch ? yearMatch[1] : null;
            cleanName = cleanName.replace(/\(\d{4}\)/g, '').replace(/\[.*?\]/g, '').trim();

            // Check alias dictionary
            const lowerClean = cleanName.toLowerCase();
            const effectiveQuery = K_DRAMA_ALIASES[lowerClean] || cleanName;

            let searchRes = null;

            async function trySearch(url) {
                try {
                    const raw = await makeSfxRequest(url, headers);
                    return JSON.parse(raw);
                } catch (e) {
                    return null;
                }
            }

            // 1. Try search/tv page 1 (Prioritizing Korean drama matches)
            let tvUrl = `https://api.themoviedb.org/3/search/tv?query=${encodeURIComponent(effectiveQuery)}&include_adult=false`;
            if (apiKey) tvUrl += `&api_key=${encodeURIComponent(apiKey)}`;
            if (year) tvUrl += `&first_air_date_year=${year}`;

            const parsedTv1 = await trySearch(tvUrl);
            let best = parsedTv1 ? pickBestKoreanMatch(parsedTv1.results, effectiveQuery, year) : null;

            // 2. If page 1 had no Korean match and total_pages > 1, check page 2
            if ((!best || !isItemKorean(best)) && parsedTv1 && parsedTv1.total_pages > 1) {
                const parsedTv2 = await trySearch(tvUrl + '&page=2');
                if (parsedTv2) {
                    const best2 = pickBestKoreanMatch(parsedTv2.results, effectiveQuery, year);
                    if (isItemKorean(best2)) {
                        best = best2;
                    }
                }
            }

            // 3. If no Korean match, try stripping season / sequel suffixes (e.g. "Penthouse S03" -> "Penthouse", "Taxi Driver 2" -> "Taxi Driver")
            if (!best || !isItemKorean(best)) {
                const parsedSeason = parseSeasonFromDramaName(effectiveQuery);
                const stripped = (parsedSeason.baseName && parsedSeason.baseName !== effectiveQuery)
                    ? parsedSeason.baseName
                    : effectiveQuery.replace(/\s+s\d+$/i, '').replace(/\s+season\s+\d+$/i, '').replace(/\s+\d+$/, '').trim();
                if (stripped && stripped !== effectiveQuery) {
                    let stripUrl = `https://api.themoviedb.org/3/search/tv?query=${encodeURIComponent(stripped)}&include_adult=false`;
                    if (apiKey) stripUrl += `&api_key=${encodeURIComponent(apiKey)}`;
                    const parsedStrip = await trySearch(stripUrl);
                    if (parsedStrip) {
                        const bestStrip = pickBestKoreanMatch(parsedStrip.results, stripped, year);
                        if (isItemKorean(bestStrip)) {
                            best = bestStrip;
                        }
                    }
                }
            }

            // 4. Fallback to search/multi if no Korean TV match, or if TV match was not an exact title match (e.g. Korean movies like "Parasite")
            if (!best || !isItemKorean(best) || !isExactTitleMatch(best, effectiveQuery)) {
                let multiUrl = `https://api.themoviedb.org/3/search/multi?query=${encodeURIComponent(effectiveQuery)}&include_adult=false`;
                if (apiKey) multiUrl += `&api_key=${encodeURIComponent(apiKey)}`;
                const parsedMulti = await trySearch(multiUrl);
                if (parsedMulti) {
                    const bestMulti = pickBestKoreanMatch(parsedMulti.results, effectiveQuery, year);
                    if (bestMulti && isItemKorean(bestMulti)) {
                        if (!best || !isItemKorean(best) || isExactTitleMatch(bestMulti, effectiveQuery)) {
                            best = bestMulti;
                        }
                    }
                }
            }

            if (best) {
                const mediaType = best.media_type === 'movie' ? 'movie' : (best.first_air_date ? 'tv' : (best.media_type || 'tv'));
                searchRes = { id: best.id, mediaType };
            }

            if (!searchRes) {
                return null;
            }

            // 5. Fetch full details with credits, images, external_ids, videos, alternative_titles, recommendations, similar, season/1
            const detailType = searchRes.mediaType === 'movie' ? 'movie' : 'tv';
            const appends = ['credits', 'images', 'external_ids', 'videos', 'alternative_titles', 'recommendations', 'similar'];
            if (detailType === 'tv') {
                appends.push('season/1');
            }
            let detailUrl = `https://api.themoviedb.org/3/${detailType}/${searchRes.id}?append_to_response=${appends.join(',')}`;
            if (apiKey) detailUrl += `&api_key=${encodeURIComponent(apiKey)}`;

            const rawDetail = await makeSfxRequest(detailUrl, headers);
            const detailData = JSON.parse(rawDetail);
            detailData._mediaType = detailType;
            detailData._cleanName = cleanName;
            detailData._searchedYear = year;

            tmdbDataCache.set(dramaName, detailData);
            return detailData;
        }

        async function fetchTmdbMediaById(id, mediaType = 'tv') {
            const cacheKey = `${mediaType}:${id}`;
            if (tmdbDataCache.has(cacheKey)) {
                return tmdbDataCache.get(cacheKey);
            }

            const { readToken, apiKey } = getTmdbCredentials();

            if (!readToken && !apiKey) {
                throw new Error('Missing TheMovieDB credentials');
            }

            const headers = { 'Accept': 'application/json' };
            if (readToken) {
                headers['Authorization'] = `Bearer ${readToken}`;
            }

            const detailType = mediaType === 'movie' ? 'movie' : 'tv';
            const appends = ['credits', 'images', 'external_ids', 'videos', 'alternative_titles', 'recommendations', 'similar'];
            if (detailType === 'tv') {
                appends.push('season/1');
            }
            let detailUrl = `https://api.themoviedb.org/3/${detailType}/${id}?append_to_response=${appends.join(',')}`;
            if (apiKey) detailUrl += `&api_key=${encodeURIComponent(apiKey)}`;

            const rawDetail = await makeSfxRequest(detailUrl, headers);
            const detailData = JSON.parse(rawDetail);
            detailData._mediaType = detailType;
            detailData._cleanName = detailData.name || detailData.title || '';
            const relDate = detailData.first_air_date || detailData.release_date || '';
            detailData._searchedYear = relDate ? relDate.slice(0, 4) : '';

            tmdbDataCache.set(cacheKey, detailData);
            return detailData;
        }

        async function fetchTmdbSeason(tvId, seasonNumber) {
            const cacheKey = `tv:${tvId}:season:${seasonNumber}`;
            if (tmdbDataCache.has(cacheKey)) {
                return tmdbDataCache.get(cacheKey);
            }

            const { readToken, apiKey } = getTmdbCredentials();
            if (!readToken && !apiKey) {
                return null;
            }

            const headers = { 'Accept': 'application/json' };
            if (readToken) {
                headers['Authorization'] = `Bearer ${readToken}`;
            }

            let url = `https://api.themoviedb.org/3/tv/${tvId}/season/${seasonNumber}?append_to_response=credits,images,videos`;
            if (apiKey) url += `&api_key=${encodeURIComponent(apiKey)}`;

            try {
                const raw = await makeSfxRequest(url, headers);
                const seasonData = JSON.parse(raw);
                tmdbDataCache.set(cacheKey, seasonData);
                return seasonData;
            } catch (err) {
                console.warn('Failed to fetch TMDB season:', err);
                return null;
            }
        }

        function formatTmdbDate(dStr) {
            if (!dStr) return '';
            try {
                const parts = String(dStr).split('-');
                if (parts.length === 3) {
                    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
                    const y = parts[0];
                    const m = months[parseInt(parts[1], 10) - 1] || parts[1];
                    const d = parseInt(parts[2], 10);
                    return `${m} ${d}, ${y}`;
                }
            } catch (_) {}
            return dStr;
        }

        async function fetchTmdbPerson(personId) {
            if (tmdbPersonCache.has(personId)) {
                return tmdbPersonCache.get(personId);
            }

            const { readToken, apiKey } = getTmdbCredentials();

            if (!readToken && !apiKey) {
                throw new Error('Missing TheMovieDB credentials');
            }

            const headers = { 'Accept': 'application/json' };
            if (readToken) {
                headers['Authorization'] = `Bearer ${readToken}`;
            }

            let personUrl = `https://api.themoviedb.org/3/person/${personId}?append_to_response=combined_credits,external_ids`;
            if (apiKey) personUrl += `&api_key=${encodeURIComponent(apiKey)}`;

            const raw = await makeSfxRequest(personUrl, headers);
            const personData = JSON.parse(raw);

            tmdbPersonCache.set(personId, personData);
            return personData;
        }

        function findDramaOnSinFlix(title) {
            if (!title) return null;

            // Strategy 0: Direct match with active element clicked from the page
            if (activeDramaElement && activeDramaName) {
                const cleanCurrent = stripThe(stripPunct(title));
                const cleanActive = stripThe(stripPunct(activeDramaName));
                if (cleanCurrent && cleanActive && (cleanCurrent === cleanActive || cleanCurrent.includes(cleanActive) || cleanActive.includes(cleanCurrent))) {
                    if (document.body.contains(activeDramaElement)) {
                        return activeDramaElement;
                    }
                }
            }

            const cleanTarget = stripThe(stripPunct(title));
            if (!cleanTarget) return null;

            // Strategy 1: Find matching .sfx-drama-title elements
            const dramaTitleEls = Array.from(document.querySelectorAll('.sfx-drama-title'));
            for (const el of dramaTitleEls) {
                const nameAttr = el.getAttribute('data-name') || el.textContent || '';
                const cleanName = stripThe(stripPunct(nameAttr));
                if (cleanName === cleanTarget) return el;
                if (cleanName && (cleanName.startsWith(cleanTarget) || cleanTarget.startsWith(cleanName))) {
                    return el;
                }
            }

            // Strategy 2: Check alternative titles and original title from currentMediaData
            if (currentMediaData) {
                const alts = [];
                if (currentMediaData.original_name) alts.push(currentMediaData.original_name);
                if (currentMediaData.original_title) alts.push(currentMediaData.original_title);
                if (currentMediaData.alternative_titles) {
                    const list = currentMediaData.alternative_titles.results || currentMediaData.alternative_titles.titles || [];
                    list.forEach(item => { if (item.title) alts.push(item.title); });
                }
                for (const alt of alts) {
                    const cleanAlt = stripThe(stripPunct(alt));
                    if (!cleanAlt) continue;
                    for (const el of dramaTitleEls) {
                        const nameAttr = el.getAttribute('data-name') || el.textContent || '';
                        const cleanName = stripThe(stripPunct(nameAttr));
                        if (cleanName === cleanAlt || (cleanName && (cleanName.includes(cleanAlt) || cleanAlt.includes(cleanName)))) {
                            return el;
                        }
                    }
                }
            }

            // Strategy 3: Fallback to table row links / cells on the page
            const links = Array.from(document.querySelectorAll('a, td, p, li'));
            for (const el of links) {
                if (el.closest('#sfx-tmdb-modal-backdrop, #sfx-island-wrap, #sfx-popover-menu')) continue;
                const text = el.textContent || '';
                const cleanText = stripThe(stripPunct(text));
                if (cleanText === cleanTarget || (cleanText && cleanText.includes(cleanTarget))) {
                    return el.closest('tr') || el;
                }
            }

            return null;
        }

        function collectDramaDownloadLinks(titleElement) {
            if (!titleElement) return [];
            if (titleElement.closest('#sfx-tmdb-modal-backdrop, #sfx-island-wrap')) return [];
            const scope = titleElement.closest('tr, li, p, .sfx-completed-drama-item') || titleElement.parentElement;
            if (!scope) return [];
            const links = new Map();
            let context = '';
            const addLink = (raw, label = '') => {
                try {
                    const url = new URL(raw, location.href);
                    if (!/^https?:$/.test(url.protocol)) return;
                    const host = url.hostname.replace(/^www\./, '');
                    if (/(^|\.)(mydramalist\.com|imdb\.com|themoviedb\.org|youtube\.com|youtu\.be|google\.com)$/.test(host) && host !== 'drive.google.com') return;
                    if (url.origin === location.origin && url.pathname === location.pathname && url.search === location.search) return;
                    if (host === 'rentry.co' && /^\/sin-?0?flix\/?$/.test(url.pathname)) return;
                    if (isCachedCompletedSubsiteUrl(url.href)) return;
                    const cleanLabel = label.trim().replace(/\s+/g, ' ');
                    const quality = ((context + ' ' + cleanLabel).match(/\b(?:2160p|1080p|720p|540p|480p|360p|4k)\b/gi) || []).pop();
                    const hostName = host === 'buzzheavier.com' ? 'BuzzHeavier' : host === 'mega.nz' ? 'MEGA' : host;
                    const explicitName = cleanLabel.replace(/\b(?:2160p|1080p|720p|540p|480p|360p|4k)\b/gi, '').replace(/^[\s\[\]():|–-]+|[\s\[\]():|–-]+$/g, '');
                    const name = explicitName && !/^(?:https?:|www\.|[a-zA-Z0-9]{12}$|download(?: link)?$|link$|here$)/i.test(explicitName) ? explicitName : hostName;
                    const qualityName = quality ? (quality.toLowerCase() === '4k' ? '2160p' : quality.toLowerCase()) : 'Sources';
                    if (!links.has(url.href)) links.set(url.href, { url: url.href, name, host: hostName, quality: qualityName });
                } catch (_) { /* Ignore malformed or non-navigation URLs in the listing. */ }
            };
            if (titleElement.matches('a[href]')) addLink(titleElement.href);
            const walker = document.createTreeWalker(scope, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
            walker.currentNode = titleElement;
            let node;
            while ((node = walker.nextNode())) {
                if (titleElement.contains(node)) continue;
                if (node.nodeType === Node.ELEMENT_NODE) {
                    if (node.matches('br, hr, h1, h2, h3, h4, .sfx-drama-title, #sfx-tmdb-modal-backdrop, #sfx-island-wrap')) break;
                    if (node.matches('a[href]')) addLink(node.href, node.textContent);
                    continue;
                }
                const text = node.nodeValue || '';
                if (!text.trim()) continue;
                const firstLine = text.split(/\r?\n/)[0];
                context += firstLine;
                if (!node.parentElement.closest('a')) {
                    const withoutUrls = firstLine.replace(/https?:\/\/[^\s<>"']+/g, url => { addLink(url.replace(/[),.;]+$/, '')); return ''; });
                    for (const match of withoutUrls.matchAll(/\b(?![a-zA-Z]{12}\b)([a-zA-Z0-9]{12})\b/g)) addLink('https://buzzheavier.com/' + match[1]);
                }
                if (/\r?\n/.test(text)) break;
            }
            return [...links.values()];
        }

        let activeDramaListing = null;
        let listingTargetId = 0;
        let listingNavigationId = 0;
        let highlightedListing = null;
        let listingHighlightTimer;
        async function showDramaListing(listing, options = {}) {
            if (!listing?.isConnected) return;
            const highlightClass = options.highlightClass || 'sfx-listing-highlight';
            const durationMs = options.durationMs || 2200;
            const navigationId = ++listingNavigationId;
            clearTimeout(listingHighlightTimer);
            highlightedListing?.classList.remove('sfx-listing-highlight', 'sfx-cmd-match-highlight');
            if (tmdbModalEl?.open) {
                const closed = new Promise(resolve => tmdbModalEl.addEventListener('close', resolve, { once: true }));
                closeTmdbModal();
                await closed;
            }
            if (navigationId !== listingNavigationId || !listing.isConnected) return;
            const result = listing.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'center' });
            if (result && typeof result.then === 'function') await result;
            else {
                // Scroll promises are not supported everywhere; wait until scrolling settles.
                await new Promise(resolve => {
                    let idle;
                    const finish = () => { clearTimeout(idle); window.removeEventListener('scroll', onScroll); window.removeEventListener('scrollend', finish); resolve(); };
                    const onScroll = () => { clearTimeout(idle); idle = setTimeout(finish, 120); };
                    window.addEventListener('scroll', onScroll, { passive: true });
                    window.addEventListener('scrollend', finish, { once: true });
                    onScroll();
                });
            }
            if (navigationId !== listingNavigationId || !listing.isConnected) return;
            if (!listing.hasAttribute('tabindex')) listing.tabIndex = -1;
            listing.focus({ preventScroll: true });
            highlightedListing = listing;
            listing.classList.add(highlightClass);
            listingHighlightTimer = setTimeout(() => {
                listing.classList.remove('sfx-listing-highlight', 'sfx-cmd-match-highlight');
                if (highlightedListing === listing) highlightedListing = null;
            }, durationMs);
        }

        function renderDownloadOptions(data) {
            const modalWrap = createTmdbModal();
            const title = data.name || data.title || activeDramaName;
            const isMovie = data._mediaType === 'movie';
            // The page index contains dramas, so a similarly named movie must never reuse its links.
            const normalizeListingName = name => (name || '').replace(/\(\d{4}\)/g, '').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
            const clickedName = activeDramaElement?.dataset.name || '';
            const matchesClicked = activeDramaElement?.isConnected && [data._cleanName, title].some(name => name && normalizeListingName(name) === normalizeListingName(clickedName));
            const listing = isMovie ? null : matchesClicked ? activeDramaElement : findDramaOnSinFlix(data._cleanName || title);
            activeDramaListing = listing || null;

            const dlSection = modalWrap.querySelector('#sfx-tmdb-download-section');
            if (dlSection) dlSection.style.display = 'none';

            const goToPill = modalWrap.querySelector('#sfx-view-downloads-pill');
            if (goToPill) goToPill.style.display = activeDramaListing ? 'inline-flex' : 'none';

            const goToMenuItem = modalWrap.querySelector('#sfx-view-downloads');
            if (goToMenuItem) goToMenuItem.style.display = activeDramaListing ? '' : 'none';
        }

        async function fetchRottenTomatoesRating(title, year, isTv = true, imdbId = null, extraData = {}) {
            if (!title) return null;

            const RT_ALGOLIA_URL = 'https://79frdp12pn-dsn.algolia.net/1/indexes/*/queries?x-algolia-agent=Algolia%20for%20JavaScript%20(4.14.2)%3B%20Browser%20(lite)&x-algolia-api-key=175588f6e5f8319b27702e4cc4013561&x-algolia-application-id=79FRDP12PN';

            function normalizeRtStr(str) {
                return (str || '')
                    .normalize('NFKD')
                    .replace(/[\u0300-\u036f]/g, '')
                    .toLowerCase()
                    .replace(/[^a-z0-9]/g, ' ')
                    .replace(/\s+/g, ' ')
                    .trim();
            }

            function wordSimilarity(a, b) {
                const wordsA = new Set(normalizeRtStr(a).split(' ').filter(Boolean));
                const wordsB = new Set(normalizeRtStr(b).split(' ').filter(Boolean));
                if (!wordsA.size || !wordsB.size) return 0;
                let common = 0;
                for (const w of wordsA) {
                    if (wordsB.has(w)) common++;
                }
                return (2 * common) / (wordsA.size + wordsB.size);
            }

            function scoreRtHit(hit, targetTitle, targetYear, targetCast = []) {
                if (!hit || !hit.title) return { score: -999, isExact: false };
                let score = 0;
                const normTarget = normalizeRtStr(targetTitle);
                const normHit = normalizeRtStr(hit.title);
                const akaList = Array.isArray(hit.aka) ? hit.aka.map(normalizeRtStr) : [];

                let isExact = false;
                if (normHit === normTarget) {
                    score += 100;
                    isExact = true;
                } else if (akaList.includes(normTarget)) {
                    score += 90;
                    isExact = true;
                } else {
                    const sim = wordSimilarity(hit.title, targetTitle);
                    score += Math.round(sim * 60);
                }

                if (targetYear && hit.releaseYear) {
                    const diff = Math.abs(Number(targetYear) - Number(hit.releaseYear));
                    if (diff === 0) score += 30;
                    else if (diff === 1) score += 20;
                    else if (diff === 2) score += 5;
                    else if (diff > 3) score -= 60;
                }

                if (targetCast.length && hit.cast && Array.isArray(hit.cast)) {
                    const hitCastNames = hit.cast.map(c => normalizeRtStr(c.name || ''));
                    let matches = 0;
                    for (const actor of targetCast) {
                        const normActor = normalizeRtStr(actor);
                        if (hitCastNames.some(hn => hn === normActor || hn.includes(normActor))) matches++;
                    }
                    score += matches * 30;
                }

                if (hit.rottenTomatoes && (hit.rottenTomatoes.criticsScore !== undefined || hit.rottenTomatoes.audienceScore !== undefined)) {
                    score += 15;
                }

                return { score, isExact };
            }

            // Build search candidates
            const queriesToTry = [title];
            if (title.includes(':')) {
                const sub = title.split(':')[0].trim();
                if (sub && !queriesToTry.includes(sub)) queriesToTry.push(sub);
            }
            if (title.includes('-')) {
                const sub = title.split('-')[0].trim();
                if (sub && !queriesToTry.includes(sub)) queriesToTry.push(sub);
            }
            if (extraData && extraData.altTitles && Array.isArray(extraData.altTitles)) {
                for (const alt of extraData.altTitles) {
                    if (alt && !queriesToTry.includes(alt) && queriesToTry.length < 6) {
                        queriesToTry.push(alt);
                    }
                }
            }

            const targetCast = (extraData && extraData.cast && Array.isArray(extraData.cast)) ? extraData.cast : [];
            let bestHit = null;
            let bestScore = -999;

            for (const q of queriesToTry) {
                try {
                    const typeFilter = isTv ? 2 : 1;
                    const postPayload = JSON.stringify({
                        requests: [
                            {
                                indexName: 'content_rt',
                                query: q.trim(),
                                params: `filters=typeId%20%3D%20${typeFilter}%20AND%20isEmsSearchable%20%3D%201&hitsPerPage=10`
                            }
                        ]
                    });

                    const resRaw = await makeSfxRequest(RT_ALGOLIA_URL, {
                        'Content-Type': 'application/json'
                    }, 'POST', postPayload);

                    const parsed = JSON.parse(resRaw);
                    const hits = (parsed.results && parsed.results[0] && Array.isArray(parsed.results[0].hits))
                        ? parsed.results[0].hits
                        : [];

                    let foundExact = false;
                    for (const h of hits) {
                        const r1 = scoreRtHit(h, title, year, targetCast);
                        const r2 = scoreRtHit(h, q, year, targetCast);
                        const higher = r1.score >= r2.score ? r1 : r2;
                        if (higher.score > bestScore) {
                            bestScore = higher.score;
                            bestHit = h;
                        }
                        if (higher.isExact && higher.score >= 130) {
                            foundExact = true;
                        }
                    }

                    if (foundExact) {
                        break;
                    }
                } catch (e) {}
            }

            if (bestHit && bestScore >= 45) {
                const url = bestHit.vanity
                    ? `https://www.rottentomatoes.com/${isTv ? 'tv' : 'm'}/${bestHit.vanity}`
                    : `https://www.rottentomatoes.com/search?search=${encodeURIComponent(title)}`;
                let tomatometer = (bestHit.rottenTomatoes && typeof bestHit.rottenTomatoes.criticsScore === 'number')
                    ? `${bestHit.rottenTomatoes.criticsScore}%`
                    : null;
                let audience = (bestHit.rottenTomatoes && typeof bestHit.rottenTomatoes.audienceScore === 'number')
                    ? `${bestHit.rottenTomatoes.audienceScore}%`
                    : null;
                let averageRating = null;
                let reviewsCount = null;
                let freshCount = null;
                let rottenCount = null;

                if (bestHit.vanity) {
                    try {
                        const pageHtml = await makeSfxRequest(url);
                        if (pageHtml) {
                            const scMatch = pageHtml.match(/<script[^>]*id="media-scorecard-json"[^>]*>([\s\S]*?)<\/script>/);
                            if (scMatch) {
                                const scData = JSON.parse(scMatch[1].trim());
                                const cs = scData.criticsScore || {};
                                const aud = scData.audienceScore || {};
                                if (cs.scorePercent || cs.score) tomatometer = cs.scorePercent || (cs.score + '%');
                                if (aud.scorePercent || aud.score) audience = aud.scorePercent || (aud.score + '%');
                                if (cs.averageRating) averageRating = cs.averageRating;
                                if (cs.reviewCount || cs.ratingCount) reviewsCount = cs.reviewCount || cs.ratingCount;
                                if (cs.likedCount !== undefined && cs.likedCount !== null) freshCount = cs.likedCount;
                                if (cs.notLikedCount !== undefined && cs.notLikedCount !== null) rottenCount = cs.notLikedCount;
                            } else {
                                const ldMatch = pageHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g);
                                if (ldMatch) {
                                    for (const m of ldMatch) {
                                        try {
                                            const j = JSON.parse(m.replace(/<script type="application\/ld\+json">/, '').replace(/<\/script>/, ''));
                                            if (j && j.aggregateRating) {
                                                if (j.aggregateRating.ratingValue) tomatometer = `${j.aggregateRating.ratingValue}%`;
                                                if (j.aggregateRating.reviewCount) reviewsCount = j.aggregateRating.reviewCount;
                                                break;
                                            }
                                        } catch (e) {}
                                    }
                                }
                            }
                        }
                    } catch (e) {}
                }

                if (tomatometer || audience || bestHit.vanity) {
                    return {
                        title: bestHit.title,
                        url,
                        tomatometer,
                        audience,
                        averageRating,
                        reviewsCount,
                        freshCount,
                        rottenCount
                    };
                }
            }

            // Direct slug guess fallback
            const rtSlug = normalizeRtStr(title).replace(/\s+/g, '_');
            if (rtSlug) {
                try {
                    const directUrl = `https://www.rottentomatoes.com/${isTv ? 'tv' : 'm'}/${rtSlug}`;
                    const pageHtml = await makeSfxRequest(directUrl);
                    if (pageHtml) {
                        const scMatch = pageHtml.match(/<script[^>]*id="media-scorecard-json"[^>]*>([\s\S]*?)<\/script>/);
                        if (scMatch) {
                            const scData = JSON.parse(scMatch[1].trim());
                            const cs = scData.criticsScore || {};
                            const aud = scData.audienceScore || {};
                            const tomatometer = cs.scorePercent || (cs.score ? cs.score + '%' : null);
                            const audience = aud.scorePercent || (aud.score ? aud.score + '%' : null);
                            if (tomatometer || audience) {
                                return {
                                    title,
                                    url: directUrl,
                                    tomatometer,
                                    audience,
                                    averageRating: cs.averageRating || null,
                                    reviewsCount: cs.reviewCount || cs.ratingCount || null,
                                    freshCount: (cs.likedCount !== undefined && cs.likedCount !== null) ? cs.likedCount : null,
                                    rottenCount: (cs.notLikedCount !== undefined && cs.notLikedCount !== null) ? cs.notLikedCount : null
                                };
                            }
                        }
                    }
                } catch (e) {}
            }

            // OMDb Fallback for Rotten Tomatoes score
            if (imdbId) {
                try {
                    const omdbRaw = await makeSfxRequest(`https://www.omdbapi.com/?i=${imdbId}&apikey=trilogy`);
                    const omdbData = JSON.parse(omdbRaw);
                    if (omdbData && Array.isArray(omdbData.Ratings)) {
                        const rtEntry = omdbData.Ratings.find(r => r.Source === 'Rotten Tomatoes');
                        if (rtEntry && rtEntry.Value) {
                            return {
                                url: `https://www.rottentomatoes.com/search?search=${encodeURIComponent(title)}`,
                                tomatometer: rtEntry.Value,
                                audience: null
                            };
                        }
                    }
                } catch (e) {}
            }

            return null;
        }

        async function fetchImdbRating(imdbId) {
            if (!imdbId) return null;

            // 1. Cinemeta TV series
            try {
                const raw = await makeSfxRequest(`https://v3-cinemeta.strem.io/meta/series/${imdbId}.json`);
                const data = JSON.parse(raw);
                if (data && data.meta && data.meta.imdbRating && data.meta.imdbRating !== 'N/A') {
                    return {
                        rating: data.meta.imdbRating,
                        url: `https://www.imdb.com/title/${imdbId}/`
                    };
                }
            } catch (e) {}

            // 2. Cinemeta movie
            try {
                const raw = await makeSfxRequest(`https://v3-cinemeta.strem.io/meta/movie/${imdbId}.json`);
                const data = JSON.parse(raw);
                if (data && data.meta && data.meta.imdbRating && data.meta.imdbRating !== 'N/A') {
                    return {
                        rating: data.meta.imdbRating,
                        url: `https://www.imdb.com/title/${imdbId}/`
                    };
                }
            } catch (e) {}

            // 3. OMDb fallback
            try {
                const raw = await makeSfxRequest(`https://www.omdbapi.com/?i=${imdbId}&apikey=trilogy`);
                const data = JSON.parse(raw);
                if (data && data.Response === 'True' && data.imdbRating && data.imdbRating !== 'N/A') {
                    return {
                        rating: data.imdbRating,
                        url: `https://www.imdb.com/title/${imdbId}/`
                    };
                }
            } catch (e) {}

            return {
                rating: null,
                url: `https://www.imdb.com/title/${imdbId}/`
            };
        }

        function updateTmdbAllSeasonsBtn() {
            if (!tmdbModalEl) return;
            const btn = tmdbModalEl.querySelector('#sfx-tmdb-all-seasons-btn');
            if (!btn) return;
            const show = !activeTmdbIsPerson && currentMediaData && activeSeasonNumber !== null && getRegularSeasons(currentMediaData).length > 1;
            btn.style.display = show ? 'inline-flex' : 'none';
        }

        function updateTmdbBackBtn() {
            if (!tmdbModalEl) return;
            const backBtn = tmdbModalEl.querySelector('#sfx-tmdb-back-btn');
            if (backBtn) {
                backBtn.style.display = (tmdbNavStack.length > 0 || activeTmdbIsPerson) ? 'inline-flex' : 'none';
            }
            updateTmdbAllSeasonsBtn();
        }

        function stopTmdbMedia() {
            if (!tmdbModalEl) return;
            const playerBox = tmdbModalEl.querySelector('#sfx-tmdb-trailer-player-box');
            if (playerBox) playerBox.innerHTML = '';
            const trailerModal = tmdbModalEl.querySelector('#sfx-tmdb-trailer-modal');
            if (trailerModal) trailerModal.classList.remove('sfx-open');
            const iframes = tmdbModalEl.querySelectorAll('iframe');
            iframes.forEach(f => f.remove());
        }

        function openTmdbTrailerModal(videoKey, trailerTitle) {
            if (!tmdbModalEl || !videoKey) return;
            const isLocalFile = location.protocol === 'file:' || location.origin === 'null';
            if (isLocalFile) {
                if (typeof GM_openInTab !== 'undefined') {
                    GM_openInTab(`https://www.youtube.com/watch?v=${videoKey}`, { active: true });
                } else {
                    window.open(`https://www.youtube.com/watch?v=${videoKey}`, '_blank');
                }
                return;
            }

            const playerBox = tmdbModalEl.querySelector('#sfx-tmdb-trailer-player-box');
            const trailerModal = tmdbModalEl.querySelector('#sfx-tmdb-trailer-modal');

            if (playerBox) {
                const originParam = (location.protocol.startsWith('http') && location.origin && location.origin !== 'null')
                    ? `&origin=${encodeURIComponent(location.origin)}`
                    : '';
                const embedUrl = `https://www.youtube.com/embed/${videoKey}?autoplay=1&playsinline=1&rel=0${originParam}`;
                playerBox.innerHTML = `
                    <iframe class="sfx-tmdb-trailer-iframe" src="${embedUrl}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
                `;
            }
            if (trailerModal) {
                trailerModal.classList.add('sfx-open');
            }
        }

        function updateEpisodeModalContent() {
            if (!tmdbModalEl || !activeEpisodeList || !activeEpisodeList[activeEpisodeIdx]) return;
            const ep = activeEpisodeList[activeEpisodeIdx];
            const epNum = ep.episode_number || (activeEpisodeIdx + 1);
            const epName = ep.name || `Episode ${epNum}`;

            const bannerImg = tmdbModalEl.querySelector('#sfx-ep-modal-banner-img');
            const stillUrl = ep.still_path
                ? `https://image.tmdb.org/t/p/w780${ep.still_path}`
                : (currentMediaData && currentMediaData.backdrop_path ? `https://image.tmdb.org/t/p/w780${currentMediaData.backdrop_path}` : '');
            if (bannerImg) {
                if (stillUrl) {
                    bannerImg.src = stillUrl;
                    bannerImg.style.display = 'block';
                } else {
                    bannerImg.style.display = 'none';
                }
            }

            const pillEl = tmdbModalEl.querySelector('#sfx-ep-modal-pill');
            if (pillEl) {
                pillEl.textContent = `${activeSeasonName || ('Season ' + (ep.season_number || 1))} · Episode ${epNum}`;
            }

            const titleEl = tmdbModalEl.querySelector('#sfx-ep-modal-title');
            if (titleEl) {
                titleEl.textContent = `${epNum}. ${epName}`;
            }

            const metaRow = tmdbModalEl.querySelector('#sfx-ep-modal-meta-row');
            if (metaRow) {
                const epDate = ep.air_date ? formatTmdbDate(ep.air_date) : '';
                const epRuntime = ep.runtime ? `${ep.runtime} min` : '';
                const epRating = (typeof ep.vote_average === 'number' && ep.vote_average > 0)
                    ? `★ ${ep.vote_average.toFixed(1)} / 10`
                    : '';
                metaRow.innerHTML = [
                    epDate ? `<span>${escapeHtml(epDate)}</span>` : '',
                    epRuntime ? `<span>${escapeHtml(epRuntime)}</span>` : '',
                    epRating ? `<span>${escapeHtml(epRating)} TMDb</span>` : ''
                ].filter(Boolean).join('');
            }

            const descEl = tmdbModalEl.querySelector('#sfx-ep-modal-desc');
            if (descEl) {
                descEl.textContent = ep.overview ? ep.overview : 'No description available for this episode.';
            }

            const prevBtn = tmdbModalEl.querySelector('#sfx-ep-modal-prev');
            const nextBtn = tmdbModalEl.querySelector('#sfx-ep-modal-next');
            if (prevBtn) {
                prevBtn.disabled = activeEpisodeIdx <= 0;
            }
            if (nextBtn) {
                nextBtn.disabled = activeEpisodeIdx >= activeEpisodeList.length - 1;
            }
        }

        function openEpisodeDetailModal(epList, startIndex, seasonName) {
            if (!tmdbModalEl) return;
            activeEpisodeList = epList || [];
            activeEpisodeIdx = startIndex || 0;
            activeSeasonName = seasonName || '';

            updateEpisodeModalContent();

            const epModal = tmdbModalEl.querySelector('#sfx-tmdb-episode-modal');
            if (epModal) {
                openTextPopup(epModal);
            }
        }

        function updateImageModalContent() {
            if (!tmdbModalEl || !activeImageList || !activeImageList[activeImageIdx]) return;
            const item = activeImageList[activeImageIdx];
            const imgView = tmdbModalEl.querySelector('#sfx-img-modal-view');
            if (imgView) {
                imgView.src = item.fullUrl || item.url;
                imgView.alt = `${currentMediaData ? (currentMediaData.name || currentMediaData.title || activeDramaName) : activeDramaName}, image ${activeImageIdx + 1}`;
            }
            const original = tmdbModalEl.querySelector('#sfx-img-original');
            if (original) original.href = item.fullUrl || item.url;
            for (const id of ['sfx-img-modal-prev', 'sfx-img-modal-next']) {
                const button = tmdbModalEl.querySelector('#' + id);
                if (button) button.disabled = activeImageList.length < 2;
            }
            const counter = tmdbModalEl.querySelector('#sfx-img-modal-counter');
            if (counter) {
                counter.textContent = `${activeImageIdx + 1} / ${activeImageList.length}`;
            }
        }

        function openImageLightbox(imagesList, startIndex) {
            if (!tmdbModalEl) return;
            activeImageList = imagesList || [];
            activeImageIdx = startIndex || 0;

            updateImageModalContent();

            const imgModal = tmdbModalEl.querySelector('#sfx-tmdb-image-modal');
            if (imgModal) {
                openTextPopup(imgModal);
            }
        }

        function getInitials(name) {
            if (!name) return '??';
            const parts = name.trim().split(/\s+/);
            if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
            return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
        }

        function getInitialsBg(name) {
            let hash = 0;
            for (let i = 0; i < (name || '').length; i++) {
                hash = name.charCodeAt(i) + ((hash << 5) - hash);
            }
            const h = Math.abs(hash) % 360;
            return `hsl(${h}, 35%, 28%)`;
        }

        function goBackTmdb() {
            if (tmdbNavStack.length === 0) {
                closeTmdbModal();
                return;
            }
            stopTmdbMedia();
            const prev = tmdbNavStack.pop();
            updateTmdbBackBtn();

            if (prev.type === 'media') {
                renderMediaView(prev.data, false, {
                    seasonNumber: prev.seasonNumber ?? null,
                    seasonData: prev.seasonData ?? null
                });
            } else if (prev.type === 'person') {
                renderPersonView(prev.data, false);
            }
        }

        async function openSeasonView(seriesData, seasonNumber, pushToStack = true) {
            if (!seriesData || !seasonNumber) return;
            const modalWrap = createTmdbModal();
            modalWrap.dataset.loadingView = 'media';
            stopTmdbMedia();

            if (pushToStack && !activeTmdbIsPerson && currentMediaData) {
                tmdbNavStack.push({
                    type: 'media',
                    data: currentMediaData,
                    seasonNumber: activeSeasonNumber,
                    seasonData: currentSeasonData
                });
            }

            mediaRenderGeneration++;
            const loadGeneration = mediaRenderGeneration;

            const loadingEl = modalWrap.querySelector('#sfx-tmdb-loading');
            const loadingTextEl = modalWrap.querySelector('#sfx-tmdb-loading-text');
            const contentEl = modalWrap.querySelector('#sfx-tmdb-content');
            const personViewEl = modalWrap.querySelector('#sfx-tmdb-person-view');
            const emptyEl = modalWrap.querySelector('#sfx-tmdb-empty');

            if (loadingTextEl) loadingTextEl.textContent = `Loading season ${seasonNumber}\u2026`;
            modalWrap.classList.add('sfx-loading');
            loadingEl.style.display = 'flex';
            contentEl.style.display = 'none';
            personViewEl.style.display = 'none';
            emptyEl.style.display = 'none';
            resetTmdbModalScroll(modalWrap);
            updateTmdbBackBtn();

            let seasonData = null;
            try {
                seasonData = await fetchTmdbSeason(seriesData.id, seasonNumber);
            } catch (_) {
                seasonData = null;
            }
            if (mediaRenderGeneration !== loadGeneration) return;
            if (!seasonData) {
                seasonData = seriesData[`season/${seasonNumber}`]
                    || getRegularSeasons(seriesData).find(s => s.season_number === seasonNumber)
                    || null;
            }
            renderMediaView(seriesData, false, { seasonNumber, seasonData });
        }

        function openAllSeasonsView(seriesData, pushToStack = true) {
            if (!seriesData) return;
            const modalWrap = createTmdbModal();
            resetTmdbModalScroll(modalWrap);
            renderMediaView(seriesData, pushToStack, { seasonNumber: null, seasonData: null });
        }

        function resetTmdbModalScroll(modalWrap) {
            if (!modalWrap) return;
            const scrollLayer = modalWrap.querySelector('#sfx-tmdb-scroll-layer');
            if (scrollLayer) scrollLayer.scrollTop = 0;
            const scrollBody = modalWrap.querySelector('.sfx-tmdb-scroll-body');
            if (scrollBody) scrollBody.scrollTop = 0;
            modalWrap.scrollTop = 0;
            modalWrap.classList.remove('sfx-header-scrolled');
        }

        function setBadgeVisible(el, visible) {
            if (el) el.style.display = visible ? '' : 'none';
        }

        function resetMediaState(modalWrap) {
            mediaRenderGeneration++;
            activeSeasonNumber = null;
            currentSeasonData = null;
            if (!modalWrap) return;
            const allSeasonsBtn = modalWrap.querySelector('#sfx-tmdb-all-seasons-btn');
            if (allSeasonsBtn) allSeasonsBtn.style.display = 'none';
            applyModalPalette(modalWrap, DEFAULT_ARTWORK_PALETTE);
            clearTimeout(mediaNoticeTimer);
            const notice = modalWrap.querySelector('.sfx-view-toast');
            if (notice) notice.textContent = '';
            const details = modalWrap.querySelector('#sfx-view-details-section');
            if (details) details.style.display = 'none';
            const visibleCopy = modalWrap.querySelector('#sfx-view-copy');
            if (visibleCopy) visibleCopy.disabled = false;

            // Immediately clear hero card backdrop to prevent flashing previous drama
            const heroCard = modalWrap.querySelector('#sfx-media-hero-card');
            if (heroCard) {
                heroCard.style.backgroundImage = 'none';
            }
            const heroBg = modalWrap.querySelector('#sfx-media-hero-bg');
            if (heroBg) {
                heroBg.style.backgroundImage = 'none';
            }

            // Immediately clear poster image & show shimmer skeleton (never show title text)
            const posterWrap = modalWrap.querySelector('.sfx-media-poster-wrap');
            if (posterWrap) {
                posterWrap.classList.add('sfx-img-skeleton');
                posterWrap.classList.remove('sfx-img-empty');
            }
            const posterImg = modalWrap.querySelector('#sfx-media-poster-img');
            if (posterImg) {
                posterImg.removeAttribute('src');
                posterImg.style.display = 'none';
                posterImg.classList.remove('sfx-img-loaded');
            }

            // Ensure ambient background is completely cleared & deactivated
            const ambientBg = modalWrap.querySelector('#sfx-tmdb-ambient-bg');
            if (ambientBg) {
                ambientBg.style.backgroundImage = 'none';
                ambientBg.classList.remove('sfx-active', 'sfx-poster-fallback-bg');
            }

            // Clear sticky header media thumb & hide header bar
            const headerMediaThumb = modalWrap.querySelector('#sfx-header-media-thumb');
            if (headerMediaThumb) {
                headerMediaThumb.innerHTML = '';
            }
            const mediaHeaderBar = modalWrap.querySelector('#sfx-media-header-bar');
            if (mediaHeaderBar) {
                mediaHeaderBar.classList.remove('sfx-show');
            }

            // Clear text fields
            const heroTitleEl = modalWrap.querySelector('#sfx-media-hero-title');
            if (heroTitleEl) heroTitleEl.textContent = '';
            const heroYearEl = modalWrap.querySelector('#sfx-media-hero-year');
            if (heroYearEl) heroYearEl.textContent = '';
            const metaLineEl = modalWrap.querySelector('#sfx-media-meta-line');
            if (metaLineEl) metaLineEl.innerHTML = '';
            const taglineEl = modalWrap.querySelector('#sfx-media-tagline');
            if (taglineEl) {
                taglineEl.textContent = '';
                taglineEl.style.display = 'none';
            }

            // Hide ratings until fresh scores arrive for this render.
            const userScoreVal = modalWrap.querySelector('#sfx-user-score-val');
            if (userScoreVal) userScoreVal.textContent = '--';
            const userScoreBar = modalWrap.querySelector('#sfx-user-score-bar');
            if (userScoreBar) userScoreBar.setAttribute('stroke-dasharray', '0, 100');
            const rtScore = modalWrap.querySelector('#sfx-tmdb-rt-score');
            if (rtScore) rtScore.textContent = '--';
            const rtSub = modalWrap.querySelector('#sfx-tmdb-rt-subval');
            if (rtSub) {
                rtSub.textContent = '';
                rtSub.style.display = 'none';
            }
            const imdbScore = modalWrap.querySelector('#sfx-tmdb-imdb-score');
            if (imdbScore) imdbScore.textContent = '--';
            ['#sfx-tmdb-tmdb-card', '#sfx-tmdb-rt-card', '#sfx-tmdb-imdb-card']
                .forEach(sel => setBadgeVisible(modalWrap.querySelector(sel), false));

            // Clear trailer button & Trailers section
            const playTrailerBtn = modalWrap.querySelector('#sfx-play-trailer-btn');
            if (playTrailerBtn) playTrailerBtn.style.display = 'none';
            const trailersSection = modalWrap.querySelector('#sfx-tmdb-trailers-section');
            if (trailersSection) trailersSection.style.display = 'none';
            const trailersList = modalWrap.querySelector('#sfx-tmdb-trailers-list');
            if (trailersList) trailersList.innerHTML = '';
            const trailersCount = modalWrap.querySelector('#sfx-trailers-count');
            if (trailersCount) trailersCount.textContent = '';

            // Clear synopsis
            const snippetEl = modalWrap.querySelector('#sfx-media-overview-snippet');
            if (snippetEl) snippetEl.textContent = '';
            const moreBtn = modalWrap.querySelector('#sfx-media-overview-more');
            if (moreBtn) moreBtn.style.display = 'none';

            // Clear crew
            const creatorBlock = modalWrap.querySelector('#sfx-media-creator-block');
            if (creatorBlock) creatorBlock.style.display = 'none';
            const creatorVal = modalWrap.querySelector('#sfx-media-creator-val');
            if (creatorVal) creatorVal.textContent = '';

            // Clear cast, seasons, gallery, episodes & recommendations
            const castList = modalWrap.querySelector('#sfx-tmdb-cast-list');
            if (castList) castList.innerHTML = '';
            const seasonsList = modalWrap.querySelector('#sfx-tmdb-seasons-list');
            if (seasonsList) seasonsList.innerHTML = '';
            const seasonsSection = modalWrap.querySelector('#sfx-tmdb-seasons-section');
            if (seasonsSection) seasonsSection.style.display = 'none';
            const gallery = modalWrap.querySelector('#sfx-tmdb-gallery');
            if (gallery) gallery.innerHTML = '';
            const galleryContainer = modalWrap.querySelector('#sfx-tmdb-images-section');
            if (galleryContainer) galleryContainer.style.display = 'none';
            const episodesSection = modalWrap.querySelector('#sfx-tmdb-episodes-section');
            if (episodesSection) episodesSection.style.display = 'none';
            const episodesList = modalWrap.querySelector('#sfx-tmdb-episodes-list');
            if (episodesList) episodesList.innerHTML = '';
            const episodesCount = modalWrap.querySelector('#sfx-episodes-count');
            if (episodesCount) episodesCount.textContent = '';
            const episodesSelector = modalWrap.querySelector('#sfx-episodes-season-selector');
            if (episodesSelector) {
                episodesSelector.innerHTML = '';
                episodesSelector.style.display = 'none';
            }
            const epModal = modalWrap.querySelector('#sfx-tmdb-episode-modal');
            if (epModal) closeTextPopup(epModal);
            const imgModal = modalWrap.querySelector('#sfx-tmdb-image-modal');
            if (imgModal) closeTextPopup(imgModal);
            activeEpisodeList = [];
            activeEpisodeIdx = 0;
            activeImageList = [];
            activeImageIdx = 0;
            const recsList = modalWrap.querySelector('#sfx-tmdb-recs-list');
            if (recsList) recsList.innerHTML = '';
            const recsSection = modalWrap.querySelector('#sfx-tmdb-recommendations-section');
            if (recsSection) recsSection.style.display = 'none';

            // Clear download links, hide section & reset active drama listing
            activeDramaListing = null;
            const dlSection = modalWrap.querySelector('#sfx-tmdb-download-section');
            if (dlSection) dlSection.style.display = 'none';
            const goToPill = modalWrap.querySelector('#sfx-view-downloads-pill');
            if (goToPill) goToPill.style.display = 'none';
            const goToMenuItem = modalWrap.querySelector('#sfx-view-downloads');
            if (goToMenuItem) goToMenuItem.style.display = 'none';
            const dlSinflix = modalWrap.querySelector('#sfx-tmdb-dl-sinflix');
            if (dlSinflix) {
                dlSinflix.replaceChildren();
                dlSinflix.style.display = 'none';
            }
            const dlLocateRow = modalWrap.querySelector('#sfx-tmdb-dl-locate-row');
            if (dlLocateRow) {
                dlLocateRow.replaceChildren();
                dlLocateRow.style.display = 'none';
            }
            const dlDramaday = modalWrap.querySelector('#sfx-tmdb-dl-dramaday');
            if (dlDramaday) {
                dlDramaday.removeAttribute('href');
                dlDramaday.style.display = 'none';
            }
            const dlExtto = modalWrap.querySelector('#sfx-tmdb-dl-extto');
            if (dlExtto) {
                dlExtto.removeAttribute('href');
                dlExtto.style.display = 'none';
            }

            // Clear hero MDL dropdown state
            const heroMdlMenu = modalWrap.querySelector('#sfx-hero-mdl-menu');
            if (heroMdlMenu) heroMdlMenu.style.display = 'none';

            // Clear credentials empty state
            const credsEmpty = modalWrap.querySelector('#sfx-tmdb-creds-empty');
            if (credsEmpty) credsEmpty.style.display = 'none';

            // Mark as loading to hide Google and MyDramaList buttons while fetching details
            modalWrap.classList.add('sfx-loading');
        }

        function openPopupWindow(url, width = 960, height = 720) {
            const left = Math.round((screen.width - width) / 2);
            const top = Math.round((screen.height - height) / 2);
            return window.open(url, '_blank', `width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,status=no,location=yes`);
        }

        function copyTextToClipboard(text) {
            if (!text) return false;
            let copied = false;
            if (typeof GM_setClipboard !== 'undefined') {
                try {
                    GM_setClipboard(text, 'text');
                    copied = true;
                } catch (e) {
                    copied = false;
                }
            }
            if (!copied && navigator.clipboard && navigator.clipboard.writeText) {
                try {
                    navigator.clipboard.writeText(text);
                    copied = true;
                } catch (e) {
                    copied = false;
                }
            }
            if (!copied) {
                try {
                    const ta = document.createElement('textarea');
                    ta.value = text;
                    ta.style.position = 'fixed';
                    ta.style.opacity = '0';
                    document.body.appendChild(ta);
                    ta.focus();
                    ta.select();
                    copied = document.execCommand('copy');
                    document.body.removeChild(ta);
                } catch (e) {
                    // ignore
                }
            }
            return copied;
        }

        function parseMdlSearchResults(html) {
            const results = [];
            if (!html || typeof html !== 'string') return results;

            // 1. Browser DOMParser if available
            if (typeof DOMParser !== 'undefined') {
                try {
                    const parser = new DOMParser();
                    const doc = parser.parseFromString(html, 'text/html');
                    const cards = doc.querySelectorAll('div[id^="mdl-"]');
                    cards.forEach(card => {
                        const titleLink = card.querySelector('h6.title a, h6.text-primary a, h6 a');
                        if (!titleLink) return;

                        let href = titleLink.getAttribute('href') || '';
                        if (href && href.startsWith('/')) {
                            href = 'https://mydramalist.com' + href;
                        }
                        const title = titleLink.textContent.trim();
                        const mutedEl = card.querySelector('.text-muted');
                        const muted = mutedEl ? mutedEl.textContent.trim() : '';
                        const yearMatch = muted.match(/\b(19\d\d|20\d\d)\b/) || title.match(/\b(19\d\d|20\d\d)\b/);
                        const year = yearMatch ? yearMatch[1] : '';
                        const idMatch = (card.id || '').match(/mdl-(\d+)/);
                        const id = idMatch ? idMatch[1] : '';

                        if (href && !href.includes('/people/') && !href.includes('/article/')) {
                            results.push({ id, title, url: href, year, muted });
                        }
                    });
                    if (results.length > 0) return results;
                } catch (e) {
                    console.warn('[SinFlix] DOMParser error, using regex fallback:', e);
                }
            }

            // 2. Primary regex on mdl- cards
            const cardRegex = /<div id="mdl-(\d+)" class="box"[\s\S]*?(?=<div id="mdl-\d+" class="box"|<div class="m-t-nav|<div class="footer|<div class="col-lg-4|$)/g;
            let m;
            while ((m = cardRegex.exec(html)) !== null) {
                const id = m[1];
                const cardHtml = m[0];
                const titleMatch = cardHtml.match(/<h6 class="[^"]*title[^"]*"><a href="([^"]*)">([^<]*)<\/a>/i);
                if (!titleMatch) continue;

                let url = titleMatch[1];
                if (url && url.startsWith('/')) {
                    url = 'https://mydramalist.com' + url;
                }
                const title = titleMatch[2].trim();
                const mutedMatch = cardHtml.match(/<span class="text-muted">([^<]*)<\/span>/i);
                const muted = mutedMatch ? mutedMatch[1].trim() : '';
                const yearMatch = muted.match(/\b(19\d\d|20\d\d)\b/) || title.match(/\b(19\d\d|20\d\d)\b/);
                const year = yearMatch ? yearMatch[1] : '';

                if (url && !url.includes('/people/') && !url.includes('/article/')) {
                    results.push({ id, title, url, year, muted });
                }
            }

            // 3. Fallback regex on any drama title link
            if (results.length === 0) {
                const titleRegex = /<h6 class="[^"]*title[^"]*"><a href="([^"]*)">([^<]*)<\/a>/gi;
                let tm;
                while ((tm = titleRegex.exec(html)) !== null) {
                    let url = tm[1];
                    if (url && url.startsWith('/')) {
                        url = 'https://mydramalist.com' + url;
                    }
                    const title = tm[2].trim();
                    const yearMatch = title.match(/\b(19\d\d|20\d\d)\b/);
                    const year = yearMatch ? yearMatch[1] : '';
                    if (url && !url.includes('/people/') && !url.includes('/article/')) {
                        results.push({ id: '', title, url, year, muted: '' });
                    }
                }
            }

            return results;
        }

        function normalizeMdlTitle(t) {
            return (t || '').toLowerCase().replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();
        }

        function getMdlSearchQuery(title) {
            if (!title) return '';
            return title
                .replace(/\s*[\(\[]\s*\d{4}\s*[\)\]]/g, '')
                .replace(/\bS(\d{1,2})\b/gi, 'Season $1')
                .replace(/[^\w\s]/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
        }

        function isMultiSeasonTv(mediaData) {
            if (!mediaData) return false;
            const isTv = !mediaData.title && (!!mediaData.name || mediaData.media_type === 'tv');
            if (!isTv) return false;
            const regularSeasons = (mediaData.seasons && Array.isArray(mediaData.seasons))
                ? mediaData.seasons.filter(s => s && s.season_number > 0)
                : [];
            if (regularSeasons.length >= 2) return true;
            if (typeof mediaData.number_of_seasons === 'number' && mediaData.number_of_seasons >= 2) return true;
            return false;
        }

        function findMatchingMdlResult(results, targetTitle, targetYear, extraTitles = []) {
            if (!results || results.length === 0) return null;

            // Extract and resolve target year
            let targetY = null;
            if (targetYear) {
                const ym = String(targetYear).match(/\b(19\d\d|20\d\d)\b/);
                if (ym) targetY = parseInt(ym[1], 10);
            }
            if (!targetY && targetTitle) {
                const ym = String(targetTitle).match(/\b(19\d\d|20\d\d)\b/);
                if (ym) targetY = parseInt(ym[1], 10);
            }

            // Target titles to match against
            const normTarget = normalizeMdlTitle(targetTitle);
            const allTargets = [];
            if (normTarget) allTargets.push(normTarget);

            if (Array.isArray(extraTitles)) {
                extraTitles.forEach(t => {
                    const n = normalizeMdlTitle(t);
                    if (n && !allTargets.includes(n)) allTargets.push(n);
                    if (t && !targetY) {
                        const ym = String(t).match(/\b(19\d\d|20\d\d)\b/);
                        if (ym) targetY = parseInt(ym[1], 10);
                    }
                });
            }

            // Stripped version without 4-digit years for clean title comparison
            const cleanTargets = allTargets
                .map(t => t.replace(/\b(19\d\d|20\d\d)\b/g, '').replace(/\s+/g, ' ').trim())
                .filter(Boolean);
            const candidateTargets = Array.from(new Set([...allTargets, ...cleanTargets]));

            function getTitleWords(norm) {
                if (!norm) return [];
                return norm.split(/\s+/).filter(w => w.length > 0);
            }

            function computeNameScore(normItem, normTgt) {
                if (!normItem || !normTgt) return 0;
                if (normItem === normTgt) return 100;

                // Starts with or ends with exact title
                if (normItem.startsWith(normTgt + ' ') || normTgt.startsWith(normItem + ' ')) {
                    return 85;
                }

                const itemWords = getTitleWords(normItem);
                const targetWords = getTitleWords(normTgt);
                if (itemWords.length === 0 || targetWords.length === 0) return 0;

                const matchingWords = targetWords.filter(tw => itemWords.includes(tw));
                const targetWordRatio = matchingWords.length / targetWords.length;
                const itemWordRatio = matchingWords.length / itemWords.length;

                if (targetWordRatio === 1) {
                    return 75 + Math.round(itemWordRatio * 15);
                }
                if (targetWords.length === 1 && matchingWords.length === 1) {
                    return 50 + Math.round(itemWordRatio * 20);
                }
                if (targetWordRatio >= 0.5) {
                    return Math.round(targetWordRatio * 50);
                }
                if (normItem.includes(normTgt) || normTgt.includes(normItem)) {
                    return 35;
                }
                return 0;
            }

            // Score each candidate: Name matching first, and ALWAYS considering the year
            const scored = results.map((item, index) => {
                const normItem = normalizeMdlTitle(item.title);
                const cleanItem = normItem.replace(/\b(19\d\d|20\d\d)\b/g, '').replace(/\s+/g, ' ').trim();

                let bestNameScore = 0;
                for (const tgt of candidateTargets) {
                    const s1 = computeNameScore(normItem, tgt);
                    const s2 = computeNameScore(cleanItem, tgt);
                    const s = Math.max(s1, s2);
                    if (s > bestNameScore) bestNameScore = s;
                }

                if (bestNameScore <= 0) {
                    return { item, index, score: -999, nameScore: 0, yearScore: 0, matchedOn: 'none' };
                }

                // ALWAYS CONSIDER THE YEAR after the name
                let yearScore = 0;
                let yearMatchStatus = 'none';
                let itemY = null;
                if (item.year) {
                    const ym = String(item.year).match(/\b(19\d\d|20\d\d)\b/);
                    if (ym) itemY = parseInt(ym[1], 10);
                }
                if (!itemY && item.muted) {
                    const ym = String(item.muted).match(/\b(19\d\d|20\d\d)\b/);
                    if (ym) itemY = parseInt(ym[1], 10);
                }
                if (!itemY && item.title) {
                    const ym = String(item.title).match(/\b(19\d\d|20\d\d)\b/);
                    if (ym) itemY = parseInt(ym[1], 10);
                }

                if (targetY) {
                    if (itemY) {
                        const diff = Math.abs(itemY - targetY);
                        if (diff === 0) {
                            // Exact year match: strong priority boost
                            yearScore = 80;
                            yearMatchStatus = 'exact';
                        } else if (diff === 1) {
                            // Boundary / release year close match (+/- 1 year)
                            yearScore = 40;
                            yearMatchStatus = 'close';
                        } else {
                            // Year mismatch penalty ensures year-matched candidate wins
                            yearScore = -50 - Math.min(diff * 5, 40);
                            yearMatchStatus = 'mismatch';
                        }
                    } else {
                        // Item year missing or TBA: slight penalty compared to confirmed year match
                        yearScore = -15;
                        yearMatchStatus = 'missing';
                    }
                } else {
                    yearScore = 0;
                    yearMatchStatus = 'unspecified';
                }

                // Earlier search results from MDL get a small tie-breaker bonus
                const positionBonus = Math.max(0, (results.length - index) * 0.5);
                const totalScore = bestNameScore + yearScore + positionBonus;

                let matchedOn = 'name';
                if (yearMatchStatus === 'exact' || yearMatchStatus === 'close') {
                    matchedOn = bestNameScore >= 70 ? 'both' : 'year';
                }

                return {
                    item,
                    index,
                    score: totalScore,
                    nameScore: bestNameScore,
                    yearScore,
                    positionBonus,
                    yearMatchStatus,
                    matchedOn
                };
            });

            // Filter out items without valid name match
            const validCandidates = scored.filter(s => s.score > 0 && s.nameScore >= 35);
            if (validCandidates.length === 0) {
                // Fallback: if year mismatch penalized all below 0, pick candidate with strongest name match
                const fallbackCandidates = scored.filter(s => s.nameScore >= 50);
                if (fallbackCandidates.length > 0) {
                    fallbackCandidates.sort((a, b) => b.nameScore - a.nameScore);
                    return { item: fallbackCandidates[0].item, matchedOn: 'name' };
                }
                return null;
            }

            validCandidates.sort((a, b) => b.score - a.score);
            return {
                item: validCandidates[0].item,
                matchedOn: validCandidates[0].matchedOn
            };
        }

        const mdlSearchCache = new Map();
        const mdlInFlightPromises = new Map();

        function fetchMdlSearch(cleanQuery) {
            return new Promise((resolve, reject) => {
                const searchUrl = 'https://mydramalist.com/search?q=' + encodeURIComponent(cleanQuery);
                if (typeof GM_xmlhttpRequest !== 'undefined') {
                    GM_xmlhttpRequest({
                        method: 'GET',
                        url: searchUrl,
                        headers: {
                            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                            'Accept-Language': 'en-US,en;q=0.9'
                        },
                        timeout: 15000,
                        onload: function(response) {
                            if (response.status >= 200 && response.status < 400) {
                                resolve({
                                    html: response.responseText || '',
                                    finalUrl: response.finalUrl || searchUrl,
                                    status: response.status
                                });
                            } else {
                                reject(new Error(`HTTP ${response.status}`));
                            }
                        },
                        onerror: (err) => reject(err),
                        ontimeout: () => reject(new Error('Request timed out'))
                    });
                } else if (typeof fetch !== 'undefined') {
                    fetch(searchUrl, { headers: { 'Accept': 'text/html' } })
                        .then(async (res) => {
                            if (!res.ok) throw new Error(`HTTP ${res.status}`);
                            const text = await res.text();
                            resolve({ html: text, finalUrl: res.url || searchUrl, status: res.status });
                        })
                        .catch(reject);
                } else {
                    reject(new Error('No request mechanism available'));
                }
            });
        }

        async function resolveMdlDrama(targetTitle, targetYear, mediaId = null, mediaData = null) {
            let resolvedYear = targetYear ? String(targetYear).trim() : '';
            if (!resolvedYear && mediaData) {
                const rawY = mediaData.first_air_date || mediaData.release_date || '';
                if (rawY) resolvedYear = rawY.slice(0, 4);
            }
            if (!resolvedYear && targetTitle) {
                const ym = String(targetTitle).match(/\b(19\d\d|20\d\d)\b/);
                if (ym) resolvedYear = ym[1];
            }

            const cleanQuery = getMdlSearchQuery(targetTitle);
            if (!cleanQuery) return null;

            const cacheKey = (cleanQuery.toLowerCase() + '_' + (resolvedYear || '')).trim();
            if (mdlSearchCache.has(cacheKey)) {
                return mdlSearchCache.get(cacheKey);
            }
            if (mdlInFlightPromises.has(cacheKey)) {
                return await mdlInFlightPromises.get(cacheKey);
            }

            const searchPromise = (async () => {
                try {
                    const searchUrl = 'https://mydramalist.com/search?q=' + encodeURIComponent(cleanQuery);
                    const res = await fetchMdlSearch(cleanQuery);
                    const rawHtml = res.html || '';

                    // Check if server redirected directly to a drama page
                    if (res.finalUrl && !res.finalUrl.includes('/search') && /mydramalist\.com\/\d+-/.test(res.finalUrl)) {
                        const directOutcome = {
                            matched: { url: res.finalUrl, title: cleanQuery, year: resolvedYear || '' },
                            firstResult: { url: res.finalUrl, title: cleanQuery, year: resolvedYear || '' },
                            allResults: [{ url: res.finalUrl, title: cleanQuery, year: resolvedYear || '' }],
                            searchUrl
                        };
                        mdlSearchCache.set(cacheKey, directOutcome);
                        return directOutcome;
                    }

                    const extraTitles = [];
                    if (mediaData) {
                        if (mediaData.name) extraTitles.push(mediaData.name);
                        if (mediaData.title) extraTitles.push(mediaData.title);
                        if (mediaData.original_name) extraTitles.push(mediaData.original_name);
                        if (mediaData.original_title) extraTitles.push(mediaData.original_title);
                    }
                    if (targetTitle && !extraTitles.includes(targetTitle)) {
                        extraTitles.push(targetTitle);
                    }

                    let results = parseMdlSearchResults(rawHtml);

                    // If zero results and title had multiple words, try searching first word / prefix
                    if (results.length === 0 && cleanQuery.includes(' ')) {
                        const shortQuery = cleanQuery.split(' ')[0].trim();
                        if (shortQuery.length >= 3) {
                            try {
                                const fallbackRes = await fetchMdlSearch(shortQuery);
                                const fallbackResults = parseMdlSearchResults(fallbackRes.html || '');
                                if (fallbackResults.length > 0) {
                                    results = fallbackResults;
                                }
                            } catch (e) {
                                // ignore
                            }
                        }
                    }

                    const matched = findMatchingMdlResult(results, cleanQuery, resolvedYear, extraTitles);

                    const outcome = {
                        matched: matched ? matched.item : null,
                        firstResult: results.length > 0 ? results[0] : null,
                        allResults: results,
                        searchUrl
                    };

                    mdlSearchCache.set(cacheKey, outcome);
                    return outcome;
                } catch (e) {
                    console.error('[SinFlix] resolveMdlDrama error:', e);
                    return {
                        matched: null,
                        firstResult: null,
                        allResults: [],
                        searchUrl: 'https://mydramalist.com/search?q=' + encodeURIComponent(cleanQuery)
                    };
                } finally {
                    mdlInFlightPromises.delete(cacheKey);
                }
            })();

            mdlInFlightPromises.set(cacheKey, searchPromise);
            return await searchPromise;
        }

        function showMediaNotice(message, tone = 'info') {
            if (!tmdbModalEl) return;
            const notice = tmdbModalEl.querySelector('.sfx-view-toast');
            clearTimeout(mediaNoticeTimer);
            notice.textContent = message;
            notice.dataset.tone = tone;
            mediaNoticeTimer = setTimeout(() => { notice.textContent = ''; }, 4200);
        }

        function isMediaMenuOpen() {
            const menu = tmdbModalEl && tmdbModalEl.querySelector('#sfx-view-menu');
            return !!menu && ('popover' in HTMLElement.prototype ? menu.matches(':popover-open') : menu.classList.contains('sfx-menu-open'));
        }

        function closeMediaMenu() {
            if (!tmdbModalEl) return;
            const menu = tmdbModalEl.querySelector('#sfx-view-menu');
            if (isMediaMenuOpen() && 'popover' in HTMLElement.prototype) menu.hidePopover();
            menu.classList.remove('sfx-menu-open');
            if (!('popover' in HTMLElement.prototype)) menu.hidden = true;
            tmdbModalEl.querySelector('#sfx-view-more').setAttribute('aria-expanded', 'false');
        }

        function closeTextPopup(dialog) {
            if (!dialog) return;
            dialog.classList.remove('sfx-open');
            if (dialog.open) dialog.close();
        }

        function openTextPopup(dialog) {
            if (!dialog) return;
            closeMediaMenu();
            dialog.classList.add('sfx-open');
            if (!dialog.open) dialog.showModal();
        }

        function enableDialogLightDismiss(dialog) {
            if ('closedBy' in HTMLDialogElement.prototype) return;
            const outside = e => {
                const r = dialog.getBoundingClientRect();
                return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
            };
            let pressedOutside = false;
            dialog.addEventListener('pointerdown', e => { pressedOutside = e.button === 0 && outside(e); });
            dialog.addEventListener('pointerup', e => { if (e.button === 0 && pressedOutside && outside(e)) dialog.close(); });
        }

        function createTmdbModal() {
            if (tmdbModalEl) return tmdbModalEl;

            const modalWrap = document.createElement('dialog');
            modalWrap.id = 'sfx-tmdb-modal-backdrop';
            modalWrap.setAttribute('aria-labelledby', 'sfx-tmdb-title');
            modalWrap.setAttribute('closedby', 'any');
            modalWrap.innerHTML = `
                <div class="sfx-tmdb-scroll-layer" id="sfx-tmdb-scroll-layer">
                    <div id="sfx-tmdb-modal-card">
                        <div class="sfx-tmdb-ambient-bg" id="sfx-tmdb-ambient-bg"></div>
                        <div class="sfx-tmdb-ambient-mesh" aria-hidden="true"></div>
                        <div class="sfx-tmdb-ambient-overlay"></div>
                        <!-- Full-Overlay Centered Apple Loading Spinner -->
                        <div class="sfx-tmdb-loading" id="sfx-tmdb-loading" role="status" aria-live="polite" style="display: none;">
                            ${createAppleSpinner(34)}
                            <span class="sfx-sr-only" id="sfx-tmdb-loading-text">Loading drama details\u2026</span>
                        </div>
                        <!-- Top Header -->
                        <div class="sfx-tmdb-header">
                            <div class="sfx-tmdb-header-bar">
                                <div class="sfx-tmdb-title-group">
                                    <div class="sfx-header-person-thumb" id="sfx-header-person-thumb"></div>
                                    <div class="sfx-header-media-thumb" id="sfx-header-media-thumb"></div>
                                    <h2 class="sfx-tmdb-title" id="sfx-tmdb-title" title="Click to copy title">
                                        <span class="sfx-tmdb-title-text"></span>
                                        <span class="sfx-tmdb-year" id="sfx-tmdb-year"></span>
                                    </h2>
                                </div>
                                <div class="sfx-tmdb-header-actions">
                                    <button class="sfx-view-control sfx-tmdb-back-btn" id="sfx-tmdb-back-btn" type="button" title="Go Back" aria-label="Go back" style="display: none;">
                                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>
                                    </button>
                                    <button class="sfx-view-control sfx-all-seasons-btn" id="sfx-tmdb-all-seasons-btn" type="button" title="All Seasons" aria-label="View all seasons" style="display: none;">
                                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 3 7.5 12 12l9-4.5L12 3Z"/><path d="M3 12l9 4.5 9-4.5"/><path d="M3 16.5 12 21l9-4.5"/></svg>
                                        <span>All Seasons</span>
                                    </button>
                                    <div class="sfx-header-search-capsule" id="sfx-tmdb-search-capsule">
                                        <button class="sfx-popover-icon-btn" id="sfx-tmdb-google" title="Search Google">
                                            <svg viewBox="-3 0 262 262" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid"><path d="M255.878 133.451c0-10.734-.871-18.567-2.756-26.69H130.55v48.448h71.947c-1.45 12.04-9.283 30.172-26.69 42.356l-.244 1.622 38.755 30.023 2.685.268c24.659-22.774 38.875-56.282 38.875-96.027" fill="#4285F4"/><path d="M130.55 261.1c35.248 0 64.839-11.605 86.453-31.622l-41.196-31.913c-11.024 7.688-25.82 13.055-45.257 13.055-34.523 0-63.824-22.773-74.269-54.25l-1.531.13-40.298 31.187-.527 1.465C35.393 231.798 79.49 261.1 130.55 261.1" fill="#34A853"/><path d="M56.281 156.37c-2.756-8.123-4.351-16.827-4.351-25.82 0-8.994 1.595-17.697 4.206-25.82l-.073-1.73L15.26 71.312l-1.335.635C5.077 89.644 0 109.517 0 130.55s5.077 40.905 13.925 58.602l42.356-32.782" fill="#FBBC05"/><path d="M130.55 50.479c24.514 0 41.05 10.589 50.479 19.438l36.844-35.974C195.245 12.91 165.798 0 130.55 0 79.49 0 35.393 29.301 13.925 71.947l42.211 32.783c10.59-31.477 39.891-54.251 74.414-54.251" fill="#EB4335"/></svg>
                                        </button>
                                        <button class="sfx-popover-icon-btn" id="sfx-tmdb-mdl" title="Search MyDramaList">
                                            <svg viewBox="0 0 48 48" fill="none" stroke="#3b82f6" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path fill="none" d="M38.5 5.5h-29a4 4 0 0 0-4 4v29a4 4 0 0 0 4 4h29a4 4 0 0 0 4-4v-29a4 4 0 0 0-4-4"/><path fill="none" d="M9.5 29.591V18.396l5.604 11.208l5.604-11.191v11.191m2.382 0V18.396h2.521a4.903 4.903 0 0 1 4.903 4.904v1.4a4.903 4.903 0 0 1-4.903 4.904zm9.806-11.208v11.208H38.5"/></svg>
                                        </button>
                                    </div>
                                    <button class="sfx-view-control sfx-view-more" id="sfx-view-more" type="button" popovertarget="sfx-view-menu" title="More options" aria-label="More options" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg></button>
                                        <div class="sfx-view-menu" id="sfx-view-menu" popover="auto" role="group" aria-label="More options">
                                            <button id="sfx-view-copy-title" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="13" height="13" rx="3"/><path d="M16 5a2 2 0 0 0-2-2H6a3 3 0 0 0-3 3v8a2 2 0 0 0 2 2"/></svg>Copy Title</button>
                                            <button id="sfx-view-downloads" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18M3 19h18M3 12h12m-4-4 4 4-4 4"/></svg>Show on Page</button>
                                            <div role="separator"></div>
                                            <button id="sfx-view-settings" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2.5"/><circle cx="15" cy="17" r="2.5"/></svg>Settings…</button>
                                        </div>
                                    <button class="sfx-tmdb-close-btn" id="sfx-tmdb-close" type="button" title="Close" aria-label="Close drama details">
                                        <svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
                                    </button>
                                </div>
                            </div>
                            <div class="sfx-view-toast" role="status" aria-live="polite"></div>
                        </div>

                        <div class="sfx-tmdb-divider"></div>

                        <!-- Scroll Body -->
                        <div class="sfx-tmdb-scroll-body">

                            <!-- Media Content Area -->
                            <div class="sfx-tmdb-content" id="sfx-tmdb-content" style="display: none;">
                                <!-- 1. Media Hero Backdrop Card -->
                                <div class="sfx-media-hero-card" id="sfx-media-hero-card">
                                    <div class="sfx-media-hero-bg" id="sfx-media-hero-bg"></div>
                                    <div class="sfx-media-hero-overlay"></div>
                                    <div class="sfx-media-hero-body">
                                        <div class="sfx-media-poster-wrap sfx-img-skeleton">
                                            <div class="sfx-media-poster-fallback" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M7 4v16M17 4v16M3 9h4M17 9h4M3 15h4M17 15h4M7 12h10"/></svg></div>
                                            <img class="sfx-media-poster-img sfx-lazy-img" id="sfx-media-poster-img" src="" alt="" />
                                        </div>
                                        <div class="sfx-media-details">
                                            <div class="sfx-media-title-row">
                                                <h1 class="sfx-media-main-title" id="sfx-media-hero-title"></h1>
                                                <span class="sfx-media-release-year" id="sfx-media-hero-year"></span>
                                            </div>
                                            <div class="sfx-media-meta-line" id="sfx-media-meta-line"></div>

                                            <!-- Scores & Trailer Row -->
                                            <div class="sfx-media-scores-actions-row">
                                                <!-- TMDB User Score -->
                                                <a class="sfx-user-score-wrap" id="sfx-tmdb-tmdb-card" target="_blank" rel="noopener noreferrer" title="View on TheMovieDB">
                                                    <div class="sfx-user-score-circle">
                                                        <svg class="sfx-user-score-svg" viewBox="0 0 36 36">
                                                            <path class="sfx-circle-bg" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                                                            <path class="sfx-circle-bar" id="sfx-user-score-bar" stroke-dasharray="0, 100" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                                                        </svg>
                                                        <div class="sfx-user-score-val" id="sfx-user-score-val">--</div>
                                                    </div>
                                                    <span class="sfx-user-score-lbl">TMDb<br>User score</span>
                                                </a>

                                                <!-- Rotten Tomatoes (borderless) -->
                                                <a class="sfx-hero-score-badge" id="sfx-tmdb-rt-card" target="_blank" rel="noopener noreferrer" title="View on Rotten Tomatoes">
                                                    <div class="sfx-hero-score-icon">
                                                        <svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 28 28'><mask id='sfx-rt-mask-a' fill='#fff'><path fill-rule='evenodd' d='M.048.322h26.22v27.63H.049z'/></mask><mask id='sfx-rt-mask-b' fill='#fff'><path fill-rule='evenodd' d='M.048.006h23.575v20.746H.048z'/></mask><g fill='none' fill-rule='evenodd'><path fill='#fa3108' d='m15.392 8.057-.126-.009'/><path fill='#00912d' d='M15.768 6.58c.765-.067 2.437-.029 3.254.772.048.049.006.16-.064.14-1.196-.322-3.063 1.266-4.272.24-.033.3-.304 1.748-2.37 1.534-.049-.005-.068-.06-.032-.09.32-.272.713-1.025.376-1.506-1.051.698-1.595.728-3.534-.112-.063-.027-.025-.13.05-.147.402-.09 1.36-.438 2.218-.6a3 3 0 0 1 .48-.052c-.89-.212-1.276-.396-1.862-.393-.064 0-.096-.08-.05-.124.916-.88 2.577-.926 3.377-.27l-.717-1.497.872-.131.43 1.516c.907-.994 2.31-.893 2.783-.025.028.051-.018.112-.076.102-.476-.081-.801.315-.87.642z'/><path fill='gold' d='M4.567 20.714c-1.1-1.34-1.813-3.012-1.936-4.977-.212-3.405.951-6.607 5.482-8.218.004.015-.003.032.013.04-.063-.028-.025-.131.05-.148.402-.09 1.36-.439 2.218-.6a3 3 0 0 1 .48-.053c-.89-.21-1.276-.395-1.862-.392-.064 0-.096-.08-.05-.124.916-.881 2.577-.926 3.377-.27l-.717-1.498.872-.13.43 1.516c.907-.994 2.31-.893 2.783-.025.028.051-.018.112-.076.102-.476-.081-.801.315-.87.642l.007.002c.765-.068 2.437-.03 3.254.771-.057-.054-.125-.098-.19-.146 3.265 1.02 5.53 3.348 5.772 7.223.154 2.474-.654 4.607-2.055 6.261.425.061.849.132 1.273.203a12.48 12.48 0 0 0 2.816-7.923C25.638 6.2 20.137.898 13.115.898S.593 6.201.593 12.97c0 2.975 1.031 5.745 2.817 7.928q.577-.097 1.157-.184' mask='url(#sfx-rt-mask-a)' transform='translate(1)'/><path fill='#fa6e0f' d='M3.41 20.898A12.48 12.48 0 0 1 .593 12.97C.593 6.2 6.093.898 13.115.898S25.638 6.201 25.638 12.97c0 2.97-1.032 5.739-2.816 7.923.212.035.425.063.638.101a13.04 13.04 0 0 0 2.753-8.024c0-7.235-5.864-12.648-13.098-12.648S.017 5.735.017 12.97A13.03 13.03 0 0 0 2.775 21c.211-.038.423-.066.635-.102' mask='url(#sfx-rt-mask-a)' transform='translate(1)'/><path fill='#0ac855' d='M20.4 26.229c1.431.09 2.626.796 3.346 1.753.024.024.058.024.068-.004a8.8 8.8 0 0 0 .19-3.124q.003-.016.025-.022a7 7 0 0 1 2.209-.316c.042.005.041-.037-.004-.08a8.35 8.35 0 0 0-2.988-1.846 251 251 0 0 0-1.141 3.297c-.007.021-.037.034-.067.028z' mask='url(#sfx-rt-mask-a)' transform='translate(1)'/><path fill='#0b4902' d='m23.038 25.915-1.638.314s.02-.15.085-.563c.845.12 1.553.25 1.553.25'/><path fill='#fa3200' d='M4.577 13.512a59.3 59.3 0 0 1 16.972-.022c1.4-1.654 2.21-3.787 2.055-6.261-.242-3.875-2.507-6.203-5.771-7.223.064.048.132.092.189.146.048.049.006.16-.064.14-1.196-.322-3.063 1.266-4.272.24-.033.3-.304 1.748-2.37 1.534-.049-.005-.068-.06-.032-.09.32-.272.713-1.026.376-1.506-1.051.698-1.595.728-3.534-.112C8.11.351 8.116.334 8.113.32 3.583 1.93 2.419 5.132 2.63 8.537a8.56 8.56 0 0 0 1.946 4.975' mask='url(#sfx-rt-mask-b)' transform='translate(1 7.2)'/><path fill='#0ac855' d='M4.23 18.715c-.03.006-.06-.007-.067-.028a248 248 0 0 0-1.145-3.3 8.3 8.3 0 0 0-2.984 1.85c-.044.042-.045.084-.003.079a7 7 0 0 1 2.209.316q.022.005.024.022a8.8 8.8 0 0 0 .19 3.124c.01.028.045.028.068.004.721-.957 1.914-1.664 3.346-1.753z' mask='url(#sfx-rt-mask-b)' transform='translate(1 7.2)'/><path fill='#00912d' d='M23.038 25.915a51.8 51.8 0 0 0-17.808 0c-.03.006-.06-.007-.067-.028a250 250 0 0 0-1.68-4.795c-.009-.022.016-.048.054-.054a59.2 59.2 0 0 1 21.194 0c.038.006.063.032.054.054a251 251 0 0 0-1.68 4.795c-.007.021-.037.034-.067.028'/><path fill='#0b4902' d='m5.23 25.915 1.638.314-.086-.563c-.844.12-1.552.25-1.552.25'/></g></svg>
                                                    </div>
                                                    <div class="sfx-hero-score-details">
                                                        <span class="sfx-hero-score-val" id="sfx-tmdb-rt-score">--</span>
                                                        <span class="sfx-hero-score-subval" id="sfx-tmdb-rt-subval" style="display:none;"></span>
                                                        <span class="sfx-rating-source">Rotten Tomatoes</span>
                                                    </div>
                                                </a>

                                                <!-- IMDb (borderless) -->
                                                <a class="sfx-hero-score-badge" id="sfx-tmdb-imdb-card" target="_blank" rel="noopener noreferrer" title="View on IMDb">
                                                    <div class="sfx-hero-score-icon">
                                                        <svg viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg">
                                                            <rect width="512" height="512" rx="15%" fill="#f5c518"/>
                                                            <path fill="#000000" d="M104 328V184H64v144zM189 184l-9 67-5-36-5-31h-50v144h34v-95l14 95h25l13-97v97h34V184zM256 328V184h62c15 0 26 11 26 25v94c0 14-11 25-26 25zm47-118l-9-1v94c5 0 9-1 10-3 2-2 2-8 2-18v-56-12l-3-4zM419 220h3c14 0 26 11 26 25v58c0 14-12 25-26 25h-3c-8 0-16-4-21-11l-2 9h-36V184h38v46c5-6 13-10 21-10zm-8 70v-34l-1-11c-1-2-4-3-6-3s-5 1-6 3v57c1 2 4 3 6 3s6-1 6-3l1-12z"/>
                                                        </svg>
                                                    </div>
                                                    <div class="sfx-hero-score-details">
                                                        <span class="sfx-hero-score-val" id="sfx-tmdb-imdb-score">--</span>
                                                        <span class="sfx-hero-score-subval">IMDb</span>
                                                    </div>
                                                </a>

                                                <!-- Search Actions (Google & MDL) -->
                                                <div class="sfx-hero-search-actions">
                                                    <!-- Google Search Button -->
                                                    <button class="sfx-hero-action-badge" id="sfx-hero-google-btn" type="button" title="Search on Google">
                                                        <svg viewBox="-3 0 262 262" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid"><path d="M255.878 133.451c0-10.734-.871-18.567-2.756-26.69H130.55v48.448h71.947c-1.45 12.04-9.283 30.172-26.69 42.356l-.244 1.622 38.755 30.023 2.685.268c24.659-22.774 38.875-56.282 38.875-96.027" fill="#4285F4"/><path d="M130.55 261.1c35.248 0 64.839-11.605 86.453-31.622l-41.196-31.913c-11.024 7.688-25.82 13.055-45.257 13.055-34.523 0-63.824-22.773-74.269-54.25l-1.531.13-40.298 31.187-.527 1.465C35.393 231.798 79.49 261.1 130.55 261.1" fill="#34A853"/><path d="M56.281 156.37c-2.756-8.123-4.351-16.827-4.351-25.82 0-8.994 1.595-17.697 4.206-25.82l-.073-1.73L15.26 71.312l-1.335.635C5.077 89.644 0 109.517 0 130.55s5.077 40.905 13.925 58.602l42.356-32.782" fill="#FBBC05"/><path d="M130.55 50.479c24.514 0 41.05 10.589 50.479 19.438l36.844-35.974C195.245 12.91 165.798 0 130.55 0 79.49 0 35.393 29.301 13.925 71.947l42.211 32.783c10.59-31.477 39.891-54.251 74.414-54.251" fill="#EB4335"/></svg>
                                                    </button>

                                                    <!-- MyDramaList Dropdown Button & Menu -->
                                                    <div class="sfx-hero-mdl-wrap" id="sfx-hero-mdl-wrap">
                                                        <button class="sfx-hero-action-badge" id="sfx-hero-mdl-btn" type="button" title="MyDramaList Options">
                                                            <svg viewBox="0 0 48 48" fill="none" stroke="#3b82f6" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path fill="none" d="M38.5 5.5h-29a4 4 0 0 0-4 4v29a4 4 0 0 0 4 4h29a4 4 0 0 0 4-4v-29a4 4 0 0 0-4-4"/><path fill="none" d="M9.5 29.591V18.396l5.604 11.208l5.604-11.191v11.191m2.382 0V18.396h2.521a4.903 4.903 0 0 1 4.903 4.904v1.4a4.903 4.903 0 0 1-4.903 4.904zm9.806-11.208v11.208H38.5"/></svg>
                                                        </button>
                                                        <div class="sfx-hero-mdl-menu" id="sfx-hero-mdl-menu" style="display: none;">
                                                            <button class="sfx-hero-mdl-item" id="sfx-hero-mdl-copy" type="button" title="Copy drama link">
                                                                <svg viewBox="0 0 24 24"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>
                                                                <span>Copy drama link</span>
                                                            </button>
                                                            <button class="sfx-hero-mdl-item" id="sfx-hero-mdl-visit" type="button" title="Visit site in popup">
                                                                <svg viewBox="0 0 24 24"><path d="M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z"/></svg>
                                                                <span>Visit site</span>
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>

                                                <!-- Play Trailer Button -->
                                                <button class="sfx-play-trailer-action-btn" id="sfx-play-trailer-btn" type="button" title="Play Trailer">
                                                    <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
                                                    <span>Play Trailer</span>
                                                </button>
                                            </div>

                                            <div class="sfx-view-actions">
                                                <button class="sfx-view-action" id="sfx-view-google" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg>Google</button>
                                                <button class="sfx-view-action" id="sfx-view-mdl" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 18 6M7 6h11v11"/></svg>MyDramaList</button>
                                                <button class="sfx-view-action" id="sfx-view-copy" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 7 3-3a5 5 0 0 1 7 7l-4 4a5 5 0 0 1-7 0m5 2-3 3a5 5 0 0 1-7-7l4-4a5 5 0 0 1 7 0"/></svg><span>Copy MDL link</span></button>
                                                <button class="sfx-view-action" id="sfx-view-downloads-pill" type="button" style="display: none;"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14m-6-6 6 6 6-6"/></svg>Go to drama</button>
                                            </div>
                                            <div class="sfx-media-tagline" id="sfx-media-tagline" style="display: none;"></div>

                                            <div class="sfx-media-overview-wrap">
                                                <h3 class="sfx-media-overview-heading">Overview</h3>
                                                <p class="sfx-media-overview-text">
                                                    <span class="sfx-overview-compact"><span id="sfx-media-overview-snippet"></span>
                                                    <button class="sfx-media-more-btn" id="sfx-media-overview-more" style="display: none;">more</button>
                                                    </span><span class="sfx-overview-full"></span>
                                                </p>
                                            </div>

                                            <div class="sfx-media-crew" id="sfx-media-crew"></div>
                                        </div>
                                    </div>
                                </div>

                                <!-- Trailers & Videos Section -->
                                <div class="sfx-tmdb-section" id="sfx-tmdb-trailers-section" style="display: none;">
                                    <div class="sfx-tmdb-section-header">
                                        <span class="sfx-tmdb-section-title" id="sfx-trailers-heading">Trailers</span>
                                        <span class="sfx-trailers-section-count" id="sfx-trailers-count"></span>
                                    </div>
                                    <div class="sfx-tmdb-trailers-scroll-container">
                                        <div class="sfx-tmdb-trailers-list" id="sfx-tmdb-trailers-list"></div>
                                    </div>
                                </div>

                                <!-- 2. Cast & Crew Section -->
                                <div class="sfx-tmdb-section" id="sfx-tmdb-cast-section">
                                    <div class="sfx-tmdb-section-header">
                                        <span class="sfx-tmdb-section-title">Cast & Crew ›</span>
                                    </div>
                                    <div class="sfx-tmdb-cast-scroll-container">
                                        <div class="sfx-tmdb-cast-list" id="sfx-tmdb-cast-list"></div>
                                    </div>
                                </div>

                                <div class="sfx-tmdb-section" id="sfx-view-details-section" style="display: none;">
                                    <div class="sfx-tmdb-section-header"><span class="sfx-tmdb-section-title">Details</span></div>
                                    <dl class="sfx-view-details"></dl>
                                </div>

                                <!-- Seasons Section (Shown if drama has more than Season 1) -->
                                <div class="sfx-tmdb-section" id="sfx-tmdb-seasons-section" style="display: none;">
                                    <div class="sfx-tmdb-section-header">
                                        <span class="sfx-tmdb-section-title">Seasons</span>
                                        <span class="sfx-season-section-count" id="sfx-season-count"></span>
                                    </div>
                                    <div class="sfx-tmdb-seasons-scroll-container">
                                        <div class="sfx-tmdb-seasons-list" id="sfx-tmdb-seasons-list"></div>
                                    </div>
                                </div>

                                <!-- 3. Images Section (Moved under Cast) -->
                                <div class="sfx-tmdb-section" id="sfx-tmdb-images-section">
                                    <div class="sfx-tmdb-section-header">
                                        <span class="sfx-tmdb-section-title">Images</span>
                                    </div>
                                    <div class="sfx-tmdb-gallery-container">
                                        <div class="sfx-tmdb-gallery" id="sfx-tmdb-gallery"></div>
                                    </div>
                                </div>

                                <!-- Episode Guide Section (After Images) -->
                                <div class="sfx-tmdb-section" id="sfx-tmdb-episodes-section" style="display: none;">
                                    <div class="sfx-tmdb-section-header sfx-episodes-header">
                                        <div class="sfx-episodes-title-wrap">
                                            <span class="sfx-tmdb-section-title">Episode Guide</span>
                                            <span class="sfx-episodes-section-count" id="sfx-episodes-count"></span>
                                        </div>
                                        <div class="sfx-episodes-season-selector" id="sfx-episodes-season-selector" style="display: none;"></div>
                                    </div>
                                    <div class="sfx-tmdb-episodes-scroll-container">
                                        <div class="sfx-tmdb-episodes-list" id="sfx-tmdb-episodes-list"></div>
                                    </div>
                                </div>

                                <!-- Download sources for the current title. -->
                                <div class="sfx-tmdb-section" id="sfx-tmdb-download-section">
                                    <div class="sfx-tmdb-section-header"><span class="sfx-tmdb-section-title">Downloads</span></div>
                                    <p class="sfx-download-summary"></p>
                                    <div class="sfx-download-sources" id="sfx-tmdb-dl-sinflix"></div>
                                    <div class="sfx-download-locate-row" id="sfx-tmdb-dl-locate-row" style="display:none"></div>
                                    <p id="sfx-tmdb-sinflix-msg" role="status" style="display:none"></p>
                                    <div class="sfx-download-searches">
                                        <a class="sfx-view-action" id="sfx-tmdb-dl-dramaday" target="_blank" rel="noopener noreferrer">Search Dramaday</a>
                                        <a class="sfx-view-action" id="sfx-tmdb-dl-extto" target="_blank" rel="noopener noreferrer">Search Ext.to</a>
                                    </div>
                                </div>

                                <!-- Recommendations / Suggestions Section (Korean only) -->
                                <div class="sfx-tmdb-section" id="sfx-tmdb-recommendations-section" style="display: none;">
                                    <div class="sfx-tmdb-section-header">
                                        <span class="sfx-tmdb-section-title">More Like This</span>
                                        <span class="sfx-rec-section-count" id="sfx-rec-count"></span>
                                    </div>
                                    <div class="sfx-tmdb-recs-scroll-container">
                                        <div class="sfx-tmdb-recs-list" id="sfx-tmdb-recs-list"></div>
                                    </div>
                                </div>
                            </div>

                            <!-- Person Profile Area (Apple TV+ Style) -->
                            <div class="sfx-tmdb-person-view" id="sfx-tmdb-person-view" style="display: none;">
                                <div class="sfx-person-hero-card" id="sfx-person-hero-card">
                                    <div class="sfx-person-photo-wrap" id="sfx-person-photo-wrap"></div>
                                    <div class="sfx-person-info">
                                        <h2 class="sfx-person-name" id="sfx-person-name"></h2>
                                        <div class="sfx-person-meta-text" id="sfx-person-meta"></div>
                                        <div class="sfx-person-bio-wrap">
                                            <span class="sfx-person-bio" id="sfx-person-bio"></span>
                                            <button class="sfx-bio-more-btn" id="sfx-bio-more-btn" style="display: none;">... MORE</button>
                                        </div>
                                    </div>
                                </div>

                                <!-- TV Series / Dramas Scroller -->
                                <div class="sfx-tmdb-section" id="sfx-person-tv-section">
                                    <div class="sfx-tmdb-section-header">
                                        <span class="sfx-tmdb-section-title">TV Series / Dramas</span>
                                        <span class="sfx-person-section-count" id="sfx-person-tv-count"></span>
                                    </div>
                                    <div class="sfx-credit-scroll-container" id="sfx-person-tv-container">
                                        <div class="sfx-credit-list" id="sfx-person-tv-list"></div>
                                    </div>
                                </div>

                                <!-- Movies Scroller -->
                                <div class="sfx-tmdb-section" id="sfx-person-movies-section">
                                    <div class="sfx-tmdb-section-header">
                                        <span class="sfx-tmdb-section-title">Movies</span>
                                        <span class="sfx-person-section-count" id="sfx-person-movies-count"></span>
                                    </div>
                                    <div class="sfx-credit-scroll-container" id="sfx-person-movies-container">
                                        <div class="sfx-credit-list" id="sfx-person-movies-list"></div>
                                    </div>
                                </div>
                            </div>

                            <!-- Empty State: Not Found -->
                            <div class="sfx-tmdb-empty" id="sfx-tmdb-empty" style="display: none;">
                                <div class="sfx-tmdb-empty-title">No Matching Title Found on TheMovieDB</div>
                                <div class="sfx-tmdb-empty-desc">We couldn't locate this drama on TheMovieDB. You can try searching directly using the search providers above.</div>
                            </div>

                            <!-- Empty State: Missing Credentials -->
                            <div class="sfx-tmdb-empty sfx-tmdb-creds-empty" id="sfx-tmdb-creds-empty" style="display: none;">
                                <div class="sfx-tmdb-creds-icon">
                                    <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#30d158" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                                        <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                                    </svg>
                                </div>
                                <div class="sfx-tmdb-empty-title">TheMovieDB API Credentials Required</div>
                                <div class="sfx-tmdb-empty-desc">To unlock drama posters, trailers, cast lists, user ratings, and suggestions, please add your free TheMovieDB credentials.</div>
                                <div class="sfx-tmdb-creds-box">
                                    <ol class="sfx-tmdb-creds-steps">
                                        <li>Create a free account on <a href="https://www.themoviedb.org/" target="_blank" rel="noopener noreferrer">themoviedb.org</a></li>
                                        <li>Go to <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener noreferrer">themoviedb.org/settings/api</a> to generate your credentials</li>
                                        <li>Paste your <b>API Read Access Token</b> or <b>API Key</b> in Settings</li>
                                    </ol>
                                    <button class="sfx-tmdb-open-settings-action" id="sfx-tmdb-modal-settings-btn" type="button">
                                        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M19.43 12.98c.04-.32.07-.64.07-.98s-.03-.66-.07-.98l2.11-1.65c.19-.15.24-.42.12-.64l-2-3.46c-.12-.22-.39-.3-.61-.22l-2.49 1c-.52-.4-1.08-.73-1.69-.98l-.38-2.65C14.46 2.18 14.25 2 14 2h-4c-.25 0-.46.18-.49.42l-.38 2.65c-.61.25-1.17.59-1.69.98l-2.49-1c-.23-.09-.49 0-.61.22l-2 3.46c-.13.22-.07.49.12.64l2.11 1.65c-.04.32-.07.65-.07.98s.03.66.07.98l-2.11 1.65c-.19.15-.24.42-.12.64l2 3.46c.12.22.39.3.61.22l2.49 1c.52.4 1.08.73 1.69.98l.38 2.65c.03.24.24.42.49.42h4c.25 0 .46-.18.49-.42l.38-2.65c.61-.25 1.17-.59 1.69-.98l2.49 1c.23.09.49 0 .61-.22l2-3.46c.12-.22.07-.49-.12-.64l-2.11-1.65zM12 15.5c-1.93 0-3.5-1.57-3.5-3.5s1.57-3.5 3.5-3.5 3.5 1.57 3.5 3.5-1.57 3.5-3.5 3.5z"/></svg>
                                        <span>Open Settings</span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Apple TV+ Style Person Biography Pop-up Modal -->
                <dialog class="sfx-text-dialog" id="sfx-tmdb-bio-modal" closedby="any" aria-labelledby="sfx-tmdb-bio-title">
                    <div class="sfx-text-card">
                        <button class="sfx-tmdb-bio-close" id="sfx-tmdb-bio-close" type="button" title="Close biography" aria-label="Close biography">
                            <svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
                        </button>
                        <h3 class="sfx-tmdb-bio-title" id="sfx-tmdb-bio-title"></h3>
                        <div class="sfx-tmdb-bio-content" id="sfx-tmdb-bio-content"></div>
                    </div>
                </dialog>

                <!-- Play Trailer Pop-up Modal (Borderless, Video Only) -->
                <div class="sfx-tmdb-trailer-modal-backdrop" id="sfx-tmdb-trailer-modal">
                    <div class="sfx-tmdb-trailer-modal-card">
                        <button class="sfx-tmdb-trailer-modal-close" id="sfx-tmdb-trailer-close" title="Close">
                            <svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
                        </button>
                        <div class="sfx-tmdb-trailer-player-box" id="sfx-tmdb-trailer-player-box"></div>
                    </div>
                </div>

                <!-- Media Overview Pop-up Modal -->
                <dialog class="sfx-text-dialog" id="sfx-tmdb-synopsis-modal" closedby="any" aria-labelledby="sfx-tmdb-synopsis-title">
                    <div class="sfx-text-card">
                        <button class="sfx-tmdb-bio-close" id="sfx-tmdb-synopsis-close" type="button" title="Close overview" aria-label="Close overview">
                            <svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
                        </button>
                        <h3 class="sfx-tmdb-bio-title" id="sfx-tmdb-synopsis-title"></h3>
                        <div class="sfx-tmdb-bio-content" id="sfx-tmdb-synopsis-content"></div>
                    </div>
                </dialog>

                <!-- Episode Detail Pop-up Modal -->
                <dialog class="sfx-media-dialog sfx-episode-dialog" id="sfx-tmdb-episode-modal" closedby="any" aria-labelledby="sfx-ep-modal-title">
                    <div class="sfx-episode-detail">
                        <div class="sfx-ep-modal-banner" id="sfx-ep-modal-banner">
                            <button class="sfx-media-close" id="sfx-ep-modal-close" type="button" title="Close episode" aria-label="Close episode">
                                <svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
                            </button>
                            <img class="sfx-ep-modal-banner-img" id="sfx-ep-modal-banner-img" src="" alt="Episode Still" />
                            <div class="sfx-ep-modal-banner-gradient"></div>
                        </div>
                        <div class="sfx-ep-modal-scroll">
                            <span class="sfx-ep-modal-pill" id="sfx-ep-modal-pill"></span>
                            <h2 class="sfx-ep-modal-title" id="sfx-ep-modal-title"></h2>
                            <div class="sfx-ep-modal-meta-row" id="sfx-ep-modal-meta-row"></div>
                            <div class="sfx-ep-modal-desc-heading">Overview</div>
                            <p class="sfx-ep-modal-desc" id="sfx-ep-modal-desc"></p>
                        </div>
                        <div class="sfx-ep-modal-footer">
                            <button class="sfx-view-action" id="sfx-ep-modal-prev" type="button">Previous episode</button>
                            <button class="sfx-view-action" id="sfx-ep-modal-next" type="button">Next episode</button>
                        </div>
                    </div>
                </dialog>

                <!-- Image Lightbox Pop-up Modal -->
                <dialog class="sfx-media-dialog sfx-image-dialog" id="sfx-tmdb-image-modal" closedby="any" aria-labelledby="sfx-image-dialog-title">
                    <div class="sfx-image-toolbar">
                        <h3 id="sfx-image-dialog-title">Images</h3>
                        <span class="sfx-image-counter" id="sfx-img-modal-counter" aria-live="polite"></span>
                        <button class="sfx-media-close" id="sfx-img-modal-close" type="button" title="Close image" aria-label="Close image">
                            <svg viewBox="0 0 24 24"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
                        </button>
                    </div>
                    <div class="sfx-image-stage"><img id="sfx-img-modal-view" alt="" /></div>
                    <div class="sfx-image-footer">
                        <button class="sfx-view-action" id="sfx-img-modal-prev" type="button">Previous image</button>
                        <a class="sfx-view-action" id="sfx-img-original" target="_blank" rel="noopener noreferrer">Open original</a>
                        <button class="sfx-view-action" id="sfx-img-modal-next" type="button">Next image</button>
                    </div>
                </dialog>
            `;
            document.body.appendChild(modalWrap);
            tmdbModalEl = modalWrap;

            const menu = modalWrap.querySelector('#sfx-view-menu');
            const moreButton = modalWrap.querySelector('#sfx-view-more');
            const positionMenu = () => {
                const trigger = moreButton.getBoundingClientRect();
                menu.style.left = '0px';
                menu.style.top = '0px';
                const origin = menu.getBoundingClientRect();
                menu.style.left = `${Math.max(8, Math.min(trigger.right - menu.offsetWidth, innerWidth - menu.offsetWidth - 8)) - origin.left}px`;
                menu.style.top = `${Math.max(8, Math.min(trigger.bottom + 8, innerHeight - menu.offsetHeight - 8)) - origin.top}px`;
            };
            if ('popover' in HTMLElement.prototype) {
                menu.addEventListener('toggle', e => {
                    moreButton.setAttribute('aria-expanded', String(e.newState === 'open'));
                    if (e.newState === 'open') positionMenu();
                });
            } else {
                // Keep the same simple action group usable without native Popover support.
                menu.removeAttribute('popover');
                menu.hidden = true;
                moreButton.removeAttribute('popovertarget');
                moreButton.addEventListener('click', () => {
                    const open = !isMediaMenuOpen();
                    menu.hidden = !open;
                    menu.classList.toggle('sfx-menu-open', open);
                    moreButton.setAttribute('aria-expanded', String(open));
                    if (open) positionMenu();
                });
                document.addEventListener('pointerdown', e => {
                    if (e.button === 0 && !menu.contains(e.target) && !moreButton.contains(e.target)) closeMediaMenu();
                });
            }
            const navigateMenu = e => {
                if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
                e.preventDefault();
                if (!isMediaMenuOpen()) moreButton.click();
                const items = [...menu.querySelectorAll('button')].filter(item => item.getClientRects().length);
                const current = items.indexOf(document.activeElement);
                const last = items.length - 1;
                let index = e.key === 'End' ? last : 0;
                if (e.key === 'ArrowUp') index = current <= 0 ? last : current - 1;
                if (e.key === 'ArrowDown') index = current === last ? 0 : current + 1;
                items[index]?.focus({ preventScroll: true });
            };
            moreButton.addEventListener('keydown', navigateMenu);
            menu.addEventListener('keydown', navigateMenu);
            menu.addEventListener('click', e => { if (e.target.closest('button')) closeMediaMenu(); });
            const scrollLayer = modalWrap.querySelector('#sfx-tmdb-scroll-layer');
            scrollLayer.addEventListener('scroll', () => {
                closeMediaMenu();
                modalWrap.classList.toggle('sfx-header-scrolled', scrollLayer.scrollTop > 150);
            }, { passive: true });
            window.addEventListener('resize', closeMediaMenu, { passive: true });
            for (const dialog of modalWrap.querySelectorAll('.sfx-text-dialog, .sfx-media-dialog')) {
                enableDialogLightDismiss(dialog);
                dialog.addEventListener('close', () => { if (!dialog.open) dialog.classList.remove('sfx-open'); });
            }

            modalWrap.querySelector('#sfx-view-google').addEventListener('click', () => modalWrap.querySelector('#sfx-hero-google-btn').click());
            modalWrap.querySelector('#sfx-view-mdl').addEventListener('click', () => modalWrap.querySelector('#sfx-hero-mdl-visit').click());
            modalWrap.querySelector('#sfx-view-copy').addEventListener('click', () => modalWrap.querySelector('#sfx-hero-mdl-copy').click());
            const copyActiveTmdbTitle = () => {
                const textToCopy = activeTmdbCopyText || activeDramaName;
                if (!textToCopy) return;
                if (typeof GM_setClipboard !== 'undefined') {
                    GM_setClipboard(textToCopy);
                } else {
                    navigator.clipboard?.writeText(textToCopy).catch(() => {});
                }
                showMediaNotice('Copied to clipboard', 'success');
            };

            modalWrap.querySelector('#sfx-view-copy-title').addEventListener('click', () => {
                copyActiveTmdbTitle();
                closeMediaMenu();
            });
            modalWrap.querySelector('#sfx-view-downloads').addEventListener('click', () => {
                closeMediaMenu();
                if (activeDramaListing) showDramaListing(activeDramaListing);
            });
            modalWrap.querySelector('#sfx-view-downloads-pill').addEventListener('click', () => {
                if (activeDramaListing) showDramaListing(activeDramaListing);
            });
            const headerTitleClickEl = modalWrap.querySelector('#sfx-tmdb-title');
            if (headerTitleClickEl) {
                headerTitleClickEl.addEventListener('click', (e) => {
                    if (window.getSelection()?.toString()) return;
                    e.stopPropagation();
                    copyActiveTmdbTitle();
                });
            }
            const heroTitleClickEl = modalWrap.querySelector('#sfx-media-hero-title');
            if (heroTitleClickEl) {
                heroTitleClickEl.addEventListener('click', (e) => {
                    if (window.getSelection()?.toString()) return;
                    e.stopPropagation();
                    copyActiveTmdbTitle();
                });
            }
            modalWrap.querySelector('#sfx-view-settings').addEventListener('click', () => modalWrap.querySelector('#sfx-tmdb-modal-settings-btn').click());
            const trailerAction = modalWrap.querySelector('#sfx-play-trailer-btn');
            trailerAction.classList.add('sfx-view-action', 'sfx-view-play');
            trailerAction.setAttribute('aria-label', 'Play trailer');
            trailerAction.querySelector('span').hidden = false;
            modalWrap.querySelector('.sfx-view-actions').prepend(trailerAction);

            // Native modality handles focus and inertness. Cancel first dismisses any child viewer.
            modalWrap.addEventListener('cancel', e => {
                e.preventDefault();
                onTmdbKeydown({ key: 'Escape' });
            });
            modalWrap.addEventListener('close', () => {
                // A close event can be queued while a new title is already opening.
                if (!modalWrap.open) closeTmdbModal();
            });
            enableDialogLightDismiss(modalWrap);

            // Events inside modal
            const backBtn = modalWrap.querySelector('#sfx-tmdb-back-btn');
            backBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                goBackTmdb();
            });
            const allSeasonsBtn = modalWrap.querySelector('#sfx-tmdb-all-seasons-btn');
            if (allSeasonsBtn) {
                allSeasonsBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (currentMediaData) openAllSeasonsView(currentMediaData, true);
                });
            }

            const closeBtn = modalWrap.querySelector('#sfx-tmdb-close');
            closeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                closeTmdbModal();
            });

            // Horizontal mouse wheel scrolling for galleries and horizontal credit lists
            // Only convert deltaY to horizontal scroll if Shift is pressed so normal vertical page scroll is NEVER trapped
            const galleryScroll = modalWrap.querySelector('#sfx-tmdb-gallery');
            const trailersScroll = modalWrap.querySelector('.sfx-tmdb-trailers-scroll-container');
            const castScroll = modalWrap.querySelector('.sfx-tmdb-cast-scroll-container');
            const seasonsScroll = modalWrap.querySelector('.sfx-tmdb-seasons-scroll-container');
            const episodesScroll = modalWrap.querySelector('.sfx-tmdb-episodes-scroll-container');
            const recsScroll = modalWrap.querySelector('.sfx-tmdb-recs-scroll-container');
            const personTvScroll = modalWrap.querySelector('#sfx-person-tv-container');
            const personMoviesScroll = modalWrap.querySelector('#sfx-person-movies-container');
            [galleryScroll, trailersScroll, castScroll, seasonsScroll, episodesScroll, recsScroll, personTvScroll, personMoviesScroll].forEach(container => {
                if (!container) return;
                container.addEventListener('wheel', (e) => {
                    if (e.shiftKey && e.deltaY !== 0) {
                        container.scrollLeft += e.deltaY;
                        e.preventDefault();
                    }
                }, { passive: false });
            });

            // Title click copies name (replaces removed copy icon button)

            // Modal Open Settings button (shown when credentials are not configured)
            const modalSettingsBtn = modalWrap.querySelector('#sfx-tmdb-modal-settings-btn');
            if (modalSettingsBtn) {
                modalSettingsBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    closeTmdbModal();
                    const islandWrap = document.getElementById('sfx-island-wrap');
                    if (islandWrap) {
                        openSettingsDialog('tmdb');
                        islandWrap.classList.add('sfx-settings-open');
                        islandWrap.classList.remove('sfx-collapsed');
                        const tmdbGroup = islandWrap.querySelector('#sfx-settings-group-tmdb');
                        if (tmdbGroup) {
                            tmdbGroup.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        }
                        const tokenInput = islandWrap.querySelector('#sfx-input-tmdb-read-token');
                        if (tokenInput) {
                            setTimeout(() => tokenInput.focus(), 300);
                        }
                    }
                });
            }

            // Header Search buttons (fallback if ever displayed)
            const hdrGoogle = modalWrap.querySelector('#sfx-tmdb-google');
            if (hdrGoogle) {
                hdrGoogle.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (activeTmdbIsPerson && currentPersonData) {
                        openPopupWindow('https://www.google.com/search?q=' + encodeURIComponent(currentPersonData.name), 960, 680);
                    } else {
                        const currentTitle = currentMediaData ? (currentMediaData.name || currentMediaData.title || activeDramaName) : activeDramaName;
                        const isMovie = currentMediaData && currentMediaData._mediaType === 'movie';
                        const suffix = isMovie ? 'Movie' : getSetting('sfx-google-search-suffix', 'TV Series');
                        const query = (currentTitle + ' ' + suffix).trim();
                        openPopupWindow('https://www.google.com/search?q=' + encodeURIComponent(query), 960, 680);
                    }
                });
            }

            const hdrMdl = modalWrap.querySelector('#sfx-tmdb-mdl');
            if (hdrMdl) {
                hdrMdl.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (activeTmdbIsPerson && currentPersonData) {
                        openPopupWindow('https://mydramalist.com/search?q=' + encodeURIComponent(currentPersonData.name) + '&adv=people', 960, 720);
                    } else {
                        const currentTitle = currentMediaData ? (currentMediaData.name || currentMediaData.title || activeDramaName) : activeDramaName;
                        const isMovie = currentMediaData && currentMediaData._mediaType === 'movie';
                        const mdlFilter = isMovie ? '&adv=titles&ty=77' : '&adv=titles&ty=68&co=3&so=relevance';
                        openPopupWindow('https://mydramalist.com/search?q=' + encodeURIComponent(currentTitle) + mdlFilter, 960, 720);
                    }
                });
            }

            // Hero Rating Section Search Actions (Google & MyDramaList before Play Trailer)
            const heroGoogleBtn = modalWrap.querySelector('#sfx-hero-google-btn');
            if (heroGoogleBtn) {
                heroGoogleBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const currentTitle = activeTmdbIsPerson && currentPersonData ? currentPersonData.name : (currentMediaData ? (currentMediaData.name || currentMediaData.title || activeDramaName) : activeDramaName);
                    const isMovie = currentMediaData && currentMediaData._mediaType === 'movie';
                    const suffix = activeTmdbIsPerson ? '' : (isMovie ? 'Movie' : getSetting('sfx-google-search-suffix', 'TV Series'));
                    const query = (currentTitle + ' ' + suffix).trim();
                    openPopupWindow('https://www.google.com/search?q=' + encodeURIComponent(query), 960, 680);
                });
            }

            const heroMdlBtn = modalWrap.querySelector('#sfx-hero-mdl-btn');
            const heroMdlMenu = modalWrap.querySelector('#sfx-hero-mdl-menu');
            if (heroMdlBtn && heroMdlMenu) {
                heroMdlBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const isOpen = heroMdlMenu.style.display === 'flex';
                    heroMdlMenu.style.display = isOpen ? 'none' : 'flex';
                });
            }

            const heroMdlCopy = modalWrap.querySelector('#sfx-hero-mdl-copy');
            if (heroMdlCopy) {
                heroMdlCopy.addEventListener('click', async (e) => {
                    e.stopPropagation();
                    if (heroMdlMenu) heroMdlMenu.style.display = 'none';

                    // If TV show has 2 or more seasons, do not allow to copy the link in MyDramaList
                    if (isMultiSeasonTv(currentMediaData)) {
                        showMediaNotice('Choose the exact season on MyDramaList before copying its link.', 'error');
                        return;
                    }

                    const title = currentMediaData ? (currentMediaData.name || currentMediaData.title || activeDramaName) : activeDramaName;
                    const rawYear = currentMediaData ? (currentMediaData.first_air_date || currentMediaData.release_date || '') : '';
                    let year = rawYear ? rawYear.slice(0, 4) : '';
                    if (!year && title) {
                        const ym = String(title).match(/\b(19\d\d|20\d\d)\b/);
                        if (ym) year = ym[1];
                    }
                    if (!year && activeDramaName) {
                        const ym = String(activeDramaName).match(/\b(19\d\d|20\d\d)\b/);
                        if (ym) year = ym[1];
                    }

                    const generation = mediaRenderGeneration;
                    const isCurrent = () => generation === mediaRenderGeneration && modalWrap.classList.contains('sfx-open');
                    const visibleCopy = modalWrap.querySelector('#sfx-view-copy');
                    visibleCopy.disabled = true;
                    showMediaNotice('Finding MyDramaList link…', 'progress');

                    try {
                        const res = await resolveMdlDrama(title, year, currentMediaData ? currentMediaData.id : null, currentMediaData);
                        if (!isCurrent()) return;
                        const target = res && (res.matched || res.firstResult);
                        if (target && target.url) {
                            if (typeof GM_setClipboard !== 'undefined') await GM_setClipboard(target.url, 'text');
                            else if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(target.url);
                            else if (!copyTextToClipboard(target.url)) throw new Error('Clipboard unavailable');
                            if (isCurrent()) showMediaNotice('MyDramaList link copied', 'success');
                        } else {
                            showMediaNotice('No matching drama found on MyDramaList', 'error');
                        }
                    } catch (err) {
                        console.error('[SinFlix] MDL copy error:', err);
                        if (isCurrent()) showMediaNotice('Couldn’t copy the link. Open MyDramaList to try again.', 'error');
                    } finally {
                        if (isCurrent()) visibleCopy.disabled = false;
                    }
                });
            }

            const heroMdlVisit = modalWrap.querySelector('#sfx-hero-mdl-visit');
            if (heroMdlVisit) {
                heroMdlVisit.addEventListener('click', async (e) => {
                    e.stopPropagation();
                    if (heroMdlMenu) heroMdlMenu.style.display = 'none';

                    const isMultiSeason = isMultiSeasonTv(currentMediaData);

                    const title = currentMediaData ? (currentMediaData.name || currentMediaData.title || activeDramaName) : activeDramaName;
                    const rawYear = currentMediaData ? (currentMediaData.first_air_date || currentMediaData.release_date || '') : '';
                    let year = rawYear ? rawYear.slice(0, 4) : '';
                    if (!year && title) {
                        const ym = String(title).match(/\b(19\d\d|20\d\d)\b/);
                        if (ym) year = ym[1];
                    }
                    if (!year && activeDramaName) {
                        const ym = String(activeDramaName).match(/\b(19\d\d|20\d\d)\b/);
                        if (ym) year = ym[1];
                    }

                    const cleanQuery = getMdlSearchQuery(title);
                    const searchPageUrl = 'https://mydramalist.com/search?q=' + encodeURIComponent(cleanQuery);

                    // If TV show has 2 or more seasons, go to search results instead of drama page
                    if (isMultiSeason) {
                        openPopupWindow(searchPageUrl, 960, 720);
                        return;
                    }

                    const cacheKey = (cleanQuery.toLowerCase() + '_' + (year || '')).trim();
                    const cached = mdlSearchCache.get(cacheKey);

                    if (cached && (cached.matched || cached.firstResult)) {
                        const target = cached.matched || cached.firstResult;
                        openPopupWindow(target.url, 960, 720);
                        return;
                    }

                    // Open popup immediately so browser popup blocker does not block it during await
                    const popupWin = openPopupWindow('about:blank', 960, 720);

                    try {
                        const res = await resolveMdlDrama(title, year, currentMediaData ? currentMediaData.id : null, currentMediaData);
                        const target = res && (res.matched || res.firstResult);
                        const destination = target && target.url ? target.url : (res && res.searchUrl ? res.searchUrl : ('https://mydramalist.com/search?q=' + encodeURIComponent(cleanQuery)));
                        if (popupWin && !popupWin.closed) {
                            popupWin.location.href = destination;
                        } else {
                            openPopupWindow(destination, 960, 720);
                        }
                    } catch (err) {
                        const fallback = 'https://mydramalist.com/search?q=' + encodeURIComponent(cleanQuery);
                        if (popupWin && !popupWin.closed) {
                            popupWin.location.href = fallback;
                        } else {
                            openPopupWindow(fallback, 960, 720);
                        }
                    }
                });
            }

            // Dismiss hero MDL menu on click outside
            document.addEventListener('click', (e) => {
                const heroMdlWrap = document.getElementById('sfx-hero-mdl-wrap');
                const menu = document.getElementById('sfx-hero-mdl-menu');
                if (menu && menu.style.display === 'flex') {
                    if (!heroMdlWrap || !heroMdlWrap.contains(e.target)) {
                        menu.style.display = 'none';
                    }
                }
            });

            // Apple TV+ Style Person Biography Pop-up Modal wiring
            const bioModal = modalWrap.querySelector('#sfx-tmdb-bio-modal');
            const bioCloseBtn = modalWrap.querySelector('#sfx-tmdb-bio-close');
            const bioMoreBtn = modalWrap.querySelector('#sfx-bio-more-btn');

            if (bioMoreBtn && bioModal) {
                bioMoreBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    openTextPopup(bioModal);
                });
            }

            if (bioCloseBtn && bioModal) {
                bioCloseBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    closeTextPopup(bioModal);
                });
            }

            if (bioModal) {
                bioModal.addEventListener('click', (e) => {
                    if (e.target === bioModal) {
                        e.stopPropagation();
                        closeTextPopup(bioModal);
                    }
                });
            }

            // Trailer modal events
            const trailerModal = modalWrap.querySelector('#sfx-tmdb-trailer-modal');
            const trailerClose = modalWrap.querySelector('#sfx-tmdb-trailer-close');
            if (trailerClose && trailerModal) {
                trailerClose.addEventListener('click', (e) => {
                    e.stopPropagation();
                    stopTmdbMedia();
                });
            }
            if (trailerModal) {
                trailerModal.addEventListener('click', (e) => {
                    if (e.target === trailerModal) {
                        e.stopPropagation();
                        stopTmdbMedia();
                    }
                });
            }

            // Synopsis modal events
            const synopsisModal = modalWrap.querySelector('#sfx-tmdb-synopsis-modal');
            const synopsisClose = modalWrap.querySelector('#sfx-tmdb-synopsis-close');
            if (synopsisClose && synopsisModal) {
                synopsisClose.addEventListener('click', (e) => {
                    e.stopPropagation();
                    closeTextPopup(synopsisModal);
                });
            }
            if (synopsisModal) {
                synopsisModal.addEventListener('click', (e) => {
                    if (e.target === synopsisModal) {
                        e.stopPropagation();
                        closeTextPopup(synopsisModal);
                    }
                });
            }

            // Episode modal wiring
            const epModal = modalWrap.querySelector('#sfx-tmdb-episode-modal');
            const epModalClose = modalWrap.querySelector('#sfx-ep-modal-close');
            const epModalPrev = modalWrap.querySelector('#sfx-ep-modal-prev');
            const epModalNext = modalWrap.querySelector('#sfx-ep-modal-next');

            if (epModalClose && epModal) {
                epModalClose.addEventListener('click', (e) => {
                    e.stopPropagation();
                    closeTextPopup(epModal);
                });
            }
            if (epModal) {
                epModal.addEventListener('click', (e) => {
                    if (e.target === epModal) {
                        e.stopPropagation();
                        closeTextPopup(epModal);
                    }
                });
            }
            if (epModalPrev) {
                epModalPrev.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (activeEpisodeIdx > 0) {
                        activeEpisodeIdx--;
                        updateEpisodeModalContent();
                    }
                });
            }
            if (epModalNext) {
                epModalNext.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (activeEpisodeIdx < activeEpisodeList.length - 1) {
                        activeEpisodeIdx++;
                        updateEpisodeModalContent();
                    }
                });
            }

            // Image Lightbox modal wiring
            const imgModal = modalWrap.querySelector('#sfx-tmdb-image-modal');
            const imgModalClose = modalWrap.querySelector('#sfx-img-modal-close');
            const imgModalPrev = modalWrap.querySelector('#sfx-img-modal-prev');
            const imgModalNext = modalWrap.querySelector('#sfx-img-modal-next');

            if (imgModalClose && imgModal) {
                imgModalClose.addEventListener('click', (e) => {
                    e.stopPropagation();
                    closeTextPopup(imgModal);
                });
            }
            if (imgModal) {
                imgModal.addEventListener('click', (e) => {
                    if (e.target === imgModal) {
                        e.stopPropagation();
                        closeTextPopup(imgModal);
                    }
                });
            }
            if (imgModalPrev) {
                imgModalPrev.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (activeImageList.length > 0) {
                        activeImageIdx = (activeImageIdx - 1 + activeImageList.length) % activeImageList.length;
                        updateImageModalContent();
                    }
                });
            }
            if (imgModalNext) {
                imgModalNext.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (activeImageList.length > 0) {
                        activeImageIdx = (activeImageIdx + 1) % activeImageList.length;
                        updateImageModalContent();
                    }
                });
            }

            return modalWrap;
        }

        function onTmdbKeydown(e) {
            if (e.key === 'Escape') {
                // The native cancel event handles Escape once, including nested overlays.
                if (e.type === 'keydown') return;
                if (isMediaMenuOpen()) { closeMediaMenu(); return; }
                const imgModal = tmdbModalEl ? tmdbModalEl.querySelector('#sfx-tmdb-image-modal') : null;
                if (imgModal && imgModal.classList.contains('sfx-open')) {
                    closeTextPopup(imgModal);
                    return;
                }
                const epModal = tmdbModalEl ? tmdbModalEl.querySelector('#sfx-tmdb-episode-modal') : null;
                if (epModal && epModal.classList.contains('sfx-open')) {
                    closeTextPopup(epModal);
                    return;
                }
                const trailerModal = tmdbModalEl ? tmdbModalEl.querySelector('#sfx-tmdb-trailer-modal') : null;
                if (trailerModal && trailerModal.classList.contains('sfx-open')) {
                    stopTmdbMedia();
                    return;
                }
                const synopsisModal = tmdbModalEl ? tmdbModalEl.querySelector('#sfx-tmdb-synopsis-modal') : null;
                if (synopsisModal && synopsisModal.classList.contains('sfx-open')) {
                    closeTextPopup(synopsisModal);
                    return;
                }
                const bioModal = tmdbModalEl ? tmdbModalEl.querySelector('#sfx-tmdb-bio-modal') : null;
                if (bioModal && bioModal.classList.contains('sfx-open')) {
                    closeTextPopup(bioModal);
                    return;
                }
                closeTmdbModal();
            } else if (e.key === 'ArrowLeft') {
                const imgModal = tmdbModalEl ? tmdbModalEl.querySelector('#sfx-tmdb-image-modal') : null;
                if (imgModal && imgModal.classList.contains('sfx-open') && activeImageList.length > 0) {
                    activeImageIdx = (activeImageIdx - 1 + activeImageList.length) % activeImageList.length;
                    updateImageModalContent();
                    return;
                }
                const epModal = tmdbModalEl ? tmdbModalEl.querySelector('#sfx-tmdb-episode-modal') : null;
                if (epModal && epModal.classList.contains('sfx-open') && activeEpisodeIdx > 0) {
                    activeEpisodeIdx--;
                    updateEpisodeModalContent();
                    return;
                }
            } else if (e.key === 'ArrowRight') {
                const imgModal = tmdbModalEl ? tmdbModalEl.querySelector('#sfx-tmdb-image-modal') : null;
                if (imgModal && imgModal.classList.contains('sfx-open') && activeImageList.length > 0) {
                    activeImageIdx = (activeImageIdx + 1) % activeImageList.length;
                    updateImageModalContent();
                    return;
                }
                const epModal = tmdbModalEl ? tmdbModalEl.querySelector('#sfx-tmdb-episode-modal') : null;
                if (epModal && epModal.classList.contains('sfx-open') && activeEpisodeIdx < activeEpisodeList.length - 1) {
                    activeEpisodeIdx++;
                    updateEpisodeModalContent();
                    return;
                }
            }
        }

        function closeTmdbModal() {
            if (!tmdbModalEl || !tmdbModalEl.classList.contains('sfx-open')) return;
            closeMediaMenu();

            stopTmdbMedia();
            resetMediaState(tmdbModalEl);
            const closingGeneration = mediaRenderGeneration;

            tmdbModalEl.classList.add('sfx-closing');
            window.removeEventListener('keydown', onTmdbKeydown);

            setTimeout(() => {
                if (mediaRenderGeneration !== closingGeneration) return;
                tmdbModalEl.classList.remove('sfx-open', 'sfx-closing', 'sfx-actor-mode', 'sfx-header-scrolled', 'sfx-loading');
                const bioModal = tmdbModalEl.querySelector('#sfx-tmdb-bio-modal');
                if (bioModal) closeTextPopup(bioModal);
                const synopsisModal = tmdbModalEl.querySelector('#sfx-tmdb-synopsis-modal');
                if (synopsisModal) closeTextPopup(synopsisModal);
                const trailerModal = tmdbModalEl.querySelector('#sfx-tmdb-trailer-modal');
                if (trailerModal) trailerModal.classList.remove('sfx-open');
                const epModal = tmdbModalEl.querySelector('#sfx-tmdb-episode-modal');
                if (epModal) closeTextPopup(epModal);
                const imgModal = tmdbModalEl.querySelector('#sfx-tmdb-image-modal');
                if (imgModal) closeTextPopup(imgModal);
                resetMediaState(tmdbModalEl);
                if (tmdbModalEl.open) tmdbModalEl.close();
            }, 280);
        }

        async function loadAndRenderPersonView(personId, personName) {
            const modalWrap = createTmdbModal();
            modalWrap.dataset.loadingView = 'person';
            stopTmdbMedia();
            mediaRenderGeneration++;
            const loadGeneration = mediaRenderGeneration;

            // Push current media onto navigation stack if leaving media view
            if (!activeTmdbIsPerson && currentMediaData) {
                tmdbNavStack.push({ type: 'media', data: currentMediaData, seasonNumber: activeSeasonNumber, seasonData: currentSeasonData });
            }

            const titleTextEl = modalWrap.querySelector('.sfx-tmdb-title-text');
            const yearEl = modalWrap.querySelector('#sfx-tmdb-year');
            const loadingEl = modalWrap.querySelector('#sfx-tmdb-loading');
            const loadingTextEl = modalWrap.querySelector('#sfx-tmdb-loading-text');
            const contentEl = modalWrap.querySelector('#sfx-tmdb-content');
            const personViewEl = modalWrap.querySelector('#sfx-tmdb-person-view');
            const emptyEl = modalWrap.querySelector('#sfx-tmdb-empty');

            titleTextEl.textContent = personName;
            titleTextEl.title = personName;
            yearEl.textContent = '';
            activeTmdbCopyText = personName;
            resetTmdbModalScroll(modalWrap);
            loadingTextEl.textContent = `Fetching profile for ${personName}...`;
            modalWrap.classList.add('sfx-loading');
            loadingEl.style.display = 'flex';
            contentEl.style.display = 'none';
            personViewEl.style.display = 'none';
            emptyEl.style.display = 'none';

            updateTmdbBackBtn();

            try {
                const personData = await fetchTmdbPerson(personId);
                if (mediaRenderGeneration !== loadGeneration) return;
                if (!personData) {
                    loadingEl.style.display = 'none';
                    modalWrap.classList.remove('sfx-loading');
                    emptyEl.style.display = 'flex';
                    return;
                }
                renderPersonView(personData, false);
            } catch (err) {
                if (mediaRenderGeneration !== loadGeneration) return;
                console.error('TMDB Person profile error:', err);
                loadingEl.style.display = 'none';
                modalWrap.classList.remove('sfx-loading');
                emptyEl.style.display = 'flex';
            }
        }

        function attachSkeletonImage(imgEl, wrapEl) {
            if (!imgEl) return;
            const host = wrapEl || imgEl.parentElement;
            imgEl.classList.add('sfx-lazy-img');
            const finish = (ok) => {
                if (host) {
                    host.classList.remove('sfx-img-skeleton');
                    if (!ok) host.classList.add('sfx-img-empty');
                }
                if (ok) {
                    imgEl.classList.add('sfx-img-loaded');
                }
            };
            if (imgEl.complete) {
                finish(imgEl.naturalWidth > 0);
                return;
            }
            if (host) {
                host.classList.add('sfx-img-skeleton');
                host.classList.remove('sfx-img-empty');
            }
            imgEl.addEventListener('load', () => finish(true), { once: true });
            imgEl.addEventListener('error', () => finish(false), { once: true });
        }

        function bindSkeletonImages(container, selector = 'img') {
            if (!container) return;
            container.querySelectorAll(selector).forEach(img => {
                attachSkeletonImage(img, img.parentElement);
            });
        }

        function renderPersonView(personData, pushToStack = false) {
            const modalWrap = createTmdbModal();
            stopTmdbMedia();
            mediaRenderGeneration++;

            if (pushToStack) {
                if (!activeTmdbIsPerson && currentMediaData) {
                    tmdbNavStack.push({ type: 'media', data: currentMediaData, seasonNumber: activeSeasonNumber, seasonData: currentSeasonData });
                } else if (activeTmdbIsPerson && currentPersonData) {
                    tmdbNavStack.push({ type: 'person', data: currentPersonData });
                }
            }

            activeTmdbIsPerson = true;
            currentPersonData = personData;
            modalWrap.classList.add('sfx-actor-mode');
            modalWrap.classList.remove('sfx-header-scrolled', 'sfx-loading');
            updateTmdbBackBtn();

            // Set dynamic artwork-adaptive palette & ambient hero from profile photo
            applyModalPalette(modalWrap, DEFAULT_ARTWORK_PALETTE);
            const ambientBg = modalWrap.querySelector('#sfx-tmdb-ambient-bg');
            if (ambientBg) {
                ambientBg.classList.remove('sfx-poster-fallback-bg');
                if (personData.profile_path) {
                    const personPaletteKey = personData;
                    ambientBg.style.backgroundImage = `url("https://image.tmdb.org/t/p/w780${personData.profile_path}")`;
                    ambientBg.classList.add('sfx-active', 'sfx-poster-fallback-bg');
                    extractArtworkPalette(`https://image.tmdb.org/t/p/w185${personData.profile_path}`).then(palette => {
                        if (activeTmdbIsPerson && currentPersonData === personPaletteKey) {
                            applyModalPalette(modalWrap, palette);
                        }
                    });
                } else {
                    ambientBg.style.backgroundImage = 'none';
                    ambientBg.classList.remove('sfx-active');
                }
            }

            const titleTextEl = modalWrap.querySelector('.sfx-tmdb-title-text');
            const yearEl = modalWrap.querySelector('#sfx-tmdb-year');
            const loadingEl = modalWrap.querySelector('#sfx-tmdb-loading');
            const contentEl = modalWrap.querySelector('#sfx-tmdb-content');
            const personViewEl = modalWrap.querySelector('#sfx-tmdb-person-view');
            const emptyEl = modalWrap.querySelector('#sfx-tmdb-empty');

            titleTextEl.textContent = personData.name;
            titleTextEl.title = personData.name;
            yearEl.textContent = '';
            activeTmdbCopyText = personData.name;

            // Small header person thumb (32px circular) for header on scroll
            const headerThumb = modalWrap.querySelector('#sfx-header-person-thumb');
            if (headerThumb) {
                if (personData.profile_path) {
                    headerThumb.innerHTML = `<img src="https://image.tmdb.org/t/p/w185${personData.profile_path}" alt="${escapeHtml(personData.name)}" />`;
                } else {
                    headerThumb.innerHTML = `<div class="sfx-header-person-thumb-fallback" style="font-size:16px;color:rgba(255,255,255,0.6);">👤</div>`;
                }
            }

            loadingEl.style.display = 'none';
            contentEl.style.display = 'none';
            emptyEl.style.display = 'none';
            personViewEl.style.display = 'flex';

            // Eagerly load the actual portrait inside a circular clipping surface with shimmer skeleton.
            const photoWrap = modalWrap.querySelector('#sfx-person-photo-wrap');
            photoWrap.replaceChildren();
            photoWrap.setAttribute('role', 'img');
            photoWrap.setAttribute('aria-label', `${personData.name} profile portrait`);
            const avatarFallback = document.createElement('span');
            avatarFallback.className = 'sfx-person-avatar-fallback';
            avatarFallback.setAttribute('aria-hidden', 'true');
            avatarFallback.textContent = getInitials(personData.name);
            if (personData.profile_path) {
                avatarFallback.style.opacity = '0';
                photoWrap.classList.add('sfx-img-skeleton');
                photoWrap.appendChild(avatarFallback);
                const portrait = new Image();
                portrait.className = 'sfx-person-photo sfx-lazy-img';
                portrait.alt = '';
                portrait.setAttribute('aria-hidden', 'true');
                portrait.decoding = 'async';
                portrait.loading = 'eager';
                portrait.onload = () => {
                    photoWrap.classList.remove('sfx-img-skeleton');
                    portrait.classList.add('sfx-img-loaded');
                };
                portrait.onerror = () => {
                    photoWrap.classList.remove('sfx-img-skeleton');
                    avatarFallback.style.opacity = '1';
                    portrait.remove();
                };
                portrait.src = `https://image.tmdb.org/t/p/h632${personData.profile_path}`;
                photoWrap.appendChild(portrait);
            } else {
                photoWrap.classList.remove('sfx-img-skeleton');
                photoWrap.appendChild(avatarFallback);
            }

            // Name
            modalWrap.querySelector('#sfx-person-name').textContent = personData.name;

            // Clean metadata items (no emojis, no country, no birthplace, no department)
            // Only show death info if deceased: "YYYY-MM-DD (age X) · died YYYY-MM-DD"
            const metaContainer = modalWrap.querySelector('#sfx-person-meta');
            let metaText = '';

            if (personData.deathday) {
                if (personData.birthday) {
                    const birthDate = new Date(personData.birthday);
                    const deathDate = new Date(personData.deathday);
                    let age = deathDate.getFullYear() - birthDate.getFullYear();
                    const m = deathDate.getMonth() - birthDate.getMonth();
                    if (m < 0 || (m === 0 && deathDate.getDate() < birthDate.getDate())) {
                        age--;
                    }
                    metaText = `${personData.birthday} (age ${age}) · died ${personData.deathday}`;
                } else {
                    metaText = `died ${personData.deathday}`;
                }
            }

            metaContainer.textContent = metaText;
            metaContainer.style.display = metaText ? 'block' : 'none';

            // Biography & Apple TV+ Modal setup
            const bioEl = modalWrap.querySelector('#sfx-person-bio');
            const bioMoreBtn = modalWrap.querySelector('#sfx-bio-more-btn');
            const bioModal = modalWrap.querySelector('#sfx-tmdb-bio-modal');
            const bioTitle = modalWrap.querySelector('#sfx-tmdb-bio-title');
            const bioContent = modalWrap.querySelector('#sfx-tmdb-bio-content');

            if (bioModal) closeTextPopup(bioModal);
            if (bioTitle) bioTitle.textContent = personData.name;

            const fullBio = (personData.biography || '').trim();
            if (fullBio) {
                if (fullBio.length > 220) {
                    const truncated = fullBio.slice(0, 220).replace(/\s+\S*$/, '');
                    bioEl.textContent = truncated;
                    bioMoreBtn.style.display = 'inline';
                } else {
                    bioEl.textContent = fullBio;
                    bioMoreBtn.style.display = 'none';
                }
                if (bioContent) bioContent.textContent = fullBio;
            } else {
                bioEl.textContent = 'No biography available for this person.';
                if (bioContent) bioContent.textContent = 'No biography available for this person.';
                bioMoreBtn.style.display = 'none';
            }

            // Credits handling: separate TV and Movies, deduplicate, sort by date / popularity
            const rawCredits = (personData.combined_credits && personData.combined_credits.cast) ? personData.combined_credits.cast : [];
            const seen = new Set();
            const deduped = [];
            for (const item of rawCredits) {
                const key = `${item.media_type || 'tv'}:${item.id}`;
                if (!seen.has(key)) {
                    seen.add(key);
                    deduped.push(item);
                }
            }

            function getCreditDate(item) {
                return item.first_air_date || item.release_date || '';
            }

            function compareCreditsLatestToOldest(a, b) {
                const dateA = getCreditDate(a);
                const dateB = getCreditDate(b);
                if (dateA && dateB) {
                    if (dateA !== dateB) return dateB.localeCompare(dateA);
                } else if (dateA && !dateB) {
                    return -1;
                } else if (!dateA && dateB) {
                    return 1;
                }
                return (b.popularity || 0) - (a.popularity || 0);
            }

            const tvCredits = deduped.filter(c => c.media_type === 'tv');
            const movieCredits = deduped.filter(c => c.media_type === 'movie');
            tvCredits.sort(compareCreditsLatestToOldest);
            movieCredits.sort(compareCreditsLatestToOldest);

            // Render helper for credit lists
            function renderCreditCards(containerEl, list) {
                containerEl.innerHTML = list.map(c => {
                    const posterUrl = c.poster_path ? `https://image.tmdb.org/t/p/w342${c.poster_path}` : '';
                    const title = c.name || c.title || 'Untitled';
                    const date = c.first_air_date || c.release_date || '';
                    const year = date ? date.slice(0, 4) : '';
                    const character = c.character || '';
                    return `
                        <div class="sfx-credit-card" data-media-id="${c.id}" data-media-type="${c.media_type || 'tv'}" title="${escapeHtml(title)}">
                            <div class="sfx-credit-poster-wrap">
                                ${posterUrl
                                    ? `<img class="sfx-credit-poster" src="${posterUrl}" alt="" loading="lazy" />`
                                    : `<div class="sfx-credit-poster" style="display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,0.06);color:rgba(255,255,255,0.4);font-size:32px;">🎬</div>`
                                }
                                ${year ? `<span class="sfx-credit-year-badge">${year}</span>` : ''}
                            </div>
                            <span class="sfx-credit-title">${escapeHtml(title)}</span>
                            ${character ? `<span class="sfx-credit-char">${escapeHtml(character)}</span>` : ''}
                        </div>
                    `;
                }).join('');
                bindSkeletonImages(containerEl, '.sfx-credit-poster');

                // Click event on cards
                containerEl.querySelectorAll('.sfx-credit-card').forEach(card => {
                    card.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const mediaId = card.getAttribute('data-media-id');
                        const mediaType = card.getAttribute('data-media-type');
                        loadMediaById(mediaId, mediaType);
                    });
                });
            }

            // TV section
            const tvSection = modalWrap.querySelector('#sfx-person-tv-section');
            const tvList = modalWrap.querySelector('#sfx-person-tv-list');
            const tvCount = modalWrap.querySelector('#sfx-person-tv-count');
            if (tvCredits.length > 0) {
                tvCount.textContent = `(${tvCredits.length})`;
                renderCreditCards(tvList, tvCredits);
                tvSection.style.display = 'block';
            } else {
                tvSection.style.display = 'none';
            }

            // Movies section
            const movieSection = modalWrap.querySelector('#sfx-person-movies-section');
            const movieList = modalWrap.querySelector('#sfx-person-movies-list');
            const movieCount = modalWrap.querySelector('#sfx-person-movies-count');
            if (movieCredits.length > 0) {
                movieCount.textContent = `(${movieCredits.length})`;
                renderCreditCards(movieList, movieCredits);
                movieSection.style.display = 'block';
            } else {
                movieSection.style.display = 'none';
            }

            resetTmdbModalScroll(modalWrap);
        }

        async function loadMediaById(mediaId, mediaType = 'tv') {
            const modalWrap = createTmdbModal();
            modalWrap.dataset.loadingView = 'media';
            stopTmdbMedia();

            // Push current state onto navigation stack
            if (activeTmdbIsPerson && currentPersonData) {
                tmdbNavStack.push({ type: 'person', data: currentPersonData });
            } else if (!activeTmdbIsPerson && currentMediaData) {
                tmdbNavStack.push({ type: 'media', data: currentMediaData, seasonNumber: activeSeasonNumber, seasonData: currentSeasonData });
            }

            resetTmdbModalScroll(modalWrap);
            resetMediaState(modalWrap);
            const loadGeneration = mediaRenderGeneration;
            const loadingEl = modalWrap.querySelector('#sfx-tmdb-loading');
            const loadingTextEl = modalWrap.querySelector('#sfx-tmdb-loading-text');
            const contentEl = modalWrap.querySelector('#sfx-tmdb-content');
            const personViewEl = modalWrap.querySelector('#sfx-tmdb-person-view');
            const emptyEl = modalWrap.querySelector('#sfx-tmdb-empty');

            loadingTextEl.textContent = 'Fetching details...';
            loadingEl.style.display = 'flex';
            contentEl.style.display = 'none';
            personViewEl.style.display = 'none';
            emptyEl.style.display = 'none';

            updateTmdbBackBtn();

            try {
                const mediaData = await fetchTmdbMediaById(mediaId, mediaType);
                if (mediaRenderGeneration !== loadGeneration) return;
                if (!mediaData) {
                    loadingEl.style.display = 'none';
                    modalWrap.classList.remove('sfx-loading');
                    emptyEl.style.display = 'flex';
                    return;
                }
                renderMediaView(mediaData, false, { seasonNumber: null, seasonData: null });
            } catch (err) {
                if (mediaRenderGeneration !== loadGeneration) return;
                console.error('TMDB load media error:', err);
                loadingEl.style.display = 'none';
                modalWrap.classList.remove('sfx-loading');
                emptyEl.style.display = 'flex';
            }
        }

        function renderMediaView(data, pushToStack = false, viewOptions = {}) {
            const modalWrap = createTmdbModal();
            stopTmdbMedia();

            if (pushToStack) {
                if (activeTmdbIsPerson && currentPersonData) {
                    tmdbNavStack.push({ type: 'person', data: currentPersonData });
                } else if (!activeTmdbIsPerson && currentMediaData) {
                    tmdbNavStack.push({
                        type: 'media',
                        data: currentMediaData,
                        seasonNumber: activeSeasonNumber,
                        seasonData: currentSeasonData
                    });
                }
            }

            resetMediaState(modalWrap);

            activeTmdbIsPerson = false;
            currentMediaData = data;
            const renderGeneration = mediaRenderGeneration;
            const isCurrent = () => mediaRenderGeneration === renderGeneration &&
                !activeTmdbIsPerson && currentMediaData === data;

            const isMovie = data._mediaType === 'movie';
            const isTv = !isMovie;
            const regularSeasons = isTv ? getRegularSeasons(data) : [];
            const requestedSeason = (viewOptions && viewOptions.seasonNumber != null) ? Number(viewOptions.seasonNumber) : null;
            const matchedSeasonSummary = (isTv && requestedSeason != null && regularSeasons.length > 1)
                ? regularSeasons.find(s => s.season_number === requestedSeason) || null
                : null;
            activeSeasonNumber = matchedSeasonSummary ? matchedSeasonSummary.season_number : null;
            currentSeasonData = activeSeasonNumber !== null
                ? (viewOptions.seasonData || data[`season/${activeSeasonNumber}`] || null)
                : null;

            const baseTitle = data.name || data.title || activeDramaName;
            const seasonLabel = activeSeasonNumber !== null
                ? (currentSeasonData?.name || matchedSeasonSummary?.name || `Season ${activeSeasonNumber}`)
                : '';
            const title = (activeSeasonNumber !== null && seasonLabel)
                ? (seasonLabel.toLowerCase().startsWith(baseTitle.toLowerCase()) ? seasonLabel : `${baseTitle} - ${seasonLabel}`)
                : baseTitle;
            const releaseDate = activeSeasonNumber !== null
                ? (currentSeasonData?.air_date || matchedSeasonSummary?.air_date || data.first_air_date || '')
                : (data.first_air_date || data.release_date || '');
            const year = releaseDate ? releaseDate.slice(0, 4) : (data._searchedYear || '');
            const effectivePosterPath = activeSeasonNumber !== null
                ? (currentSeasonData?.poster_path || matchedSeasonSummary?.poster_path || data.poster_path)
                : data.poster_path;
            const effectiveEpisodeCount = activeSeasonNumber !== null
                ? ((Array.isArray(currentSeasonData?.episodes) && currentSeasonData.episodes.length) || matchedSeasonSummary?.episode_count || null)
                : (data.number_of_episodes || null);
            const effectiveVoteAvg = activeSeasonNumber !== null
                ? ((Number.isFinite(currentSeasonData?.vote_average) && currentSeasonData.vote_average > 0)
                    ? currentSeasonData.vote_average
                    : ((Number.isFinite(matchedSeasonSummary?.vote_average) && matchedSeasonSummary.vote_average > 0)
                        ? matchedSeasonSummary.vote_average
                        : data.vote_average))
                : data.vote_average;
            const effectiveVideos = (activeSeasonNumber !== null && Array.isArray(currentSeasonData?.videos?.results) && currentSeasonData.videos.results.length > 0)
                ? currentSeasonData.videos.results
                : (data.videos && data.videos.results);
            const effectiveCast = (activeSeasonNumber !== null && Array.isArray(currentSeasonData?.credits?.cast) && currentSeasonData.credits.cast.length > 0)
                ? currentSeasonData.credits.cast
                : ((data.credits && data.credits.cast) ? data.credits.cast : []);

            modalWrap.classList.remove('sfx-actor-mode', 'sfx-header-scrolled');
            updateTmdbBackBtn();

            // Top Sticky Header Elements
            const titleTextEl = modalWrap.querySelector('.sfx-tmdb-title-text');
            const yearEl = modalWrap.querySelector('#sfx-tmdb-year');
            const headerMediaThumb = modalWrap.querySelector('#sfx-header-media-thumb');

            titleTextEl.textContent = title;
            titleTextEl.title = 'Click to copy title';
            if (year) {
                yearEl.textContent = `(${year})`;
                activeTmdbCopyText = `${title} (${year})`;
            } else {
                yearEl.textContent = '';
                activeTmdbCopyText = title;
            }

            if (headerMediaThumb) {
                headerMediaThumb.innerHTML = '';
                if (effectivePosterPath) {
                    const thumbImg = new Image();
                    const thumbUrl = `https://image.tmdb.org/t/p/w92${effectivePosterPath}`;
                    thumbImg.onload = () => {
                        if (isCurrent()) {
                            headerMediaThumb.innerHTML = `<img src="${thumbUrl}" alt="${escapeHtml(title)}" />`;
                        }
                    };
                    thumbImg.src = thumbUrl;
                }
            }

            // Container visibility
            const loadingEl = modalWrap.querySelector('#sfx-tmdb-loading');
            const contentEl = modalWrap.querySelector('#sfx-tmdb-content');
            const personViewEl = modalWrap.querySelector('#sfx-tmdb-person-view');
            const emptyEl = modalWrap.querySelector('#sfx-tmdb-empty');
            const sinflixMsg = modalWrap.querySelector('#sfx-tmdb-sinflix-msg');

            loadingEl.style.display = 'none';
            modalWrap.classList.remove('sfx-loading');
            personViewEl.style.display = 'none';
            emptyEl.style.display = 'none';
            contentEl.style.display = 'flex';
            if (sinflixMsg) sinflixMsg.style.display = 'none';

            // Dynamic artwork-adaptive palette & full-bleed Apple TV hero canvas
            const ambientBg = modalWrap.querySelector('#sfx-tmdb-ambient-bg');
            if (ambientBg) {
                ambientBg.style.backgroundImage = 'none';
                ambientBg.classList.remove('sfx-active', 'sfx-poster-fallback-bg');
            }

            // 1. Hero Card Backdrop Artwork & Poster (preloaded so previous drama's image never flashes)
            const heroCard = modalWrap.querySelector('#sfx-media-hero-card');
            if (heroCard) heroCard.style.backgroundImage = 'none';
            const heroBg = modalWrap.querySelector('#sfx-media-hero-bg');
            const backdropPath = data.backdrop_path || (data.images && data.images.backdrops && data.images.backdrops[0] && data.images.backdrops[0].file_path);

            // Extract dominant artwork palette from poster (or backdrop fallback) for Apple Music / TV color adaptation
            const paletteSource = effectivePosterPath
                ? `https://image.tmdb.org/t/p/w185${effectivePosterPath}`
                : (backdropPath ? `https://image.tmdb.org/t/p/w300${backdropPath}` : '');
            if (paletteSource) {
                extractArtworkPalette(paletteSource).then(palette => {
                    if (isCurrent()) applyModalPalette(modalWrap, palette);
                });
            }

            if (heroBg) {
                heroBg.style.backgroundImage = 'none';
                if (backdropPath) {
                    const bgUrl = `https://image.tmdb.org/t/p/w1280${backdropPath}`;
                    const bgPreload = new Image();
                    bgPreload.onload = () => {
                        if (isCurrent()) {
                            heroBg.style.backgroundImage = `url("${bgUrl}")`;
                            if (ambientBg) {
                                ambientBg.style.backgroundImage = `url("${bgUrl}")`;
                                ambientBg.classList.remove('sfx-poster-fallback-bg');
                                ambientBg.classList.add('sfx-active');
                            }
                        }
                    };
                    bgPreload.src = bgUrl;
                } else if (effectivePosterPath && ambientBg) {
                    const fallbackUrl = `https://image.tmdb.org/t/p/w780${effectivePosterPath}`;
                    const fbPreload = new Image();
                    fbPreload.onload = () => {
                        if (isCurrent()) {
                            ambientBg.style.backgroundImage = `url("${fallbackUrl}")`;
                            ambientBg.classList.add('sfx-active', 'sfx-poster-fallback-bg');
                        }
                    };
                    fbPreload.src = fallbackUrl;
                }
            } else if (heroCard) {
                if (backdropPath) {
                    const bgUrl = `https://image.tmdb.org/t/p/w1280${backdropPath}`;
                    const bgPreload = new Image();
                    bgPreload.onload = () => {
                        if (isCurrent()) {
                            heroCard.style.backgroundImage = `url("${bgUrl}")`;
                        }
                    };
                    bgPreload.src = bgUrl;
                }
            }

            const posterWrapEl = modalWrap.querySelector('.sfx-media-poster-wrap');
            const posterImg = modalWrap.querySelector('#sfx-media-poster-img');
            if (posterWrapEl) {
                posterWrapEl.classList.remove('sfx-img-empty');
                posterWrapEl.classList.toggle('sfx-img-skeleton', Boolean(effectivePosterPath));
                if (!effectivePosterPath) posterWrapEl.classList.add('sfx-img-empty');
            }
            if (posterImg) {
                posterImg.removeAttribute('src');
                posterImg.alt = '';
                posterImg.style.display = 'none';
                posterImg.classList.remove('sfx-img-loaded');
                if (effectivePosterPath) {
                    const posterUrl = `https://image.tmdb.org/t/p/w500${effectivePosterPath}`;
                    const pPreload = new Image();
                    pPreload.onload = () => {
                        if (isCurrent()) {
                            posterImg.src = posterUrl;
                            posterImg.style.display = 'block';
                            if (posterWrapEl) {
                                posterWrapEl.classList.remove('sfx-img-skeleton', 'sfx-img-empty');
                            }
                            requestAnimationFrame(() => posterImg.classList.add('sfx-img-loaded'));
                        }
                    };
                    pPreload.onerror = () => {
                        if (isCurrent() && posterWrapEl) {
                            posterWrapEl.classList.remove('sfx-img-skeleton');
                            posterWrapEl.classList.add('sfx-img-empty');
                        }
                    };
                    pPreload.src = posterUrl;
                }
            }

            // Hero Title & Year
            const heroTitleEl = modalWrap.querySelector('#sfx-media-hero-title');
            const heroYearEl = modalWrap.querySelector('#sfx-media-hero-year');
            if (heroTitleEl) {
                heroTitleEl.textContent = title;
                heroTitleEl.title = 'Click to copy title';
            }
            if (heroYearEl) {
                heroYearEl.textContent = year;
            }

            // Genre line and compact metadata chips, matching the preview prototype.
            const metaLineEl = modalWrap.querySelector('#sfx-media-meta-line');
            if (metaLineEl) {
                const metaParts = [];
                if (activeSeasonNumber !== null && seasonLabel) {
                    metaParts.push(seasonLabel);
                }
                if (effectiveEpisodeCount) {
                    metaParts.push(`${effectiveEpisodeCount} eps`);
                } else if (data.runtime) {
                    const hrs = Math.floor(data.runtime / 60);
                    const mins = data.runtime % 60;
                    metaParts.push(hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`);
                }
                if (data.status) {
                    metaParts.push(data.status);
                }
                if (data.original_language === 'ko') metaParts.push(isMovie ? 'Korean movie' : 'K-Drama');
                const genres = (data.genres || []).map(g => escapeHtml(g.name)).join(' · ');
                metaLineEl.innerHTML = `<div>${genres}</div><div class="sfx-media-chips">${metaParts.map(p => `<span>${escapeHtml(p)}</span>`).join('')}</div>`;
            }

            // 2. TMDB User Score (hidden when TMDB has no score or votes)
            const userScoreBar = modalWrap.querySelector('#sfx-user-score-bar');
            const userScoreVal = modalWrap.querySelector('#sfx-user-score-val');
            const tmdbCard = modalWrap.querySelector('#sfx-tmdb-tmdb-card');
            if (tmdbCard) {
                tmdbCard.href = activeSeasonNumber !== null
                    ? `https://www.themoviedb.org/tv/${data.id}/season/${activeSeasonNumber}`
                    : `https://www.themoviedb.org/${data._mediaType || 'tv'}/${data.id}`;
            }
            const hasTmdbScore = Number.isFinite(effectiveVoteAvg) && effectiveVoteAvg > 0 &&
                effectiveVoteAvg <= 10 && data.vote_count !== 0;
            setBadgeVisible(tmdbCard, hasTmdbScore);
            if (hasTmdbScore) {
                const scorePercent = Math.round(effectiveVoteAvg * 10);
                if (userScoreVal) {
                    userScoreVal.innerHTML = `${scorePercent}<span class="sfx-score-pct">%</span>`;
                }
                if (userScoreBar) {
                    userScoreBar.setAttribute('stroke-dasharray', `${scorePercent}, 100`);
                    let strokeColor = '#db2360';
                    if (scorePercent >= 70) {
                        strokeColor = '#21d07a';
                    } else if (scorePercent >= 40) {
                        strokeColor = '#d2d531';
                    }
                    userScoreBar.style.stroke = strokeColor;
                }
            }

            // 3. Play Trailer Button (opens Trailer Popup Modal), Trailers & Videos Shelf, & MDL Prefetch
            const sortedVideos = collectSortedVideos(effectiveVideos);
            const trailer = findBestTrailer(effectiveVideos);
            const playTrailerBtn = modalWrap.querySelector('#sfx-play-trailer-btn');
            if (playTrailerBtn) {
                if (trailer && trailer.key) {
                    playTrailerBtn.style.display = 'inline-flex';
                    playTrailerBtn.onclick = (e) => {
                        e.stopPropagation();
                        openTmdbTrailerModal(trailer.key, trailer.name || title);
                    };
                } else {
                    playTrailerBtn.style.display = 'none';
                }
            }

            const trailersSection = modalWrap.querySelector('#sfx-tmdb-trailers-section');
            const trailersHeading = modalWrap.querySelector('#sfx-trailers-heading');
            const trailersCount = modalWrap.querySelector('#sfx-trailers-count');
            const trailersList = modalWrap.querySelector('#sfx-tmdb-trailers-list');
            if (trailersSection && trailersList) {
                if (sortedVideos.length > 0) {
                    const allTrailers = sortedVideos.every(v => String(v.type || '').toLowerCase() === 'trailer');
                    if (trailersHeading) trailersHeading.textContent = allTrailers ? 'Trailers' : 'Trailers & Videos';
                    if (trailersCount) trailersCount.textContent = `(${sortedVideos.length})`;
                    trailersList.innerHTML = sortedVideos.map(v => {
                        const vKey = encodeURIComponent(v.key);
                        const vTitle = v.name || `${title} ${v.type || 'Trailer'}`;
                        const vType = v.type || 'Video';
                        const pubYear = v.published_at ? String(v.published_at).slice(0, 4) : '';
                        const metaParts = [v.official ? 'Official' : null, vType, pubYear || null].filter(Boolean);
                        return `
                            <div class="sfx-trailer-card" role="button" tabindex="0" data-video-key="${escapeHtml(v.key)}" data-video-title="${escapeHtml(vTitle)}" title="${escapeHtml(vTitle)}">
                                <div class="sfx-trailer-thumb-wrap">
                                    <img class="sfx-trailer-thumb" src="https://i.ytimg.com/vi/${vKey}/hqdefault.jpg" alt="" loading="lazy" />
                                    <span class="sfx-trailer-type-pill">${escapeHtml(vType)}</span>
                                    <span class="sfx-trailer-play-badge" aria-hidden="true">
                                        <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
                                    </span>
                                </div>
                                <div class="sfx-trailer-info">
                                    <span class="sfx-trailer-title">${escapeHtml(vTitle)}</span>
                                    <span class="sfx-trailer-meta">${escapeHtml(metaParts.join(' · '))}</span>
                                </div>
                            </div>
                        `;
                    }).join('');
                    bindSkeletonImages(trailersList, '.sfx-trailer-thumb');
                    trailersList.querySelectorAll('.sfx-trailer-thumb').forEach(img => {
                        img.addEventListener('error', function onThumbErr() {
                            img.removeEventListener('error', onThumbErr);
                            if (img.src.includes('/hqdefault.jpg')) {
                                img.src = img.src.replace('/hqdefault.jpg', '/mqdefault.jpg');
                            }
                        });
                    });
                    trailersList.querySelectorAll('.sfx-trailer-card').forEach(card => {
                        card.addEventListener('click', (e) => {
                            e.stopPropagation();
                            openTmdbTrailerModal(card.getAttribute('data-video-key'), card.getAttribute('data-video-title'));
                        });
                    });
                    trailersSection.style.display = 'block';
                } else {
                    trailersList.innerHTML = '';
                    trailersSection.style.display = 'none';
                }
            }

            // Background prefetch MyDramaList direct link for instant copy / visit
            const mdlPrefetchTitle = data.name || data.title || title;
            let mdlPrefetchYear = (data.first_air_date || data.release_date || '').slice(0, 4);
            if (!mdlPrefetchYear && mdlPrefetchTitle) {
                const ym = String(mdlPrefetchTitle).match(/\b(19\d\d|20\d\d)\b/);
                if (ym) mdlPrefetchYear = ym[1];
            }
            resolveMdlDrama(mdlPrefetchTitle, mdlPrefetchYear, data.id, data).catch(() => {});

            // Update MyDramaList menu items based on whether this is a multi-season TV show
            const heroMdlCopy = modalWrap.querySelector('#sfx-hero-mdl-copy');
            const heroMdlVisit = modalWrap.querySelector('#sfx-hero-mdl-visit');
            const isMultiSeason = isMultiSeasonTv(data);
            const visibleCopy = modalWrap.querySelector('#sfx-view-copy');
            visibleCopy.setAttribute('aria-disabled', String(isMultiSeason));
            visibleCopy.title = isMultiSeason ? 'Choose the exact season on MyDramaList before copying its link' : 'Copy MyDramaList link';
            if (heroMdlCopy) {
                if (isMultiSeason) {
                    heroMdlCopy.classList.add('sfx-disabled');
                    heroMdlCopy.style.opacity = '0.45';
                    heroMdlCopy.title = 'Copy disabled for multi-season TV shows (separate MDL entries per season)';
                } else {
                    heroMdlCopy.classList.remove('sfx-disabled');
                    heroMdlCopy.style.opacity = '1';
                    heroMdlCopy.title = 'Copy drama link';
                }
            }
            if (heroMdlVisit) {
                if (isMultiSeason) {
                    heroMdlVisit.title = 'Search on MyDramaList in popup';
                } else {
                    heroMdlVisit.title = 'Visit site in popup';
                }
            }

            // 4. Tagline
            const taglineEl = modalWrap.querySelector('#sfx-media-tagline');
            if (taglineEl) {
                if (data.tagline && data.tagline.trim()) {
                    taglineEl.textContent = `"${data.tagline.trim()}"`;
                    taglineEl.style.display = 'block';
                } else {
                    taglineEl.style.display = 'none';
                }
            }

            // 5. Overview & Full Synopsis Popup Modal
            const snippetEl = modalWrap.querySelector('#sfx-media-overview-snippet');
            const moreBtn = modalWrap.querySelector('#sfx-media-overview-more');
            const overviewText = (activeSeasonNumber !== null
                ? ((currentSeasonData?.overview || matchedSeasonSummary?.overview || data.overview || '').trim())
                : (data.overview ? data.overview.trim() : '')) || 'No overview available for this title.';
            modalWrap.querySelector('.sfx-overview-full').textContent = overviewText;
            const OVERVIEW_LIMIT = 240;

            if (overviewText.length > OVERVIEW_LIMIT) {
                const truncated = overviewText.slice(0, OVERVIEW_LIMIT).replace(/\s+\S*$/, '') + '...';
                if (snippetEl) snippetEl.textContent = truncated;
                if (moreBtn) {
                    moreBtn.style.display = 'inline';
                    moreBtn.onclick = (e) => {
                        e.stopPropagation();
                        const synopsisModal = modalWrap.querySelector('#sfx-tmdb-synopsis-modal');
                        const synopsisTitle = modalWrap.querySelector('#sfx-tmdb-synopsis-title');
                        const synopsisContent = modalWrap.querySelector('#sfx-tmdb-synopsis-content');
                        if (synopsisTitle) synopsisTitle.textContent = title;
                        if (synopsisContent) synopsisContent.textContent = overviewText;
                        if (synopsisModal) openTextPopup(synopsisModal);
                    };
                }
            } else {
                if (snippetEl) snippetEl.textContent = overviewText;
                if (moreBtn) moreBtn.style.display = 'none';
            }

            // 6. Creator / Director
            const crewEl = modalWrap.querySelector('#sfx-media-crew');
            if (crewEl) {
                let crewHtml = '';
                if (data.created_by && Array.isArray(data.created_by) && data.created_by.length > 0) {
                    crewHtml = data.created_by.map(c => `
                        <div class="sfx-crew-member">
                            <span class="sfx-crew-name">${escapeHtml(c.name)}</span>
                            <span class="sfx-crew-job">Creator</span>
                        </div>
                    `).join('');
                } else if (data.credits && data.credits.crew && Array.isArray(data.credits.crew) && data.credits.crew.length > 0) {
                    const directors = data.credits.crew.filter(c => c.job === 'Director');
                    if (directors.length > 0) {
                        crewHtml = directors.map(d => `
                            <div class="sfx-crew-member">
                                <span class="sfx-crew-name">${escapeHtml(d.name)}</span>
                                <span class="sfx-crew-job">Director</span>
                            </div>
                        `).join('');
                    }
                }
                crewEl.innerHTML = crewHtml;
                crewEl.style.display = crewHtml ? 'flex' : 'none';
            }

            // Full-window metadata uses real values only; keep all existing fields plus original title, networks, seasons.
            const detailRows = [];
            const originalTitle = data.original_name || data.original_title || '';
            if (originalTitle && originalTitle !== title) detailRows.push(['Original title', originalTitle]);
            const directors = ((data.credits && data.credits.crew) || []).filter(c => c.job === 'Director').map(c => c.name);
            const creators = (data.created_by || []).map(c => c.name);
            if (directors.length) detailRows.push(['Director', directors.join(', ')]);
            else if (creators.length) detailRows.push(['Creator', creators.join(', ')]);
            if (data.genres && data.genres.length) detailRows.push(['Genres', data.genres.map(g => g.name).join(', ')]);
            if (Array.isArray(data.networks) && data.networks.length) {
                const netNames = data.networks.map(n => n && n.name).filter(Boolean);
                if (netNames.length) detailRows.push(['Network', netNames.join(', ')]);
            }
            if (activeSeasonNumber !== null && seasonLabel) {
                detailRows.push(['Season', seasonLabel]);
            } else if (data.number_of_seasons) {
                detailRows.push(['Seasons', String(data.number_of_seasons)]);
            }
            if (effectiveEpisodeCount) detailRows.push(['Episodes', String(effectiveEpisodeCount)]);
            if (data.runtime) detailRows.push(['Runtime', `${data.runtime} min`]);
            if (data.status) detailRows.push(['Status', data.status]);
            if (releaseDate) detailRows.push([isMovie ? 'Released' : 'First aired', releaseDate]);
            const detailSection = modalWrap.querySelector('#sfx-view-details-section');
            detailSection.querySelector('dl').innerHTML = detailRows.map(([key, value]) => `<div><dt>${escapeHtml(key)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('');
            detailSection.style.display = detailRows.length ? 'block' : 'none';

            // 7. Cast & Crew, with rounded portraits and initials when no photo is available.
            const castSection = modalWrap.querySelector('#sfx-tmdb-cast-section');
            const castListEl = modalWrap.querySelector('#sfx-tmdb-cast-list');
            const cast = effectiveCast;
            if (cast.length > 0) {
                const topCast = cast.slice(0, 18);
                castListEl.innerHTML = topCast.map(c => {
                    const photoUrl = c.profile_path ? `https://image.tmdb.org/t/p/w185${c.profile_path}` : '';
                    const initials = getInitials(c.name);
                    const initialsBg = getInitialsBg(c.name);
                    const avatarTag = photoUrl
                        ? `<img class="sfx-tmdb-cast-photo" src="${photoUrl}" alt="" loading="lazy" />`
                        : `<div class="sfx-tmdb-cast-photo" style="background: ${initialsBg};">${initials}</div>`;
                    return `
                        <div class="sfx-tmdb-cast-item" role="button" tabindex="0" data-person-id="${c.id}" data-person-name="${escapeHtml(c.name)}" title="${escapeHtml(c.name)} as ${escapeHtml(c.character || 'Cast')}">
                            ${avatarTag}
                            <span class="sfx-tmdb-cast-name">${escapeHtml(c.name)}</span>
                            <span class="sfx-tmdb-cast-char">${escapeHtml(c.character || '')}</span>
                        </div>
                    `;
                }).join('');
                castListEl.querySelectorAll('img.sfx-tmdb-cast-photo').forEach(img => {
                    img.classList.add('sfx-lazy-img');
                    if (img.complete && img.naturalWidth > 0) img.classList.add('sfx-img-loaded');
                    else {
                        img.classList.add('sfx-img-skeleton');
                        img.addEventListener('load', () => {
                            img.classList.remove('sfx-img-skeleton');
                            img.classList.add('sfx-img-loaded');
                        }, { once: true });
                        img.addEventListener('error', () => img.classList.remove('sfx-img-skeleton'), { once: true });
                    }
                });

                castListEl.querySelectorAll('.sfx-tmdb-cast-item').forEach(item => {
                    item.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const personId = item.getAttribute('data-person-id');
                        const personName = item.getAttribute('data-person-name');
                        loadAndRenderPersonView(personId, personName);
                    });
                });

                castSection.style.display = 'block';
            } else {
                castSection.style.display = 'none';
            }

            // 7b. Seasons Section (Under Cast & Crew, only if drama has more than Season 1)
            const seasonsSection = modalWrap.querySelector('#sfx-tmdb-seasons-section');
            const seasonsListEl = modalWrap.querySelector('#sfx-tmdb-seasons-list');
            const seasonsCountEl = modalWrap.querySelector('#sfx-season-count');

            if (isTv && regularSeasons.length > 1) {
                if (seasonsCountEl) seasonsCountEl.textContent = `(${regularSeasons.length} Seasons)`;
                seasonsListEl.innerHTML = regularSeasons.map(s => {
                    const isCurrentSeason = activeSeasonNumber !== null && s.season_number === activeSeasonNumber;
                    const posterUrl = s.poster_path ? `https://image.tmdb.org/t/p/w342${s.poster_path}` : (data.poster_path ? `https://image.tmdb.org/t/p/w342${data.poster_path}` : '');
                    const seasonYear = s.air_date ? s.air_date.slice(0, 4) : '';
                    const epText = s.episode_count ? `${s.episode_count} eps` : '';
                    const metaStr = [seasonYear, epText].filter(Boolean).join(' · ');
                    const posterInner = posterUrl
                        ? `<img class="sfx-season-poster" src="${posterUrl}" alt="" loading="lazy" />`
                        : `<div class="sfx-season-poster-fallback">📺</div>`;
                    const badge = (typeof s.vote_average === 'number' && s.vote_average > 0)
                        ? `<div class="sfx-season-badge">★ ${s.vote_average.toFixed(1)}</div>`
                        : '';
                    const currentBadge = isCurrentSeason ? `<div class="sfx-season-current-badge">Viewing</div>` : '';
                    return `
                        <div class="sfx-season-card${isCurrentSeason ? ' sfx-season-current' : ''}" role="button" tabindex="0" data-season-num="${s.season_number}" title="${escapeHtml(s.name || `Season ${s.season_number}`)}${s.overview ? `\n\n${escapeHtml(s.overview)}` : ''}">
                            <div class="sfx-season-poster-wrap">
                                ${posterInner}
                                ${badge}
                                ${currentBadge}
                            </div>
                            <span class="sfx-season-title">${escapeHtml(s.name || `Season ${s.season_number}`)}</span>
                            <span class="sfx-season-meta">${escapeHtml(metaStr)}</span>
                        </div>
                    `;
                }).join('');
                bindSkeletonImages(seasonsListEl, '.sfx-season-poster');
                seasonsSection.style.display = 'block';
            } else {
                if (seasonsSection) seasonsSection.style.display = 'none';
            }

            // 8. Images Gallery (Moved UNDER Cast / Seasons)
            const gallerySection = modalWrap.querySelector('#sfx-tmdb-images-section');
            const galleryEl = modalWrap.querySelector('#sfx-tmdb-gallery');
            const backdrops = (data.images && data.images.backdrops) ? data.images.backdrops : [];
            const imagesToShow = [];
            const seenFilePaths = new Set();

            for (const b of backdrops) {
                if (b.file_path && !seenFilePaths.has(b.file_path) && imagesToShow.length < 20) {
                    seenFilePaths.add(b.file_path);
                    imagesToShow.push({
                        url: `https://image.tmdb.org/t/p/w780${b.file_path}`,
                        fullUrl: `https://image.tmdb.org/t/p/w1280${b.file_path}`,
                        title: title
                    });
                }
            }
            if (imagesToShow.length === 0 && data.backdrop_path && !seenFilePaths.has(data.backdrop_path)) {
                imagesToShow.push({
                    url: `https://image.tmdb.org/t/p/w780${data.backdrop_path}`,
                    fullUrl: `https://image.tmdb.org/t/p/w1280${data.backdrop_path}`,
                    title: title
                });
            }

            if (imagesToShow.length > 0) {
                galleryEl.innerHTML = imagesToShow.map((imgItem, idx) => `
                    <button class="sfx-gallery-button" data-img-idx="${idx}" type="button" aria-label="View image ${idx + 1} of ${escapeHtml(title)}" aria-haspopup="dialog"><img src="${imgItem.url}" alt="" loading="lazy" /></button>
                `).join('');
                bindSkeletonImages(galleryEl, 'img');

                galleryEl.querySelectorAll('.sfx-gallery-button').forEach(imgEl => {
                    imgEl.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const idx = parseInt(imgEl.getAttribute('data-img-idx'), 10) || 0;
                        openImageLightbox(imagesToShow, idx);
                    });
                });

                gallerySection.style.display = 'block';
            } else {
                gallerySection.style.display = 'none';
            }

            // 8a. Episode Guide Section (After Images Section)
            const episodesSection = modalWrap.querySelector('#sfx-tmdb-episodes-section');
            const episodesListEl = modalWrap.querySelector('#sfx-tmdb-episodes-list');
            const episodesCountEl = modalWrap.querySelector('#sfx-episodes-count');
            const episodesSelectorEl = modalWrap.querySelector('#sfx-episodes-season-selector');

            if (isTv && regularSeasons.length > 0) {
                let currentEpSeasonNum = activeSeasonNumber !== null ? activeSeasonNumber : regularSeasons[0].season_number;
                const cachedSeasonEpisodes = {};

                // Pre-cache active season episodes if already fetched
                if (activeSeasonNumber !== null && Array.isArray(currentSeasonData?.episodes)) {
                    cachedSeasonEpisodes[activeSeasonNumber] = currentSeasonData.episodes;
                }
                const primarySeasonKey = `season/${currentEpSeasonNum}`;
                if (!cachedSeasonEpisodes[currentEpSeasonNum] && data[primarySeasonKey] && data[primarySeasonKey].episodes) {
                    cachedSeasonEpisodes[currentEpSeasonNum] = data[primarySeasonKey].episodes;
                }

                // Render Season Selector only in All Seasons view when > 1 regular season
                if (activeSeasonNumber === null && regularSeasons.length > 1) {
                    episodesSelectorEl.innerHTML = regularSeasons.map(s => `
                        <button class="sfx-season-pill ${s.season_number === currentEpSeasonNum ? 'sfx-active' : ''}" data-season-num="${s.season_number}">
                            ${escapeHtml(s.name || `Season ${s.season_number}`)}
                        </button>
                    `).join('');
                    episodesSelectorEl.style.display = 'flex';

                    episodesSelectorEl.querySelectorAll('.sfx-season-pill').forEach(pill => {
                        pill.addEventListener('click', async (e) => {
                            e.stopPropagation();
                            const sNum = parseInt(pill.getAttribute('data-season-num'), 10);
                            if (sNum && sNum !== currentEpSeasonNum) {
                                currentEpSeasonNum = sNum;
                                episodesSelectorEl.querySelectorAll('.sfx-season-pill').forEach(p => {
                                    p.classList.toggle('sfx-active', parseInt(p.getAttribute('data-season-num'), 10) === currentEpSeasonNum);
                                });
                                await loadAndRenderEpisodes(currentEpSeasonNum);
                            }
                        });
                    });
                } else {
                    episodesSelectorEl.style.display = 'none';
                    episodesSelectorEl.innerHTML = '';
                }

                async function loadAndRenderEpisodes(seasonNum) {
                    let epList = cachedSeasonEpisodes[seasonNum];
                    if (!epList) {
                        episodesListEl.innerHTML = `<div class="sfx-episodes-loading">${createAppleSpinner(18)}<span>Loading episodes\u2026</span></div>`;
                        try {
                            const seasonData = await fetchTmdbSeason(data.id, seasonNum);
                            if (seasonData && seasonData.episodes) {
                                epList = seasonData.episodes;
                                cachedSeasonEpisodes[seasonNum] = epList;
                            }
                        } catch (err) {
                            console.warn('Failed to load season episodes:', err);
                        }
                    }

                    if (!isCurrent()) return;
                    if (!epList || epList.length === 0) {
                        if (episodesCountEl) episodesCountEl.textContent = '(0 Episodes)';
                        episodesListEl.innerHTML = '<div class="sfx-episodes-empty">No episode information available.</div>';
                        return;
                    }

                    if (episodesCountEl) episodesCountEl.textContent = `(${epList.length} Episodes)`;

                    const sObj = regularSeasons.find(s => s.season_number === seasonNum);
                    const sName = sObj ? (sObj.name || `Season ${seasonNum}`) : `Season ${seasonNum}`;

                    episodesListEl.innerHTML = epList.map((ep, idx) => {
                        const epNum = ep.episode_number || (idx + 1);
                        const epName = ep.name || `Episode ${epNum}`;
                        const epDate = ep.air_date ? formatTmdbDate(ep.air_date) : '';
                        const epRuntime = ep.runtime ? `${ep.runtime}m` : '';
                        const epMeta = [epDate, epRuntime].filter(Boolean).join(' · ');
                        const stillUrl = ep.still_path
                            ? `https://image.tmdb.org/t/p/w500${ep.still_path}`
                            : (data.backdrop_path ? `https://image.tmdb.org/t/p/w500${data.backdrop_path}` : '');
                        const scoreBadge = (typeof ep.vote_average === 'number' && ep.vote_average > 0)
                            ? `<div class="sfx-ep-badge-rating">★ ${ep.vote_average.toFixed(1)}</div>`
                            : '';
                        const runtimeBadge = epRuntime
                            ? `<div class="sfx-ep-badge-runtime">${epRuntime}</div>`
                            : '';
                        const epOverview = ep.overview ? escapeHtml(ep.overview) : 'No description available for this episode.';

                        const stillInner = stillUrl
                            ? `<img class="sfx-ep-still" src="${stillUrl}" alt="" loading="lazy" />`
                            : `<div class="sfx-ep-still-fallback"><span>EP ${epNum}</span></div>`;

                        return `
                            <div class="sfx-episode-card" data-ep-idx="${idx}" tabindex="0" role="button" title="${escapeHtml(epName)}">
                                <div class="sfx-ep-still-wrap">
                                    ${stillInner}
                                    <div class="sfx-ep-badge-num">EP ${epNum}</div>
                                    ${runtimeBadge}
                                    ${scoreBadge}
                                </div>
                                <div class="sfx-ep-info">
                                    <span class="sfx-ep-title">${escapeHtml(epNum)}. ${escapeHtml(epName)}</span>
                                    ${epMeta ? `<span class="sfx-ep-meta">${escapeHtml(epMeta)}</span>` : ''}
                                    <p class="sfx-ep-desc">${epOverview}</p>
                                </div>
                            </div>
                        `;
                    }).join('');
                    bindSkeletonImages(episodesListEl, '.sfx-ep-still');

                    episodesListEl.querySelectorAll('.sfx-episode-card').forEach(card => {
                        card.addEventListener('click', (e) => {
                            e.stopPropagation();
                            const idx = parseInt(card.getAttribute('data-ep-idx'), 10) || 0;
                            openEpisodeDetailModal(epList, idx, sName);
                        });
                    });
                }

                // Initial load of primary season episodes
                loadAndRenderEpisodes(currentEpSeasonNum);
                episodesSection.style.display = 'block';

                // Wire season cards in Seasons section to open that season cleanly at the top (never jumping to Images)
                modalWrap.querySelectorAll('.sfx-season-card').forEach(sCard => {
                    sCard.style.cursor = 'pointer';
                    sCard.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const targetSeason = parseInt(sCard.getAttribute('data-season-num'), 10);
                        if (!targetSeason) return;
                        if (targetSeason === activeSeasonNumber) {
                            const scrollLayer = modalWrap.querySelector('#sfx-tmdb-scroll-layer');
                            if (scrollLayer) scrollLayer.scrollTo({ top: 0, behavior: 'smooth' });
                            return;
                        }
                        openSeasonView(data, targetSeason, true);
                    });
                });
            } else {
                if (episodesSection) episodesSection.style.display = 'none';
            }

            // 8b. Recommendations / Suggestions Section (After Image Section, Korean only)
            const recsSection = modalWrap.querySelector('#sfx-tmdb-recommendations-section');
            const recsListEl = modalWrap.querySelector('#sfx-tmdb-recs-list');
            const recsCountEl = modalWrap.querySelector('#sfx-rec-count');

            const rawRecs = (data.recommendations && data.recommendations.results) || [];
            const rawSimilar = (data.similar && data.similar.results) || [];
            const combinedRecs = [...rawRecs, ...rawSimilar];
            const seenRecIds = new Set();
            const filteredRecs = [];

            for (const item of combinedRecs) {
                if (!item || !item.id || seenRecIds.has(item.id) || item.id === data.id) continue;
                seenRecIds.add(item.id);
                const lang = item.original_language;
                // Suggestions MUST be Korean ('ko') only - no English or other language contents
                if (lang === 'ko') {
                    if (item.poster_path) {
                        filteredRecs.push(item);
                    }
                }
            }

            if (filteredRecs.length > 0) {
                const displayRecs = filteredRecs.slice(0, 20);
                if (recsCountEl) recsCountEl.textContent = `(${displayRecs.length})`;
                recsListEl.innerHTML = displayRecs.map(r => {
                    const posterUrl = `https://image.tmdb.org/t/p/w342${r.poster_path}`;
                    const recTitle = r.name || r.title || 'Untitled';
                    const recDate = r.first_air_date || r.release_date || '';
                    const recYear = recDate ? recDate.slice(0, 4) : '';
                    const langLabel = 'KR';
                    const scoreBadge = (typeof r.vote_average === 'number' && r.vote_average > 0)
                        ? `<div class="sfx-rec-score-badge">${Math.round(r.vote_average * 10)}%</div>`
                        : '';
                    const recMediaType = r.media_type || (r.first_air_date ? 'tv' : 'movie');

                    return `
                        <div class="sfx-rec-card" data-rec-id="${r.id}" data-media-type="${recMediaType}" title="${escapeHtml(recTitle)}${recYear ? ` (${recYear})` : ''}">
                            <div class="sfx-rec-poster-wrap">
                                <img class="sfx-rec-poster" src="${posterUrl}" alt="" loading="lazy" />
                                <div class="sfx-rec-lang-badge">${langLabel}</div>
                                ${scoreBadge}
                            </div>
                            <span class="sfx-rec-title">${escapeHtml(recTitle)}</span>
                            <span class="sfx-rec-meta">${escapeHtml(recYear)}</span>
                        </div>
                    `;
                }).join('');
                bindSkeletonImages(recsListEl, '.sfx-rec-poster');

                recsListEl.querySelectorAll('.sfx-rec-card').forEach(card => {
                    card.addEventListener('click', (e) => {
                        e.stopPropagation();
                        const recId = card.getAttribute('data-rec-id');
                        const recType = card.getAttribute('data-media-type');
                        loadMediaById(recId, recType);
                    });
                });

                recsSection.style.display = 'block';
            } else {
                if (recsSection) recsSection.style.display = 'none';
            }

            // Open actual listing links instead of scrolling to the title.
            const imdbId = (data.external_ids && data.external_ids.imdb_id) || data.imdb_id || null;
            renderDownloadOptions(data);

            // 10. Async Fetch RT and IMDb Ratings (Borderless Badges)
            const rtScoreEl = modalWrap.querySelector('#sfx-tmdb-rt-score');
            const rtSubvalEl = modalWrap.querySelector('#sfx-tmdb-rt-subval');
            const rtCard = modalWrap.querySelector('#sfx-tmdb-rt-card');
            const imdbScoreEl = modalWrap.querySelector('#sfx-tmdb-imdb-score');
            const imdbCard = modalWrap.querySelector('#sfx-tmdb-imdb-card');
            const searchCleanTitle = data._cleanName || title;

            // Extra metadata for RT matching
            const altTitles = [];
            if (data.alternative_titles) {
                const list = data.alternative_titles.results || data.alternative_titles.titles || [];
                list.forEach(item => {
                    if (item.title && !altTitles.includes(item.title)) {
                        altTitles.push(item.title);
                    }
                });
            }
            const topCastNames = (data.credits && data.credits.cast)
                ? data.credits.cast.slice(0, 5).map(c => c.name)
                : [];
            const extraRtData = {
                originalTitle: data.original_name || data.original_title || '',
                cleanName: searchCleanTitle,
                cast: topCastNames,
                altTitles: altTitles
            };

            if (rtCard) rtCard.href = `https://www.rottentomatoes.com/search?search=${encodeURIComponent(searchCleanTitle)}`;
            if (imdbCard) {
                if (imdbId) {
                    imdbCard.href = `https://www.imdb.com/title/${imdbId}/`;
                } else {
                    imdbCard.href = `https://www.imdb.com/find?q=${encodeURIComponent(searchCleanTitle)}`;
                }
            }

            setBadgeVisible(rtCard, false);
            setBadgeVisible(imdbCard, false);
            if (rtSubvalEl) rtSubvalEl.style.display = 'none';

            fetchRottenTomatoesRating(searchCleanTitle, year, isTv, imdbId, extraRtData).then(rtInfo => {
                if (!isCurrent() || !rtInfo) return;
                const validPercent = score => /^\d{1,3}(?:\.\d+)?%$/.test(String(score)) && parseFloat(score) <= 100;
                const critics = validPercent(rtInfo.tomatometer) ? rtInfo.tomatometer : null;
                const audience = validPercent(rtInfo.audience) ? rtInfo.audience : null;
                const main = critics || audience;
                if (!main) return;
                if (rtScoreEl) rtScoreEl.textContent = main;
                if (rtSubvalEl && critics && audience) {
                    rtSubvalEl.textContent = `🍿 ${audience}`;
                    rtSubvalEl.style.display = 'block';
                }
                if (rtCard && rtInfo.url) rtCard.href = rtInfo.url;
                setBadgeVisible(rtCard, true);
            }).catch(() => {});

            if (imdbId) {
                fetchImdbRating(imdbId).then(imdbInfo => {
                    if (!isCurrent() || !imdbInfo) return;
                    const rating = String(imdbInfo.rating ?? '').trim();
                    if (!/^\d+(?:\.\d+)?$/.test(rating) || Number(rating) <= 0 || Number(rating) > 10) return;
                    if (imdbScoreEl) imdbScoreEl.textContent = rating;
                    if (imdbCard && imdbInfo.url) imdbCard.href = imdbInfo.url;
                    setBadgeVisible(imdbCard, true);
                }).catch(() => {});
            }

            resetTmdbModalScroll(modalWrap);
        }

        async function openTmdbModal(dramaName) {
            const modalWrap = createTmdbModal();
            modalWrap.dataset.loadingView = 'media';
            activeDramaName = dramaName;
            activeTmdbCopyText = dramaName;

            // Reset navigation stack & view states
            tmdbNavStack.length = 0;
            currentMediaData = null;
            currentPersonData = null;
            activeTmdbIsPerson = false;
            updateTmdbBackBtn();

            // Clear previous media state (backdrops, posters, header thumbs, texts) immediately
            resetMediaState(modalWrap);
            const loadGeneration = mediaRenderGeneration;

            // Reuse one complete scrollable popup for every title.
            closeMediaMenu();

            // Keydown listener
            window.addEventListener('keydown', onTmdbKeydown);

            // Reset UI to loading state
            const titleTextEl = modalWrap.querySelector('.sfx-tmdb-title-text');
            const yearEl = modalWrap.querySelector('#sfx-tmdb-year');
            const loadingEl = modalWrap.querySelector('#sfx-tmdb-loading');
            const loadingTextEl = modalWrap.querySelector('#sfx-tmdb-loading-text');
            const contentEl = modalWrap.querySelector('#sfx-tmdb-content');
            const personViewEl = modalWrap.querySelector('#sfx-tmdb-person-view');
            const emptyEl = modalWrap.querySelector('#sfx-tmdb-empty');
            const credsEmptyEl = modalWrap.querySelector('#sfx-tmdb-creds-empty');

            titleTextEl.textContent = dramaName;
            titleTextEl.title = dramaName;
            yearEl.textContent = '';
            loadingTextEl.textContent = 'Fetching TheMovieDB info...';
            loadingEl.style.display = 'flex';
            contentEl.style.display = 'none';
            personViewEl.style.display = 'none';
            emptyEl.style.display = 'none';
            if (credsEmptyEl) credsEmptyEl.style.display = 'none';

            stopTmdbMedia();

            resetTmdbModalScroll(modalWrap);

            // Open smoothly
            modalWrap.classList.remove('sfx-closing');
            modalWrap.classList.add('sfx-open');
            if (!modalWrap.open) modalWrap.showModal();

            const { readToken, apiKey } = getTmdbCredentials();
            if (!readToken && !apiKey) {
                loadingEl.style.display = 'none';
                modalWrap.classList.remove('sfx-loading');
                if (credsEmptyEl) credsEmptyEl.style.display = 'flex';
                return;
            }

            try {
                const seasonInfo = parseSeasonFromDramaName(dramaName);
                const data = await fetchTmdbDetails(dramaName);
                if (mediaRenderGeneration !== loadGeneration) return;
                if (!data) {
                    loadingEl.style.display = 'none';
                    modalWrap.classList.remove('sfx-loading');
                    emptyEl.style.display = 'flex';
                    return;
                }

                const regularSeasons = data._mediaType === 'tv' ? getRegularSeasons(data) : [];
                if (regularSeasons.length > 1 && !seasonInfo.isRange) {
                    let targetSeason = regularSeasons[0].season_number;
                    if (seasonInfo.season != null) {
                        const baseSeriesName = String(data.name || data.title || '').trim();
                        const titleEndsWithNum = seasonInfo.trailingOnly && new RegExp(`\\s+0*${seasonInfo.season}$`).test(baseSeriesName);
                        if (!titleEndsWithNum) {
                            const matched = regularSeasons.find(s => s.season_number === seasonInfo.season);
                            if (matched) targetSeason = matched.season_number;
                        }
                    }
                    let seasonData = null;
                    try {
                        seasonData = await fetchTmdbSeason(data.id, targetSeason);
                    } catch (_) {
                        seasonData = null;
                    }
                    if (mediaRenderGeneration !== loadGeneration) return;
                    if (!seasonData) {
                        seasonData = data[`season/${targetSeason}`]
                            || regularSeasons.find(s => s.season_number === targetSeason)
                            || null;
                    }
                    renderMediaView(data, false, { seasonNumber: targetSeason, seasonData });
                } else {
                    renderMediaView(data, false, { seasonNumber: null, seasonData: null });
                }

            } catch (err) {
                if (mediaRenderGeneration !== loadGeneration) return;
                console.error('TheMovieDB load error:', err);
                loadingEl.style.display = 'none';
                modalWrap.classList.remove('sfx-loading');
                emptyEl.style.display = 'flex';
            }
        }

        document.addEventListener('keydown', (e) => {
            if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.sfx-drama-title, .sfx-tmdb-cast-item, .sfx-episode-card, .sfx-trailer-card, .sfx-season-card')) {
                e.preventDefault();
                e.target.click();
            }
        });

        // Click handler to open the options popover or TheMovieDB modal when title is clicked
        document.addEventListener('click', (e) => {
            const titleEl = e.target.closest('.sfx-drama-title');
            const toggledTitle = pointerToggleTitle;
            pointerToggleTitle = null;
            if (titleEl) {
                e.stopPropagation();
                if (!getSetting('sfx-tmdb-enabled', false) && ((isTitlePopoverOpen() && popoverTrigger === titleEl) || (e.detail > 0 && toggledTitle === titleEl))) {
                    hidePopover(true);
                    return;
                }
                if (isTitlePopoverOpen()) hidePopover();
                activeDramaName = titleEl.getAttribute('data-name');
                activeDramaElement = titleEl;

                const tmdbEnabled = getSetting('sfx-tmdb-enabled', false);
                if (tmdbEnabled) {
                    openTmdbModal(activeDramaName);
                    return;
                }

                showTitlePopover(titleEl, e.detail === 0);
            } else {
                if (popover.classList.contains('sfx-show') && !e.target.closest('#sfx-popover-menu')) {
                    hidePopover();
                }
            }
        });


        // ==========================================
        // Korean-Only IMDb & MyDramaList Command Palette
        // ==========================================
        const imdbMetaCache = new Map();
        const integratedSearchCache = new Map();
        clearIntegratedSearchCacheFn = () => { integratedSearchCache.clear(); };

        function normalizeSearchKey(str) {
            return String(str || '')
                .normalize('NFKD')
                .replace(/[\u0300-\u036f]/g, '')
                .toLowerCase()
                .replace(/[^a-z0-9\u3131-\uD79D]+/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
        }

        function isKoreanCountryString(country) {
            if (!country || typeof country !== 'string') return false;
            const parts = country.split(/[,;/|]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
            return parts.some(p => p === 'south korea' || p === 'korea' || p === 'republic of korea' || p === 'kr');
        }

        function isMdlCloudflareBlocked(html) {
            if (!html || typeof html !== 'string') return true;
            return /<title>\s*Just a moment/i.test(html) || /cf-browser-verification|challenge-platform/i.test(html);
        }

        function isMdlKoreanMuted(muted) {
            if (!muted || typeof muted !== 'string') return false;
            const lower = muted.toLowerCase();
            if (/north\s*korea/.test(lower)) return false;
            return /south\s*korea|\bkorean\b|\bkorea\b/.test(lower);
        }

        function isMdlForeignMuted(muted) {
            if (!muted || typeof muted !== 'string') return false;
            const lower = muted.toLowerCase();
            if (isMdlKoreanMuted(lower)) return false;
            return /(china|chinese|japan|japanese|taiwan|taiwanese|thailand|thai|hong\s*kong|philippines|filipino|vietnam|vietnamese|singapore|malaysia|indonesia)/.test(lower);
        }

        function buildTitleCandidates(titles) {
            const out = [];
            const seen = new Set();
            const add = (raw) => {
                const cleaned = String(raw || '')
                    .replace(/\(\s*\d{4}\s*\)/g, '')
                    .replace(/\[.*?\]/g, '')
                    .replace(/\b(?:season|s)\s*0*(\d+)\b/gi, '$1')
                    .trim();
                const baseStripped = String(raw || '')
                    .replace(/\(\s*\d{4}\s*\)/g, '')
                    .replace(/\[.*?\]/g, '')
                    .replace(/\s+(?:season\s*\d+|s\d+)\b/gi, '')
                    .trim();
                for (const variant of [raw, cleaned, baseStripped]) {
                    const norm = stripThe(stripPunct(variant));
                    if (norm && !seen.has(norm)) {
                        seen.add(norm);
                        out.push(norm);
                    }
                }
            };
            for (const t of (titles || [])) {
                if (!t) continue;
                add(t);
                const lower = String(t).replace(/\(\s*\d{4}\s*\)/g, '').trim().toLowerCase();
                if (K_DRAMA_ALIASES[lower]) add(K_DRAMA_ALIASES[lower]);
                for (const [alias, canonical] of Object.entries(K_DRAMA_ALIASES)) {
                    if (stripThe(stripPunct(canonical)) === stripThe(stripPunct(lower))) {
                        add(alias);
                    }
                }
            }
            return out;
        }

        function findDramaElementOnPage(titles, year = '') {
            const article = document.querySelector('.entry-text article');
            if (!article) return null;
            const candidates = buildTitleCandidates(titles);
            if (!candidates.length) return null;
            const targetYear = String(year || '').match(/\b(19\d\d|20\d\d)\b/)?.[1] || '';

            let bestEl = null;
            let bestScore = 0;

            const scoreMatch = (rawText, rowText = '') => {
                const normText = stripThe(stripPunct(rawText));
                if (!normText) return 0;
                let score = 0;
                for (const cand of candidates) {
                    if (normText === cand) {
                        score = Math.max(score, 100);
                    } else if (cand.length >= 4 && normText.length >= 4 && (normText.startsWith(cand + ' ') || cand.startsWith(normText + ' '))) {
                        score = Math.max(score, 72);
                    } else if (cand.length >= 5 && normText.includes(cand)) {
                        score = Math.max(score, 52);
                    }
                }
                if (score > 0 && targetYear) {
                    const context = String(rawText) + ' ' + String(rowText);
                    if (context.includes(targetYear)) score += 30;
                }
                return score;
            };

            // Pass 1: Wrapped .sfx-drama-title spans
            for (const el of article.querySelectorAll('.sfx-drama-title')) {
                const name = el.getAttribute('data-name') || el.textContent || '';
                const row = el.closest('tr, li, p, .sfx-completed-drama-item');
                const sc = scoreMatch(name, row ? row.textContent : '');
                if (sc > bestScore) {
                    bestScore = sc;
                    bestEl = el;
                }
            }
            if (bestEl) return bestEl;

            // Pass 2: Unwrapped listing rows (if drama title popover is disabled)
            const rows = article.querySelectorAll('.sfx-completed-drama-item, p, li, tr');
            for (const row of rows) {
                if (row.closest('#sfx-old-view-bar, .sfx-filter-container, .admonition')) continue;
                const text = row.textContent || '';
                if (!text.trim()) continue;
                const lines = text.split(/\r?\n/);
                for (const line of lines) {
                    const trimmed = line.trim();
                    if (trimmed.length < 2) continue;
                    const beforeBracket = trimmed.split('[')[0].replace(/^(?:\(reup\)|\(redo\))\s*/i, '').trim();
                    const sc = scoreMatch(beforeBracket, trimmed);
                    if (sc > bestScore) {
                        bestScore = sc;
                        bestEl = row;
                    }
                }
            }
            return bestScore >= 52 ? bestEl : null;
        }

        function ensureElementVisibleForScroll(el) {
            if (!el) return;
            const completedItem = el.closest ? el.closest('.sfx-completed-drama-item') : null;
            if (completedItem && completedItem.style.display === 'none') {
                const allChip = document.querySelector('.sfx-filter-container .sfx-filter-chip[data-key="all"]');
                if (allChip) allChip.click();
            }
        }

        async function fetchCinemetaMetaCached(type, imdbId) {
            const key = `${type}:${imdbId}`;
            if (imdbMetaCache.has(key)) return imdbMetaCache.get(key);
            try {
                const raw = await makeSfxRequest(`https://v3-cinemeta.strem.io/meta/${type}/${imdbId}.json`, {}, 'GET', null, 6500);
                const parsed = JSON.parse(raw);
                const meta = (parsed && parsed.meta) ? parsed.meta : null;
                imdbMetaCache.set(key, meta);
                return meta;
            } catch (_) {
                imdbMetaCache.set(key, null);
                return null;
            }
        }

        function extractKnownForTitles(actorSummary) {
            if (!actorSummary || typeof actorSummary !== 'string') return [];
            const titles = [];
            const cleaned = actorSummary.replace(/^(?:actor|actress|director|writer|producer|self)[,:]?\s*/i, '');
            for (const part of cleaned.split(/,\s*/)) {
                const title = part.replace(/\(\d{4}(?:[–-]\d{0,4})?\)/g, '').trim();
                if (title.length >= 2) titles.push(title);
            }
            return titles.slice(0, 3);
        }

        async function searchImdbKorean(query, isStale) {
            const q = String(query || '').trim();
            if (!q) return { items: [], actorName: '', error: false };
            const normQ = normalizeSearchKey(q);
            const encoded = encodeURIComponent(q);

            const [sgRes, cmSeriesRes, cmMovieRes] = await Promise.allSettled([
                makeSfxRequest(`https://v3.sg.media-imdb.com/suggestion/x/${encoded}.json`, {}, 'GET', null, 6500).then(JSON.parse),
                makeSfxRequest(`https://v3-cinemeta.strem.io/catalog/series/top/search=${encoded}.json`, {}, 'GET', null, 6500).then(JSON.parse),
                makeSfxRequest(`https://v3-cinemeta.strem.io/catalog/movie/top/search=${encoded}.json`, {}, 'GET', null, 6500).then(JSON.parse)
            ]);
            if (isStale && isStale()) return { items: [], actorName: '', error: false };

            const allFailed = sgRes.status === 'rejected' && cmSeriesRes.status === 'rejected' && cmMovieRes.status === 'rejected';
            if (allFailed) return { items: [], actorName: '', error: true };

            const sgItems = (sgRes.status === 'fulfilled' && Array.isArray(sgRes.value?.d)) ? sgRes.value.d : [];
            const cmSeries = (cmSeriesRes.status === 'fulfilled' && Array.isArray(cmSeriesRes.value?.metas)) ? cmSeriesRes.value.metas : [];
            const cmMovies = (cmMovieRes.status === 'fulfilled' && Array.isArray(cmMovieRes.value?.metas)) ? cmMovieRes.value.metas : [];

            const matchedSgActors = sgItems.filter(x => {
                if (!x || typeof x.id !== 'string' || !x.id.startsWith('nm')) return false;
                const normName = normalizeSearchKey(x.l);
                if (!normName || !normQ) return false;
                return normName === normQ || (normQ.length >= 2 && normName.startsWith(normQ));
            });

            const candidates = [];
            const seenIds = new Set();
            const addCandidate = (id, type, fallbackTitle, fallbackYear, fallbackPoster) => {
                if (!id || !id.startsWith('tt') || seenIds.has(id)) return;
                seenIds.add(id);
                candidates.push({ id, type, fallbackTitle: fallbackTitle || '', fallbackYear: fallbackYear || '', fallbackPoster: fallbackPoster || '' });
            };

            const validQids = new Set(['tvSeries', 'tvMiniSeries', 'movie', 'tvMovie', 'tvSpecial', '']);
            for (const x of sgItems.filter(i => i && typeof i.id === 'string' && i.id.startsWith('tt')).slice(0, 6)) {
                const qid = x.qid || '';
                if (!validQids.has(qid)) continue;
                const type = (qid === 'movie' || qid === 'tvMovie') ? 'movie' : 'series';
                addCandidate(x.id, type, x.l, x.y ? String(x.y) : '', x.i?.imageUrl || '');
            }
            for (const m of cmSeries.slice(0, 12)) {
                addCandidate(m.id, 'series', m.name, m.releaseInfo || '', m.poster || '');
            }
            for (const m of cmMovies.slice(0, 4)) {
                addCandidate(m.id, 'movie', m.name, m.releaseInfo || '', m.poster || '');
            }

            // Short stage-name actor fallback (e.g. "IU", "Suzy") using known-for title & optional TMDb person credits
            let tmdbActorExtras = [];
            let detectedActorName = matchedSgActors.length > 0 ? (matchedSgActors[0].l || '') : '';
            if (matchedSgActors.length > 0 && candidates.length < 6) {
                const topActor = matchedSgActors[0];
                const kfTitles = extractKnownForTitles(topActor.s);
                const kfPromises = kfTitles.map(kf =>
                    makeSfxRequest(`https://v3-cinemeta.strem.io/catalog/series/top/search=${encodeURIComponent(kf)}.json`, {}, 'GET', null, 5500)
                        .then(JSON.parse)
                        .catch(() => null)
                );
                const kfResults = await Promise.all(kfPromises);
                for (const res of kfResults) {
                    const metas = Array.isArray(res?.metas) ? res.metas : [];
                    for (const m of metas.slice(0, 3)) {
                        addCandidate(m.id, 'series', m.name, m.releaseInfo || '', m.poster || '');
                    }
                }
            }

            // Additive TMDb actor TV credits lookup when user already configured TMDb credentials
            if (matchedSgActors.length > 0) {
                const { readToken, apiKey } = getTmdbCredentials();
                if (readToken || apiKey) {
                    try {
                        const headers = { 'Accept': 'application/json' };
                        if (readToken) headers['Authorization'] = `Bearer ${readToken}`;
                        const pUrl = `https://api.themoviedb.org/3/search/person?query=${encoded}&include_adult=false` + (apiKey ? `&api_key=${encodeURIComponent(apiKey)}` : '');
                        const pData = JSON.parse(await makeSfxRequest(pUrl, headers, 'GET', null, 5500));
                        const topPerson = (pData?.results || []).find(p => normalizeSearchKey(p.name) === normQ || normalizeSearchKey(p.name).startsWith(normQ));
                        if (topPerson && topPerson.id) {
                            detectedActorName = detectedActorName || topPerson.name;
                            const cUrl = `https://api.themoviedb.org/3/person/${topPerson.id}/tv_credits` + (apiKey ? `?api_key=${encodeURIComponent(apiKey)}` : '');
                            const cData = JSON.parse(await makeSfxRequest(cUrl, headers, 'GET', null, 5500));
                            const krTv = (cData?.cast || [])
                                .filter(c => isItemKorean(c) && c.name)
                                .sort((a, b) => (b.popularity || 0) - (a.popularity || 0))
                                .slice(0, 10);
                            tmdbActorExtras = krTv.map(c => ({
                                key: `tmdb-tv:${c.id}`,
                                imdbId: '',
                                title: c.name,
                                year: (c.first_air_date || '').slice(0, 4),
                                mediaType: 'tv',
                                imdbRating: c.vote_average ? c.vote_average.toFixed(1) : '',
                                poster: c.poster_path ? `https://image.tmdb.org/t/p/w185${c.poster_path}` : '',
                                cast: topPerson.name ? [topPerson.name] : [],
                                genres: [],
                                matchedActor: topPerson.name || detectedActorName,
                                mdlUrl: '',
                                sources: ['IMDb']
                            }));
                        }
                    } catch (_) {}
                }
            }

            if (isStale && isStale()) return { items: [], actorName: '', error: false };

            const capped = candidates.slice(0, 16);
            const metas = await Promise.all(capped.map(async c => {
                const meta = await fetchCinemetaMetaCached(c.type, c.id);
                return { c, meta };
            }));

            const items = [];
            const actorNorm = normalizeSearchKey(detectedActorName);
            for (const { c, meta } of metas) {
                // Strictly Korean only: require verified country from Cinemeta meta
                if (!meta || !isKoreanCountryString(meta.country)) continue;
                const castArr = Array.isArray(meta.cast) ? meta.cast : [];
                let matchedActor = '';
                for (const member of castArr) {
                    const mNorm = normalizeSearchKey(member);
                    if (mNorm && ((normQ.length >= 2 && mNorm === normQ) || (normQ.length >= 4 && mNorm.includes(normQ)) || (actorNorm && mNorm === actorNorm))) {
                        matchedActor = member;
                        break;
                    }
                }
                const yearStr = (String(meta.releaseInfo || meta.year || c.fallbackYear || '').match(/\b(19\d\d|20\d\d)\b/) || [])[1] || '';
                items.push({
                    key: `imdb:${c.id}`,
                    imdbId: c.id,
                    title: meta.name || c.fallbackTitle,
                    year: yearStr,
                    mediaType: c.type === 'movie' ? 'movie' : 'tv',
                    imdbRating: (meta.imdbRating && meta.imdbRating !== 'N/A') ? String(meta.imdbRating) : '',
                    poster: meta.poster || c.fallbackPoster || '',
                    cast: castArr.slice(0, 4),
                    genres: Array.isArray(meta.genres) ? meta.genres.slice(0, 3) : [],
                    matchedActor,
                    mdlUrl: '',
                    sources: ['IMDb']
                });
            }

            for (const extra of tmdbActorExtras) {
                const extraNorm = stripThe(stripPunct(extra.title));
                const dup = items.some(it => stripThe(stripPunct(it.title)) === extraNorm && (!it.year || !extra.year || Math.abs(parseInt(it.year, 10) - parseInt(extra.year, 10)) <= 1));
                if (!dup) items.push(extra);
            }

            const hasActorHits = items.some(i => i.matchedActor);
            return { items, actorName: hasActorHits ? (items.find(i => i.matchedActor)?.matchedActor || detectedActorName) : '', error: false };
        }

        function parseMdlRichCards(html) {
            const results = [];
            if (!html || typeof html !== 'string' || isMdlCloudflareBlocked(html)) return results;
            if (typeof DOMParser === 'undefined') return results;
            try {
                const doc = new DOMParser().parseFromString(html, 'text/html');
                const cards = doc.querySelectorAll('div[id^="mdl-"]');
                cards.forEach(card => {
                    const link = card.querySelector('h6.title a, h6.text-primary a, h6 a');
                    if (!link) return;
                    let href = link.getAttribute('href') || '';
                    if (href.startsWith('/')) href = 'https://mydramalist.com' + href;
                    if (!href || href.includes('/people/') || href.includes('/article/')) return;
                    const title = link.textContent.trim();
                    const mutedEl = card.querySelector('.text-muted');
                    const muted = mutedEl ? mutedEl.textContent.trim() : '';
                    if (isMdlForeignMuted(muted)) return;
                    if (muted && !isMdlKoreanMuted(muted)) return;
                    const yearMatch = muted.match(/\b(19\d\d|20\d\d)\b/) || title.match(/\b(19\d\d|20\d\d)\b/);
                    const year = yearMatch ? yearMatch[1] : '';
                    const imgEl = card.querySelector('img');
                    let poster = imgEl ? (imgEl.getAttribute('data-src') || imgEl.getAttribute('src') || '') : '';
                    if (poster.startsWith('data:')) poster = '';
                    const scoreEl = card.querySelector('.score');
                    const rawScore = scoreEl ? scoreEl.textContent.trim() : '';
                    const rating = /^\d+(?:\.\d+)?$/.test(rawScore) ? rawScore : '';
                    const isMovie = /\bmovie\b/i.test(muted);
                    results.push({
                        key: `mdl:${href}`,
                        imdbId: '',
                        title,
                        year,
                        mediaType: isMovie ? 'movie' : 'tv',
                        imdbRating: '',
                        mdlRating: rating,
                        poster,
                        cast: [],
                        genres: [],
                        matchedActor: '',
                        mdlUrl: href,
                        sources: ['MDL']
                    });
                });
            } catch (_) {}
            return results;
        }

        function parseMdlPeopleCards(html, normQ) {
            const people = [];
            if (!html || typeof html !== 'string' || isMdlCloudflareBlocked(html) || typeof DOMParser === 'undefined') return people;
            try {
                const doc = new DOMParser().parseFromString(html, 'text/html');
                for (const card of doc.querySelectorAll('div[id^="mdl-"]')) {
                    const link = card.querySelector('h6.title a[href*="/people/"], a[href*="/people/"]');
                    if (!link) continue;
                    const name = link.textContent.trim();
                    const mutedEl = card.querySelector('.text-muted');
                    const muted = mutedEl ? mutedEl.textContent.trim() : '';
                    if (muted && !isMdlKoreanMuted(muted)) continue;
                    const normName = normalizeSearchKey(name);
                    if (!normName || (normName !== normQ && !(normQ.length >= 2 && normName.startsWith(normQ)))) continue;
                    let url = link.getAttribute('href') || '';
                    if (url.startsWith('/')) url = 'https://mydramalist.com' + url;
                    people.push({ name, url, exact: normName === normQ });
                }
            } catch (_) {}
            people.sort((a, b) => Number(b.exact) - Number(a.exact));
            return people;
        }

        function parseMdlPersonDramas(html, actorName) {
            const dramas = [];
            if (!html || typeof html !== 'string' || isMdlCloudflareBlocked(html) || typeof DOMParser === 'undefined') return dramas;
            try {
                const doc = new DOMParser().parseFromString(html, 'text/html');
                const headings = Array.from(doc.querySelectorAll('h5, h4, h3'));
                const dramaHeading = headings.find(h => /^drama$/i.test((h.textContent || '').trim()));
                if (!dramaHeading) return dramas;
                let next = dramaHeading.nextElementSibling;
                let table = null;
                while (next && !/^H[1-5]$/i.test(next.tagName)) {
                    if (next.tagName === 'TABLE') { table = next; break; }
                    const inner = next.querySelector && next.querySelector('table');
                    if (inner) { table = inner; break; }
                    next = next.nextElementSibling;
                }
                if (!table) return dramas;
                for (const row of table.querySelectorAll('tbody tr, tr')) {
                    const link = row.querySelector('td.title a[href], a[href^="/"]');
                    if (!link) continue;
                    let href = link.getAttribute('href') || '';
                    if (href.includes('/people/') || href.includes('/article/')) continue;
                    if (href.startsWith('/')) href = 'https://mydramalist.com' + href;
                    const title = link.textContent.trim();
                    if (!title) continue;
                    const yearText = (row.querySelector('td.year')?.textContent || '').trim();
                    const year = (yearText.match(/\b(19\d\d|20\d\d)\b/) || [])[1] || '';
                    const roleText = (row.querySelector('td.role')?.textContent || '').trim();
                    const ratingText = (row.querySelector('td.rating .text-md, td.rating')?.textContent || '').trim();
                    const rating = /^\d+(?:\.\d+)?$/.test(ratingText) ? ratingText : '';
                    dramas.push({
                        key: `mdl:${href}`,
                        imdbId: '',
                        title,
                        year,
                        mediaType: 'tv',
                        imdbRating: '',
                        mdlRating: rating,
                        poster: '',
                        cast: actorName ? [actorName] : [],
                        genres: [],
                        matchedActor: actorName || '',
                        mdlUrl: href,
                        isMainRole: /main\s*role/i.test(roleText),
                        sources: ['MDL']
                    });
                }
                dramas.sort((a, b) => {
                    if (a.isMainRole !== b.isMainRole) return a.isMainRole ? -1 : 1;
                    return (parseInt(b.year, 10) || 0) - (parseInt(a.year, 10) || 0);
                });
            } catch (_) {}
            return dramas.slice(0, 12);
        }

        async function searchMdlKorean(query, isStale) {
            const q = String(query || '').trim();
            if (!q) return { items: [], blocked: false, actorName: '' };
            const normQ = normalizeSearchKey(q);
            const encoded = encodeURIComponent(q);
            const headers = { 'Accept': 'text/html,application/xhtml+xml' };

            const [titleRes, peopleRes] = await Promise.allSettled([
                makeSfxRequest(`https://mydramalist.com/search?q=${encoded}&adv=titles&ty=68&co=3&so=relevance`, headers, 'GET', null, 7000),
                makeSfxRequest(`https://mydramalist.com/search?q=${encoded}&adv=people`, headers, 'GET', null, 7000)
            ]);
            if (isStale && isStale()) return { items: [], blocked: false, actorName: '' };

            const titleHtml = titleRes.status === 'fulfilled' ? titleRes.value : '';
            const peopleHtml = peopleRes.status === 'fulfilled' ? peopleRes.value : '';
            const blocked = (titleRes.status === 'rejected' && peopleRes.status === 'rejected') ||
                (isMdlCloudflareBlocked(titleHtml) && isMdlCloudflareBlocked(peopleHtml));
            if (blocked) return { items: [], blocked: true, actorName: '' };

            const items = parseMdlRichCards(titleHtml);
            let actorName = '';
            const people = parseMdlPeopleCards(peopleHtml, normQ);
            if (people.length > 0) {
                const topPerson = people[0];
                actorName = topPerson.name;
                try {
                    const personHtml = await makeSfxRequest(topPerson.url, headers, 'GET', null, 7000);
                    if (!(isStale && isStale())) {
                        const actorDramas = parseMdlPersonDramas(personHtml, topPerson.name);
                        const seenUrls = new Set(items.map(i => i.mdlUrl));
                        for (const d of actorDramas) {
                            if (!seenUrls.has(d.mdlUrl)) {
                                seenUrls.add(d.mdlUrl);
                                items.push(d);
                            }
                        }
                    }
                } catch (_) {}
            }
            return { items, blocked: false, actorName };
        }

        async function searchKoreanIntegrated(query, sources, isStale) {
            const q = String(query || '').trim();
            const srcMode = ['both', 'imdb', 'mydramalist'].includes(sources) ? sources : 'both';
            const cacheKey = `${srcMode}:${q.toLowerCase()}`;
            if (integratedSearchCache.has(cacheKey)) {
                return integratedSearchCache.get(cacheKey);
            }

            const runImdb = srcMode === 'both' || srcMode === 'imdb';
            const runMdl = srcMode === 'both' || srcMode === 'mydramalist';

            const [imdbOut, mdlOut] = await Promise.all([
                runImdb ? searchImdbKorean(q, isStale) : Promise.resolve({ items: [], actorName: '', error: false }),
                runMdl ? searchMdlKorean(q, isStale) : Promise.resolve({ items: [], blocked: false, actorName: '' })
            ]);
            if (isStale && isStale()) return null;

            // Merge & deduplicate by normalized title + compatible year
            const merged = [];
            const addOrMerge = (item) => {
                const normTitle = stripThe(stripPunct(item.title));
                if (!normTitle) return;
                const existing = merged.find(m => {
                    const mNorm = stripThe(stripPunct(m.title));
                    if (mNorm !== normTitle) return false;
                    if (!m.year || !item.year) return true;
                    return Math.abs(parseInt(m.year, 10) - parseInt(item.year, 10)) <= 1;
                });
                if (existing) {
                    if (!existing.imdbId && item.imdbId) existing.imdbId = item.imdbId;
                    if (!existing.imdbRating && item.imdbRating) existing.imdbRating = item.imdbRating;
                    if (!existing.mdlRating && item.mdlRating) existing.mdlRating = item.mdlRating;
                    if (!existing.mdlUrl && item.mdlUrl) existing.mdlUrl = item.mdlUrl;
                    if (!existing.poster && item.poster) existing.poster = item.poster;
                    if ((!existing.cast || !existing.cast.length) && item.cast?.length) existing.cast = item.cast;
                    if (!existing.matchedActor && item.matchedActor) existing.matchedActor = item.matchedActor;
                    if (existing.mediaType !== 'tv' && item.mediaType === 'tv') existing.mediaType = 'tv';
                    for (const s of (item.sources || [])) {
                        if (!existing.sources.includes(s)) existing.sources.push(s);
                    }
                } else {
                    merged.push({ ...item, sources: [...(item.sources || [])] });
                }
            };

            for (const it of imdbOut.items) addOrMerge(it);
            for (const it of mdlOut.items) addOrMerge(it);

            const normQ = stripThe(stripPunct(q));
            const actorHeader = imdbOut.actorName || mdlOut.actorName || '';
            const actorMode = !!actorHeader;

            merged.sort((a, b) => {
                const aNorm = stripThe(stripPunct(a.title));
                const bNorm = stripThe(stripPunct(b.title));
                if (aNorm === normQ && bNorm !== normQ) return -1;
                if (bNorm === normQ && aNorm !== normQ) return 1;
                if (actorMode) {
                    const aRelevant = (a.matchedActor || aNorm.includes(normQ)) ? 1 : 0;
                    const bRelevant = (b.matchedActor || bNorm.includes(normQ)) ? 1 : 0;
                    if (aRelevant !== bRelevant) return bRelevant - aRelevant;
                    const aTv = a.mediaType === 'tv' ? 1 : 0;
                    const bTv = b.mediaType === 'tv' ? 1 : 0;
                    if (aTv !== bTv) return bTv - aTv;
                    const aAct = a.matchedActor ? 1 : 0;
                    const bAct = b.matchedActor ? 1 : 0;
                    if (aAct !== bAct) return bAct - aAct;
                }
                const aRel = aNorm.includes(normQ) ? 2 : (a.matchedActor ? 1 : 0);
                const bRel = bNorm.includes(normQ) ? 2 : (b.matchedActor ? 1 : 0);
                if (aRel !== bRel) return bRel - aRel;
                const aRating = parseFloat(a.imdbRating || a.mdlRating || '0') || 0;
                const bRating = parseFloat(b.imdbRating || b.mdlRating || '0') || 0;
                if (aRating !== bRating) return bRating - aRating;
                return (parseInt(b.year, 10) || 0) - (parseInt(a.year, 10) || 0);
            });

            let errorNotice = '';
            if (srcMode === 'mydramalist' && mdlOut.blocked) {
                errorNotice = 'MyDramaList blocked the request (Cloudflare challenge). Try switching Search Sources to IMDb & MyDramaList in Settings.';
            } else if (srcMode === 'both' && imdbOut.error && mdlOut.blocked) {
                errorNotice = 'Unable to reach IMDb or MyDramaList right now. Please try again.';
            }

            const result = { items: merged, actorHeader, errorNotice, mdlBlocked: !!mdlOut.blocked };
            if (!errorNotice) {
                integratedSearchCache.set(cacheKey, result);
            }
            return result;
        }

        function mountCommandPalette() {
            const palette = document.createElement('dialog');
            palette.id = 'sfx-cmd-palette';
            palette.className = 'sfx-cmd-idle';
            palette.setAttribute('closedby', 'any');
            palette.setAttribute('aria-label', 'Korean Drama Search Command Palette');
            palette.innerHTML = `
                <div class="sfx-cmd-header">
                    <svg class="sfx-cmd-search-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>
                    <input type="text" id="sfx-cmd-input" placeholder="Search Korean dramas or cast..." autocomplete="off" spellcheck="false" aria-label="Search Korean dramas or cast" />
                    <button type="button" id="sfx-cmd-clear" aria-label="Clear search" title="Clear search" hidden>
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
                    </button>
                </div>
                <div id="sfx-cmd-status" role="status" aria-live="polite" hidden></div>
                <div id="sfx-cmd-results" role="listbox" aria-label="Search results"></div>
                <div class="sfx-cmd-footer">
                    <div class="sfx-cmd-hints">
                        <span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span>
                        <span><kbd>↵</kbd> Go to SinFlix</span>
                        <span><kbd>Esc</kbd> Close</span>
                    </div>
                </div>
            `;
            document.body.appendChild(palette);

            const inputEl = palette.querySelector('#sfx-cmd-input');
            const clearBtn = palette.querySelector('#sfx-cmd-clear');
            const statusEl = palette.querySelector('#sfx-cmd-status');
            const resultsEl = palette.querySelector('#sfx-cmd-results');

            let currentItems = [];
            let activeIdx = -1;
            let searchGen = 0;
            let navGen = 0;
            let debounceTimer = null;
            let statusTimer = null;
            const missingKeys = new Set();

            const setStatus = (message, tone = 'info', autoHideMs = 0) => {
                clearTimeout(statusTimer);
                if (!message) {
                    statusEl.hidden = true;
                    statusEl.textContent = '';
                    return;
                }
                palette.classList.remove('sfx-cmd-idle');
                statusEl.dataset.tone = tone;
                statusEl.innerHTML = tone === 'progress'
                    ? `${createAppleSpinner(14)}<span>${escapeHtml(message)}</span>`
                    : escapeHtml(message);
                statusEl.hidden = false;
                if (autoHideMs > 0) {
                    statusTimer = setTimeout(() => setStatus(''), autoHideMs);
                }
            };

            const setActiveIndex = (idx) => {
                const rows = resultsEl.querySelectorAll('.sfx-cmd-item');
                if (!rows.length) { activeIdx = -1; return; }
                activeIdx = Math.max(0, Math.min(idx, rows.length - 1));
                rows.forEach((row, i) => {
                    const active = i === activeIdx;
                    row.classList.toggle('sfx-cmd-active', active);
                    row.setAttribute('aria-selected', String(active));
                    if (active) row.scrollIntoView({ block: 'nearest' });
                });
            };

            const resetPaletteState = () => {
                searchGen++;
                navGen++;
                clearTimeout(debounceTimer);
                clearTimeout(statusTimer);
                inputEl.value = '';
                clearBtn.hidden = true;
                currentItems = [];
                activeIdx = -1;
                missingKeys.clear();
                resultsEl.replaceChildren();
                statusEl.hidden = true;
                statusEl.textContent = '';
                palette.classList.add('sfx-cmd-idle');
            };

            const pickHighlightTarget = (el, itemTitle) => {
                if (!el) return null;
                if (el.classList?.contains('sfx-drama-title')) return el;
                const inner = el.querySelector?.('.sfx-drama-title');
                if (inner) return inner;
                return el;
            };

            const navigateToItem = async (item, rowEl) => {
                if (!item) return;
                const myNav = ++navGen;
                const titleYearLabel = item.year ? `${item.title} (${item.year})` : item.title;

                let el = findDramaElementOnPage([item.title], item.year);
                if (el) {
                    ensureElementVisibleForScroll(el);
                    const target = pickHighlightTarget(el, item.title);
                    closePalette();
                    await showDramaListing(target, { highlightClass: 'sfx-cmd-match-highlight', durationMs: 4500 });
                    return;
                }

                if (completedDramasApi && completedDramasApi.hasSubsites() && !completedDramasApi.isLoaded()) {
                    setStatus(`Loading Completed Dramas to locate "${titleYearLabel}"...`, 'progress');
                    const res = await completedDramasApi.enableAndLoad();
                    if (myNav !== navGen || !palette.open) return;
                    if (res && res.ok) {
                        el = findDramaElementOnPage([item.title], item.year);
                        if (el) {
                            ensureElementVisibleForScroll(el);
                            const target = pickHighlightTarget(el, item.title);
                            closePalette();
                            await showDramaListing(target, { highlightClass: 'sfx-cmd-match-highlight', durationMs: 4500 });
                            return;
                        }
                    } else if (res && res.errorMsg) {
                        setStatus(res.errorMsg, 'error');
                        return;
                    }
                }

                missingKeys.add(item.key);
                if (rowEl) {
                    const titleRow = rowEl.querySelector('.sfx-cmd-title-row');
                    if (titleRow && !titleRow.querySelector('.sfx-cmd-missing-indicator')) {
                        const pageInd = titleRow.querySelector('.sfx-cmd-page-indicator');
                        if (pageInd) pageInd.remove();
                        const m = document.createElement('span');
                        m.className = 'sfx-cmd-missing-indicator';
                        m.textContent = 'Not on SinFlix';
                        titleRow.appendChild(m);
                    }
                }
                setStatus(`Not found on SinFlix — "${titleYearLabel}" isn't listed on this page or Completed Dramas.`, 'error');
            };

            const handleCopyMdl = async (item, btn) => {
                if (!btn || btn.disabled) return;
                const labelEl = btn.querySelector('span');
                const origText = labelEl ? labelEl.textContent : 'MDL';
                btn.disabled = true;
                try {
                    let url = item.mdlUrl || '';
                    if (!url) {
                        if (labelEl) labelEl.textContent = '…';
                        setStatus(`Finding MyDramaList link for "${item.title}"...`, 'progress');
                        const result = await resolveMdlDrama(item.title, item.year);
                        url = result?.matched?.url || '';
                        if (url && /^https:\/\/(?:www\.)?mydramalist\.com\/\d+(?:[-/]|$)/i.test(url)) {
                            item.mdlUrl = url;
                        } else {
                            url = '';
                        }
                    }
                    if (!url) {
                        if (labelEl) labelEl.textContent = origText;
                        setStatus(`No matching MyDramaList link found for "${item.title}".`, 'error', 4200);
                        return;
                    }
                    await writePopoverClipboard(url);
                    btn.classList.add('sfx-cmd-copied');
                    if (labelEl) labelEl.textContent = 'Copied ✓';
                    setStatus(`MyDramaList link copied for "${item.title}".`, 'success', 3000);
                    setTimeout(() => {
                        btn.classList.remove('sfx-cmd-copied');
                        if (labelEl) labelEl.textContent = origText;
                    }, 2000);
                } catch (_) {
                    if (labelEl) labelEl.textContent = origText;
                    setStatus('Couldn\'t copy the MyDramaList link. Please try again.', 'error', 4200);
                } finally {
                    btn.disabled = false;
                }
            };

            const handleOpenTmdb = (item) => {
                const displayName = item.year ? `${item.title} (${item.year})` : item.title;
                activeDramaElement = findDramaElementOnPage([item.title], item.year) || null;
                activeDramaName = displayName;
                closePalette();
                openTmdbModal(displayName);
            };

            const renderResults = (data, query) => {
                currentItems = data?.items || [];
                activeIdx = -1;
                resultsEl.replaceChildren();
                palette.classList.remove('sfx-cmd-idle');

                if (data?.errorNotice) {
                    setStatus(data.errorNotice, 'error');
                }

                if (!currentItems.length) {
                    resultsEl.innerHTML = `<div class="sfx-cmd-empty"><strong>No Korean results found</strong><span>Nothing found for "<em>${escapeHtml(query)}</em>".</span></div>`;
                    return;
                }

                if (data.actorHeader) {
                    const banner = document.createElement('div');
                    banner.className = 'sfx-cmd-actor-banner';
                    banner.textContent = `Featuring ${data.actorHeader}`;
                    resultsEl.appendChild(banner);
                }

                currentItems.forEach((item, idx) => {
                    const onPage = !!findDramaElementOnPage([item.title], item.year);
                    const isMissing = !onPage && missingKeys.has(item.key);
                    const row = document.createElement('div');
                    row.className = 'sfx-cmd-item';
                    row.setAttribute('role', 'option');
                    row.setAttribute('aria-selected', 'false');
                    row.dataset.idx = String(idx);

                    const posterWrap = document.createElement('div');
                    posterWrap.className = 'sfx-cmd-poster';
                    if (item.poster) {
                        const img = document.createElement('img');
                        img.src = item.poster;
                        img.alt = '';
                        img.loading = 'lazy';
                        img.onerror = () => { posterWrap.textContent = 'KR'; };
                        posterWrap.appendChild(img);
                    } else {
                        posterWrap.textContent = 'KR';
                    }

                    const info = document.createElement('div');
                    info.className = 'sfx-cmd-info';

                    const titleRow = document.createElement('div');
                    titleRow.className = 'sfx-cmd-title-row';
                    const titleSpan = document.createElement('span');
                    titleSpan.className = 'sfx-cmd-title';
                    titleSpan.textContent = item.title;
                    titleRow.appendChild(titleSpan);
                    if (item.year) {
                        const yearSpan = document.createElement('span');
                        yearSpan.className = 'sfx-cmd-year';
                        yearSpan.textContent = item.year;
                        titleRow.appendChild(yearSpan);
                    }
                    if (onPage) {
                        const pageInd = document.createElement('span');
                        pageInd.className = 'sfx-cmd-page-indicator';
                        pageInd.textContent = 'On Page';
                        titleRow.appendChild(pageInd);
                    } else if (isMissing) {
                        const missInd = document.createElement('span');
                        missInd.className = 'sfx-cmd-missing-indicator';
                        missInd.textContent = 'Not on SinFlix';
                        titleRow.appendChild(missInd);
                    }
                    info.appendChild(titleRow);

                    const meta = document.createElement('div');
                    meta.className = 'sfx-cmd-meta';
                    const addMetaSep = () => {
                        const sep = document.createElement('span');
                        sep.className = 'sfx-cmd-sep';
                        sep.setAttribute('aria-hidden', 'true');
                        sep.textContent = '·';
                        meta.appendChild(sep);
                    };
                    const typeSpan = document.createElement('span');
                    typeSpan.textContent = item.mediaType === 'movie' ? 'Movie' : 'TV Series';
                    meta.appendChild(typeSpan);
                    if (Array.isArray(item.genres) && item.genres.length > 0) {
                        addMetaSep();
                        const gSpan = document.createElement('span');
                        gSpan.textContent = item.genres.slice(0, 2).join(', ');
                        meta.appendChild(gSpan);
                    }
                    const scoreVal = item.imdbRating || item.mdlRating || '';
                    if (scoreVal) {
                        addMetaSep();
                        const r = document.createElement('span');
                        r.className = 'sfx-cmd-rating';
                        r.textContent = `★ ${scoreVal}`;
                        meta.appendChild(r);
                    }
                    if (item.sources && item.sources.length > 0) {
                        addMetaSep();
                        const srcCap = document.createElement('span');
                        srcCap.className = 'sfx-cmd-source-caption';
                        srcCap.textContent = item.sources.join(' · ');
                        meta.appendChild(srcCap);
                    }
                    info.appendChild(meta);

                    if (item.cast && item.cast.length > 0) {
                        const castEl = document.createElement('div');
                        castEl.className = 'sfx-cmd-cast';
                        castEl.textContent = item.cast.join(', ');
                        info.appendChild(castEl);
                    }

                    const actions = document.createElement('div');
                    actions.className = 'sfx-cmd-actions';

                    const copyBtn = document.createElement('button');
                    copyBtn.type = 'button';
                    copyBtn.className = 'sfx-cmd-action-btn sfx-cmd-copy-mdl';
                    copyBtn.title = 'Copy MyDramaList link';
                    copyBtn.setAttribute('aria-label', 'Copy MyDramaList link');
                    copyBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m10 13 4-4M8 15l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 3 1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0"/></svg><span>MDL</span>';
                    copyBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        handleCopyMdl(item, copyBtn);
                    });

                    const tmdbBtn = document.createElement('button');
                    tmdbBtn.type = 'button';
                    tmdbBtn.className = 'sfx-cmd-action-btn sfx-cmd-open-tmdb';
                    tmdbBtn.title = 'Open TMDb details';
                    tmdbBtn.setAttribute('aria-label', 'Open TMDb details');
                    tmdbBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9.5 5 2.5-5 2.5z" fill="currentColor" stroke="none"/></svg><span>TMDb</span>';
                    tmdbBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        handleOpenTmdb(item);
                    });

                    actions.append(copyBtn, tmdbBtn);
                    row.append(posterWrap, info, actions);

                    row.addEventListener('click', () => navigateToItem(item, row));
                    row.addEventListener('mouseenter', () => setActiveIndex(idx));
                    resultsEl.appendChild(row);
                });

                setActiveIndex(0);
            };

            const runSearch = async (rawQuery) => {
                const q = String(rawQuery || '').trim();
                const myGen = ++searchGen;
                if (q.length < 2) {
                    setStatus('');
                    currentItems = [];
                    activeIdx = -1;
                    resultsEl.replaceChildren();
                    palette.classList.add('sfx-cmd-idle');
                    return;
                }
                const sources = getSetting('sfx-search-integration-sources', 'both');
                setStatus('Searching Korean titles & cast...', 'progress');
                const data = await searchKoreanIntegrated(q, sources, () => myGen !== searchGen || !palette.open);
                if (myGen !== searchGen || !palette.open || !data) return;
                setStatus('');
                renderResults(data, q);
            };

            const openPalette = () => {
                resetPaletteState();
                if (!palette.open) palette.showModal();
                setTimeout(() => { inputEl.focus(); }, 20);
            };

            const closePalette = () => {
                resetPaletteState();
                if (palette.open) palette.close();
            };

            clearBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                resetPaletteState();
                inputEl.focus();
            });

            inputEl.addEventListener('input', () => {
                clearBtn.hidden = inputEl.value.length === 0;
                clearTimeout(debounceTimer);
                debounceTimer = setTimeout(() => runSearch(inputEl.value), 320);
            });

            inputEl.addEventListener('keydown', (e) => {
                if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setActiveIndex(activeIdx + 1);
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setActiveIndex(activeIdx - 1);
                } else if (e.key === 'Enter') {
                    e.preventDefault();
                    if (activeIdx >= 0 && currentItems[activeIdx]) {
                        const row = resultsEl.querySelector(`.sfx-cmd-item[data-idx="${activeIdx}"]`);
                        navigateToItem(currentItems[activeIdx], row);
                    } else {
                        clearTimeout(debounceTimer);
                        runSearch(inputEl.value);
                    }
                }
            });

            palette.addEventListener('close', () => {
                resetPaletteState();
            });
            if (!('closedBy' in HTMLDialogElement.prototype)) {
                const outside = e => { const r = palette.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
                let pressedOutside = false;
                palette.addEventListener('pointerdown', e => { pressedOutside = e.button === 0 && outside(e); });
                palette.addEventListener('pointerup', e => { if (e.button === 0 && pressedOutside && outside(e)) closePalette(); });
            }

            openCommandPaletteFn = openPalette;
            closeCommandPaletteFn = closePalette;
        }

        mountCommandPalette();

        // Create and append the back-to-top button
        const topBtn = document.createElement('button');
        topBtn.id = 'sfx-back-to-top';
        topBtn.title = 'Back to Top';
        topBtn.innerHTML = `<svg viewBox="0 0 24 24"><path d="M18 15l-6-6-6 6"/></svg>`;
        document.body.appendChild(topBtn);

        // Bind click event
        topBtn.addEventListener('click', () => {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });

        // Trigger initial visibility
        updateBackToTopVisibility();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
