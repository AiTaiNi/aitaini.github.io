/* Service worker for the installed Personal app (scope /personal/). Registered by personal/hub.js.
   Network first, so a deploy shows up on the next load; the cached copy is only used offline.
   Caches page files only (this site, plus the pinned supabase-js and the font). Supabase API calls and anything else from other sites always go to the network and are never stored, so private data stays in Sync's own copy (localStorage) and the database. */
const CACHE = 'personal-v4';
const OTHER = ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@', 'https://fonts.googleapis.com/', 'https://fonts.gstatic.com/'];

/* Files shared from other apps wait here until the Share page uploads them (personal/share/files.js reads and empties it). Not a page cache, so it's never cleared on update. */
const SHARE = 'personal-share';
const SHARE_URL = '/personal/share/';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', e => e.waitUntil(
    caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== SHARE).map(k => caches.delete(k)))).then(() => self.clients.claim())
));

/* The manifest's share_target posts every share here (a static site can't take a POST, so the worker answers it).
   Files: kept in SHARE, one entry per file with its name in a header, then the Share page opens and uploads them.
   Only a link or text: passed on to the Share page as ?title=&text=&url=, which saves it to Read later. */
async function share(req) {
    let form;

    try {
        form = await req.formData();
    } catch {
        return Response.redirect('/personal/share/?shared=error', 303);
    }

    const files = form.getAll('files').filter(f => typeof f !== 'string' && f.size > 0);

    if (!files.length) {
        const q = new URLSearchParams();

        ['title', 'text', 'url'].forEach(k => {
            const v = form.get(k);

            if (typeof v === 'string' && v) q.set(k, v);
        });

        return Response.redirect('/personal/share/?' + q, 303);
    }

    const c = await caches.open(SHARE), id = Date.now().toString(36);

    await Promise.all(files.map((f, i) => c.put(SHARE_URL + id + '/' + i, new Response(f, {
        headers: { 'content-type': f.type || 'application/octet-stream', 'x-name': encodeURIComponent(f.name || '') }
    }))));

    return Response.redirect('/personal/share/?shared=' + id, 303);
}

self.addEventListener('fetch', e => {
    const r = e.request, url = new URL(r.url);

    if (r.method === 'POST' && url.origin === location.origin && url.pathname === SHARE_URL) return e.respondWith(share(r));

    if (r.method !== 'GET' || !(url.origin === location.origin || OTHER.some(p => r.url.startsWith(p)))) return;

    /* Statement files are git-ignored and shouldn't exist on the site, but never cache them if they do */
    if (url.pathname.startsWith('/personal/statements/json/') || /\.pdf$/i.test(url.pathname)) return;

    /* The site is served with max-age=600, so a plain fetch could pair a new page with an old script from the browser's cache. Same-origin files are re-checked with the server instead (a 304 when unchanged); the CDN files are pinned to a version and can come from the cache. */
    e.respondWith(fetch(r, url.origin === location.origin ? { cache: 'no-cache' } : {}).then(res => {
        if (res.ok || res.type === 'opaque') {
            const copy = res.clone();

            caches.open(CACHE).then(c => c.put(r, copy));
        }

        return res;
    }).catch(() => caches.match(r, { ignoreSearch: url.origin === location.origin }).then(hit => hit || Response.error())));
});
