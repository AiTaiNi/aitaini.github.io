/* Share page, links half (files.js is the files half; both filter on the one search box #q): a private link board. One synced key:
     bookmarks  [{ id, url, title, tags: [], note, added: 'YYYY-MM-DD', later: true = in Read later, pin: true = pinned to the top }], newest first
   Links shared to the installed app (share_target in personal/manifest.webmanifest), the iOS Shortcut and the bookmarklet all open this page with ?url=&title=&text=, which saves the link to Read later. A link that's already saved is moved to the top instead of being added twice.
   The old address /personal/bookmarks/ forwards here with its query, so existing Shortcuts and bookmarklets keep working. */
(() => {
    const KEY = 'bookmarks';
    const $ = id => document.getElementById(id);

    Sync.use([KEY], {
        merge: {
            [KEY]: (local, remote) => {
                const ids = new Set(remote.map(b => b.id)), urls = new Set(remote.map(b => norm(b.url)));

                return remote.concat(local.filter(b => !ids.has(b.id) && !urls.has(norm(b.url))));
            }
        }
    });

    const load = () => { const v = Sync.get(KEY, []); return Array.isArray(v) ? v : []; };
    let marks = load(), editing = null, tag = '';

    Sync.on(KEY, () => {
        marks = load();
        render();
    });

    function save() {
        Sync.set(KEY, marks);
        render();
    }

    function el(tag, props, kids) {
        const e = document.createElement(tag);

        Object.assign(e, props || {});
        (kids || []).forEach(k => k != null && e.append(k));

        return e;
    }

    /* MARK: Links */
    /* Only http(s) links are kept, so a shared "javascript:" text can never become a clickable link. A bare "example.com/page" gets https://. */
    function cleanUrl(s) {
        s = (s || '').trim();

        if (!s) return null;

        if (!/^[a-z][a-z0-9+.-]*:/i.test(s) && /^[^\s/]+\.[^\s/]+/.test(s)) s = 'https://' + s;

        try {
            const u = new URL(s);

            return /^https?:$/.test(u.protocol) ? u.href : null;
        } catch {
            return null;
        }
    }

    /* For spotting the same link twice: no fragment, no trailing slash, no "www." */
    function norm(s) {
        try {
            const u = new URL(s);

            return (u.host.replace(/^www\./, '') + u.pathname.replace(/\/$/, '') + u.search).toLowerCase();
        } catch {
            return String(s);
        }
    }

    const host = s => { try { return new URL(s).host.replace(/^www\./, ''); } catch { return s; } };
    const tagsOf = s => [...new Set(s.split(',').map(t => t.trim().toLowerCase().replace(/\s+/g, '-')).filter(Boolean))].slice(0, 8);
    const today = () => new Date().toLocaleDateString('en-CA');

    /* Adds a link, or moves an existing copy to the top and folds the new details into it. Returns true if it was already saved. */
    function addLink(d) {
        const old = marks.find(b => norm(b.url) === norm(d.url));

        if (!old) {
            marks = [Object.assign({ id: 'b' + Date.now(), added: today() }, d)].concat(marks);

            return false;
        }

        Object.assign(old, {
            title: old.title || d.title,
            note: old.note || d.note,
            tags: [...new Set((old.tags || []).concat(d.tags || []))],
            later: old.later || d.later,
            pin: old.pin || d.pin
        });

        marks = [old].concat(marks.filter(b => b !== old));

        return true;
    }

    /* MARK: Form */
    function fill(b) {
        $('url').value = b ? b.url : '';
        $('title').value = b ? b.title || '' : '';
        $('tags').value = b ? (b.tags || []).join(', ') : '';
        $('note').value = b ? b.note || '' : '';
        $('later').checked = b ? !!b.later : true;
        $('pin').checked = b ? !!b.pin : false;
    }

    function startEdit(b) {
        editing = b.id;
        fill(b);
        $('formTitle').textContent = 'Edit link';
        $('cancel').hidden = false;
        $('msg').textContent = '';
        $('addForm').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        $('title').focus();
    }

    function stopEdit() {
        editing = null;
        fill(null);
        $('formTitle').textContent = 'Save a link';
        $('cancel').hidden = true;
    }

    $('cancel').onclick = stopEdit;

    $('addForm').onsubmit = e => {
        e.preventDefault();

        const url = cleanUrl($('url').value);

        if (!url) {
            $('msg').textContent = 'That doesn’t look like a web link.';

            return;
        }

        const d = { url, title: $('title').value.trim(), tags: tagsOf($('tags').value), note: $('note').value.trim(), later: $('later').checked, pin: $('pin').checked };
        const cur = marks.find(b => b.id === editing);

        if (cur) {
            /* Changed to a link that's saved under another entry: merge into that one */
            const dup = marks.find(b => b !== cur && norm(b.url) === norm(url));

            if (dup) {
                marks = marks.filter(b => b !== cur);
                addLink(d);
            } else {
                Object.assign(cur, d);
            }

            $('msg').textContent = 'Saved.';
        } else {
            $('msg').textContent = addLink(d) ? 'Already saved, moved to the top.' : d.later ? 'Saved to Read later.' : 'Saved.';
        }

        stopEdit();
        save();
    };

    /* A pasted "example.com/page" is shown with its https:// right away */
    $('url').addEventListener('paste', () => setTimeout(() => {
        const u = cleanUrl($('url').value);

        if (u) $('url').value = u;
    }, 0));

    /* MARK: Lists */
    function act(text, label, fn, props) {
        const b = el('button', Object.assign({ type: 'button', textContent: text, onclick: fn }, props || {}));

        b.setAttribute('aria-label', label);

        return b;
    }

    function row(b, inLater) {
        const name = b.title || host(b.url);
        const a = el('a', { href: b.url, target: '_blank', rel: 'noopener noreferrer', textContent: name, className: 'name' });
        const meta = [host(b.url)].concat((b.tags || []).map(t => '#' + t), b.added ? [new Date(b.added + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })] : []);

        const acts = el('div', { className: 'acts' });

        if (inLater) {
            acts.append(act('Done', 'Done reading ' + name, () => { b.later = false; save(); }, { className: 'ok', title: 'Read: move it to All links' }));
        } else {
            acts.append(
                act(b.pin ? '★' : '☆', (b.pin ? 'Unpin ' : 'Pin ') + name, () => { b.pin = !b.pin; save(); }, { className: 'star' + (b.pin ? ' on' : ''), title: b.pin ? 'Unpin' : 'Pin to the top' }),
                act('Later', 'Read ' + name + ' later', () => { b.later = true; save(); }, { title: 'Back to Read later' })
            );
        }

        acts.append(
            act('Edit', 'Edit ' + name, () => startEdit(b)),
            act('×', 'Remove ' + name, () => { if (editing === b.id) stopEdit(); marks = marks.filter(x => x !== b); save(); }, { className: 'rm', title: 'Remove' })
        );

        return el('li', {}, [
            el('div', { className: 'main' }, [a, el('em', { textContent: meta.join(' · ') }), b.note ? el('small', { textContent: b.note }) : null]),
            acts
        ]);
    }

    function matches(b, q) {
        return !q || [b.title, b.url, b.note].concat(b.tags || []).some(s => (s || '').toLowerCase().includes(q));
    }

    function render() {
        const q = $('q').value.trim().toLowerCase();
        const later = marks.filter(b => b.later && matches(b, q));
        const board = marks.filter(b => !b.later);
        const shown = board.filter(b => matches(b, q) && (!tag || (b.tags || []).includes(tag)));

        /* Pinned: a row of tiles, for using the page as a start page */
        const pins = marks.filter(b => b.pin);

        $('pins').hidden = !pins.length;
        $('pins').replaceChildren(...pins.map(b => el('a', { className: 'card pin', href: b.url, target: '_blank', rel: 'noopener noreferrer' }, [el('b', { textContent: b.title || host(b.url) }), el('span', { textContent: host(b.url) })])));

        $('laterN').textContent = marks.filter(b => b.later).length || '';
        $('laterList').replaceChildren(...later.map(b => row(b, true)));
        $('laterEmpty').hidden = later.length > 0;
        $('laterEmpty').textContent = q ? 'Nothing in Read later matches.' : 'Inbox zero. Links shared from the phone land here.';

        /* Tags in use, most used first */
        const counts = {};

        board.forEach(b => (b.tags || []).forEach(t => counts[t] = (counts[t] || 0) + 1));

        if (tag && !counts[tag]) tag = '';

        const tags = Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b));

        $('tagbar').replaceChildren(...(tags.length ? [''].concat(tags) : []).map(t => {
            const b = el('button', { type: 'button', textContent: t ? '#' + t + ' ' : 'All', onclick: () => { tag = t; render(); } });

            if (t) b.append(el('span', { textContent: counts[t] }));

            b.setAttribute('aria-pressed', tag === t ? 'true' : 'false');

            return b;
        }));

        $('allN').textContent = board.length || '';
        $('allList').replaceChildren(...shown.map(b => row(b, false)));
        $('allEmpty').hidden = shown.length > 0;
        $('allEmpty').textContent = board.length ? 'No links match.' : 'Nothing saved yet. Links marked Done in Read later move here.';
    }

    $('q').addEventListener('input', render);

    /* Pasting a link while not typing in a field puts it in the form (pasted files are files.js's) */
    document.addEventListener('paste', e => {
        if (/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName) || (e.clipboardData.files || []).length) return;

        const url = cleanUrl(e.clipboardData.getData('text'));

        if (!url) return;

        e.preventDefault();
        if (editing) stopEdit();
        $('url').value = url;
        $('msg').textContent = '';
        $('title').focus();
    });

    /* MARK: Shared links
       Android puts the link in `url` or, more often, inside `text` with the page title in `title`. */
    function fromShare() {
        const p = new URLSearchParams(location.search);

        if (!p.has('url') && !p.has('text') && !p.has('title')) return;

        const text = p.get('text') || '', inText = (text.match(/https?:\/\/\S+/) || [''])[0];
        const url = cleanUrl(p.get('url') || inText);
        const title = (p.get('title') || text.replace(inText, '')).trim().slice(0, 160);

        /* Never re-saved on reload or back */
        history.replaceState(null, '', location.pathname);

        if (!url) {
            $('msg').textContent = 'Nothing that looks like a link was shared.';
            $('url').value = text.slice(0, 2000);

            return;
        }

        $('msg').textContent = 'Saving…';

        /* Wait for this device's copy to catch up first, so the add can't replace links saved elsewhere; offline, save to this device after a few seconds and upload later */
        Promise.race([Sync.ready(), new Promise(r => setTimeout(r, 4000))]).then(() => {
            const had = addLink({ url, title, tags: [], note: '', later: true, pin: false });

            save();
            $('msg').textContent = (had ? 'Already saved, back in Read later: ' : 'Saved to Read later: ') + (title || host(url));
        });
    }

    /* MARK: Saving from elsewhere
       Fills in the iOS Shortcut address and the bookmarklet when the page has them (an optional "how to" section) */
    const here = location.origin + location.pathname;

    if ($('shortcutUrl')) $('shortcutUrl').textContent = here + '?url=';

    if ($('bookmarklet')) {
        $('bookmarklet').href = 'javascript:void(window.open(' + JSON.stringify(here + '?url=').replace(/"/g, "'") + '+encodeURIComponent(location.href)+\'&title=\'+encodeURIComponent(document.title)))';
        $('bookmarklet').onclick = e => {
            e.preventDefault();
            $('msg').textContent = 'Drag that link to the bookmarks bar rather than clicking it here.';
        };
    }

    render();
    fromShare();
})();
