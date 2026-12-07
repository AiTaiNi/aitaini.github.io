/* Sign-in + cross-device sync for personal pages, backed by Supabase.
   Setup steps: _docs/sync-setup.md. Adding pages: _docs/private-pages.md.

   On a page (in <head>, before the page's own scripts):
     <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/dist/umd/supabase.js"></script>
     <script src="/assets/sync.js"></script>

   Then in the page's script:
     Sync.use(['my-key'])          keys this page syncs (optionally { merge: { 'my-key': (local, remote) => combined } })
     Sync.get('my-key', fallback)  read, instantly, from this browser's copy
     Sync.set('my-key', value)     save here, then upload
     Sync.on('my-key', fn)         fn(value) runs when a newer copy arrives from another device
     Sync.ready()                  promise: the first download from the server is done

   Values are stored in localStorage under the same key, so the page still works offline.

   Every page also syncs two keys of its own here, both set from the Settings page (personal/settings/):
     prefs     { theme: 'dark' | 'light' | 'system', hue: 0-359, hidden: [hub tile links] }, applied before the page is drawn
     devices   { [device id]: { name, auto, seen: 'YYYY-MM-DD', app } }, each browser notes itself once a day */
(() => {
  const SUPABASE_URL = 'https://uiifjgogxvsprwzkexsq.supabase.co';   /* Project URL, e.g. https://abcdefgh.supabase.co */
  const SUPABASE_KEY = 'sb_publishable_FaCgeELZ3-Yj-q1o_eLCrA_f-J9lsCc';   /* Publishable (or legacy anon) key. Meant to be public; the database rules protect the data. */
  const TABLE = 'kv';

  /* MARK: Local copy */
  const read = k => { try { const v = localStorage.getItem(k); return v === null ? undefined : JSON.parse(v); } catch { return undefined; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } };
  const ms = t => t ? Date.parse(t) : 0;
  const now = () => new Date().toISOString();

  /* Per key: t = time of the local copy, synced = version last matched with the server, dirty = local edit not uploaded yet */
  const meta = read('sync-meta') || {};
  const saveMeta = () => write('sync-meta', meta);

  const keys = new Set(), merges = {}, handlers = {}, timers = {};
  const emit = k => (handlers[k] || []).forEach(fn => { try { fn(read(k)); } catch (e) { console.error(e); } });

  /* MARK: Look
     Theme and hue from the Settings page. Applied here because every private page loads this file in <head>, so the
     page is never drawn in the wrong colours first. Without a choice the pages stay dark, as their <html> says. */
  const PREFS = 'prefs', darkMq = matchMedia('(prefers-color-scheme: dark)');

  function applyLook() {
    const p = read(PREFS) || {}, h = document.documentElement;

    h.classList.toggle('dark', p.theme === 'light' ? false : p.theme === 'system' ? darkMq.matches : true);

    if (Number.isFinite(p.hue)) {
      h.style.setProperty('--hue', p.hue);
      h.style.setProperty('--accent-hue', (p.hue + 20) % 360);
    } else {
      h.style.removeProperty('--hue');
      h.style.removeProperty('--accent-hue');
    }
  }

  applyLook();
  darkMq.addEventListener('change', applyLook);
  keys.add(PREFS);
  handlers[PREFS] = [applyLook];

  /* MARK: Devices
     For the Settings page's list of signed-in devices. Supabase doesn't let a browser list its sessions, so each one
     notes itself (a random id kept in this browser, a name from the browser and system, the day it was last used). */
  const DEVICES = 'devices';
  let deviceId = read('device-id');

  if (!deviceId) write('device-id', deviceId = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));

  function deviceName() {
    const u = navigator.userAgent;
    const b = /Edg\//.test(u) ? 'Edge' : /OPR\//.test(u) ? 'Opera' : /Firefox\//.test(u) ? 'Firefox' : /Chrome\//.test(u) ? 'Chrome' : /Safari\//.test(u) ? 'Safari' : 'Browser';
    const o = /Android/.test(u) ? 'Android' : /iPhone|iPad|iPod/.test(u) ? 'iOS' : /Windows/.test(u) ? 'Windows' : /Mac OS X/.test(u) ? 'macOS' : /CrOS/.test(u) ? 'ChromeOS' : /Linux/.test(u) ? 'Linux' : 'another system';

    return b + ' on ' + o;
  }

  /* Both copies' devices are kept; for one in both, the copy used most recently */
  merges[DEVICES] = (l, r) => {
    const o = Object.assign({}, r);

    Object.keys(l || {}).forEach(k => { if (!o[k] || (l[k].seen || '') > (o[k].seen || '')) o[k] = l[k]; });

    return o;
  };
  keys.add(DEVICES);

  let noted = false;

  function noteDevice() {
    if (noted) return;
    noted = true;

    const all = Object.assign({}, read(DEVICES)), me = all[deviceId] || {}, day = new Date().toLocaleDateString('en-CA');

    if (me.seen === day) return;

    all[deviceId] = { name: me.name || deviceName(), auto: deviceName(), seen: day };
    if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) all[deviceId].app = true;
    window.Sync.set(DEVICES, all);
    emit(DEVICES);   /* Sync.set doesn't tell this page's own handlers (the Settings page's list) */
  }

  const db = SUPABASE_URL && SUPABASE_KEY && window.supabase ? supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;
  let user = null;

  /* Lock the page until we know who is signed in, so private data never flashes on screen */
  if (db) document.documentElement.classList.add('sync-locked');

  /* Another tab of this site saved something (e.g. Today and Calendar open side by side): pick it up right away */
  addEventListener('storage', e => {
    if (e.key === 'sync-meta') {
      const m = read('sync-meta') || {};
      Object.keys(meta).forEach(k => delete meta[k]);
      Object.assign(meta, m);
    } else if (keys.has(e.key)) {
      emit(e.key);
    }
  });

  /* MARK: Server */
  async function push(k) {
    const m = meta[k], value = read(k);
    if (!user || !m || !m.dirty || value === undefined) return;

    const at = m.t;
    const { error } = await db.from(TABLE).upsert({ user_id: user.id, key: k, value, updated_at: at });
    if (error) return status('error', error.message);

    if (m.t === at) m.dirty = false;   /* a newer edit made during the upload gets its own push */
    m.synced = at;
    saveMeta();
    status('ok');
  }

  const pushAll = () => Promise.all([...keys].map(push));

  function takeRemote(k, r) {
    write(k, r.value);
    meta[k] = { t: r.updated_at, synced: r.updated_at, dirty: false };
    emit(k);
  }

  async function pull() {
    if (!user) return;
    if (!keys.size) return status('ok');   /* page uses its own tables only */
    status('busy');

    const { data, error } = await db.from(TABLE).select('key,value,updated_at').in('key', [...keys]);
    if (error) return status('error', error.message);

    const remote = Object.fromEntries(data.map(r => [r.key, r]));

    for (const k of keys) {
      const r = remote[k], m = meta[k] ||= {}, local = read(k);

      if (!r) {
        /* Nothing on the server yet: upload this device's copy */
        if (local !== undefined) { m.t ||= now(); m.dirty = true; }
      } else if (!m.synced) {
        /* First sync on this device: combine if the page knows how, otherwise the server wins (local copy kept as a backup) */
        if (local !== undefined && merges[k]) {
          write(k, merges[k](local, r.value));
          Object.assign(m, { t: now(), synced: r.updated_at, dirty: true });
          emit(k);
        } else {
          if (local !== undefined && JSON.stringify(local) !== JSON.stringify(r.value)) write(k + '.backup', local);
          takeRemote(k, r);
        }
      } else if (m.dirty && ms(m.t) >= ms(r.updated_at)) {
        /* Local edit is the newest: keep it, upload below */
      } else if (ms(r.updated_at) > ms(m.synced)) {
        /* Changed on another device: the newer copy wins */
        takeRemote(k, r);
      }
    }

    saveMeta();
    await pushAll();
    status('ok');
    markReady();
    noteDevice();
  }

  /* Resolves after the first pull that reached the server, so a page can safely change data another page owns */
  let markReady;
  const ready = new Promise(r => markReady = r);

  /* MARK: Page API */
  let pullTimer;
  const schedulePull = () => { clearTimeout(pullTimer); pullTimer = setTimeout(pull, 0); };

  window.Sync = {
    get: (k, d) => { const v = read(k); return v === undefined ? d : v; },

    set(k, v) {
      write(k, v);
      meta[k] = Object.assign(meta[k] || {}, { t: now(), dirty: true });
      saveMeta();

      if (!user) return;
      status('busy');
      clearTimeout(timers[k]);
      timers[k] = setTimeout(() => push(k), 800);
    },

    use(list, opts = {}) {
      list.forEach(k => keys.add(k));
      Object.assign(merges, opts.merge || {});
      if (user) schedulePull();
    },

    on: (k, fn) => (handlers[k] ||= []).push(fn),

    /* Promise: the server's copies of the page's keys are in (never resolves while signed out or offline) */
    ready: () => ready,

    /* For pages that need more than key/value storage (their own tables etc.) */
    get db() { return db; },
    get user() { return user; },

    /* For the Settings page: this browser's id in `devices`, its default name, re-applying `prefs` after a change, and signing out */
    deviceId,
    deviceName,
    applyLook,
    signOut: scope => signOut(scope)
  };

  /* MARK: Sign-in screen and status pill */
  /* Uses the site theme tokens from /assets/base.css when the page loads it; the fallbacks keep it usable without */
  const CSS = `
    html.sync-locked body > :not(#sync-gate) { visibility: hidden }
    #sync-gate { position: fixed; inset: 0; z-index: 9999; display: grid; place-items: center; padding: 16px;
      background: var(--page, #f4f4f5); color: var(--text, #222); font: 15px/1.5 var(--font, system-ui, sans-serif) }
    html:not(.sync-locked) #sync-gate { display: none }
    #sync-gate form { display: grid; gap: 10px; max-width: 340px; width: 100%; box-sizing: border-box; padding: 28px;
      border-radius: var(--radius-card, 8px); text-align: center; background: var(--card, #fff);
      border: var(--border-hi, 1px solid #ddd); box-shadow: var(--shadow-hi, none) }
    #sync-gate h2 { margin: 0; font-size: 20px; color: var(--title, inherit) }
    #sync-gate p { margin: 0 0 8px; color: var(--sub, #666) }
    #sync-gate input { font: inherit; padding: 9px 12px; border-radius: var(--radius, 6px); border: 1px solid transparent;
      background: var(--tint, #eee); color: inherit }
    #sync-gate input:focus { background: var(--tint-hi, #e4e4e4) }
    #sync-gate button { font: inherit; font-weight: 500; padding: 9px 18px; border-radius: var(--radius, 6px); cursor: pointer; border: 0;
      background: var(--primary, #333); color: var(--card, #fff) }
    #sync-gate button:disabled { opacity: .6; cursor: wait }
    #sync-gate .err { margin: 14px 0 0; color: var(--neg, #c0392b) }
    #sync-pill { position: fixed; right: 12px; bottom: calc(12px + env(safe-area-inset-bottom, 0px)); z-index: 9998;
      display: flex; align-items: center; gap: 8px; padding: 5px 6px 5px 11px; border-radius: 99px; font: 12px var(--font, system-ui, sans-serif);
      background: var(--card, #fff); color: var(--sub, #666); border: var(--border-hi, 1px solid #ddd); box-shadow: var(--shadow, none) }
    #sync-pill i { width: 8px; height: 8px; border-radius: 50%; background: #9aa0a6 }
    #sync-pill[data-s=ok] i { background: #2db039 }
    #sync-pill[data-s=busy] i { background: #f9d457 }
    #sync-pill[data-s=error] i { background: #c0392b }
    #sync-pill button { font: inherit; padding: 2px 9px; border-radius: 99px; cursor: pointer;
      border: 0; background: var(--tint, transparent); color: var(--link, inherit) }
    #sync-pill button[hidden] { display: none }`;

  let pill, pillText, outBtn, gateErr;
  const LABELS = { ok: 'Synced', busy: 'Syncing…', error: 'Sync error, saved on this device', off: 'Sync not set up, saved on this device only', out: 'Signed out' };

  function status(s, detail) {
    if (s === 'error') console.warn('Sync:', detail);
    if (!pill) return;
    pill.dataset.s = s;
    pillText.textContent = LABELS[s];
    pill.title = detail || '';
  }

  function buildUi() {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    pill = document.createElement('div');
    pill.id = 'sync-pill';
    pill.innerHTML = '<i></i><span></span><button type="button" hidden>Sign out</button>';
    pillText = pill.querySelector('span');
    outBtn = pill.querySelector('button');
    outBtn.onclick = () => signOut();
    document.body.appendChild(pill);

    if (!db) return;

    /* Sign-in only. Accounts are created by hand in Supabase, so there is deliberately no sign-up form. */
    const gate = document.createElement('div');
    gate.id = 'sync-gate';
    gate.innerHTML = '<form><h2>Private page</h2><p>Sign in to open this page and sync it across your devices.</p>' +
      '<input type="email" name="email" placeholder="Email" autocomplete="username" required aria-label="Email">' +
      '<input type="password" name="password" placeholder="Password" autocomplete="current-password" required aria-label="Password">' +
      '<button type="submit">Sign in</button><p class="err" hidden></p></form>';
    gate.querySelector('form').onsubmit = signIn;
    gateErr = gate.querySelector('.err');
    document.body.appendChild(gate);
  }

  function showError(t) {
    gateErr.textContent = t;
    gateErr.hidden = !t;
  }

  /* MARK: Auth */
  async function signIn(e) {
    e.preventDefault();
    const f = e.target, btn = f.querySelector('button');

    btn.disabled = true;
    showError('');

    const { error } = await db.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });

    btn.disabled = false;
    if (error) showError(error.message === 'Invalid login credentials' ? 'Wrong email or password.' : error.message);
    else f.password.value = '';
  }

  /* Upload anything pending, then remove the synced data from this browser (it stays on the server). The look (prefs) is kept, it isn't private.
     scope 'global' also ends every other device's session (Supabase stops renewing them; each one is signed out within the hour). */
  async function signOut(scope) {
    status('busy');
    await pushAll();
    await db.auth.signOut(scope === 'global' ? { scope: 'global' } : undefined);
    keys.forEach(k => { if (k === PREFS) return; try { localStorage.removeItem(k); } catch { } delete meta[k]; });
    saveMeta();
    location.reload();
  }

  function setUser(u) {
    if ((u && u.id) === (user && user.id)) return;
    user = u || null;
    document.documentElement.classList.toggle('sync-locked', !user);
    outBtn.hidden = !user;
    if (user) schedulePull(); else status('out');
  }

  async function start() {
    buildUi();
    if (!db) {
      console.warn('Sync: not configured (see _docs/sync-setup.md), so data is saved on this device only.');
      return status('off');
    }

    const { data } = await db.auth.getSession();
    setUser(data.session && data.session.user);
    db.auth.onAuthStateChange((_, s) => setTimeout(() => setUser(s && s.user), 0));

    /* Catch up when coming back to the tab; upload right away when leaving it */
    document.addEventListener('visibilitychange', () => document.hidden ? pushAll() : schedulePull());
    addEventListener('online', schedulePull);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
