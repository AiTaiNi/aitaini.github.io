/* Birthdays & renewals. Two synced keys, registered (with a merge by id) in /assets/tasks.js, which also shows them on the Calendar and in the countdowns without storing them as events:
     renewals   [{ id, name, expires: 'YYYY-MM-DD' or '', every: years, lead: days, lapse: true, note }]
                every = how often it's renewed (for the Renewed button); lead = remind this many days ahead instead of the usual; lapse = stop reminding once expired
     birthdays  [{ id, name, md: 'MM-DD', year, note }], year optional
   This page only edits them. */
(() => {
    const REN = 'renewals', BDAY = 'birthdays';
    const LEAD = Tasks.REMIND_DAYS;
    const $ = id => document.getElementById(id);
    const list = k => { const v = Sync.get(k, []); return Array.isArray(v) ? v : []; };

    let rens = list(REN), bdays = list(BDAY);

    Sync.on(REN, () => { rens = list(REN); renderRen(); });
    Sync.on(BDAY, () => { bdays = list(BDAY); renderBd(); });

    function el(tag, props, kids) {
        const e = document.createElement(tag);

        Object.assign(e, props || {});
        (kids || []).forEach(k => k != null && e.append(k));

        return e;
    }

    /* MARK: Dates */
    const pad = n => String(n).padStart(2, '0');
    const today = () => new Date().toLocaleDateString('en-CA');
    const utc = k => { const a = k.split('-').map(Number); return Date.UTC(a[0], a[1] - 1, a[2]); };
    const daysTo = k => Math.round((utc(k) - utc(today())) / 864e5);
    const nice = (k, year) => new Date(k + 'T00:00').toLocaleDateString(undefined, year ? { month: 'short', day: 'numeric', year: 'numeric' } : { month: 'short', day: 'numeric' });

    /* "today", "in 12 days", "in 4 months", "3 days ago" */
    function rel(n) {
        if (n === 0) return 'today';
        if (n === 1) return 'tomorrow';
        if (n === -1) return 'yesterday';

        const a = Math.abs(n), t = a < 60 ? a + ' days' : a < 730 ? Math.round(a / 30.44) + ' months' : Math.round(a / 365.25) + ' years';

        return n > 0 ? 'in ' + t : t + ' ago';
    }

    /* Same day `years` later; 29 February becomes the 28th in a non-leap year */
    function addYears(k, years) {
        const a = k.split('-').map(Number), y = a[0] + years, dim = new Date(y, a[1], 0).getDate();

        return y + '-' + pad(a[1]) + '-' + pad(Math.min(a[2], dim));
    }

    /* Next birthday on or after today: { k, n, age } */
    function nextBirthday(p) {
        const t = today(), [m, d] = p.md.split('-').map(Number);
        let y = +t.slice(0, 4);
        const on = yr => yr + '-' + pad(m) + '-' + pad(Math.min(d, new Date(yr, m, 0).getDate()));

        if (on(y) < t) y++;

        return { k: on(y), n: daysTo(on(y)), age: p.year ? y - p.year : 0 };
    }

    /* MARK: Renewals */
    const LEADS = [['', 'Usual (' + (LEAD % 7 ? LEAD + ' days' : LEAD / 7 + ' weeks') + ' ahead)'], [30, '1 month ahead'], [60, '2 months ahead'], [90, '3 months ahead'], [180, '6 months ahead']];

    $('renLead').replaceChildren(...LEADS.map(([v, t]) => el('option', { value: v, textContent: t })));

    let renEditing = null;

    function renStatus(d) {
        if (!d.expires) return { text: 'No expiry date', cls: '' };

        const n = daysTo(d.expires), lead = d.lead || LEAD;

        if (n < 0) return { text: 'Expired ' + nice(d.expires, true) + ' (' + rel(n) + ')', chip: d.lapse ? 'Lapsed' : 'Expired', cls: d.lapse ? '' : 'bad' };

        return { text: 'Expires ' + nice(d.expires, true) + ' (' + rel(n) + ')', chip: n <= lead ? 'Renew soon' : '', cls: n <= lead ? 'warn' : '' };
    }

    function renderRen() {
        $('renEmpty').hidden = rens.length > 0;

        /* Expired first, then soonest; no date last */
        const sorted = rens.slice().sort((a, b) => (!a.expires) - (!b.expires) || (a.expires || '').localeCompare(b.expires || '') || a.name.localeCompare(b.name));

        $('renList').replaceChildren(...sorted.map(d => {
            const s = renStatus(d), meta = [s.text];

            if (d.every) meta.push('every ' + d.every + (d.every > 1 ? ' years' : ' year'));
            if (d.lead) meta.push('reminds ' + (LEADS.find(l => l[0] === d.lead) || [0, d.lead + ' days ahead'])[1]);

            const acts = el('div', { className: 'acts' });

            if (d.expires && !d.lapse) acts.append(el('button', { type: 'button', textContent: 'Renewed', title: 'Set the new expiry date', onclick: () => renEdit(d, true) }));

            acts.append(
                el('button', { type: 'button', textContent: 'Edit', onclick: () => renEdit(d) }),
                el('button', { type: 'button', className: 'rm', textContent: '×', title: 'Remove', onclick: () => renRemove(d) })
            );

            acts.querySelectorAll('button').forEach(b => b.setAttribute('aria-label', (b.title || b.textContent) + ' ' + d.name));

            return el('li', {}, [
                el('div', { className: 'main' }, [
                    el('b', { textContent: d.name }),
                    s.chip ? el('span', { className: 'chip ' + s.cls, textContent: s.chip }) : null,
                    el('em', { textContent: meta.join(' · ') }),
                    d.note ? el('small', { textContent: d.note }) : null
                ]),
                acts
            ]);
        }));
    }

    function renRemove(d) {
        if (renEditing === d.id) renStop();

        rens = rens.filter(x => x.id !== d.id);
        Sync.set(REN, rens);
        renderRen();
    }

    /* Renewed: the same form, with the expiry moved on by its interval (or left for you to type when there's none) */
    function renEdit(d, renewed) {
        renEditing = d.id;
        $('renName').value = d.name;
        $('renDate').value = renewed ? (d.every ? addYears(d.expires, d.every) : '') : d.expires || '';
        $('renEvery').value = d.every || '';
        $('renLead').value = d.lead || '';
        $('renNote').value = d.note || '';
        $('renLapse').checked = !!d.lapse;
        $('renSave').textContent = 'Save';
        $('renCancel').hidden = false;
        $('renForm').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        (renewed ? $('renDate') : $('renName')).focus();
    }

    function renStop() {
        renEditing = null;
        $('renForm').reset();
        $('renSave').textContent = 'Add';
        $('renCancel').hidden = true;
    }

    $('renCancel').onclick = renStop;

    $('renForm').onsubmit = e => {
        e.preventDefault();

        const name = $('renName').value.trim().replace(/\s+/g, ' ');

        if (!name) return;

        const data = { name, expires: $('renDate').value || '', note: $('renNote').value.trim() };
        const every = +$('renEvery').value, lead = +$('renLead').value;

        if (every) data.every = every;
        if (lead) data.lead = lead;
        if ($('renLapse').checked) data.lapse = true;

        const old = rens.find(x => x.id === renEditing);

        rens = old ? rens.map(x => x === old ? Object.assign({ id: old.id }, data) : x) : rens.concat(Object.assign({ id: 'r' + Date.now() }, data));
        Sync.set(REN, rens);
        renStop();
        renderRen();
    };

    /* MARK: Birthdays */
    for (let m = 1; m <= 12; m++) $('bdMonth').append(el('option', { value: pad(m), textContent: new Date(2000, m - 1, 1).toLocaleDateString(undefined, { month: 'long' }) }));

    let bdEditing = null;

    function renderBd() {
        $('bdEmpty').hidden = bdays.length > 0;

        const rows = bdays.map(p => ({ p, x: nextBirthday(p) })).sort((a, b) => a.x.n - b.x.n || a.p.name.localeCompare(b.p.name));

        $('bdList').replaceChildren(...rows.map(({ p, x }) => {
            const meta = [nice('2000-' + p.md)];

            if (p.year) meta.push(x.n === 0 ? 'turns ' + x.age + ' today' : 'turns ' + x.age);
            if (x.n) meta.push(rel(x.n));

            const ed = el('button', { type: 'button', textContent: 'Edit', onclick: () => bdEdit(p) });
            const rm = el('button', { type: 'button', className: 'rm', textContent: '×', title: 'Remove', onclick: () => bdRemove(p) });

            ed.setAttribute('aria-label', 'Edit ' + p.name);
            rm.setAttribute('aria-label', 'Remove ' + p.name);

            return el('li', {}, [
                el('div', { className: 'main' }, [
                    el('b', { textContent: p.name }),
                    x.n === 0 ? el('span', { className: 'chip good', textContent: 'Today' }) : x.n <= LEAD ? el('span', { className: 'chip warn', textContent: 'Soon' }) : null,
                    el('em', { textContent: meta.join(' · ') }),
                    p.note ? el('small', { textContent: p.note }) : null
                ]),
                el('div', { className: 'acts' }, [ed, rm])
            ]);
        }));
    }

    function bdRemove(p) {
        if (bdEditing === p.id) bdStop();

        bdays = bdays.filter(x => x.id !== p.id);
        Sync.set(BDAY, bdays);
        renderBd();
    }

    function bdEdit(p) {
        bdEditing = p.id;
        $('bdName').value = p.name;
        $('bdMonth').value = p.md.slice(0, 2);
        $('bdDay').value = +p.md.slice(3);
        $('bdYear').value = p.year || '';
        $('bdNote').value = p.note || '';
        $('bdSave').textContent = 'Save';
        $('bdCancel').hidden = false;
        $('bdForm').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        $('bdName').focus();
    }

    function bdStop() {
        bdEditing = null;
        $('bdForm').reset();
        $('bdYear').max = new Date().getFullYear();
        $('bdSave').textContent = 'Add';
        $('bdCancel').hidden = true;
    }

    $('bdCancel').onclick = bdStop;

    /* The day must exist in that month (29 February is allowed with no year, or in a leap year) */
    function checkDay() {
        const m = +$('bdMonth').value, y = +$('bdYear').value || 2000, dim = new Date(y, m, 0).getDate();

        $('bdDay').max = dim;
        $('bdDay').setCustomValidity(+$('bdDay').value > dim ? 'That month has ' + dim + ' days' + (m === 2 && dim === 28 ? ' in ' + y : '') + '.' : '');
    }

    ['bdMonth', 'bdDay', 'bdYear'].forEach(id => $(id).addEventListener('input', checkDay));

    $('bdForm').onsubmit = e => {
        e.preventDefault();

        const name = $('bdName').value.trim().replace(/\s+/g, ' '), day = +$('bdDay').value, year = +$('bdYear').value;

        if (!name || !day) return;

        const data = { name, md: $('bdMonth').value + '-' + pad(day), note: $('bdNote').value.trim() };

        if (year) data.year = year;

        const old = bdays.find(x => x.id === bdEditing);

        bdays = old ? bdays.map(x => x === old ? Object.assign({ id: old.id }, data) : x) : bdays.concat(Object.assign({ id: 'b' + Date.now() }, data));
        Sync.set(BDAY, bdays);
        bdStop();
        renderBd();
    };

    $('howNote').textContent = 'Both show on the Calendar (on the day itself) and in the countdowns on Today, the Calendar and the hub from ' + LEAD + ' days before, next to events with ⏱ on. ' +
        'They aren’t added to the Calendar’s events, so there’s nothing to keep in step and nothing shows twice: edit them here. ' +
        'A renewal can remind earlier than usual, and keeps showing as expired until it’s renewed, unless it’s set to lapse.';

    /* A page left open past midnight: the countdowns move on when it's looked at again */
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) { renderRen(); renderBd(); }
    });

    bdStop();
    renderRen();
    renderBd();
})();
