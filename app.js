// =============================
// BREAKERS WIKI APP
// =============================
const Wiki = (() => {

    // =============================
    // STATE & CONVERTERS
    // =============================
    let currentCharacterSections = {};
    let currentMatchupOpponents = {};
    let videoObserver = null;

    const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Restarts a CSS animation class on an element
    function replay(el, cls) {
        if (!el) return;
        el.classList.remove(cls);
        void el.offsetWidth;
        el.classList.add(cls);
    }

    // Characters excluded from the matchup list
    const EXCLUDED_FROM_MATCHUPS = ['bai-hu'];

    // Simple in-memory cache of raw markdown, keyed by character filename
    const characterCache = Object.create(null);

    // Symbols/HTML for numpad numbering
    const numpadToHtml = {
        '1': `<img class="input-icon" src="/media/inputs/Arcade-Stick-DL.png" alt="DOWN-LEFT">`,
        '2': `<img class="input-icon" src="/media/inputs/Arcade-Stick-Down.png" alt="DOWN">`,
        '236': `<img class="input-icon" src="/media/inputs/Arcade-Stick-Qcf.png" alt="QCF">`,
        '214': `<img class="input-icon" src="/media/inputs/Arcade-Stick-Qcb.png" alt="QCB">`,
        '3': `<img class="input-icon" src="/media/inputs/Arcade-Stick-DR.png" alt="DOWN-RIGHT">`,
        '319': '<img class="input-icon" src="/media/inputs/Arcade-Stick-Delta.png" alt="DELTA">',
        '360': '<img class="input-icon" src="/media/inputs/Arcade-Stick-360.png" alt="360">',
        '4': `<img class="input-icon" src="/media/inputs/Arcade-Stick-Left.png" alt="LEFT">`,
        '41236': '<img class="input-icon" src="/media/inputs/Arcade-Stick-Hcf.png" alt="HCF">',
        '5': '<span></span>',
        '6': `<img class="input-icon" src="/media/inputs/Arcade-Stick-Right.png" alt="RIGHT">`,
        '623': `<img class="input-icon" src="/media/inputs/Arcade-Stick-Dp.png" alt="DP">`,
        '646': '<img class="input-icon" src="/media/inputs/Arcade-Stick-LR.png" alt="LR">',
        '7': `<img class="input-icon" src="/media/inputs/Arcade-Stick-UL.png" alt="UP-LEFT">`,
        '8': `<img class="input-icon" src="/media/inputs/Arcade-Stick-Up.png" alt="UP">`,
        '9': `<img class="input-icon" src="/media/inputs/Arcade-Stick-UR.png" alt="UP-RIGHT">`,
        '[1]': '<img class="input-icon" src="/media/inputs/Arcade-Stick-CDb.png" alt="CHARGE">',
        '[4]': '<img class="input-icon" src="/media/inputs/Arcade-Stick-CBF.png" alt="CBF">',
    };

    const attackToSymbolsHtml = {
        'A': '<span class="btn-punch A">A</span>',
        'C': '<span class="btn-punch C">C</span>',
        'P': '<span class="btn-punch P">P</span>',
        'B': '<span class="btn-kick B">B</span>',
        'D': '<span class="btn-kick D">D</span>',
        'K': '<span class="btn-kick K">K</span>',
    };

    function convertToArrowsAndSymbolsHtml(text) {
        let converted = text;

        // 1. Replaces special notations
        converted = converted.replace(
            /720|360|236|319|214|41236|646|623/g,
            match => numpadToHtml[match] || match
        );

        // 2. Replaces notations in square brackets: [1]
        converted = converted.replace(
            /\[[1-9]\]/g,
            match => numpadToHtml[match] || match
        );

        // 3. Replaces notation digits individually
        // only when they are not part of a longer number
        converted = converted.replace(
            /(?<![0-9x])[1-9](?![0-9]|(?:st|nd|rd|th)\b)/gi,
            match => numpadToHtml[match] || match
        );

        // 4. Replaces attack buttons
        const attackPattern = /\b(A|C|B|D|P|K)\b/g;
        converted = converted.replace(
            attackPattern,
            match => attackToSymbolsHtml[match] || match
        );

        return converted;
    }

    function convertTextNodesToArrows(element, isInsideList = false) {
        const isAllowedSection = !!document.querySelector('.sub-link.active:not([data-subsection="infos"])');
        const inList = (isInsideList || ['UL', 'LI', 'SPAN'].includes(element.tagName)) && isAllowedSection;

        element.childNodes.forEach(node => {
            if (node.nodeType === Node.TEXT_NODE) {
                if (inList) {
                    const tempSpan = document.createElement('span');
                    tempSpan.innerHTML = convertToArrowsAndSymbolsHtml(node.nodeValue);
                    node.parentNode.replaceChild(tempSpan, node);
                }
            } else if (
                node.nodeType === Node.ELEMENT_NODE &&
                node.tagName !== 'A' &&
                !node.classList.contains('label')
            ) {
                convertTextNodesToArrows(node, inList);
            }
        });
    }


    // =============================
    // FOOTER YEAR
    // =============================
    function initScrollProgress() {
        const header = document.querySelector('header');
        if (!header) return;
        let ticking = false;
        const update = () => {
            const max = document.documentElement.scrollHeight - window.innerHeight;
            header.style.setProperty('--scroll', max > 0 ? Math.min(window.scrollY / max, 1).toFixed(4) : 0);
            ticking = false;
        };
        const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
        window.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onScroll, { passive: true });
        update();
    }

    function initFooterYear() {
        const yearSpan = document.getElementById("about-year");
        if (yearSpan) yearSpan.textContent = new Date().getFullYear();
    }


    // =============================
    // NAVIGATION
    // =============================
    function showSection(sectionId, triggerBtn = null) {
        // Cross-fade between pages with the View Transitions API when available
        if (document.startViewTransition && !prefersReducedMotion()) {
            document.startViewTransition(() => applySection(sectionId, triggerBtn, true));
        } else {
            applySection(sectionId, triggerBtn, false);
        }
    }

    function applySection(sectionId, triggerBtn = null, instant = false) {
        document.querySelectorAll('.wiki-section').forEach(sec => sec.classList.remove('active'));
        document.querySelectorAll('.nav-link').forEach(btn => btn.classList.remove('active'));

        const targetSection = document.getElementById(sectionId);
        if (targetSection) targetSection.classList.add('active');

        const hero = document.getElementById('hero-welcome');
        if (hero) hero.style.display = (sectionId === 'home') ? 'block' : 'none';

        if (triggerBtn) {
            triggerBtn.classList.add('active');
        } else {
            const fallbackBtn = document.querySelector(`.nav-link[data-section="${sectionId}"]`);
            if (fallbackBtn) fallbackBtn.classList.add('active');
        }

        document.querySelectorAll('.nav-link').forEach(btn => {
            if (btn.classList.contains('active')) btn.setAttribute('aria-current', 'page');
            else btn.removeAttribute('aria-current');
        });

        window.scrollTo({ top: 0, behavior: (instant || prefersReducedMotion()) ? 'instant' : 'smooth' });

        if (sectionId === 'characters') {
            const renderArea = document.getElementById('markdown-render');
            const activeCharBtn = document.querySelector('.char-btn.active');
            // Only auto-load if the section is still empty (avoid double-fetch when
            // the user clicked a character button from the home hero).
            if (activeCharBtn && renderArea && renderArea.querySelector('.empty-state')) {
                activeCharBtn.click();
            }
        }
    }


    // =============================
    // LOAD CHARACTER
    // =============================
    async function loadCharacter(charFileName, triggerBtn = null) {
        const isBaiHu = charFileName === 'bai-hu';

        // Remove the 'active' class from all buttons in all sidebars
        document.querySelectorAll('.char-btn').forEach(btn => btn.classList.remove('active'));

        // Add the 'active' class to all corresponding buttons (in both sidebars)
        document.querySelectorAll(`.char-btn[data-char="${charFileName}"]`).forEach(btn => {
            btn.classList.add('active');
        });

        const renderArea = document.getElementById('markdown-render');
        if (!renderArea) return;

        renderArea.innerHTML = '<p class="text-muted">Loading...</p>';

        try {
            let markdownText = characterCache[charFileName];
            if (!markdownText) {
                const response = await fetch(`characters/${charFileName}.md`);
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                markdownText = await response.text();
                characterCache[charFileName] = markdownText;
            }

            const rawSections = markdownText.split(/\n## /);
            const headerContent = renderMarkdown(rawSections[0]);

            currentCharacterSections = {
                infos: '',
                moves: '',
                guide: '',
                combos: '',
                matchups: ''
            };

            rawSections.slice(1).forEach(section => {
                const lines = section.split('\n');
                const title = lines[0].trim().toLowerCase();
                const body = lines.slice(1).join('\n');

                if (Object.prototype.hasOwnProperty.call(currentCharacterSections, title)) {
                    currentCharacterSections[title] = body;
                }
            });

            replay(renderArea, 'reveal-anim');
            replay(document.querySelector('.character-bg'), 'swap');

            renderArea.innerHTML = `
                <div class="char-header">${headerContent}</div>

                <div class="sub-nav">
                    <button class="sub-link active" data-subsection="infos" onclick="Wiki.switchSubSection('infos', this)">Infos</button>
                    <button class="sub-link" data-subsection="moves" onclick="Wiki.switchSubSection('moves', this)">Moves</button>
                    ${!isBaiHu ? `<button class="sub-link" data-subsection="guide" onclick="Wiki.switchSubSection('guide', this)">Guide</button>` : ''}
                    <button class="sub-link" data-subsection="combos" onclick="Wiki.switchSubSection('combos', this)">Combos</button>
                    ${!isBaiHu ? `<button class="sub-link" data-subsection="matchups" onclick="Wiki.switchSubSection('matchups', this)">Matchups</button>` : ''}
                </div>

                <div id="sub-content" class="sub-content">
                    ${renderMarkdown(currentCharacterSections.infos)}
                </div>
            `;

            scheduleVideoInit();

        } catch (err) {
            console.error(`[Wiki] Failed to load character "${charFileName}":`, err);
            currentCharacterSections = null;
            renderArea.innerHTML = `<p class="text-error">Error loading character. Please try again.</p>`;
        }
    }


    // =============================
    // SWITCH SUB SECTION
    // =============================
    function switchSubSection(category, triggerElement = null) {
        document.querySelectorAll('.sub-link').forEach(btn => btn.classList.remove('active'));

        const targetBtn = document.querySelector(`.sub-link[data-subsection="${category}"]`);
        if (targetBtn) {
            targetBtn.classList.add('active');
        }

        const contentArea = document.getElementById('sub-content');
        if (!contentArea) return;

        replay(contentArea, 'reveal-anim');

        if (category === 'matchups') {
            setupMatchupsSection(contentArea);
        } else {
            contentArea.innerHTML = renderMarkdown(currentCharacterSections[category] || '');
            scheduleVideoInit();
        }
    }


    // =============================
    // MATCHUPS SUB-SYSTEM
    // =============================

    function setupMatchupsSection(contentArea) {
        const rawMatchupText = currentCharacterSections.matchups || '';

        const rawOpponents = rawMatchupText.split(/\n### /);
        currentMatchupOpponents = {};

        rawOpponents.slice(1).forEach(oppSection => {
            const lines = oppSection.split('\n');
            const opponentId = lines[0].trim().toLowerCase();
            const opponentBody = lines.slice(1).join('\n');
            currentMatchupOpponents[opponentId] = opponentBody;
        });

        const mainSidebarButtons = document.querySelectorAll('#characters .char-sidebar .char-btn');

        let matchupSidebarHtml = '';
        mainSidebarButtons.forEach(btn => {
            const charFile = btn.dataset.char;
            if (!charFile || EXCLUDED_FROM_MATCHUPS.includes(charFile)) return;

            const imgHtml = btn.querySelector('img')?.outerHTML ?? charFile;

            matchupSidebarHtml += `
                <button
                    class="char-btn matchup-opp-btn"
                    data-opp="${charFile}"
                    onclick="Wiki.loadOpponentMatchup('${charFile}', this)"
                >
                    ${imgHtml}
                </button>
            `;
        });

        contentArea.innerHTML = `
            <h3>Matchups tips</h3>

            <div class="char-layout matchup-layout">
                <aside class="char-sidebar matchup-sidebar">
                    ${matchupSidebarHtml}
                </aside>

                <div id="matchup-data-display" class="matchup-data-display">
                    <p class="text-muted">Select an opponent to view matchup strategies.</p>
                </div>
            </div>
        `;

        const firstOpponentBtn = contentArea.querySelector('.matchup-opp-btn');
        if (firstOpponentBtn) firstOpponentBtn.click();
    }

function loadOpponentMatchup(opponentId, triggerBtn = null) {
    document.querySelectorAll('.matchup-opp-btn').forEach(btn => btn.classList.remove('active'));

    if (triggerBtn) {
        triggerBtn.classList.add('active');
    } else {
        const fallbackBtn = document.querySelector(`.matchup-opp-btn[data-opp="${opponentId}"]`);
        if (fallbackBtn) fallbackBtn.classList.add('active');
    }

    const displayArea = document.getElementById('matchup-data-display');
    if (!displayArea) return;

    const content = currentMatchupOpponents[opponentId.toLowerCase()];

    if (!content) {
        displayArea.innerHTML = '<p class="text-muted">No matchup data available for this opponent.</p>';
        replay(displayArea, 'reveal-anim');
        return;
    }

    displayArea.innerHTML = renderMarkdown(content);

    // Décalage léger sur les cartes / blocs enfants
    if (!prefersReducedMotion()) {
        Array.from(displayArea.children).forEach((child, index) => {
            child.style.animationDelay = `${Math.min(index * 45, 225)}ms`;
        });
    } else {
        Array.from(displayArea.children).forEach(child => {
            child.style.animationDelay = '';
        });
    }

    replay(displayArea, 'reveal-anim');
    scheduleVideoInit();
}


    // =============================
    // MOVELIST TABLE RENDERER
    // =============================
    function renderMovesSection(md) {
        return md.replace(/### (Normals|Commands|Specials|Supers|Throws)([\s\S]*?)(?=\n### |\n## |$)/gi, (match, category, body) => {
            const catLower = category.toLowerCase();
            const lines = body.trim().split('\n').filter(l => l.trim());
            let movesHtml = '';

            for (let i = 0; i < lines.length; i++) {
                const line = lines[i].trim();

                if (line.startsWith('>')) continue;

                const parts = line.split('|');
                const name = parts[0].trim();
                const input = parts[1] ? parts[1].trim() : '';

                let detailsArray = [];
                while (lines[i + 1] && lines[i + 1].trim().startsWith('>')) {
                    detailsArray.push(lines[i + 1].trim().substring(1).trim());
                    i++;
                }

                if (detailsArray.length > 0) {
                    const detailsContent = detailsArray.map(line => `<span>${line}</span>`).join('<br>');

                    movesHtml += `
                <details class="move-details">
                    <summary class="move">
                        <span>${name}</span>
                        <span>${input}</span>
                    </summary>
                    <div class="move-content">
                        ${detailsContent}
                    </div>
                </details>`;
                } else {
                    movesHtml += `
                <div class="move no-click">
                    <span>${name}</span>
                    <span>${input}</span>
                </div>`;
                }
            }

            return `<div class="command-list"><h2 class="${catLower}">${category}</h2>${movesHtml}</div>`;
        });
    }


    // =============================
    // MARKDOWN LINKS CONFIGURATION
    // =============================
    if (typeof marked !== 'undefined') {
        marked.use({
            renderer: {
                link({ href, title, text }) {
                    const titleAttr = title ? `title="${title}"` : '';
                    return `<a href="${href}" target="_blank" rel="noopener noreferrer" ${titleAttr}>${text}</a>`;
                }
            }
        });
    } else {
        console.warn('[Wiki] marked.js is not loaded — markdown rendering will be unavailable.');
    }


    // =============================
    // MARKDOWN ENGINE
    // =============================
    function renderMarkdown(md) {
        if (!md) return '<p class="text-muted">No data available.</p>';
        if (typeof marked === 'undefined') {
            return '<p class="text-error">Markdown parser failed to load.</p>';
        }

        const processed = renderMovesSection(md);
        let html = marked.parse(processed);
        html = replaceInputs(html);

        // Automatic transformation filtered by tag and text pattern
        const tempContainer = document.createElement('div');
        tempContainer.innerHTML = html;
        convertTextNodesToArrows(tempContainer);

        return tempContainer.innerHTML;
    }


    // =============================
    // INPUT SYSTEM ([QCF], [DP], etc.)
    // =============================
    const INPUT_IMAGES = {
        "QCF": '<img class="input-icon" src="/media/inputs/Arcade-Stick-Qcf.png" alt="QCF">',
        "HCF": '<img class="input-icon" src="/media/inputs/Arcade-Stick-Hcf.png" alt="HCF">',
        "QCB": '<img class="input-icon" src="/media/inputs/Arcade-Stick-Qcb.png" alt="QCB">',
        "DP": '<img class="input-icon" src="/media/inputs/Arcade-Stick-Dp.png" alt="DP">',
        "P": '<img class="input-icon" src="/media/inputs/Arcade-Stick-P.png" alt="P">',
        "K": '<img class="input-icon" src="/media/inputs/Arcade-Stick-K.png" alt="K">',
        "A": '<img class="input-icon" src="/media/inputs/Arcade-Stick-A.png" alt="A">',
        "B": '<img class="input-icon" src="/media/inputs/Arcade-Stick-B.png" alt="B">',
        "C": '<img class="input-icon" src="/media/inputs/Arcade-Stick-C.png" alt="C">',
        "D": '<img class="input-icon" src="/media/inputs/Arcade-Stick-D.png" alt="D">',
        "AIR": '<img class="input-icon" src="/media/inputs/Control-Modifier-Air.png" alt="AIR">',
        "DOWN": '<img class="input-icon" src="/media/inputs/Arcade-Stick-Down.png" alt="DOWN">',
        "UP": '<img class="input-icon" src="/media/inputs/Arcade-Stick-Up.png" alt="UP">',
        "LEFT": '<img class="input-icon" src="/media/inputs/Arcade-Stick-Left.png" alt="LEFT">',
        "RIGHT": '<img class="input-icon" src="/media/inputs/Arcade-Stick-Right.png" alt="RIGHT">',
        "DOWN-LEFT": '<img class="input-icon" src="/media/inputs/Arcade-Stick-DL.png" alt="DOWN-LEFT">',
        "DOWN-RIGHT": '<img class="input-icon" src="/media/inputs/Arcade-Stick-DR.png" alt="DOWN-RIGHT">',
        "UP-LEFT": '<img class="input-icon" src="/media/inputs/Arcade-Stick-UL.png" alt="UP-LEFT">',
        "UP-RIGHT": '<img class="input-icon" src="/media/inputs/Arcade-Stick-UR.png" alt="UP-RIGHT">',
        "360": '<img class="input-icon" src="/media/inputs/Arcade-Stick-360.png" alt="360">',
        "360R": '<img class="input-icon" src="/media/inputs/Arcade-Stick-360-R.png" alt="360R">',
        "CHARGE": '<img class="input-icon" src="/media/inputs/Arcade-Stick-CDb.png" alt="CHARGE">',
        "TAP": '<img class="input-icon" src="/media/inputs/Control-Modifier-Tap.png" alt="TAP">',
        "CBF": '<img class="input-icon" src="/media/inputs/Arcade-Stick-CBF.png" alt="CBF">',
        "DELTA": '<img class="input-icon" src="/media/inputs/Arcade-Stick-Delta.png" alt="DELTA">',
        "CDU": '<img class="input-icon" src="/media/inputs/Arcade-Stick-CDU.png" alt="CDU">',
        "LR": '<img class="input-icon" src="/media/inputs/Arcade-Stick-LR.png" alt="LR">',
        "LOW": '<span class="move-tag" style="background-color:#d75a56">Low</span>',
        "MID": '<span class="move-tag" style="background-color:#f4a261">Mid</span>',
        "HIGH": '<span class="move-tag" style="background-color:#d75a56">High</span>',
        "SPECIAL": '<span class="move-tag" style="background-color:#8a7fbe">Special</span>',
        "SUPER": '<span class="move-tag" style="background-color:#cd7aac">Super</span>',
        "HKD": '<span class="move-tag" style="background-color:#9c9c9c">Hard Knockdown</span>',
        "THROW": '<span class="move-tag" style="background-color:#a66816">Throw</span>',
        "REVERSAL": '<span class="move-tag" style="background-color:#02aaaa">Reversal</span>',
        "LAUNCHER": '<span class="move-tag" style="background-color:#51b0e7">Launcher</span>'
    };

    function replaceInputs(html) {
        // Restricted to known keys to avoid clashing with image alt syntax
        return html.replace(/\[([A-Z0-9-]+)\]/gi, (match, key) => {
            const replacement = INPUT_IMAGES[key.toUpperCase()];
            return replacement ? replacement : match;
        });
    }


    // =============================
    // VIDEO.JS & LAZY-LOADING ENGINE
    // =============================
    function scheduleVideoInit() {
        requestAnimationFrame(() => applyLazyVideoJS());
    }

    let videojsRetries = 0;
    function initVideoJS(videoElement) {
        if (typeof videojs === 'undefined') {
            if (videojsRetries++ < 50) {
                setTimeout(() => initVideoJS(videoElement), 100);
            } else {
                console.warn('[Wiki] video.js failed to load after multiple retries.');
            }
            return;
        }
        videojsRetries = 0;

        if (videoElement.classList.contains('vjs-tech') || videoElement.hasAttribute('data-vjs-player')) return;

        // 1. Determine poster automatically
        let posterSrc = videoElement.getAttribute('data-poster');

        if (!posterSrc) {
            const source = videoElement.querySelector('source');

            const videoSrc =
                source?.getAttribute('data-src') ||
                source?.getAttribute('src') ||
                videoElement.getAttribute('src');

            if (videoSrc && /\.mp4(?:[?#].*)?$/i.test(videoSrc)) {
                posterSrc = videoSrc.replace(/\.mp4(?=([?#]|$))/i, '.jpg');
            }
        }

        if (posterSrc) {
            videoElement.setAttribute('poster', posterSrc);
        }

        // 2. Then activate the video source
        const source = videoElement.querySelector('source[data-src]');
        if (source) {
            source.setAttribute('src', source.getAttribute('data-src'));
            source.removeAttribute('data-src');
        }

        videoElement.load();

        videoElement.classList.add('video-js', 'vjs-default-skin', 'vjs-big-play-centered');

        const player = videojs(videoElement, {
            controls: true,
            autoplay: videoElement.hasAttribute('autoplay'),
            loop: true,
            muted: true,
            html5: {
                nativeAudioTracks: false,
                nativeVideoTracks: false
            },
            playsinline: true,
            preload: 'metadata'
        });

        player.ready(() => {
            if (videoElement.hasAttribute('autoplay')) {
                player.play().catch(err => console.warn("[Wiki] Autoplay blocked:", err));
            }
        });
    }

    function applyLazyVideoJS() {
        const videos = document.querySelectorAll(
            '#markdown-render video:not(.video-js), video.card-video:not(.video-js)'
        );

        if (!videos.length) return;

        if (videoObserver) {
            videoObserver.disconnect();
            videoObserver = null;
        }

        if ('IntersectionObserver' in window) {
            videoObserver = new IntersectionObserver((entries, observer) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        initVideoJS(entry.target);
                        observer.unobserve(entry.target);
                    }
                });
            }, { rootMargin: "200px 0px" });

            videos.forEach(video => {
                video.setAttribute('preload', 'none');
                videoObserver.observe(video);
            });
        } else {
            videos.forEach(video => initVideoJS(video));
        }
    }


    // =============================
    // INIT
    // =============================
    function init() {
        initFooterYear();
        initScrollProgress();
        scheduleVideoInit();
    }

    return {
        init,
        showSection,
        loadCharacter,
        switchSubSection,
        loadOpponentMatchup,
    };

})();


// =============================
// STARTUP
// =============================
document.addEventListener('DOMContentLoaded', () => Wiki.init());