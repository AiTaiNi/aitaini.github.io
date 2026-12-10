/*
Share page, files half (links.js is the links half)
A private file drop. Files are in a private Supabase Storage bucket, one folder per user (`<user id>/<name>`), which the bucket's rules let only that user read or change. One-time setup and limits: _docs/file-drop.md.
Nothing is kept in the browser: the list is read from Storage on each visit, and files are opened through signed links that stop working after an hour. Needs the network.
*/
(() => {
    const BUCKET = 'files';
    const MAX = 50 * 1024 * 1024;   /* the bucket's limit; Supabase's free plan allows 50 MB per file */
    const LINK_TTL = 3600;          /* seconds a signed link works */
    const THUMB_MAX = 4 * 1024 * 1024;   /* only smaller images get a preview, to keep the list light on mobile data */
    const db = Sync.db, $ = id => document.getElementById(id);

    let files = [], links = {}, signedAt = 0, busy = false, listing = 0;

    function el(tag, props, kids) {
        const e = document.createElement(tag);

        Object.assign(e, props || {});
        (kids || []).forEach(k => k != null && e.append(k));

        return e;
    }

    const say = t => $('fMsg').textContent = t;
    let me = null;   /* the signed-in user, set from the session at the bottom */
    const folder = () => me.id;
    const pathOf = name => folder() + '/' + name;

    function size(n) {
        return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(0) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB';
    }

    /* Storage only accepts plain characters in names: accents are dropped and anything else becomes "_" */
    function cleanName(s) {
        const n = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w .()\-+,]/g, '_').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '');

        return (n || 'file').slice(0, 120);
    }

    /* "scan.pdf" → "scan (2).pdf" while the name is taken */
    function freeName(name) {
        const taken = new Set(files.map(f => f.name.toLowerCase()));

        if (!taken.has(name.toLowerCase())) return name;

        const m = name.match(/^(.*?)(\.[^.]*)?$/);

        for (let i = 2; ; i++) {
            const n = m[1] + ' (' + i + ')' + (m[2] || '');

            if (!taken.has(n.toLowerCase())) return n;
        }
    }

    const KIND = [[/^image\//, '▣'], [/pdf$/, '▤'], [/^video\//, '▶'], [/^audio\//, '♫'], [/zip|compressed|tar|7z|rar/, '▥'], [/text|json|csv|xml|document|sheet|presentation/, '≡']];
    const icon = t => (KIND.find(([re]) => re.test(t || '')) || [0, '◻'])[1] + '\uFE0E';

    /* MARK: Listing
       Two round trips to Storage: the list, then one signed link per file. The list is drawn as soon as it arrives and the
       links (names, Download, previews) are filled in when they're signed, rather than waiting for both. */
    async function refresh() {
        const n = ++listing;
        const { data, error } = await db.storage.from(BUCKET).list(folder(), { limit: 1000, sortBy: { column: 'created_at', order: 'desc' } });

        /* A newer refresh (after an upload or rename) has started: let it draw */
        if (n !== listing) return;

        if (error) {
            $('fEmpty').hidden = false;
            $('fEmpty').textContent = /not found/i.test(error.message) ? 'The storage bucket isn’t set up yet: run the SQL in _docs/file-drop.md once.' : 'Couldn’t load the files: ' + error.message;

            return;
        }

        /* Folder entries and Supabase's placeholder have no id */
        files = data.filter(f => f.id && f.name !== '.emptyFolderPlaceholder');

        /* Links signed earlier are still good for a while, so known files keep theirs while the new ones are made */
        if (Date.now() - signedAt > (LINK_TTL - 300) * 1000) links = {};

        render();

        if (!files.length) return;

        const signed = await db.storage.from(BUCKET).createSignedUrls(files.map(f => pathOf(f.name)), LINK_TTL);

        if (n !== listing) return;

        links = {};
        (signed.data || []).forEach(s => { if (s.signedUrl) links[s.path.slice(folder().length + 1)] = s.signedUrl; });
        signedAt = Date.now();

        /* Not while a name is being edited: the rename redraws when it's done */
        if (!$('fList').querySelector('input')) render();
    }

    function render() {
        const q = $('q').value.trim().toLowerCase(), shown = files.filter(f => f.name.toLowerCase().includes(q));
        const total = files.reduce((s, f) => s + ((f.metadata || {}).size || 0), 0);

        $('fCount').textContent = files.length ? files.length + ' · ' + size(total) + ' of 1 GB' : '';
        $('fEmpty').hidden = shown.length > 0;
        $('fEmpty').textContent = files.length ? 'No files match.' : 'No files yet.';
        $('fList').replaceChildren(...shown.map(row));
    }

    function row(f) {
        const m = f.metadata || {}, url = links[f.name];
        const when = new Date(f.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

        const thumb = /^image\//.test(m.mimetype) && m.size <= THUMB_MAX && url
            ? el('img', { src: url, alt: '', loading: 'lazy', decoding: 'async' })
            : el('i', { textContent: icon(m.mimetype), ariaHidden: 'true' });

        const name = url ? el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', textContent: f.name, className: 'name' }) : el('span', { textContent: f.name, className: 'name' });

        /* No href (greyed out) until the link is signed */
        const dl = el('a', { textContent: 'Download', className: 'btnlike' });

        if (url) dl.href = url + '&download=' + encodeURIComponent(f.name);

        const sh = el('button', { type: 'button', textContent: 'Share', onclick: () => openShare(f) });
        const rn = el('button', { type: 'button', textContent: 'Rename', onclick: () => rename(f, li) });
        const rm = el('button', { type: 'button', textContent: 'Delete', className: 'rm', onclick: () => del(f, rm) });

        dl.setAttribute('aria-label', 'Download ' + f.name);
        sh.setAttribute('aria-label', 'Share ' + f.name);
        rn.setAttribute('aria-label', 'Rename ' + f.name);
        rm.setAttribute('aria-label', 'Delete ' + f.name);

        const li = el('li', {}, [
            el('div', { className: 'thumb' }, [thumb]),
            el('div', { className: 'main' }, [name, el('em', { textContent: [size(m.size || 0), when].join(' · ') })]),
            el('div', { className: 'acts' }, [dl, sh, rn, rm])
        ]);

        return li;
    }

    /* MARK: Sharing
       A signed link to one file that works for the chosen time, for someone without an account. Storage can't cancel a single
       link, but renaming or deleting the file makes every link to it stop working. The QR code is drawn by qrcode-generator,
       loaded the first time it's needed. */
    const SHARE_FOR = [[3600, '1 hour'], [86400, '1 day'], [7 * 86400, '7 days'], [30 * 86400, '30 days']];
    let shareFile = null, shareFor = 86400, qrLib = null;

    $('shFor').replaceChildren(...SHARE_FOR.map(([s, label]) => {
        const b = el('button', { type: 'button', textContent: label });

        b.dataset.s = s;

        return b;
    }));

    const loadQr = () => qrLib ||= new Promise((ok, no) => {
        const sc = el('script', { src: 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js', onload: () => ok(window.qrcode), onerror: no });

        document.head.append(sc);
    });

    function openShare(f) {
        shareFile = f;
        $('shName').textContent = f.name;
        $('shareDlg').showModal();
        makeLink();
    }

    async function makeLink() {
        $('shFor').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.s === shareFor));
        $('shLink').value = 'Making a link…';
        $('shQr').replaceChildren();
        $('shMsg').textContent = '';

        const f = shareFile, { data, error } = await db.storage.from(BUCKET).createSignedUrl(pathOf(f.name), shareFor);

        if (f !== shareFile) return;

        if (error) {
            $('shLink').value = '';
            $('shMsg').textContent = 'Couldn’t make a link: ' + error.message;

            return;
        }

        const until = new Date(Date.now() + shareFor * 1000).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

        $('shLink').value = data.signedUrl;
        $('shUntil').textContent = 'Works until ' + until + '. Anyone with the link can open the file until then; renaming or deleting the file stops it early.';
        $('shNative').hidden = !navigator.share;

        try {
            const qr = (await loadQr())(0, 'L');

            qr.addData(data.signedUrl);
            qr.make();
            $('shQr').innerHTML = qr.createSvgTag({ cellSize: 3, margin: 3, scalable: true });
        } catch {
            $('shQr').replaceChildren(el('p', { className: 'note', textContent: 'The QR code couldn’t be drawn (offline?). The link still works.' }));
        }
    }

    $('shFor').onclick = e => {
        const b = e.target.closest('button');

        if (b) { shareFor = +b.dataset.s; makeLink(); }
    };

    $('shCopy').onclick = async () => {
        try {
            await navigator.clipboard.writeText($('shLink').value);
            $('shMsg').textContent = 'Copied.';
        } catch {
            $('shLink').select();
            $('shMsg').textContent = 'Press Ctrl+C to copy.';
        }
    };

    $('shNative').onclick = () => navigator.share({ title: shareFile.name, url: $('shLink').value }).catch(() => { });
    $('shDone').onclick = () => $('shareDlg').close();
    $('shLink').onfocus = () => $('shLink').select();

    /* MARK: Changes */
    /* Delete is permanent, so it takes a second tap within a few seconds */
    async function del(f, btn) {
        if (!btn.dataset.sure) {
            btn.dataset.sure = '1';
            btn.textContent = 'Sure?';
            setTimeout(() => { if (btn.isConnected) { delete btn.dataset.sure; btn.textContent = 'Delete'; } }, 3000);

            return;
        }

        btn.disabled = true;

        const { error } = await db.storage.from(BUCKET).remove([pathOf(f.name)]);

        if (error) return say('Couldn’t delete ' + f.name + ': ' + error.message);

        say('Deleted ' + f.name + '.');
        files = files.filter(x => x !== f);
        render();
    }

    /* Rename in place: the name turns into a field, Enter saves, Escape cancels */
    function rename(f, li) {
        const main = li.querySelector('.main'), inp = el('input', { value: f.name, maxLength: 120 });
        const dot = f.name.lastIndexOf('.');

        inp.setAttribute('aria-label', 'New name for ' + f.name);
        main.replaceChildren(inp);
        inp.focus();
        inp.setSelectionRange(0, dot > 0 ? dot : f.name.length);

        let done = false;

        const finish = async ok => {
            if (done) return;

            done = true;

            const to = ok ? cleanName(inp.value) : f.name;

            if (to === f.name) return render();

            const name = freeName(to), { error } = await db.storage.from(BUCKET).move(pathOf(f.name), pathOf(name));

            if (error) say('Couldn’t rename: ' + error.message); else say('Renamed to ' + name + '.');

            await refresh();
        };

        inp.onkeydown = e => {
            if (e.key === 'Enter') finish(true);
            if (e.key === 'Escape') finish(false);
        };

        inp.onblur = () => finish(true);
    }

    /* Returns, per file, whether it's finished with: uploaded, or too big to ever upload. A failed upload (offline etc.) is false, so a shared file can be tried again. */
    async function upload(list) {
        list = [...list];

        const done = list.map(() => false);

        if (!db || !me) return say('Sign in first.'), done;

        if (busy) return say('Wait for the current upload to finish.'), done;

        if (!list.length) return done;

        busy = true;

        let ok = 0;
        const skipped = [];

        for (let i = 0; i < list.length; i++) {
            const file = list[i];

            if (file.size > MAX) {
                skipped.push(file.name + ' (over 50 MB)');
                done[i] = true;
                continue;
            }

            /* Pasted screenshots are all called image.png: name them by date instead */
            const base = file.name && file.name !== 'image.png' ? file.name : 'pasted ' + new Date().toISOString().slice(0, 19).replace('T', ' ').replace(/:/g, '-') + '.' + ((file.type.split('/')[1] || 'png').replace('jpeg', 'jpg'));
            const name = freeName(cleanName(base));

            say('Uploading ' + (list.length > 1 ? (i + 1) + ' of ' + list.length + ': ' : '') + name + '…');

            const { error } = await db.storage.from(BUCKET).upload(pathOf(name), file, { contentType: file.type || 'application/octet-stream', upsert: false });

            if (error) {
                skipped.push(name + ' (' + error.message + ')');
                continue;
            }

            ok++;
            done[i] = true;
            files = [{ name, id: 'new', created_at: new Date().toISOString(), metadata: { size: file.size, mimetype: file.type } }].concat(files);
        }

        busy = false;
        say((ok ? 'Uploaded ' + ok + (ok > 1 ? ' files.' : ' file.') : '') + (skipped.length ? ' Not uploaded: ' + skipped.join(', ') + '.' : ''));
        await refresh();

        return done;
    }

    /* MARK: Shared from other apps
       On Android, files shared to the installed app are posted to /personal/share/. The service worker (personal/sw.js) keeps them in the cache SHARE_CACHE, one entry per file, and opens this page. Once signed in they're uploaded like any other file, and each entry is deleted when it's done. Ones that failed (offline) stay for the next visit. */
    const SHARE_CACHE = 'personal-share';

    async function takeShared() {
        if (!('caches' in window) || !(await caches.has(SHARE_CACHE))) return;

        const c = await caches.open(SHARE_CACHE), reqs = await c.keys();

        if (!reqs.length) return;

        const items = await Promise.all(reqs.map(async r => {
            const res = await c.match(r), blob = await res.blob();
            const name = decodeURIComponent(res.headers.get('x-name') || '') || 'shared';

            return { r, file: new File([blob], name, { type: blob.type || res.headers.get('content-type') || '' }) };
        }));

        const done = await upload(items.map(x => x.file));

        await Promise.all(items.map((x, i) => done[i] ? c.delete(x.r) : null));
    }

    /* The share couldn't be read (rare): say so rather than failing silently */
    const sharedFlag = new URLSearchParams(location.search).get('shared');

    if (sharedFlag) {
        history.replaceState(null, '', location.pathname);

        if (sharedFlag === 'error') say('That share couldn’t be read. Try sharing it again.');
    }

    /* MARK: Adding files */
    $('pick').onchange = e => {
        upload(e.target.files);
        e.target.value = '';
    };

    /* Dropping anywhere on the page works, the box just lights up */
    let depth = 0;

    document.addEventListener('dragenter', e => {
        if (![...(e.dataTransfer.types || [])].includes('Files')) return;

        depth++;
        $('drop').classList.add('over');
    });

    document.addEventListener('dragleave', () => {
        if (--depth <= 0) { depth = 0; $('drop').classList.remove('over'); }
    });

    document.addEventListener('dragover', e => e.preventDefault());

    document.addEventListener('drop', e => {
        e.preventDefault();
        depth = 0;
        $('drop').classList.remove('over');

        if (e.dataTransfer.files.length) upload(e.dataTransfer.files);
    });

    /* Pasting a screenshot or copied file, unless typing in a field */
    document.addEventListener('paste', e => {
        if (/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return;

        const fs = [...(e.clipboardData.files || [])];

        if (fs.length) {
            e.preventDefault();
            upload(fs);
        }
    });

    $('q').addEventListener('input', render);

    /* For the scanner (scan.js): uploads like a dropped file */
    window.Files = { upload };

    /* The share popup closes on a click outside it (the scanner doesn't, so a stray tap can't lose its pages) */
    $('shareDlg').addEventListener('click', e => {
        const d = $('shareDlg'), r = d.getBoundingClientRect();

        if (e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) d.close();
    });

    /* Signed links stop working after an hour: get fresh ones when coming back to a page left open */
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && me && Date.now() - signedAt > (LINK_TTL - 300) * 1000) refresh();
    });

    if (!db) {
        $('fEmpty').textContent = 'Supabase isn’t set up, so there’s nowhere to keep files.';

        return;
    }

    let started = false;

    /* The user comes from this session, not Sync.user: Supabase can report the session here before sync.js has set Sync.user */
    db.auth.onAuthStateChange((_, session) => {
        if (!session) return;

        me = session.user;

        if (started) return;

        started = true;
        setTimeout(async () => {
            await refresh();
            await takeShared();
        }, 0);
    });
})();
