/* Settings: the look of the private pages, hub tiles, devices and backups.
   Look and tiles live in the synced key `prefs`, devices in `devices` (both kept by /assets/sync.js, which applies the look on every page).
   The "Calendar data only" box is run by /assets/tasks.js. */
(() => {
    const $ = id => document.getElementById(id);
    const db = Sync.db;

    function el(tag, props, kids) {
        const e = document.createElement(tag);

        Object.assign(e, props || {});
        (kids || []).forEach(k => k != null && e.append(k));

        return e;
    }

    /* A button that asks for a second tap within a few seconds before doing something hard to undo */
    function sure(btn, label, fn) {
        btn.onclick = () => {
            if (!btn.dataset.sure) {
                btn.dataset.sure = btn.textContent;
                btn.textContent = label;
                setTimeout(() => { if (btn.dataset.sure) { btn.textContent = btn.dataset.sure; delete btn.dataset.sure; } }, 4000);

                return;
            }

            btn.textContent = btn.dataset.sure;
            delete btn.dataset.sure;
            fn();
        };
    }

    /* MARK: Look */
    const prefs = () => Object.assign({}, Sync.get('prefs', {}));

    function setPrefs(change) {
        Sync.set('prefs', Object.assign(prefs(), change));
        Sync.applyLook();
        drawLook();
    }

    const HUES = [[0, 'Rose'], [25, 'Coral'], [60, 'Amber'], [140, 'Green'], [185, 'Teal'], [230, 'Blue'], [265, 'Indigo'], [300, 'Violet']];
    const BASE_HUE = 0;   /* base.css's --hue, shown when none was ever chosen. Choosing it saves 0 like any other colour, so every
                             choice sets the page's --hue the same way (removing it instead didn't always repaint). */

    $('hues').replaceChildren(...HUES.map(([h, name]) => {
        const b = el('button', { type: 'button', title: name, className: 'sw' });

        b.dataset.h = h;
        b.style.setProperty('--h', h);
        b.setAttribute('aria-label', name);

        return b;
    }));

    function drawLook() {
        const p = prefs(), hue = Number.isFinite(p.hue) ? p.hue : BASE_HUE;

        $('theme').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === (p.theme || 'dark')));
        $('hues').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.h === hue));
        $('hue').value = hue;
        $('hueVal').textContent = hue + '°';
    }

    $('theme').onclick = e => {
        const b = e.target.closest('button');

        if (b) setPrefs({ theme: b.dataset.v === 'dark' ? undefined : b.dataset.v });
    };

    $('hues').onclick = e => {
        const b = e.target.closest('button');

        if (b) setPrefs({ hue: +b.dataset.h });
    };

    /* The slider previews while dragging and saves once let go */
    $('hue').oninput = () => {
        document.documentElement.style.setProperty('--hue', $('hue').value);
        document.documentElement.style.setProperty('--accent-hue', (+$('hue').value + 20) % 360);
        $('hueVal').textContent = $('hue').value + '°';
    };

    $('hue').onchange = () => setPrefs({ hue: +$('hue').value });

    Sync.on('prefs', () => { drawLook(); drawTiles(); });
    drawLook();

    /* MARK: Hub tiles
       Read from the hub page itself, so a new tile shows up here without listing it twice */
    let tiles = [];

    async function loadTiles() {
        try {
            const html = await (await fetch('/personal/', { cache: 'no-cache' })).text();
            const doc = new DOMParser().parseFromString(html, 'text/html');

            tiles = [...doc.querySelectorAll('.tile')].map(t => ({ href: t.getAttribute('href'), name: t.querySelector('b').textContent, icon: (t.querySelector('i') || {}).textContent || '' }));
            drawTiles();
        } catch {
            $('tiles').replaceChildren(el('p', { className: 'note', textContent: 'Couldn’t read the hub’s tiles (offline?).' }));
        }
    }

    function drawTiles() {
        if (!tiles.length) return;

        const hidden = prefs().hidden || [];

        $('tiles').replaceChildren(...tiles.map(t => {
            const box = el('input', { type: 'checkbox', checked: !hidden.includes(t.href) });

            box.onchange = () => {
                const h = (prefs().hidden || []).filter(x => x !== t.href);

                setPrefs({ hidden: box.checked ? (h.length ? h : undefined) : h.concat(t.href) });
            };

            return el('label', {}, [box, el('i', { textContent: t.icon, ariaHidden: 'true' }), el('span', { textContent: t.name })]);
        }));
    }

    loadTiles();

    /* MARK: Devices */
    const devMsg = t => $('devMsg').textContent = t;

    function ago(day) {
        const n = Math.round((Date.parse(new Date().toLocaleDateString('en-CA')) - Date.parse(day)) / 864e5);

        return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 30 ? n + ' days ago' : new Date(day + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    }

    function drawDevices() {
        const all = Sync.get('devices', {});
        const ids = Object.keys(all).sort((a, b) => (a === Sync.deviceId ? -1 : b === Sync.deviceId ? 1 : (all[b].seen || '').localeCompare(all[a].seen || '')));

        if (!ids.length) {
            $('devices').replaceChildren(el('li', { className: 'note', textContent: 'This device adds itself once it has synced.' }));

            return;
        }

        $('devices').replaceChildren(...ids.map(id => {
            const d = all[id], me = id === Sync.deviceId;
            const name = el('b', { textContent: d.name || d.auto || 'Device' });
            const info = el('em', { textContent: [me ? 'This device' : 'Last used ' + ago(d.seen), d.app ? 'installed app' : '', d.name && d.auto && d.name !== d.auto ? d.auto : ''].filter(Boolean).join(' · ') });
            const rn = el('button', { type: 'button', textContent: 'Rename', onclick: () => rename(id, li) });
            const rm = el('button', { type: 'button', textContent: 'Forget', className: 'rm', onclick: () => saveDevices(x => delete x[id]) });

            rn.setAttribute('aria-label', 'Rename ' + name.textContent);
            rm.setAttribute('aria-label', 'Forget ' + name.textContent);

            const li = el('li', {}, [el('div', { className: 'main' }, [name, info]), el('div', { className: 'acts' }, me ? [rn] : [rn, rm])]);

            return li;
        }));
    }

    function saveDevices(change) {
        const all = Object.assign({}, Sync.get('devices', {}));

        change(all);
        Sync.set('devices', all);
        drawDevices();
    }

    function rename(id, li) {
        const d = Sync.get('devices', {})[id] || {}, main = li.querySelector('.main');
        const inp = el('input', { value: d.name || '', maxLength: 40, placeholder: d.auto || '' });
        let done = false;

        inp.setAttribute('aria-label', 'Device name');
        main.replaceChildren(inp);
        inp.focus();
        inp.select();

        const finish = ok => {
            if (done) return;

            done = true;

            if (ok) saveDevices(x => { if (x[id]) x[id] = Object.assign({}, x[id], { name: inp.value.trim() || x[id].auto }); });
            else drawDevices();
        };

        inp.onkeydown = e => {
            if (e.key === 'Enter') finish(true);
            if (e.key === 'Escape') finish(false);
        };

        inp.onblur = () => finish(true);
    }

    Sync.on('devices', drawDevices);
    drawDevices();

    sure($('outOthers'), 'Sure? Tap again', async () => {
        if (!db) return;

        const { error } = await db.auth.signOut({ scope: 'others' });

        if (error) return devMsg('Couldn’t sign out the others: ' + error.message);

        saveDevices(x => Object.keys(x).forEach(k => { if (k !== Sync.deviceId) delete x[k]; }));
        devMsg('Other devices are signed out (within the hour, when their session would renew).');
    });

    sure($('outAll'), 'Sure? Tap again', () => {
        if (!db) return;

        Sync.set('devices', {});
        Sync.signOut('global');
    });

    /* MARK: Backup
       kv: every synced key. Tables: in an order that keeps their links valid on restore (statements before their transactions, etc.).
       key = what a restored row is matched on; drop = columns the database fills in itself (identity ids). */
    const TABLES = [
        { name: 'statements', key: 'id' },
        { name: 'transactions', key: 'statement_id,line_no', drop: ['id'] },
        { name: 'receipts', key: 'id' },
        { name: 'idn_sources', key: 'id' },
        { name: 'idn_sentences', key: 'id' },
        { name: 'idn_cards', key: 'id' },
        { name: 'idn_schedule', key: 'card_id,direction' },
        { name: 'idn_reviews', key: 'user_id,client_id', drop: ['id'] },
        { name: 'idn_sessions', key: 'id' },
        { name: 'idn_notes', key: 'id' },
        { name: 'idn_drills', key: null, drop: ['id'] },   /* nothing to match on: only restored into an empty table */
        { name: 'idn_library', key: 'user_id,id' }
    ];
    const PAGE = 1000;
    const bkMsg = t => $('bkMsg').textContent = t;
    const missing = e => /does not exist|Could not find the table|schema cache/i.test(e.message || '');

    async function readAll(name, order) {
        const rows = [];

        for (let from = 0; ; from += PAGE) {
            let q = db.from(name).select('*');

            order.forEach(c => q = q.order(c));

            const { data, error } = await q.range(from, from + PAGE - 1);

            if (error) throw error;

            rows.push(...data);

            if (data.length < PAGE) return rows;
        }
    }

    $('bkDown').onclick = async () => {
        if (!db || !Sync.user) return bkMsg('Sign in first.');

        const btn = $('bkDown'), out = { app: 'personal-backup', version: 1, exportedAt: new Date().toISOString(), kv: {}, tables: {} }, skipped = [];

        btn.disabled = true;

        try {
            bkMsg('Reading synced keys…');
            (await readAll('kv', ['key'])).forEach(r => out.kv[r.key] = { value: r.value, updated_at: r.updated_at });

            for (const t of TABLES) {
                bkMsg('Reading ' + t.name + '…');

                try {
                    out.tables[t.name] = await readAll(t.name, (t.key || 'id').split(',').filter(c => c !== 'user_id'));
                } catch (e) {
                    if (!missing(e)) throw e;
                    skipped.push(t.name);
                }
            }
        } catch (e) {
            btn.disabled = false;

            return bkMsg('Backup failed: ' + e.message);
        }

        const name = 'personal-backup-' + new Date().toLocaleDateString('en-CA') + '.json';
        const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(out)], { type: 'application/json' })), download: name });

        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);

        const rows = Object.values(out.tables).reduce((s, r) => s + r.length, 0);

        btn.disabled = false;
        bkMsg('Saved ' + name + ': ' + Object.keys(out.kv).length + ' synced keys and ' + rows.toLocaleString() + ' table rows.' + (skipped.length ? ' Not set up, so skipped: ' + skipped.join(', ') + '.' : ''));
    };

    /* Restore: read the file, show what's in it with a tick per part, then upsert the ticked parts */
    let backup = null;

    $('bkOpen').onclick = () => $('bkFile').click();

    $('bkFile').onchange = async e => {
        const f = e.target.files[0];

        e.target.value = '';

        if (!f) return;

        try {
            backup = JSON.parse(await f.text());
        } catch {
            backup = null;
        }

        if (!backup || backup.app !== 'personal-backup' || typeof backup.kv !== 'object' || typeof backup.tables !== 'object') {
            backup = null;
            $('bkPlan').hidden = true;

            return bkMsg('That isn’t a backup from this page.');
        }

        const parts = [['kv', 'Synced keys', Object.keys(backup.kv).length + ' keys']]
            .concat(TABLES.filter(t => Array.isArray(backup.tables[t.name]) && backup.tables[t.name].length).map(t => [t.name, t.name, backup.tables[t.name].length.toLocaleString() + ' rows']));

        $('bkSummary').textContent = 'Backup from ' + new Date(backup.exportedAt).toLocaleString() + '. Restore:';
        $('bkParts').replaceChildren(...parts.map(([id, label, n]) => {
            const box = el('input', { type: 'checkbox', checked: true });

            box.dataset.part = id;

            return el('label', {}, [box, el('span', { textContent: label }), el('em', { textContent: n })]);
        }));
        $('bkPlan').hidden = false;
        bkMsg('');
    };

    $('bkCancel').onclick = () => {
        backup = null;
        $('bkPlan').hidden = true;
        bkMsg('');
    };

    sure($('bkGo'), 'Sure? Tap again', async () => {
        if (!backup) return;

        if (!db || !Sync.user) return bkMsg('Sign in first.');

        const parts = new Set([...$('bkParts').querySelectorAll('input:checked')].map(b => b.dataset.part));
        const me = Sync.user.id, done = [], notes = [];
        const now = new Date().toISOString();

        $('bkGo').disabled = true;

        try {
            /* Saved as of now, so every device takes the restored copy over its own on the next sync */
            if (parts.has('kv')) {
                const rows = Object.keys(backup.kv).map(k => ({ user_id: me, key: k, value: backup.kv[k].value, updated_at: now }));

                for (let i = 0; i < rows.length; i += 200) {
                    const { error } = await db.from('kv').upsert(rows.slice(i, i + 200));

                    if (error) throw error;
                }

                done.push(rows.length + ' synced keys');
            }

            for (const t of TABLES) {
                const rows = backup.tables[t.name];

                if (!parts.has(t.name) || !Array.isArray(rows)) continue;

                bkMsg('Restoring ' + t.name + '…');

                const clean = rows.map(r => {
                    const o = Object.assign({}, r, { user_id: me });

                    (t.drop || []).forEach(c => delete o[c]);

                    return o;
                });

                if (!t.key) {
                    const { count, error } = await db.from(t.name).select('*', { count: 'exact', head: true });

                    if (error) throw error;

                    if (count) {
                        notes.push(t.name + ' kept as it is (it already has rows, and they can’t be matched up)');
                        continue;
                    }
                }

                for (let i = 0; i < clean.length; i += 500) {
                    const chunk = clean.slice(i, i + 500);
                    const { error } = t.key ? await db.from(t.name).upsert(chunk, { onConflict: t.key }) : await db.from(t.name).insert(chunk);

                    if (error) throw new Error(t.name + ': ' + error.message);
                }

                done.push(clean.length.toLocaleString() + ' ' + t.name);
            }
        } catch (e) {
            $('bkGo').disabled = false;

            return bkMsg('Restore stopped: ' + e.message + (done.length ? ' Done before that: ' + done.join(', ') + '.' : ''));
        }

        $('bkGo').disabled = false;
        $('bkPlan').hidden = true;
        backup = null;
        bkMsg('Restored ' + done.join(', ') + '.' + (notes.length ? ' ' + notes.join('; ') + '.' : '') + ' Other pages pick it up when next opened.');
    });
})();
