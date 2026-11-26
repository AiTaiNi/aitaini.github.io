/* Private file drop: files in a private Supabase Storage bucket, one folder per user (`<user id>/<name>`), which the bucket's rules let only that user read or change. One-time setup and limits: _docs/file-drop.md.
   Nothing is kept in the browser: the list is read from Storage on each visit, and files are opened through signed links that stop working after an hour. Needs the network. */
(() => {
    const BUCKET = 'files';
    const MAX = 50 * 1024 * 1024;   /* the bucket's limit; Supabase's free plan allows 50 MB per file */
    const LINK_TTL = 3600;          /* seconds a signed link works */
    const THUMB_MAX = 4 * 1024 * 1024;   /* only smaller images get a preview, to keep the list light on mobile data */
    const db = Sync.db, $ = id => document.getElementById(id);

    let files = [], links = {}, signedAt = 0, busy = false;

    function el(tag, props, kids) {
        const e = document.createElement(tag);

        Object.assign(e, props || {});
        (kids || []).forEach(k => k != null && e.append(k));

        return e;
    }

    const say = t => $('msg').textContent = t;
    const folder = () => Sync.user.id;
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

    /* MARK: Listing */
    async function refresh() {
        const { data, error } = await db.storage.from(BUCKET).list(folder(), { limit: 1000, sortBy: { column: 'created_at', order: 'desc' } });

        if (error) {
            $('empty').hidden = false;
            $('empty').textContent = /not found/i.test(error.message) ? 'The storage bucket isn’t set up yet: run the SQL in _docs/file-drop.md once.' : 'Couldn’t load the files: ' + error.message;

            return;
        }

        /* Folder entries and Supabase's placeholder have no id */
        files = data.filter(f => f.id && f.name !== '.emptyFolderPlaceholder');
        links = {};

        if (files.length) {
            const signed = await db.storage.from(BUCKET).createSignedUrls(files.map(f => pathOf(f.name)), LINK_TTL);

            (signed.data || []).forEach(s => { if (s.signedUrl) links[s.path.slice(folder().length + 1)] = s.signedUrl; });
        }

        signedAt = Date.now();
        render();
    }

    function render() {
        const q = $('q').value.trim().toLowerCase(), shown = files.filter(f => f.name.toLowerCase().includes(q));
        const total = files.reduce((s, f) => s + ((f.metadata || {}).size || 0), 0);

        $('count').textContent = files.length ? files.length + ' · ' + size(total) + ' of 1 GB' : '';
        $('empty').hidden = shown.length > 0;
        $('empty').textContent = files.length ? 'No files match.' : 'No files yet.';
        $('list').replaceChildren(...shown.map(row));
    }

    function row(f) {
        const m = f.metadata || {}, url = links[f.name];
        const when = new Date(f.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

        const thumb = /^image\//.test(m.mimetype) && m.size <= THUMB_MAX && url
            ? el('img', { src: url, alt: '', loading: 'lazy', decoding: 'async' })
            : el('i', { textContent: icon(m.mimetype), ariaHidden: 'true' });

        const name = url ? el('a', { href: url, target: '_blank', rel: 'noopener noreferrer', textContent: f.name, className: 'name' }) : el('span', { textContent: f.name, className: 'name' });

        const dl = el('a', { textContent: 'Download', className: 'btnlike', href: url ? url + '&download=' + encodeURIComponent(f.name) : '#' });
        const rn = el('button', { type: 'button', textContent: 'Rename', onclick: () => rename(f, li) });
        const rm = el('button', { type: 'button', textContent: 'Delete', className: 'rm', onclick: () => del(f, rm) });

        dl.setAttribute('aria-label', 'Download ' + f.name);
        rn.setAttribute('aria-label', 'Rename ' + f.name);
        rm.setAttribute('aria-label', 'Delete ' + f.name);

        const li = el('li', {}, [
            el('div', { className: 'thumb' }, [thumb]),
            el('div', { className: 'main' }, [name, el('em', { textContent: [size(m.size || 0), when].join(' · ') })]),
            el('div', { className: 'acts' }, [dl, rn, rm])
        ]);

        return li;
    }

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

        if (!db || !Sync.user) return say('Sign in first.'), done;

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

    /* Signed links stop working after an hour: get fresh ones when coming back to a page left open */
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && Sync.user && Date.now() - signedAt > (LINK_TTL - 300) * 1000) refresh();
    });

    if (!db) {
        $('empty').textContent = 'Supabase isn’t set up, so there’s nowhere to keep files.';

        return;
    }

    let started = false;

    db.auth.onAuthStateChange((_, session) => {
        if (!session || started) return;

        started = true;
        setTimeout(async () => {
            await refresh();
            await takeShared();
        }, 0);
    });
})();
