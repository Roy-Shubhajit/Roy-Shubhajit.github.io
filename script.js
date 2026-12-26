// Shared behaviour for every page, plus the list of updates (see getUpdates)
class PortfolioApp {
    constructor() {
        this.init();
    }

    init() {
        // The theme itself is applied by the inline script in <head>
        this.setupThemeToggle();
        this.setupNavIcons();
        this.setupTabBar();
        this.setupSlidingIndicator(document.getElementById('navLinks'), 'nav-indicator:pill');
        this.setupSlidingIndicator(document.querySelector('.tab-bar'), 'nav-indicator:tabs');
        this.populateRecentUpdates();
        this.populateUpdatesHistory();
        this.setupExpandableAbstracts();
        this.setupCopyButtons();
        this.setupFigureViewer();
        this.setupSectionNav();
    }

    setupThemeToggle() {
        const toggle = document.getElementById('themeToggle');
        if (!toggle) return;

        const root = document.documentElement;
        const isDark = () => root.classList.contains('dark-mode');

        // Keep the button state and the browser's own bars in step with the page
        const reflect = () => {
            toggle.setAttribute('aria-pressed', String(isDark()));
            document.querySelectorAll('meta[name="theme-color"]').forEach(meta => {
                meta.content = isDark() ? '#0B0D12' : '#F5F5F7';
            });
        };
        toggle.setAttribute('aria-label', 'Dark mode');
        reflect();

        toggle.addEventListener('click', () => {
            const applyTheme = () => {
                root.classList.toggle('dark-mode');
                try {
                    localStorage.setItem('theme', isDark() ? 'dark' : 'light');
                } catch (e) { /* storage blocked: the choice lasts for this page */ }
                reflect();
            };

            // Cross-fade the whole page in one pass where supported
            if (!document.startViewTransition || this.prefersReducedMotion()) {
                applyTheme();
                return;
            }
            root.classList.add('theme-switching');
            document.startViewTransition(applyTheme).finished
                .finally(() => root.classList.remove('theme-switching'));
        });

        // Follow the system until the visitor picks a theme here
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => {
            let chosen = null;
            try { chosen = localStorage.getItem('theme'); } catch (err) { /* ignore */ }
            if (chosen) return;
            root.classList.toggle('dark-mode', e.matches);
            reflect();
        });
    }

    prefersReducedMotion() {
        return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    // Icon and short label for each nav destination, shared by the header
    // pill and the mobile tab bar
    navItems() {
        const svg = paths => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
        return {
            'index.html': ['Home', svg('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>')],
            'publications.html': ['Papers', svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h6"/>')],
            'projects.html': ['Projects', svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>')],
            'roles.html': ['Roles', svg('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M3 13h18"/>')],
            'photos.html': ['Photos', svg('<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="8.5" cy="10" r="1.7"/><path d="m4 18 5.5-5 3.5 3 3-2.5 4.5 4"/>')],
            'cv.html': ['CV', svg('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M6 16c.6-1.5 1.8-2.2 3-2.2s2.4.7 3 2.2M14 9h4M14 13h4"/>')]
        };
    }

    // Hrefs start with / on the 404 page, which can be served from any depth.
    // Prefix each header pill link with its icon
    setupNavIcons() {
        const navLinks = document.getElementById('navLinks');
        if (!navLinks) return;

        const items = this.navItems();
        navLinks.querySelectorAll('a').forEach(link => {
            const item = items[link.getAttribute('href').replace(/^\//, '')];
            if (item) link.insertAdjacentHTML('afterbegin', item[1]);
        });
    }

    // Mobile tab bar: icon + short label for each header link, shown at the
    // bottom of the screen on small viewports (see .tab-bar in style.css)
    setupTabBar() {
        const navLinks = document.getElementById('navLinks');
        if (!navLinks) return;

        const items = this.navItems();
        const bar = document.createElement('nav');
        bar.className = 'tab-bar';
        bar.setAttribute('aria-label', 'Site');

        navLinks.querySelectorAll('a').forEach(link => {
            const href = link.getAttribute('href');
            const [label, icon] = items[href.replace(/^\//, '')] || [link.textContent.trim(), ''];
            const tab = document.createElement('a');
            tab.href = href;
            tab.innerHTML = `${icon}<span>${label}</span>`;
            if (link.classList.contains('active')) {
                tab.classList.add('active');
                tab.setAttribute('aria-current', 'page');
            }
            bar.appendChild(tab);
        });

        const wrap = document.createElement('div');
        wrap.className = 'tab-bar-wrap';
        wrap.appendChild(bar);
        document.body.appendChild(wrap);
    }

    // One highlight pill that slides between tabs. Each page is a separate
    // document, so the slide is synced by time rather than position: a click
    // records where the slide started and when, and the next page joins the
    // same animation at however far along it should be by now. (Browsers
    // keep painting the old page while the new one loads, so any position
    // saved on the way out can already be stale by the time it is shown.)
    setupSlidingIndicator(container, storageKey) {
        if (!container) return;

        const DURATION = 400;
        const EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

        const indicator = document.createElement('span');
        indicator.className = 'nav-indicator';
        indicator.setAttribute('aria-hidden', 'true');
        container.prepend(indicator);
        container.classList.add('has-indicator');

        const links = [...container.querySelectorAll('a')];
        const active = links.find(link => link.classList.contains('active'));

        // Relative to the container's padding box, where the indicator is positioned
        const offsetIn = r => {
            const box = container.getBoundingClientRect();
            return { left: r.left - box.left - container.clientLeft, width: r.width };
        };
        const rectOf = link => offsetIn(link.getBoundingClientRect());
        const visible = () => container.offsetWidth > 0;
        const frame = rect => ({ transform: `translateX(${rect.left}px)`, width: `${rect.width}px` });

        const place = rect => {
            indicator.getAnimations().forEach(anim => anim.cancel());
            Object.assign(indicator.style, frame(rect), { opacity: '1' });
        };

        // Rest at `to`, animating from `from` as if the slide began `elapsed` ms ago
        const slide = (from, to, elapsed) => {
            place(to);
            if (elapsed >= DURATION || this.prefersReducedMotion()) return;
            const anim = indicator.animate([frame(from), frame(to)], { duration: DURATION, easing: EASING });
            anim.currentTime = Math.max(0, elapsed);
        };

        let pending = null;
        try {
            pending = JSON.parse(sessionStorage.getItem(storageKey));
            sessionStorage.removeItem(storageKey);
        } catch (e) { /* storage unavailable: just place it */ }

        if (active && visible()) {
            if (pending && pending.from && pending.from.width > 0) {
                slide(pending.from, rectOf(active), Date.now() - pending.startedAt);
            } else {
                place(rectOf(active));
            }
        }

        // Start the slide on this page; the next page picks it up mid-flight
        links.forEach(link => {
            link.addEventListener('click', e => {
                if (!visible() || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                const from = offsetIn(indicator.getBoundingClientRect());
                try {
                    sessionStorage.setItem(storageKey, JSON.stringify({ from, startedAt: Date.now() }));
                } catch (e) { /* ignore */ }
                slide(from, rectOf(link), 0);
            });
        });

        // Font swap or resize changes tab widths: re-place once nothing is moving
        const settle = () => {
            if (!active || !visible()) return;
            const running = indicator.getAnimations().find(anim => anim.playState === 'running');
            if (running) running.finished.then(() => place(rectOf(active)), () => {});
            else place(rectOf(active));
        };
        if (document.fonts) document.fonts.ready.then(settle);
        window.addEventListener('resize', this.debounce(settle, 100));
        // Back/forward cache: snap back to this page's own tab
        window.addEventListener('pageshow', e => { if (e.persisted) settle(); });
    }

    // Every milestone on the site. To add one, copy an entry to the top of the
    // list: `type` picks the icon and the filter, `link` is where a click goes.
    getUpdates() {
        const recentUpdates = [
            {
                title: "Reviewer - WWW 2027",
                description: "The ACM Web Conference",
                date: "2026-12-18",
                type: "service",
                link: "roles.html#reviewing"
            },
            {
                title: "Attended: CODS 2026",
                description: "ACM IKDD International Conference on Data Science, Dhirubhai Ambani University, Gandhinagar",
                date: "2026-12-13",
                type: "event",
                link: "cv.html#events"
            },
            {
                title: "Attended: LoG 2026",
                description: "Learning on Graphs Conference, Northeastern University, Boston",
                date: "2026-11-20",
                type: "event",
                link: "cv.html#events"
            },
            {
                title: "Spotlight presentation at the LoG New Delhi Meetup",
                description: "Gave a spotlight presentation at the Learning on Graphs New Delhi Meetup 2026, held at IIT Delhi.",
                date: "2026-03-28",
                type: "event",
                link: "roles.html#talks"
            },
            {
                title: "Attended: WSDM 2026",
                description: "ACM International Conference on Web Search and Data Mining, Boise, USA",
                date: "2026-02-26",
                type: "event",
                link: "cv.html#events"
            },
            {
                title: "Reviewer - ICASSP 2027",
                description: "IEEE International Conference on Acoustics, Speech and Signal Processing",
                date: "2026-11-20",
                type: "service",
                link: "roles.html#reviewing"
            },
            {
                title: "Paper Accepted: FIT-GNN",
                description: "Faster GNN inference through coarsening, in the TMLR track at LoG 2026",
                date: "2026-10-13",
                type: "publication",
                link: "publications.html#fit-gnn"
            },
            {
                title: "Paper on ArXiv: T-SNN",
                description: "Temporal simplicial neural networks for EEG decoding",
                date: "2026-09-27",
                type: "publication",
                link: "publications.html#t-snn"
            },
            {
                title: "Paper Accepted: FIT-GNN",
                description: "Faster GNN inference through coarsening, in the Hot-off-the-Press track at AutoML 2026",
                date: "2026-08-17",
                type: "publication",
                link: "publications.html#fit-gnn"
            },
            {
                title: "Reviewer - LoG 2026",
                description: "Learning on Graphs Conference",
                date: "2026-08-13",
                type: "service",
                link: "roles.html#reviewing"
            },
            {
                title: "Completed IBM Research Internship",
                description: "Research Intern in Platforms in AI, Bangalore",
                date: "2026-08-07",
                type: "experience",
                link: "roles.html#internships"
            },
            {
                title: "Released Package: simplicial-sindy",
                description: "Published simplicial-sindy on PyPI, a package for discovering simplicial complexes from multivariate time series",
                date: "2026-07-29",
                type: "project",
                link: "projects.html#simplicial-sindy"
            },
            {
                title: "Attended: ACM SIGMOD/PODS 2026",
                description: "Bangalore, India",
                date: "2026-05-31",
                type: "event",
                link: "cv.html#events"
            },
            {
                title: "Paper on ArXiv: SiST-GNN",
                description: "Simultaneous spatial-temporal message passing for dynamic graph representation learning",
                date: "2026-05-25",
                type: "publication",
                link: "publications.html#sist-gnn"
            },
            {
                title: "Started IBM Research Internship",
                description: "Research Intern in Platforms in AI, Bangalore",
                date: "2026-05-08",
                type: "experience",
                link: "roles.html#internships"
            },
            {
                title: "Paper Published: FIT-GNN",
                description: "Faster GNN inference through coarsening, in TMLR",
                date: "2026-03-02",
                type: "publication",
                link: "publications.html#fit-gnn"
            },
            {
                title: "Paper Published: Local Fragments, Global Gains",
                description: "Subgraph counting with GNNs, at Web&Graph @ WSDM 2026",
                date: "2025-12-22",
                type: "publication",
                link: "publications.html#local-fragments"
            },
            {
                title: "Attended: IndoML 2025",
                description: "Indian Symposium on Machine Learning, BITS Pilani Hyderabad",
                date: "2025-12-19",
                type: "event",
                link: "cv.html#events"
            },
            {
                title: "Attended: Frontiers of Graph Algorithms",
                description: "Workshop on Dynamic, Distributed, and Streaming Algorithms on Graphs at IISc Bangalore",
                date: "2025-12-08",
                type: "event",
                link: "cv.html#events"
            },
            {
                title: "Reviewer - Empowering Global South AI @ AAAI 2026",
                description: "Workshop on Empowering Global South AI",
                date: "2025-12-01",
                type: "service",
                link: "roles.html#reviewing"
            },
            {
                title: "Reviewer - GCLR @ AAAI 2026",
                description: "Workshop on Graphs and more Complex Structures For Learning and Reasoning",
                date: "2025-10-24",
                type: "service",
                link: "roles.html#reviewing"
            },
            {
                title: "Paper Published: Local Fragments, Global Gains",
                description: "Subgraph counting with GNNs, at DiffCoAlg @ NeurIPS 2025",
                date: "2025-09-23",
                type: "publication",
                link: "publications.html#local-fragments"
            },
            {
                title: "Received Best Poster Award",
                description: "For a poster on Scalable Graph Neural Networks",
                date: "2025-08-15",
                type: "award",
                link: "cv.html#awards"
            },
            {
                title: "Reviewer - NeurIPS 2025",
                description: "Main Track and Dataset Track",
                date: "2025-07-20",
                type: "service",
                link: "roles.html#reviewing"
            },
            {
                title: "Teaching Assistant - Scalable Data Science",
                description: "NPTEL course, IIT Gandhinagar",
                date: "2025-07-01",
                type: "teaching",
                link: "roles.html#teaching"
            },
            {
                title: "Tutorial at ACM Summer School - Graph Neural Network",
                description: "A hands-on session on the theory of GNNs and how to implement them",
                date: "2025-06-11",
                type: "teaching",
                link: "roles.html#talks"
            },
            {
                title: "Ethics Reviewer - NeurIPS 2024",
                description: "Neural Information Processing Systems",
                date: "2024-08-01",
                type: "service",
                link: "roles.html#reviewing"
            },
            {
                title: "Attended: Neuroscience, Data Science and Dynamics",
                description: "Interdisciplinary conference at ICTS Bangalore",
                date: "2025-04-21",
                type: "event",
                link: "cv.html#events"
            },
            {
                title: "Volunteer - FSTTCS 2024",
                description: "Foundations of Software Technology and Theoretical Computer Science conference",
                date: "2024-12-14",
                type: "service",
                link: "roles.html#volunteering"
            }
        ];

        // Sort by date (most recent first)
        return recentUpdates.sort((a, b) => new Date(b.date) - new Date(a.date));
    }

    updateIcon(type) {
        const paths = {
            publication: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
            event: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
            service: '<path d="M4 5.5h16v11H9.5L5.5 20v-3.5H4z"/><path d="m9 11 2 2 4-4"/>',
            teaching: '<path d="m12 4.5 10 5-10 5-10-5z"/><path d="M6.5 12v4.5c1.5 1.3 3.4 2 5.5 2s4-.7 5.5-2V12"/>',
            experience: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
            project: '<path d="M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7z"/><path d="M3.3 7 12 12l8.7-5M12 22V12"/>',
            award: '<circle cx="12" cy="9" r="5.5"/><path d="m8.5 13.5-1.5 7 5-2.5 5 2.5-1.5-7"/>'
        };
        return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[type] || ''}</svg>`;
    }

    // One row, used by both the home page and the updates page
    createUpdateElement(update, dateOptions) {
        const item = document.createElement('li');
        item.innerHTML = `
            <a class="timeline-item" href="${update.link}">
                <span class="timeline-icon is-${update.type}">${this.updateIcon(update.type)}</span>
                <span class="timeline-body">
                    <span class="timeline-title">${update.title}</span>
                    <span class="timeline-description">${update.description}</span>
                </span>
                <time class="timeline-date" datetime="${update.date}">${this.formatDate(update.date, dateOptions)}</time>
            </a>
        `;
        return item;
    }

    // Home page: the 6 most recent updates
    populateRecentUpdates() {
        const container = document.getElementById('updatesContainer');
        if (!container) return;

        this.getUpdates().slice(0, 6).forEach(update => {
            container.appendChild(this.createUpdateElement(update, { month: 'short', day: 'numeric', year: 'numeric' }));
        });
    }

    // Updates page: every update, grouped by year, with type filters
    populateUpdatesHistory() {
        const timeline = document.getElementById('updatesTimeline');
        const filters = document.getElementById('updatesFilters');
        if (!timeline || !filters) return;

        const updates = this.getUpdates();
        const label = type => type.charAt(0).toUpperCase() + type.slice(1);
        const types = ['all', ...new Set(updates.map(update => update.type))];

        const render = type => {
            timeline.replaceChildren();
            const shown = type === 'all' ? updates : updates.filter(update => update.type === type);
            let list = null;
            let currentYear = null;

            shown.forEach(update => {
                const year = update.date.slice(0, 4);
                if (year !== currentYear) {
                    currentYear = year;
                    const group = document.createElement('section');
                    group.className = 'timeline-year';
                    group.innerHTML = `<h2 class="timeline-year-title">${year}</h2><ol class="timeline-list"></ol>`;
                    list = group.querySelector('ol');
                    timeline.appendChild(group);
                }
                list.appendChild(this.createUpdateElement(update, { month: 'short', day: 'numeric' }));
            });

            filters.querySelectorAll('.filter-chip').forEach(chip => {
                chip.setAttribute('aria-pressed', String(chip.dataset.type === type));
            });
        };

        types.forEach(type => {
            const count = type === 'all' ? updates.length : updates.filter(update => update.type === type).length;
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'filter-chip';
            chip.dataset.type = type;
            chip.innerHTML = `${label(type)} <span>${count}</span>`;
            chip.addEventListener('click', () => {
                render(type);
                // Keep the filter in the address, so a filtered view can be shared
                history.replaceState(null, '', type === 'all' ? location.pathname : `#${type}`);
            });
            filters.appendChild(chip);
        });

        const fromHash = () => {
            const type = location.hash.slice(1);
            render(types.includes(type) ? type : 'all');
        };
        window.addEventListener('hashchange', fromHash);
        fromHash();
    }

    // Dates are plain calendar days, so read them in UTC. Otherwise visitors
    // west of Greenwich would see every update a day early.
    formatDate(dateString, options) {
        return new Date(dateString).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });
    }

    // Publication abstracts start clamped to a few lines; add a toggle only
    // where the text actually overflows
    setupExpandableAbstracts() {
        document.querySelectorAll('.publication .card-description').forEach(desc => {
            if (desc.scrollHeight <= desc.clientHeight + 1) return;

            const toggle = document.createElement('button');
            toggle.type = 'button';
            toggle.className = 'read-more';
            toggle.textContent = 'Read more';
            toggle.setAttribute('aria-expanded', 'false');
            toggle.addEventListener('click', () => {
                const expanded = desc.classList.toggle('expanded');
                toggle.textContent = expanded ? 'Show less' : 'Read more';
                toggle.setAttribute('aria-expanded', String(expanded));
            });
            desc.after(toggle);
        });
    }

    // A copy button on every code block (BibTeX entries and install snippets)
    setupCopyButtons() {
        if (!navigator.clipboard) return;

        document.querySelectorAll('.cite pre, .snippets pre').forEach(pre => {
            const wrap = document.createElement('div');
            wrap.className = 'code-block';
            pre.replaceWith(wrap);

            const copy = document.createElement('button');
            copy.type = 'button';
            copy.className = 'copy-button';
            copy.textContent = 'Copy';
            copy.addEventListener('click', async () => {
                try {
                    await navigator.clipboard.writeText(pre.textContent);
                    copy.textContent = 'Copied';
                } catch (e) {
                    copy.textContent = 'Press Ctrl+C';
                    getSelection().selectAllChildren(pre);
                }
                setTimeout(() => { copy.textContent = 'Copy'; }, 1800);
            });
            wrap.append(pre, copy);
        });
    }

    // Paper figures and photos open in place. Photos also step through their
    // album. Without JavaScript the same link simply opens the image.
    setupFigureViewer() {
        const links = [...document.querySelectorAll('.card-figure a, .photo')];
        if (!links.length || typeof HTMLDialogElement === 'undefined') return;

        const icon = path => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
        const dialog = document.createElement('dialog');
        dialog.className = 'figure-viewer';
        dialog.innerHTML = `
            <form method="dialog">
                <button type="button" data-step="-1" aria-label="Previous photo">${icon('m14.5 5-7 7 7 7')}</button>
                <button type="button" data-step="1" aria-label="Next photo">${icon('m9.5 5 7 7-7 7')}</button>
                <button aria-label="Close">${icon('M6 6l12 12M18 6 6 18')}</button>
            </form>
            <div class="figure-viewer-scroll"><img alt=""></div>
            <p aria-live="polite"></p>
        `;
        document.body.appendChild(dialog);
        let image = dialog.querySelector('img');
        const steps = dialog.querySelectorAll('[data-step]');
        let group = [];
        let at = 0;
        let full;

        const load = link => {
            const photo = new Image();
            photo.src = link.href;
            return photo;
        };
        const show = index => {
            at = (index + group.length) % group.length;
            const link = group[at];
            const small = link.querySelector('img');
            const alt = small.alt;
            const caption = link.parentElement.querySelector('figcaption');
            // A new element each time, because an <img> keeps showing its old
            // picture until the next one has downloaded. The small copy from
            // the page stands in until the full photo is ready.
            const next = new Image();
            next.alt = alt;
            next.src = small.currentSrc || small.src;
            next.style.setProperty('--ratio', small.getAttribute('width') / small.getAttribute('height'));
            image.replaceWith(next);
            image = next;
            // Stop a photo that was skipped before it finished downloading
            if (full && !full.complete) full.src = '';
            full = load(link);
            const { href } = link;
            full.decode().then(() => {
                if (image !== next) return;
                next.src = href;
                if (group.length > 1) [1, -1].forEach(by => load(group[(at + by + group.length) % group.length]));
            }).catch(() => {});
            dialog.querySelector('p').textContent = caption ? caption.textContent : alt;
        };
        const step = by => { if (group.length > 1) show(at + by); };

        links.forEach(link => {
            link.addEventListener('click', e => {
                if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                e.preventDefault();
                const isPhoto = link.classList.contains('photo');
                group = isPhoto ? [...link.closest('.album').querySelectorAll('.photo')] : [link];
                dialog.classList.toggle('is-photo', isPhoto);
                dialog.setAttribute('aria-label', isPhoto ? 'Photo' : 'Figure');
                steps.forEach(button => { button.hidden = group.length < 2; });
                show(group.indexOf(link));
                dialog.showModal();
            });
        });
        steps.forEach(button => button.addEventListener('click', () => step(Number(button.dataset.step))));
        dialog.addEventListener('keydown', e => {
            const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
            if (by) step(by);
        });
        dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
    }

    // Side navigation on the CV and Roles pages: mark the section being read
    setupSectionNav() {
        const links = [...document.querySelectorAll('.toc a')];
        if (!links.length) return;

        const sections = links.map(link => document.querySelector(link.getAttribute('href')));
        const mark = () => {
            const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
            let index = sections.filter(section => section.getBoundingClientRect().top < window.innerHeight * 0.35).length - 1;
            if (atEnd) index = sections.length - 1;
            links.forEach((link, i) => {
                if (i === Math.max(index, 0)) link.setAttribute('aria-current', 'true');
                else link.removeAttribute('aria-current');
            });
        };
        window.addEventListener('scroll', mark, { passive: true });
        window.addEventListener('resize', mark);
        mark();
    }

    // Wait for a burst of events to finish before reacting
    debounce(func, wait) {
        let timeout;
        return function executedFunction(...args) {
            const later = () => {
                clearTimeout(timeout);
                func(...args);
            };
            clearTimeout(timeout);
            timeout = setTimeout(later, wait);
        };
    }
}

// Initialize the application when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    try {
        new PortfolioApp();
    } catch (error) {
        console.error('Failed to initialize Portfolio App:', error);
    }
});
