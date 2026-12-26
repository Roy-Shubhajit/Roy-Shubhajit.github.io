// Interactive demos on the publications page, one per paper.
// Each demo gets { stage, controls, readout } and returns { play, pause } if it
// animates. Everything here is toy data that illustrates an idea; none of it is
// a result from the papers. Colours come from the --g-* variables in style.css.
(() => {
    const SVG = 'http://www.w3.org/2000/svg';
    const W = 640;
    const H = 440;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    // ---------- helpers ----------

    const svg = (tag, attrs = {}, parent) => {
        const el = document.createElementNS(SVG, tag);
        for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
        if (parent) parent.appendChild(el);
        return el;
    };

    const canvas = stage => svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img' }, stage);

    // What the figure shows right now, for people who cannot see it. The tab
    // code below also reads this out after a control is used.
    const describe = (root, text) => root.setAttribute('aria-label', text);

    const line = (a, b, cls, parent) => svg('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: cls }, parent);

    // Seeded so every visitor sees the same graph
    const random = seed => () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    const button = (text, onClick, parent) => {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'ex-button';
        el.textContent = text;
        el.addEventListener('click', onClick);
        parent.appendChild(el);
        return el;
    };

    // Segmented choice between a few modes
    const choice = (label, options, onChange, parent) => {
        const group = document.createElement('div');
        group.className = 'ex-choice';
        group.setAttribute('role', 'group');
        group.setAttribute('aria-label', label);
        const buttons = options.map(([value, text], i) => {
            const el = document.createElement('button');
            el.type = 'button';
            el.textContent = text;
            el.setAttribute('aria-pressed', String(i === 0));
            el.addEventListener('click', () => {
                buttons.forEach(b => b.setAttribute('aria-pressed', String(b === el)));
                onChange(value);
            });
            group.appendChild(el);
            return el;
        });
        parent.appendChild(group);
    };

    const slider = (text, { min, max, step, value, format }, onInput, parent) => {
        const label = document.createElement('label');
        label.className = 'ex-slider';
        const name = document.createElement('span');
        name.textContent = text;
        const shown = document.createElement('output');
        const input = document.createElement('input');
        Object.assign(input, { type: 'range', min, max, step, value });
        const show = v => {
            shown.textContent = format(v);
            input.setAttribute('aria-valuetext', format(v));
        };
        show(value);
        input.addEventListener('input', () => {
            show(Number(input.value));
            onInput(Number(input.value));
        });
        label.append(name, shown, input);
        parent.appendChild(label);
        return {
            set(v) {
                input.value = v;
                show(v);
            }
        };
    };

    const row = parent => {
        const el = document.createElement('div');
        el.className = 'ex-row';
        parent.appendChild(el);
        return el;
    };

    // ---------- FIT-GNN: how many nodes are loaded to answer for one ----------

    function fitGnn({ stage, controls, readout }) {
        const rand = random(11);
        const nodes = [];
        for (let r = 0; r < 6; r++) {
            for (let c = 0; c < 10; c++) {
                nodes.push({
                    x: 44 + c * 61.3 + (rand() - 0.5) * 38,
                    y: 42 + r * 71 + (rand() - 0.5) * 40
                });
            }
        }
        const n = nodes.length;
        const d2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

        // Gabriel graph: connected, planar and easy to read
        const edges = [];
        const near = nodes.map(() => []);
        for (let i = 0; i < n; i++) {
            for (let j = i + 1; j < n; j++) {
                const d = d2(nodes[i], nodes[j]);
                if (nodes.every((p, k) => k === i || k === j || d2(p, nodes[i]) + d2(p, nodes[j]) >= d)) {
                    edges.push([i, j]);
                    near[i].push(j);
                    near[j].push(i);
                }
            }
        }

        // Coarsen by repeatedly merging the smallest connected pair of clusters,
        // remembering the partition at every size
        const partitions = { [n]: nodes.map((_, i) => i) };
        for (let k = n; k > 4; k--) {
            const part = partitions[k];
            const size = {};
            part.forEach(c => { size[c] = (size[c] || 0) + 1; });
            const links = {};
            edges.forEach(([i, j]) => {
                if (part[i] === part[j]) return;
                const key = [part[i], part[j]].sort((a, b) => a - b).join();
                links[key] = (links[key] || 0) + 1;
            });
            const [best] = Object.entries(links)
                .map(([key, count]) => {
                    const [a, b] = key.split(',').map(Number);
                    return { a, b, cost: size[a] + size[b] - count * 0.4 };
                })
                .sort((p, q) => p.cost - q.cost);
            partitions[k - 1] = part.map(c => (c === best.b ? best.a : c));
        }

        const root = canvas(stage);
        root.classList.add('ex-pointer');
        const blobs = svg('g', { class: 'fit-blobs' }, root);
        const edgeEls = edges.map(([i, j]) => line(nodes[i], nodes[j], 'fit-edge', root));
        const extra = svg('g', {}, root);
        const nodeEls = nodes.map(p => svg('circle', { cx: p.x, cy: p.y, r: 9, class: 'fit-node' }, root));
        const top = svg('g', {}, root);

        let mode = 'extra';
        let ratio = 0.12;
        let query = 33;

        const notes = {
            whole: 'Full-graph inference: message passing runs over every node.',
            extra: 'Extra Nodes: the subgraph, plus its one-hop neighbours across the border.',
            cluster: 'Cluster Nodes: the subgraph, plus one stand-in for each neighbouring cluster.'
        };

        const keys = {
            whole: '<li class="query">your node</li><li class="space">also loaded</li>',
            extra: '<li class="query">your node</li><li class="space">its subgraph</li><li class="time">added neighbours</li><li class="idle">not loaded</li>',
            cluster: '<li class="query">your node</li><li class="space">its subgraph</li><li class="time">neighbouring clusters</li><li class="idle">not loaded</li>'
        };

        const render = () => {
            const k = Math.floor(n * ratio);
            const part = partitions[k];
            const own = new Set(nodes.map((_, i) => i).filter(i => part[i] === part[query]));
            const border = new Set([...own].flatMap(i => near[i]).filter(i => !own.has(i)));
            const whole = mode === 'whole';
            const loaded = i => whole || own.has(i) || (mode === 'extra' && border.has(i));

            nodeEls.forEach((el, i) => {
                const kind = i === query ? 'is-query' : !loaded(i) ? '' : whole || own.has(i) ? 'is-own' : 'is-extra';
                el.setAttribute('class', `fit-node ${kind}`);
                el.setAttribute('r', i === query ? 12 : 9);
            });
            edgeEls.forEach((el, e) => {
                const [i, j] = edges[e];
                el.classList.toggle('is-on', loaded(i) && loaded(j));
            });

            blobs.replaceChildren();
            extra.replaceChildren();
            top.replaceChildren();
            if (!whole) {
                edges.forEach(([i, j]) => {
                    if (part[i] === part[j]) line(nodes[i], nodes[j], own.has(i) ? 'is-own' : '', blobs);
                });
                nodes.forEach((p, i) => line(p, { x: p.x + 0.01, y: p.y }, own.has(i) ? 'is-own' : '', blobs));
            }

            let total = whole ? n : own.size + (mode === 'extra' ? border.size : 0);
            if (mode === 'cluster') {
                const ids = [...new Set([...border].map(i => part[i]))];
                total += ids.length;
                const centre = {};
                ids.forEach(id => {
                    const members = nodes.filter((_, i) => part[i] === id);
                    centre[id] = {
                        x: members.reduce((s, p) => s + p.x, 0) / members.length,
                        y: members.reduce((s, p) => s + p.y, 0) / members.length
                    };
                });
                const seen = new Set();
                edges.forEach(([i, j]) => {
                    [[i, j], [j, i]].forEach(([a, b]) => {
                        const key = `${a}-${part[b]}`;
                        if (own.has(a) && centre[part[b]] && !seen.has(key)) {
                            seen.add(key);
                            line(nodes[a], centre[part[b]], 'fit-edge is-on', extra);
                        }
                    });
                    const pair = [part[i], part[j]].sort().join();
                    if (part[i] !== part[j] && centre[part[i]] && centre[part[j]] && !seen.has(pair)) {
                        seen.add(pair);
                        line(centre[part[i]], centre[part[j]], 'fit-edge is-on', extra);
                    }
                });
                ids.forEach(id => svg('circle', { cx: centre[id].x, cy: centre[id].y, r: 15, class: 'fit-node is-extra' }, top));
            }

            readout.innerHTML = `
                <p class="ex-figure"><strong>${total}</strong> of ${n} nodes loaded</p>
                <div class="ex-meter"><span style="width:${(total / n) * 100}%"></span></div>
                <ul class="ex-key">${keys[mode]}</ul>
                <p>${notes[mode]}</p>`;
            describe(root, `A graph of ${n} nodes${whole ? '' : ` split into ${k} subgraphs`}. ${total} nodes are loaded to answer for the chosen one.`);
        };

        // Nearest node wins, so small nodes stay easy to hit on a phone
        const pick = e => {
            const box = root.getBoundingClientRect();
            const p = { x: ((e.clientX - box.left) / box.width) * W, y: ((e.clientY - box.top) / box.height) * H };
            const next = nodes.reduce((best, q, i) => (d2(p, q) < d2(p, nodes[best]) ? i : best), 0);
            if (next !== query) {
                query = next;
                render();
            }
        };
        root.addEventListener('click', pick);

        choice('What gets loaded', [['extra', 'Extra Nodes'], ['cluster', 'Cluster Nodes'], ['whole', 'Whole graph']], value => {
            mode = value;
            render();
        }, controls);
        slider('Coarsening ratio', {
            min: 0.08, max: 0.5, step: 0.02, value: ratio,
            format: r => `${r.toFixed(2)} (${Math.floor(n * r)} subgraphs)`
        }, value => {
            ratio = value;
            render();
        }, controls);
        button('Query another node', () => {
            query = (query + 17) % n;
            render();
        }, row(controls));
        render();
    }

    // ---------- Local Fragments: 1-WL versus counting inside neighbourhoods ----------

    function localFragments({ stage, controls, readout }) {
        const ring = (count, cx, cy, r, turn = -Math.PI / 2) => Array.from({ length: count }, (_, i) => ({
            x: cx + r * Math.cos(turn + (i * 2 * Math.PI) / count),
            y: cy + r * Math.sin(turn + (i * 2 * Math.PI) / count)
        }));
        const L = 160;
        const R = 480;
        const MID = 200;
        const triangle = o => [[o, o + 1], [o + 1, o + 2], [o + 2, o]];
        const pairs = {
            hexagon: [
                { name: 'Hexagon', nodes: ring(6, L, MID, 118), edges: [0, 1, 2, 3, 4, 5].map(i => [i, (i + 1) % 6]) },
                {
                    name: 'Two triangles',
                    nodes: [...ring(3, R - 76, MID, 66, Math.PI), ...ring(3, R + 56, MID, 66, 0)],
                    edges: [...triangle(0), ...triangle(3)]
                }
            ],
            prism: [
                {
                    name: 'K3,3',
                    nodes: [0, 1, 2, 3, 4, 5].map(i => ({ x: L - 100 + (i % 3) * 100, y: i < 3 ? MID - 95 : MID + 95 })),
                    edges: [0, 1, 2].flatMap(i => [3, 4, 5].map(j => [i, j]))
                },
                {
                    name: 'Prism',
                    nodes: [...ring(3, R, MID + 28, 142), ...ring(3, R, MID + 28, 54)],
                    edges: [...triangle(0), ...triangle(3), [0, 3], [1, 4], [2, 5]]
                }
            ]
        };

        const root = canvas(stage);
        let pair = pairs.hexagon;
        let mode = 'wl';
        let round = 0;
        let colours;
        let stuck;
        let picked;

        const neighbours = (g, v) => g.edges.filter(e => e.includes(v)).map(([a, b]) => (a === v ? b : a));
        const linksAround = (g, v) => {
            const around = neighbours(g, v);
            return g.edges.filter(([a, b]) => around.includes(a) && around.includes(b));
        };
        const histogram = list => [...list].sort().join();
        const classes = () => new Set(colours.flat()).size;

        const reset = () => {
            round = 0;
            stuck = false;
            colours = pair.map(g => g.nodes.map(() => 0));
            picked = { graph: 1, node: 0 };
        };

        // One round of colour refinement, with a palette shared by both graphs
        const refine = () => {
            const before = classes();
            const signatures = pair.map((g, i) => g.nodes.map((_, v) =>
                `${colours[i][v]}|${neighbours(g, v).map(u => colours[i][u]).sort().join()}`));
            const palette = [...new Set(signatures.flat())].sort();
            colours = signatures.map(list => list.map(s => palette.indexOf(s)));
            round++;
            stuck = classes() === before;
        };

        let step;
        let again;
        let next;
        const render = () => {
            root.replaceChildren();
            const counts = pair.map(g => g.nodes.map((_, v) => linksAround(g, v).length));

            pair.forEach((g, i) => {
                const chosen = mode === 'local' && picked.graph === i ? picked.node : -1;
                const inside = chosen < 0 ? [] : linksAround(g, chosen);
                inside.forEach(([a, b]) => {
                    svg('polygon', {
                        points: [g.nodes[chosen], g.nodes[a], g.nodes[b]].map(p => `${p.x},${p.y}`).join(' '),
                        class: 'wl-triangle'
                    }, root);
                });
                g.edges.forEach(e => {
                    const on = chosen >= 0 && (e.includes(chosen) || inside.includes(e));
                    line(g.nodes[e[0]], g.nodes[e[1]], `wl-edge ${on ? 'is-on' : ''}`, root);
                });
                g.nodes.forEach((p, v) => {
                    const cls = mode === 'wl' ? `c${colours[i][v] % 5}` : v === chosen ? 'is-chosen' : '';
                    const el = svg('circle', { cx: p.x, cy: p.y, r: 21, class: `wl-node ${cls}` }, root);
                    if (mode === 'local') {
                        const text = svg('text', { x: p.x, y: p.y, class: 'wl-count' }, root);
                        text.textContent = counts[i][v];
                        [el, text].forEach(target => {
                            target.style.cursor = 'pointer';
                            target.addEventListener('click', () => {
                                picked = { graph: i, node: v };
                                render();
                            });
                        });
                    }
                });
                const name = svg('text', { x: i ? R : L, y: 418, class: 'ex-label' }, root);
                name.textContent = g.name;
            });

            if (mode === 'wl') {
                const same = histogram(colours[0]) === histogram(colours[1]);
                const verdict = round === 0
                    ? 'Every node starts with the same colour.'
                    : !same
                        ? 'The colours differ, so 1-WL tells these two apart.'
                        : stuck
                            ? 'Nothing changed, so nothing ever will. To 1-WL these graphs are identical.'
                            : 'Still the same mix of colours in both graphs.';
                readout.innerHTML = `<p class="ex-figure"><strong>Round ${round}</strong></p><p>${verdict}</p>`;
                // aria-disabled keeps keyboard focus on the button when it runs out
                step.setAttribute('aria-disabled', String(stuck || !same));
                describe(root, `${pair[0].name} and ${pair[1].name}, round ${round}. ${verdict}`);
            } else {
                const [a, b] = counts.map(list => list.reduce((s, c) => s + c, 0) / 3);
                const verdict = a === b
                    ? 'The totals match, so triangles alone cannot separate these two.'
                    : 'The totals differ, so these are two different graphs.';
                readout.innerHTML = `
                    <p class="ex-figure"><strong>${a}</strong> and <strong>${b}</strong> triangles</p>
                    <p>${verdict}</p>
                    <p>Each number counts the links between that node's neighbours. Their sum divided by three is the total, since a triangle is seen from all three corners.</p>`;
                describe(root, `${pair[0].name} has ${a} triangles and ${pair[1].name} has ${b}. ${verdict} The chosen node in ${pair[picked.graph].name} sees ${counts[picked.graph][picked.node]}.`);
            }
            step.hidden = again.hidden = mode !== 'wl';
            next.hidden = mode === 'wl';
            again.setAttribute('aria-disabled', String(round === 0));
        };

        choice('Method', [['wl', '1-WL colours'], ['local', 'Look inside neighbourhoods']], value => {
            mode = value;
            render();
        }, controls);
        choice('Pair of graphs', [['hexagon', 'Hexagon vs two triangles'], ['prism', 'K3,3 vs prism']], value => {
            pair = pairs[value];
            reset();
            render();
        }, controls);
        const actions = row(controls);
        step = button('Refine colours', () => {
            if (step.getAttribute('aria-disabled') === 'true') return;
            refine();
            render();
        }, actions);
        again = button('Start over', () => {
            reset();
            render();
        }, actions);
        next = button('Next node', () => {
            const at = picked.graph * 6 + picked.node + 1;
            picked = { graph: Math.floor(at / 6) % 2, node: at % 6 };
            render();
        }, actions);
        reset();
        render();
    }

    // ---------- shared: play/pause for the animated demos ----------

    const player = (tick, parent, auto = true) => {
        let frame = 0;
        let last = 0;
        let visible = false;
        let wanted = auto && !reducedMotion.matches;
        const loop = now => {
            tick(Math.min(now - last, 100));
            last = now;
            frame = requestAnimationFrame(loop);
        };
        const sync = () => {
            const run = visible && wanted;
            if (run && !frame) {
                last = performance.now();
                frame = requestAnimationFrame(loop);
            } else if (!run && frame) {
                cancelAnimationFrame(frame);
                frame = 0;
            }
            toggle.textContent = wanted ? 'Pause' : 'Play';
        };
        const toggle = button('', () => {
            wanted = !wanted;
            sync();
        }, parent);
        sync();
        return {
            play() { visible = true; sync(); },
            pause() { visible = false; sync(); },
            stop() { wanted = false; sync(); },
            resume() { wanted = !reducedMotion.matches; sync(); }
        };
    };

    // ---------- SiST-GNN: what a node receives from each neighbour ----------

    function sistGnn({ stage, controls, readout }) {
        // At the last snapshot a and b have the same feature, while b and c
        // have the same summary, so each order of operations hides something
        const initial = {
            a: [0.1, 0.2, 0.2, 0.3, 0.4, 0.5],
            b: [0.9, 0.9, 0.8, 0.9, 0.9, 0.5],
            c: [0.3, 0.4, 0.5, 0.5, 0.5, 0.9]
        };
        const STEPS = 6;
        const people = ['a', 'b', 'c'].map((name, i) => ({ name, y: 104 + i * 132, features: [...initial[name]] }));
        // The summary is updated at every snapshot: half the old one, half the
        // new feature. It stands in for the learned recurrent cell in the paper.
        const summaries = features => features.reduce((list, v) => [...list, list.length ? (list[list.length - 1] + v) / 2 : v], []);
        const sends = {
            spatial: ['feature'],
            temporal: ['summary'],
            both: ['feature', 'summary']
        };
        const notes = {
            spatial: 'Only the features of this snapshot are sent, and they are mixed before time comes in. How each neighbour got here is lost.',
            temporal: 'Only the running summaries are sent. A sudden change in a feature is already blended with the older values.',
            both: 'Feature and summary arrive in the same step. x confuses two neighbours only if both match at once.'
        };
        const x = { x: 584, y: 236 };
        const box = { x: 330, width: 104, height: 38 };
        const HEIGHT = 46;
        const column = t => 48 + t * 38;

        const root = canvas(stage);
        // The bars inside are controls, so this is not a single image
        root.setAttribute('role', 'group');
        let mode = 'spatial';
        let at = STEPS - 1;
        let dragging = null;

        const label = (px, py, text, cls = 'ex-label') => {
            const el = svg('text', { x: px, y: py, class: cls }, root);
            el.textContent = text;
        };

        const setFeature = (person, t, value) => {
            const next = Math.round(Math.min(1, Math.max(0, value)) * 10) / 10;
            if (person.features[t] === next) return;
            person.features[t] = next;
            render();
        };

        const render = () => {
            const focused = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.bar : null;
            root.replaceChildren();
            const sent = sends[mode];
            label(48 + 3 * 38 - 4, 18, 'Snapshots');
            label(box.x + box.width / 2, 18, 'What x receives');
            // The snapshot being processed
            svg('rect', { x: column(at) - 5, y: 36, width: 40, height: 396, rx: 9, class: 'st-current' }, root);

            const now = people.map(p => ({ feature: p.features[at], summary: summaries(p.features)[at] }));

            people.forEach((p, i) => {
                const summary = summaries(p.features);
                label(20, p.y, p.name, 'st-name');
                const rows = [['feature', p.features, p.y - 6], ['summary', summary, p.y + 52]];
                rows.forEach(([kind, values, floor]) => values.forEach((v, t) => {
                    const future = t > at ? 'is-future' : '';
                    const size = Math.max(v * HEIGHT, 2);
                    svg('rect', { x: column(t), y: floor - HEIGHT, width: 30, height: HEIGHT, rx: 4, class: 'st-slot' }, root);
                    // A summary does not exist until its snapshot is reached
                    if (kind === 'feature' || t <= at) {
                        svg('rect', { x: column(t), y: floor - size, width: 30, height: size, rx: 4, class: `st-${kind} ${future}` }, root);
                    }
                    if (kind !== 'feature') return;
                    const handle = svg('rect', {
                        x: column(t) - 4, y: floor - HEIGHT - 6, width: 38, height: HEIGHT + 12, class: 'st-handle', 'data-bar': `${i}-${t}`,
                        role: 'slider', tabindex: t === at ? 0 : -1, 'aria-label': `Feature of ${p.name} at snapshot ${t + 1}`,
                        'aria-valuemin': 0, 'aria-valuemax': 1, 'aria-valuenow': v
                    }, root);
                    handle.addEventListener('pointerdown', e => {
                        e.preventDefault();
                        control.stop();
                        dragging = { person: p, t, floor };
                        root.setPointerCapture(e.pointerId);
                        drag(e);
                    });
                    handle.addEventListener('keydown', e => {
                        const by = { ArrowUp: 0.1, ArrowRight: 0.1, ArrowDown: -0.1, ArrowLeft: -0.1 }[e.key];
                        if (!by) return;
                        e.preventDefault();
                        setFeature(p, t, p.features[t] + by);
                    });
                }));

                [['feature', p.y - 29], ['summary', p.y + 29]].forEach(([kind, y]) => {
                    const on = sent.includes(kind);
                    if (on) {
                        line({ x: column(STEPS - 1) + 40, y }, { x: box.x - 8, y }, 'st-link', root);
                        line({ x: box.x + box.width + 8, y }, x, 'st-link', root);
                    }
                    svg('rect', {
                        x: box.x, y: y - box.height / 2, width: box.width, height: box.height, rx: 8,
                        class: `st-message ${on ? kind : 'is-missing'}`
                    }, root);
                    if (on) label(box.x + box.width / 2, y, now[i][kind].toFixed(kind === 'feature' ? 1 : 2), 'st-number');
                });
            });

            svg('circle', { cx: x.x, cy: x.y, r: 30, class: 'st-target' }, root);
            label(x.x, x.y, 'x', 'st-name on-colour');

            // Neighbours whose messages (nearly) match, so x cannot separate them
            const same = [[0, 1], [1, 2], [0, 2]].filter(([i, j]) => sent.every(kind => Math.abs(now[i][kind] - now[j][kind]) < 0.03));
            const names = ([i, j]) => `${people[i].name} and ${people[j].name}`;
            const confused = new Set(same.flat());
            const result = same.length === 3 ? 'a, b and c all look the same to x'
                : same.length ? `${same.map(names).join(', ')} look the same to x`
                    : 'x can tell all three apart';
            confused.forEach(i => svg('rect', {
                x: box.x - 7, y: people[i].y - 55, width: box.width + 14, height: 110, rx: 13, class: 'st-confused'
            }, root));

            readout.innerHTML = `
                <p class="ex-figure"><strong>${result}</strong></p>
                <ul class="ex-key"><li class="space">feature now</li><li class="time">running summary</li>${same.length ? '<li class="query">look the same</li>' : ''}</ul>
                <p>${notes[mode]}</p>`;
            describe(root, `Snapshot ${at + 1} of ${STEPS}. ${people.map((p, i) => `${p.name}: feature ${now[i].feature.toFixed(1)}, summary ${now[i].summary.toFixed(2)}`).join('. ')}. ${result}.`);

            if (focused) {
                const again = root.querySelector(`[data-bar="${focused}"]`);
                if (again) again.focus({ preventScroll: true });
            }
        };

        const drag = e => {
            if (!dragging) return;
            const area = root.getBoundingClientRect();
            const y = ((e.clientY - area.top) / area.height) * H;
            setFeature(dragging.person, dragging.t, (dragging.floor - y) / HEIGHT);
        };
        root.addEventListener('pointermove', drag);
        ['pointerup', 'pointercancel'].forEach(type => root.addEventListener(type, () => { dragging = null; }));

        choice('Order of operations', [['spatial', 'Neighbours first'], ['temporal', 'Time first'], ['both', 'Together']], value => {
            mode = value;
            render();
        }, controls);
        const scrub = slider('Snapshot', { min: 1, max: STEPS, step: 1, value: STEPS, format: v => `${v} of ${STEPS}` }, value => {
            control.stop();
            at = value - 1;
            render();
        }, controls);
        const actions = row(controls);
        let waited = 0;
        const control = player(ms => {
            waited += ms;
            if (waited < 1000) return;
            waited = 0;
            at = (at + 1) % STEPS;
            scrub.set(at + 1);
            render();
        }, actions, false);
        button('Reset values', () => {
            people.forEach(p => { p.features = [...initial[p.name]]; });
            render();
        }, actions);
        render();
        return control;
    }

    // ---------- T-SNN: naming an emotion from how groups form over time ----------

    function tSnn({ stage, controls, readout }) {
        // The 19 electrodes of the 10-20 system, on a unit head
        const sites = [
            [-0.31, -0.95], [0.31, -0.95], [-0.81, -0.59], [-0.41, -0.52], [0, -0.48], [0.41, -0.52], [0.81, -0.59],
            [-1, 0], [-0.5, 0], [0, 0], [0.5, 0], [1, 0],
            [-0.81, 0.59], [-0.41, 0.52], [0, 0.48], [0.41, 0.52], [0.81, 0.59], [-0.31, 0.95], [0.31, 0.95]
        ].map(([x, y]) => ({ x: 176 + x * 134, y: 232 + y * 134 }));
        const n = sites.length;
        const WINDOWS = 16;
        const SAMPLES = 200;

        // Invented patterns. Each area has six channels, linked either as a ring
        // or as two triangles. Both give every channel the same number of partners,
        // so pairs hardly change when the triangles close.
        const areas = [
            { name: 'Front', ring: [0, 2, 3, 5, 6, 1], closed: [[0, 2, 3], [1, 5, 6]] },
            { name: 'Left', ring: [3, 2, 7, 12, 13, 8], closed: [[2, 3, 7], [8, 12, 13]] },
            { name: 'Right', ring: [5, 6, 11, 16, 15, 10], closed: [[5, 6, 11], [10, 15, 16]] },
            { name: 'Back', ring: [12, 13, 15, 16, 18, 17], closed: [[12, 13, 17], [15, 16, 18]] }
        ];
        const [FRONT, LEFT_SIDE, RIGHT_SIDE, BACK] = [0, 1, 2, 3];
        const areaOf = channels => {
            const x = channels.reduce((sum, i) => sum + sites[i].x - 176, 0);
            const y = channels.reduce((sum, i) => sum + sites[i].y - 232, 0);
            return Math.abs(y) >= Math.abs(x) ? (y < 0 ? FRONT : BACK) : (x < 0 ? LEFT_SIDE : RIGHT_SIDE);
        };

        // Every emotion closes the same number of triangles in the same windows.
        // Only their place and the way they move differ: [area, first, last].
        // `pair` is a faint habit in the pairs, too weak to settle the question.
        const emotions = [
            { name: 'Happy', path: [[FRONT, 1, 6], [BACK, 10, 15]], pair: [4, 9] },
            { name: 'Fear', path: [[FRONT, 1, 6], [LEFT_SIDE, 10, 12], [RIGHT_SIDE, 13, 15]], pair: [8, 9] },
            { name: 'Sad', path: [[BACK, 1, 6], [FRONT, 10, 15]], pair: [9, 14] }
        ];

        // A recording is noisy signals per window; pairs come back sorted by the
        // Pearson correlation measured on them
        const record = (emotion, rand) => Array.from({ length: WINDOWS }, (_, w) => {
            const active = emotions[emotion].path.filter(([, from, to]) => w >= from && w <= to).map(([area]) => area);
            const linked = new Map();
            const link = (a, b) => linked.set(Math.min(a, b) * n + Math.max(a, b), [a, b]);
            areas.forEach(({ ring, closed }, area) => {
                if (rand() < (active.includes(area) ? 0.88 : 0.04)) closed.forEach(([a, b, c]) => { link(a, b); link(b, c); link(a, c); });
                else ring.forEach((v, i) => link(v, ring[(i + 1) % 6]));
            });
            emotions.forEach(({ pair }, e) => { if (rand() < (e === emotion ? 0.45 : 0.2)) link(...pair); });
            const links = [...linked.values()];
            // Channels with fewer partners get more noise of their own, which
            // keeps every link equally strong
            const partners = new Array(n).fill(0);
            links.forEach(pair => pair.forEach(v => { partners[v]++; }));
            const signals = partners.map(count => {
                const own = Math.sqrt(Math.max(3 - count, 0) + 0.16);
                return Array.from({ length: SAMPLES }, () => (rand() - 0.5) * own);
            });
            links.forEach(([a, b]) => {
                for (let t = 0; t < SAMPLES; t++) {
                    const shared = rand() - 0.5;
                    signals[a][t] += shared;
                    signals[b][t] += shared;
                }
            });
            const unit = signals.map(x => {
                const mean = x.reduce((a, b) => a + b, 0) / SAMPLES;
                const norm = Math.sqrt(x.reduce((sum, v) => sum + (v - mean) ** 2, 0));
                return x.map(v => (v - mean) / norm);
            });
            const pairs = [];
            for (let i = 0; i < n; i++) {
                for (let j = i + 1; j < n; j++) {
                    let r = 0;
                    for (let t = 0; t < SAMPLES; t++) r += unit[i][t] * unit[j][t];
                    pairs.push({ i, j, r: Math.abs(r) });
                }
            }
            return pairs.sort((a, b) => b.r - a.r);
        });

        // The complex of one window at the current cut-off
        const lift = pairs => {
            const edges = pairs.slice(0, Math.round((pairs.length * keep) / 100));
            const joined = new Set(edges.map(({ i, j }) => i * n + j));
            const triangles = [];
            edges.forEach(({ i, j }) => {
                for (let k = j + 1; k < n; k++) {
                    if (joined.has(i * n + k) && joined.has(j * n + k)) triangles.push([i, j, k]);
                }
            });
            return { edges, triangles };
        };

        // How many pairs or triangles sit in each area of the head
        const perArea = groups => {
            const count = new Array(areas.length).fill(0);
            groups.forEach(channels => { count[areaOf(channels)]++; });
            return count;
        };

        // What the classifier reads in a window: partners per channel and, with
        // triangles switched on, where the triangles are
        const features = ({ edges, triangles }) => {
            const degree = new Array(n).fill(0);
            edges.forEach(({ i, j }) => { degree[i]++; degree[j]++; });
            return filled ? [...degree, ...perArea(triangles)] : degree;
        };

        let keep = 12;
        let filled = true;
        let at = 0;
        let model;
        let current;
        let evidence;

        // A small Gaussian classifier: average features per emotion and window,
        // learned from separate recordings. More recordings, not used for the
        // averages, then set how far its confidence can be trusted.
        const lessons = random(21);
        const LESSONS = 20;
        const lesson = () => emotions.map((_, e) => Array.from({ length: LESSONS }, () => record(e, lessons)));
        const training = lesson();
        const heldOut = lesson();

        const add = (score, seen, w) => score.map((v, e) => v - seen.reduce((sum, x, f) =>
            sum + (x - model.means[e][w][f]) ** 2 / (2 * model.spread[f]), 0));
        const toChances = (score, trust) => {
            const best = Math.max(...score);
            const weights = score.map(v => Math.exp((v - best) * trust));
            const sum = weights.reduce((a, b) => a + b, 0);
            return weights.map(v => v / sum);
        };

        const train = () => {
            const seen = training.map(list => list.map(windows => windows.map(w => features(lift(w)))));
            const size = seen[0][0][0].length;
            const means = seen.map(list => Array.from({ length: WINDOWS }, (_, w) =>
                Array.from({ length: size }, (_, f) => list.reduce((sum, rec) => sum + rec[w][f], 0) / LESSONS)));
            const spread = Array.from({ length: size }, (_, f) => {
                let total = 0;
                seen.forEach((list, e) => list.forEach(rec => rec.forEach((v, w) => { total += (v[f] - means[e][w][f]) ** 2; })));
                return total / (seen.length * LESSONS * WINDOWS) + 0.05;
            });
            // Differences between emotions no larger than chance are shrunk, or
            // the model would learn noise
            for (let w = 0; w < WINDOWS; w++) {
                for (let f = 0; f < size; f++) {
                    const middle = means.reduce((sum, m) => sum + m[w][f], 0) / means.length;
                    const noise = 2 * Math.sqrt(spread[f] / LESSONS);
                    means.forEach(m => {
                        const gap = m[w][f] - middle;
                        m[w][f] = middle + Math.sign(gap) * Math.max(Math.abs(gap) - noise, 0);
                    });
                }
            }
            model = { means, spread, trust: [] };

            // For each window, keep the trust that gives the held-out recordings
            // the best odds at that point
            const runs = heldOut.flatMap((list, e) => list.map(windows => {
                let score = [0, 0, 0];
                return { e, scores: windows.map((w, i) => (score = add(score, features(lift(w)), i))) };
            }));
            for (let w = 0; w < WINDOWS; w++) {
                let lowest = Infinity;
                for (let trust = 0.02; trust <= 1; trust *= 1.25) {
                    const loss = runs.reduce((sum, { e, scores }) => sum - Math.log(toChances(scores[w], trust)[e] + 1e-9), 0);
                    if (loss < lowest) { lowest = loss; model.trust[w] = trust; }
                }
            }
        };

        const judge = () => {
            current = recording.windows.map(lift);
            let score = [0, 0, 0];
            evidence = current.map((complex, w) => {
                score = add(score, features(complex), w);
                return toChances(score, model.trust[w]);
            });
        };

        const draw = random(8);
        let recording;
        const fresh = () => {
            const emotion = Math.floor(draw() * 3);
            recording = { emotion, windows: record(emotion, draw) };
        };

        const root = canvas(stage);
        svg('path', { d: 'M156 77 L176 50 L196 77', class: 'ts-head' }, root);
        svg('circle', { cx: 176, cy: 232, r: 158, class: 'ts-head' }, root);
        const net = svg('g', {}, root);
        sites.forEach(s => svg('circle', { cx: s.x, cy: s.y, r: 9, class: 'ts-node' }, root));
        const side = svg('g', {}, root);
        const LEFT = 376;
        const text = (px, py, value, cls) => { svg('text', { x: px, y: py, class: cls }, side).textContent = value; };

        const render = () => {
            const { edges, triangles } = current[at];
            net.replaceChildren();
            if (filled) triangles.forEach(t => svg('polygon', { points: t.map(i => `${sites[i].x},${sites[i].y}`).join(' '), class: 'ts-triangle' }, net));
            edges.forEach(({ i, j }) => line(sites[i], sites[j], 'ts-edge', net));

            // Where they are, window by window: one row per area of the head
            side.replaceChildren();
            text(LEFT, 44, `${filled ? 'Triangles' : 'Pairs'} by area`, 'ex-label is-start');
            const places = current.map(c => perArea(filled ? c.triangles : c.edges.map(({ i, j }) => [i, j])));
            const full = filled ? 2 : Math.max(...places.flat());
            areas.forEach(({ name }, area) => {
                const y = 64 + area * 28;
                text(LEFT, y + 11, name, 'ex-label is-start');
                places.forEach((count, w) => {
                    const px = LEFT + 56 + w * 12.5;
                    svg('rect', { x: px, y, width: 10.5, height: 22, rx: 2, class: 'ts-cell' }, side);
                    if (w <= at && count[area]) {
                        svg('rect', { x: px, y, width: 10.5, height: 22, rx: 2, class: `ts-cell ${filled ? 'is-triangle' : 'is-pair'}`, opacity: Math.min(count[area] / full, 1) }, side);
                    }
                });
            });
            svg('rect', { x: LEFT + 54.5 + at * 12.5, y: 61, width: 13.5, height: 112, rx: 4, class: 'ts-now' }, side);

            const chances = evidence[at];
            const best = chances.indexOf(Math.max(...chances));
            const sure = chances[best] >= 0.7;
            text(LEFT, 222, 'Which emotion?', 'ex-label is-start');
            emotions.forEach(({ name }, e) => {
                const y = 264 + e * 46;
                text(LEFT, y, name, `ex-label is-start ${sure && e === best ? 'is-strong' : ''}`);
                svg('rect', { x: LEFT + 76, y: y - 9, width: 116, height: 18, rx: 5, class: 'st-slot' }, side);
                svg('rect', { x: LEFT + 76, y: y - 9, width: Math.max(116 * chances[e], 3), height: 18, rx: 5, class: `ts-chance ${sure && e === best ? 'is-best' : ''}` }, side);
                text(LEFT + 256, y, `${Math.round(chances[e] * 100)}%`, 'ex-label is-end');
            });

            const done = at === WINDOWS - 1;
            const truth = emotions[recording.emotion].name;
            const guess = emotions[best].name;
            const headline = sure ? `${done ? 'Prediction' : 'Leaning towards'}: ${guess}`
                : !done ? 'Not sure yet'
                    : filled ? 'Still cannot decide' : `Too close to call, ${guess} slightly ahead`;
            const answer = !done ? ''
                : !sure ? `This recording was ${truth}.`
                    : best === recording.emotion ? `Correct, this recording was ${truth}.` : `Wrong, this recording was ${truth}.`;
            const reason = !filled
                ? 'Pairs hold a faint hint, so one emotion edges ahead, but the three stay close.'
                : done && !sure
                    ? (keep < 12
                        ? 'The cut-off is so strict that few triangles survive. Let more pairs in.'
                        : 'The cut-off lets in so many chance pairs that false triangles hide the real ones. Tighten it.')
                    : 'All three emotions have about the same number of triangles. In this example Happy moves from front to back, Fear from front to the sides, and Sad from back to front.';
            readout.innerHTML = `
                <p class="ex-figure"><strong>${headline}</strong></p>
                <p>${answer || `After ${at + 1} of ${WINDOWS} windows.`}</p>
                <p>${reason}</p>`;
            describe(root, `Window ${at + 1} of ${WINDOWS}: ${edges.length} pairs${filled ? ` and ${triangles.length} triangles` : ''} among ${n} EEG channels. ${filled ? 'Triangles' : 'Pairs'} by area: ${areas.map(({ name }, a) => `${name} ${places[at][a]}`).join(', ')}. ${emotions.map((m, e) => `${m.name} ${Math.round(chances[e] * 100)}%`).join(', ')}. ${headline}. ${answer}`);
        };

        const refresh = () => {
            train();
            judge();
            render();
        };

        choice('What the model sees', [['yes', 'Pairs and triangles'], ['no', 'Pairs only']], value => {
            filled = value === 'yes';
            refresh();
        }, controls);
        const scrub = slider('Time window', { min: 1, max: WINDOWS, step: 1, value: 1, format: v => `${v} of ${WINDOWS}` }, value => {
            control.stop();
            at = value - 1;
            render();
        }, controls);
        slider('Correlation cut-off', { min: 3, max: 30, step: 1, value: keep, format: v => `top ${v}% of pairs` }, value => {
            keep = value;
            refresh();
        }, controls);

        const actions = row(controls);
        let waited = 0;
        const goTo = window => {
            waited = 0;
            at = window;
            scrub.set(at + 1);
            render();
        };
        const control = player(ms => {
            waited += ms;
            // Rest on the answer before starting over
            if (waited > (at === WINDOWS - 1 ? 3500 : 750)) goTo((at + 1) % WINDOWS);
        }, actions);
        button('New recording', () => {
            fresh();
            judge();
            goTo(0);
            control.resume();
        }, actions);
        fresh();
        refresh();
        return control;
    }

    // ---------- one <details class="demo" data-demo="..."> per paper ----------

    const demos = { 'fit-gnn': fitGnn, 'local-fragments': localFragments, 'sist-gnn': sistGnn, 't-snn': tSnn };

    document.querySelectorAll('.demo').forEach(box => {
        const part = cls => box.querySelector(cls);
        let demo;
        let built = false;
        let onScreen = false;

        // Built the first time it is opened; animates only while open and in view
        const sync = () => {
            if (box.open && !built) {
                built = true;
                demo = demos[box.dataset.demo]({ stage: part('.ex-stage'), controls: part('.ex-controls'), readout: part('.ex-readout') });
            }
            if (demo) demo[box.open && onScreen ? 'play' : 'pause']();
        };
        box.addEventListener('toggle', sync);
        new IntersectionObserver(entries => {
            onScreen = entries[entries.length - 1].isIntersecting;
            sync();
        }, { threshold: 0.15 }).observe(box);

        // Read out the new state once a control settles. Nothing is announced
        // while a demo plays by itself.
        const status = document.createElement('p');
        status.className = 'sr-only';
        status.setAttribute('role', 'status');
        part('.ex-panel').appendChild(status);
        let settled;
        const announce = e => {
            if (!e.target.closest('.ex-stage, .ex-controls')) return;
            clearTimeout(settled);
            settled = setTimeout(() => { status.textContent = part('.ex-stage svg').getAttribute('aria-label'); }, 400);
        };
        box.addEventListener('click', announce);
        box.addEventListener('input', announce);

        // Links such as publications.html#demo-t-snn open the demo
        const fromHash = () => {
            if (location.hash !== `#${box.id}`) return;
            box.open = true;
            sync();
            box.scrollIntoView();
        };
        window.addEventListener('hashchange', fromHash);
        fromHash();
    });
})();
