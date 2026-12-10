/* Daily tasks, calendar events and countdowns, shared by personal/dashboard and personal/today (and the hub's summary).
   All of them use the same synced key, so they always show the same tasks, history and events.
   Each part only runs when the page has its elements:
     #cal (+ #dows #month #prev #next #goToday)   month calendar, coloured by how much of each day was done
     #checks (+ #dayTitle #dayCount #prog)  checklist for the selected day (today when there's no calendar)
     #evs                                   events on the selected day
     #evAdd (+ #evName #evDate #evRep #evIcon #icons #evCd #evTitle #evCancel)   add/edit event form
     #newTask #newMax #addBtn #manage       add/remove daily tasks
     #countdowns (+ #cdBox)                 events marked "show countdown" that are at most CD_DAYS away; #cdBox, around them, is hidden while there are none
     #evAll                                 every event, soonest first
   With #cal or #checks, the add form (event, birthday or renewal), the daily-task list and (unless the page has its own #evAll) all events are built here as popups (see "Popups").
     #expJson ...                             backup import/export (Settings page)
   Birthdays and renewals (keys `birthdays` and `renewals`, added and edited in the popup) show on the calendar and in the countdowns too, but they're read from their own keys at render time and never stored as events (see "Linked dates").
   window.Tasks gives a read-only summary (today's progress, upcoming countdowns) for overview pages, plus syncEvents for pages that keep their own events on the calendar (personal/expenses: yearly payments) and syncTask/dropTask for pages that keep their own daily tasks (personal/learning/indonesian). */
(function () {
    var KEY = 'daily-tasks-v1';
    var CD_DAYS = 14;
    var DATE = /^\d{4}-\d{2}-\d{2}$/;
    var state = { tasks: [], done: {} };
    var p = Sync.get(KEY);

    function $(id) {
        return document.getElementById(id);
    }

    /* MARK: Popups
       Any page with the calendar (#cal) or the checklist (#checks) gets the event form and daily-task list as popups, opened from small buttons on the card's title row, so tasks and events can be changed wherever they show. "All events" also becomes a popup on pages that don't have their own #evAll list. The popups use the same ids as the parts listed above, so the rest of this file finds them as usual. */
    function frag(html) {
        var t = document.createElement('template');
        t.innerHTML = html.trim();

        return t.content.firstChild;
    }

    function popup(id, html) {
        var d = frag('<dialog class="tdlg" id="' + id + '">' + html + '</dialog>');

        /* Close buttons, and a click on the dimmed backdrop */
        d.addEventListener('click', function (e) {
            if (e.target.hasAttribute('data-close')) return d.close();

            if (e.target !== d) return;

            var r = d.getBoundingClientRect();

            if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
        });

        document.body.appendChild(d);

        return d;
    }

    function buildPopups() {
        var at = $('cal') || $('checks'), card = at.closest('.card') || at.parentNode, h2 = card.querySelector('h2'), thead = card.querySelector('.thead');
        var bar = frag('<div class="calacts"><button type="button" id="evNew" title="Add an event, birthday or renewal">+ Add</button><button type="button" id="taskOpen" title="Add or remove daily tasks">Tasks</button></div>');

        /* On the same row as the card's title (the calendar's "Calendar", or the checklist's day title on Today); under the calendar or checklist when there's neither */
        if (h2) {
            var head = frag('<div class="chead"></div>');

            h2.parentNode.insertBefore(head, h2);
            head.appendChild(h2);
            head.appendChild(bar);
        } else if (thead) {
            thead.appendChild(bar);
        } else {
            at.parentNode.insertBefore(bar, at.nextSibling);
        }

        /* One popup for all three kinds; the switch at the top picks which fields show (hidden while editing). Birthdays and renewals have no page of their own: this popup is where they're added and edited. */
        var leads = '<option value="">Usual (' + (CD_DAYS % 7 ? CD_DAYS + ' days' : CD_DAYS / 7 + ' weeks') + ')</option><option value="30">1 month ahead</option><option value="60">2 months ahead</option><option value="90">3 months ahead</option><option value="180">6 months ahead</option>';
        var every = '<option value="">Not set</option>' + [1, 2, 3, 4, 5, 6, 8, 10].map(function (n) {
            return '<option value="' + n + '">' + n + (n > 1 ? ' years' : ' year') + '</option>';
        }).join('');
        var months = '';

        for (var mo = 1; mo <= 12; mo++) months += '<option value="' + pad(mo) + '">' + new Date(2000, mo - 1, 1).toLocaleDateString(undefined, { month: 'long' }) + '</option>';

        popup('evDlg',
            '<h3 id="evTitle">Add an event</h3>' +
            '<div class="seg kinds" id="kinds" role="group" aria-label="What to add"><button type="button" data-k="ev" aria-pressed="true">Event</button><button type="button" data-k="bd" aria-pressed="false">Birthday</button><button type="button" data-k="ren" aria-pressed="false">Renewal</button></div>' +
            '<div data-kind="ev">' +
            '<div class="add"><input id="evName" placeholder="Event name (deadline, shift, release…)" maxlength="60" aria-label="Event name"></div>' +
            '<div class="evrow">' +
            '<label>Date (or start)<input type="date" id="evDate"></label>' +
            '<label>Repeats<select id="evRep"><option value="none">Once</option><option value="week">Every week</option><option value="month">Every month</option><option value="year">Every year</option></select></label>' +
            '<label class="chk"><input type="checkbox" id="evCd"> Show countdown (when 2 weeks away or less)</label>' +
            '</div>' +
            '<div class="icons"><input id="evIcon" maxlength="2" placeholder="icon" aria-label="Icon (optional)"><span id="icons"></span></div>' +
            '</div>' +
            '<div data-kind="bd" hidden>' +
            '<div class="add"><input id="abName" placeholder="Name" maxlength="60" aria-label="Name"></div>' +
            '<div class="evrow">' +
            '<label>Month<select id="abMonth">' + months + '</select></label>' +
            '<label class="short">Day<input type="number" id="abDay" min="1" max="31"></label>' +
            '<label class="short">Year<input type="number" id="abYear" min="1900" max="' + new Date().getFullYear() + '" placeholder="optional"></label>' +
            '</div>' +
            '<div class="add"><input id="abNote" placeholder="Note (likes, gift ideas…)" maxlength="160" aria-label="Note"></div>' +
            '</div>' +
            '<div data-kind="ren" hidden>' +
            '<div class="add"><input id="arName" placeholder="Document (passport, ID, licence, domain…)" maxlength="60" aria-label="Document"></div>' +
            '<div class="evrow">' +
            '<label>Expires<input type="date" id="arDate"></label>' +
            '<label>Renewed every<select id="arEvery">' + every + '</select></label>' +
            '<label>Remind<select id="arLead">' + leads + '</select></label>' +
            '<label class="chk"><input type="checkbox" id="arLapse"> Let it lapse: stop reminding once it has expired (warranties, trials)</label>' +
            '</div>' +
            '<div class="add"><input id="arNote" placeholder="Note (where to renew, what to bring…)" maxlength="160" aria-label="Note"></div>' +
            '</div>' +
            '<div class="row"><button type="button" id="evRemove" class="rm" hidden>Remove</button><button type="button" id="arRenewed" hidden title="Move the expiry date on by how often it’s renewed (or clear it to type the new one)">Renewed</button><button type="button" id="evCancel">Cancel</button><button type="button" id="evAdd" class="pri">Add event</button></div>');

        popup('taskDlg',
            '<h3>Daily tasks</h3>' +
            '<div class="add"><input id="newTask" placeholder="Add a daily task" maxlength="80" aria-label="New task"><input id="newMax" class="num" type="number" min="1" max="99" placeholder="×1" title="Counter (optional), e.g. 3 for a task done three times" aria-label="Counter (optional)"><button type="button" id="addBtn">Add</button></div>' +
            '<div id="manage"></div>' +
            '<div class="row"><button type="button" class="pri" data-close>Done</button></div>');

        $('taskOpen').onclick = function () {
            $('taskDlg').showModal();
            $('newTask').focus();
        };

        if (!$('evAll')) {
            bar.appendChild(frag('<button type="button" id="allOpen" title="Every event, birthday and renewal, soonest first">All</button>'));

            popup('allDlg',
                '<h3>All events</h3>' +
                '<div id="evAll"></div>' +
                '<p class="note">⏱ turns an event’s countdown on or off. Countdowns show once the event is 2 weeks away or less. Birthdays and renewals always count down: from 2 weeks before, or earlier when a renewal asks to.</p>' +
                '<div class="row"><button type="button" class="pri" data-close>Close</button></div>');

            $('allOpen').onclick = function () {
                $('allDlg').showModal();
            };
        }
    }

    if (($('cal') || $('checks')) && !$('evAdd')) buildPopups();

    if (p && p.tasks && p.done) state = p;

    function save() {
        Sync.set(KEY, state);
    }

    function normalize() {
        if (!Array.isArray(state.events)) state.events = [];

        if (!state.counts || typeof state.counts !== 'object') state.counts = {};
    }

    normalize();

    /* First sync on a device that already has data: combine both copies instead of dropping one */
    var merge = {};

    merge[KEY] = function (local, remote) {
        var out = { tasks: (remote.tasks || []).slice(), done: Object.assign({}, remote.done), events: (remote.events || []).slice(), counts: Object.assign({}, remote.counts) };

        mergeInto(out, { tasks: local.tasks || [], done: local.done || {}, events: local.events || [], counts: local.counts || {} });

        return out;
    };

    Sync.use([KEY], { merge: merge });

    /* A newer copy arrived from another device or another page */
    Sync.on(KEY, function (v) {
        if (!v || !v.tasks || !v.done) return;

        state = v;
        normalize();
        render();
    });

    function pad(n) {
        return n < 10 ? '0' + n : '' + n;
    }

    function dkey(d) {
        return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }

    function addDays(k, n) {
        var a = k.split('-');

        return dkey(new Date(+a[0], +a[1] - 1, +a[2] + n));
    }

    function niceDate(k, opts) {
        var a = k.split('-');

        return new Date(+a[0], +a[1] - 1, +a[2]).toLocaleDateString(undefined, opts || { weekday: 'short', month: 'short', day: 'numeric' });
    }

    var todayKey = dkey(new Date());
    var sel = todayKey;
    var view = new Date();
    view.setDate(1);

    if (!state.tasks.length && !Object.keys(state.done).length) {
        var s = todayKey;

        state.tasks = [{ id: 't1', name: 'Drink water', since: s }, { id: 't2', name: 'Exercise', since: s }, { id: 't3', name: 'Read for 20 minutes', since: s }];
    }

    function tasksFor(k) {
        return state.tasks.filter(function (t) {
            return t.since <= k;
        });
    }

    function doneFor(k) {
        var d = state.done[k] || [];

        return tasksFor(k).filter(function (t) {
            return d.indexOf(t.id) > -1;
        }).length;
    }

    /* Counter tasks have a target `max`; plain tasks count as 1 */
    function maxOf(t) {
        return t.max > 1 ? t.max : 1;
    }

    function countOf(t, k) {
        if ((state.done[k] || []).indexOf(t.id) > -1) return maxOf(t);

        return Math.min((state.counts[k] || {})[t.id] || 0, maxOf(t));
    }

    /* Share of the day done, weighting each task by its counter, e.g. 2/3 + 1/1 = 75% */
    function fracFor(k) {
        var got = 0, all = 0;

        tasksFor(k).forEach(function (t) {
            got += countOf(t, k);
            all += maxOf(t);
        });

        return all ? got / all : 0;
    }

    function setCount(t, k, n) {
        var m = maxOf(t), arr = (state.done[k] || []).slice(), i = arr.indexOf(t.id);

        n = Math.max(0, Math.min(m, n));

        if (m > 1) {
            var c = Object.assign({}, state.counts[k]);

            if (n) c[t.id] = n; else delete c[t.id];

            state.counts[k] = c;
        }

        if (n >= m && i < 0) arr.push(t.id);

        if (n < m && i > -1) arr.splice(i, 1);

        state.done[k] = arr;
        save();
        render();
    }

    function color(frac) {
        return 'hsl(' + Math.round(frac * 120) + ',70%,' + (frac > 0.4 && frac < 0.75 ? '62%' : '60%') + ')';
    }

    /* MARK: Events */
    var REPS = { none: 'once', week: 'weekly', month: 'monthly', year: 'yearly' };
    var ICONS = [['star', '★'], ['heart', '♥'], ['flag', '⚑'], ['plane', '✈'], ['mail', '✉'], ['phone', '☎'], ['music', '♫'], ['alert', '⚠'], ['scissors', '✂'], ['pen', '✎'], ['home', '⌂'], ['gear', '⚙'], ['money', '$'], ['plus', '✚'], ['umbrella', '☂'], ['moon', '☾'], ['flower', '✿'], ['crown', '♛'], ['spark', '✦'], ['key', '⚿'], ['chess', '♟'], ['keyboard', '⌨'], ['sun', '☀'], ['snow', '❄'], ['check', '✓'], ['medical', '⚕'], ['scales', '⚖']];

    function occurs(e, k) {
        if (k < e.date) return false;

        if (e.rep === 'none') return k === e.date;

        var a = e.date.split('-').map(Number), b = k.split('-').map(Number);

        if (e.rep === 'week') return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 864e5) % 7 === 0;

        var dim = new Date(b[0], b[1], 0).getDate();

        if (e.rep === 'month') return b[2] === Math.min(a[2], dim);

        if (e.rep === 'year') return b[1] === a[1] && b[2] === (a[1] === 2 && a[2] === 29 ? dim : a[2]);

        return false;
    }

    /* Days from today to the event's next occurrence, looking at most `limit` days ahead; -1 if none */
    function nextIn(e, limit) {
        for (var i = 0; i <= limit; i++) {
            if (occurs(e, addDays(todayKey, i))) return i;
        }

        return -1;
    }

    /* MARK: Linked dates
       Birthdays and renewals are kept under their own keys. Here they become events that show on the calendar and in the countdowns like an event with ⏱ on, from `lead` days before (CD_DAYS unless a renewal asks for more). They're never written into state.events, so nothing has to be kept in step and nothing can be doubled; the add popup edits the keys themselves (see "Event form").
         renewals   [{ id, name, expires: 'YYYY-MM-DD' or '', every: years (for Renewed), lead: days, lapse: true = stop reminding once expired, note }]
         birthdays  [{ id, name, md: 'MM-DD', year (optional), note }] */
    var REN = 'renewals', BDAY = 'birthdays';
    var linked = [];

    function byId(local, remote) {
        var ids = {};

        remote.forEach(function (x) {
            ids[x.id] = 1;
        });

        return remote.concat(local.filter(function (x) {
            return !ids[x.id];
        }));
    }

    function buildLinked() {
        var r = Sync.get(REN, []), b = Sync.get(BDAY, []), out = [];

        (Array.isArray(r) ? r : []).forEach(function (d) {
            if (d && d.id && DATE.test(d.expires || '')) out.push({ id: 'ren-' + d.id, base: d.name, name: d.name + ' expires', date: d.expires, rep: 'none', icon: '⚑︎', linked: 'renewal', lead: d.lead > 0 ? d.lead : CD_DAYS, lapse: !!d.lapse });
        });

        /* An unknown year counts from 2000, a leap year, so 29 February is a valid date */
        (Array.isArray(b) ? b : []).forEach(function (p) {
            if (p && p.id && /^\d{2}-\d{2}$/.test(p.md || '')) out.push({ id: 'bd-' + p.id, base: p.name, name: p.name + '’s birthday', date: (p.year || 2000) + '-' + p.md, rep: 'year', icon: '♥︎', linked: 'birthday', lead: CD_DAYS, year: p.year });
        });

        linked = out;
    }

    var lm = {};

    lm[REN] = byId;
    lm[BDAY] = byId;
    Sync.use([REN, BDAY], { merge: lm });

    [REN, BDAY].forEach(function (k) {
        Sync.on(k, function () {
            buildLinked();
            render();
        });
    });

    buildLinked();

    function daysTo(k) {
        var a = todayKey.split('-').map(Number), b = k.split('-').map(Number);

        return Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / 864e5);
    }

    /* Age on the occurrence `n` days from today, for birthdays with a year */
    function ageAt(e, n) {
        return e.year ? +addDays(todayKey, n).slice(0, 4) - e.year : 0;
    }

    /* Name as shown in the countdowns: "Passport expired", "Ana’s birthday (turns 30)" */
    function cdName(e, n) {
        if (e.linked === 'renewal') return e.base + (n < 0 ? ' expired' : ' expires');

        if (e.linked === 'birthday' && e.year) return e.name + ' (turns ' + ageAt(e, n) + ')';

        return e.name;
    }

    /* Everything that counts down: events with ⏱ on, at most CD_DAYS away, plus birthdays and renewals within their `lead`. A renewal that has expired stays on (negative days) until it's renewed, unless it's set to lapse. [{ e, n }], most urgent first. */
    function countdownList() {
        var out = [];

        state.events.forEach(function (e) {
            var n = e.countdown ? nextIn(e, CD_DAYS) : -1;

            if (n >= 0) out.push({ e: e, n: n });
        });

        linked.forEach(function (e) {
            var n = e.linked === 'renewal' ? daysTo(e.date) : nextIn(e, e.lead);

            if (n > e.lead || (n < 0 && (e.linked !== 'renewal' || e.lapse))) return;

            out.push({ e: e, n: n });
        });

        return out.sort(function (a, b) {
            return a.n - b.n || a.e.name.localeCompare(b.e.name);
        });
    }

    function eventsFor(k) {
        return state.events.concat(linked).filter(function (e) {
            return occurs(e, k);
        }).sort(function (x, y) {
            return x.name.localeCompare(y.name);
        });
    }

    function evLabel(e) {
        return (e.icon ? e.icon + ' ' : '') + e.name + (e.linked ? '' : e.rep !== 'none' ? ' (' + REPS[e.rep] + ')' : '');
    }

    /* Detail next to an event on a given day: its repeat, or for a birthday the age (when the year is known) */
    function detailOn(e, k) {
        if (e.linked === 'birthday') return e.year ? 'turns ' + (+k.slice(0, 4) - e.year) : 'birthday';

        if (e.linked === 'renewal') return 'renewal';

        return REPS[e.rep];
    }

    function removeEvent(e) {
        if (editing === e.id) stopEdit();

        state.events = state.events.filter(function (x) {
            return x.id !== e.id;
        });

        save();
        render();
    }

    /* ⏱ toggle on each event row, so the countdown can be switched without opening the edit form */
    function cdButton(e) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'cdt';
        b.textContent = '⏱\uFE0E';
        b.title = e.countdown ? 'Countdown on: shown when ' + CD_DAYS + ' days away or less. Click to turn off.' : 'Show a countdown';
        b.setAttribute('aria-pressed', e.countdown ? 'true' : 'false');
        b.setAttribute('aria-label', 'Countdown for ' + e.name);

        b.onclick = function () {
            if (e.countdown) delete e.countdown; else e.countdown = true;

            save();
            render();
        };

        return b;
    }

    /* One event row: icon, name, detail, then countdown / edit / remove */
    function evRow(e, detail) {
        var r = document.createElement('div');
        r.className = 'ev';

        var i = document.createElement('i');
        i.textContent = e.icon || '•';

        var n = document.createElement('span');
        n.textContent = e.name;

        var m = document.createElement('em');
        m.textContent = detail;

        var acts = document.createElement('div');
        acts.className = 'evacts';

        /* Birthdays and renewals: Edit opens them in the popup (Remove is in there too) */
        if (e.linked) {
            if ($('kinds')) {
                var le = document.createElement('button');
                le.type = 'button';
                le.textContent = 'Edit';
                le.setAttribute('aria-label', 'Edit ' + e.name);

                le.onclick = function () {
                    editLinked(e);
                };

                acts.appendChild(le);
            }

            r.appendChild(i);
            r.appendChild(n);
            r.appendChild(m);
            r.appendChild(acts);

            return r;
        }

        acts.appendChild(cdButton(e));

        if ($('evAdd')) {
            var ed = document.createElement('button');
            ed.type = 'button';
            ed.textContent = 'Edit';
            ed.setAttribute('aria-label', 'Edit ' + e.name);

            ed.onclick = function () {
                startEdit(e);
            };

            acts.appendChild(ed);
        }

        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = e.rep === 'none' ? 'Remove' : 'Remove series';
        b.setAttribute('aria-label', 'Remove ' + e.name);

        b.onclick = function () {
            removeEvent(e);
        };

        acts.appendChild(b);
        r.appendChild(i);
        r.appendChild(n);
        r.appendChild(m);
        r.appendChild(acts);

        return r;
    }

    function renderEvs() {
        var box = $('evs');
        box.innerHTML = '';

        var list = eventsFor(sel);

        if (!list.length) return;

        var h = document.createElement('p');
        h.className = 'sub';
        h.textContent = 'Events';
        box.appendChild(h);

        list.forEach(function (e) {
            box.appendChild(evRow(e, detailOn(e, sel)));
        });
    }

    function renderAll() {
        var box = $('evAll');
        box.innerHTML = '';

        /* In the popup, birthdays and renewals are listed too (on a page with its own list they stay on their page) */
        var list = $('allDlg') ? state.events.concat(linked) : state.events;

        if (!list.length) {
            var p = document.createElement('p');
            p.className = 'note';
            p.textContent = 'No events yet.';
            box.appendChild(p);

            return;
        }

        /* Upcoming first, soonest first; one-time events that are over, and expired renewals, go last */
        list.map(function (e) {
            return { e: e, n: e.linked === 'renewal' ? daysTo(e.date) : nextIn(e, 400) };
        }).sort(function (a, b) {
            return (a.n < 0) - (b.n < 0) || a.n - b.n || a.e.name.localeCompare(b.e.name);
        }).forEach(function (x) {
            var on = addDays(todayKey, x.n);
            var when = x.n < 0 ? (x.e.linked ? 'expired ' + niceDate(x.e.date, { month: 'short', day: 'numeric', year: 'numeric' }) : 'past') : x.n === 0 ? 'today' : x.n === 1 ? 'tomorrow' : 'next ' + niceDate(on);

            box.appendChild(evRow(x.e, (x.e.linked ? detailOn(x.e, x.n < 0 ? x.e.date : on) : REPS[x.e.rep]) + ' · ' + when));
        });
    }

    function renderCountdowns() {
        var box = $('countdowns'), wrap = $('cdBox');
        box.innerHTML = '';

        var list = countdownList();

        /* With a #cdBox around them, the countdowns are hidden completely while nothing is coming up, unless the box shows a
           notice of its own (a .due line, e.g. Today's statement reminder) */
        if (wrap) wrap.hidden = !list.length && !wrap.querySelector('.due:not([hidden])');

        if (!list.length) {
            if (wrap) return;

            var p = document.createElement('p');
            p.className = 'note';
            p.textContent = 'Nothing in the next ' + CD_DAYS + ' days. Turn on ⏱ for an event to count down to it.';
            box.appendChild(p);

            return;
        }

        list.forEach(function (x) {
            var r = document.createElement('div');
            r.className = 'cd' + (x.n === 0 ? ' now' : x.n < 0 ? ' late' : '');

            /* With the popup on the page, a row opens its event, birthday or renewal for editing */
            if ($('kinds')) {
                r.className += ' open';
                r.tabIndex = 0;
                r.setAttribute('role', 'button');
                r.title = 'Edit';

                r.onclick = r.onkeydown = function (ev) {
                    if (ev.type === 'keydown' && ev.key !== 'Enter' && ev.key !== ' ') return;

                    ev.preventDefault();

                    if (x.e.linked) editLinked(x.e); else startEdit(x.e);
                };
            }

            var num = document.createElement('b');
            num.textContent = x.n < 0 ? 'Expired' : x.n === 0 ? 'Today' : x.n === 1 ? '1 day' : x.n + ' days';

            var name = document.createElement('span');
            name.textContent = (x.e.icon ? x.e.icon + ' ' : '') + cdName(x.e, x.n);

            var d = document.createElement('em');
            d.textContent = niceDate(addDays(todayKey, x.n), x.n < 0 || x.n > 300 ? { month: 'short', day: 'numeric', year: 'numeric' } : undefined);

            r.appendChild(num);
            r.appendChild(name);
            r.appendChild(d);
            box.appendChild(r);
        });
    }

    /* MARK: Event form
       The popup adds and edits three kinds (`kind`): 'ev' an event (state.events), 'bd' a birthday and 'ren' a renewal (the `birthdays` and `renewals` keys, shaped as in "Linked dates"). `editing` is the id being edited, in that kind's list. */
    var editing = null, kind = 'ev';

    var KINDS = {
        ev: { add: 'Add an event', edit: 'Edit event (changes every repeat)', btn: 'Add event', first: 'evName' },
        bd: { add: 'Add a birthday', edit: 'Edit birthday', btn: 'Add birthday', first: 'abName' },
        ren: { add: 'Add a renewal', edit: 'Edit renewal', btn: 'Add renewal', first: 'arName' }
    };

    function dateList(k) {
        var v = Sync.get(k, []);

        return Array.isArray(v) ? v.slice() : [];
    }

    /* Shows one kind's fields; the switch is hidden while editing, since an edit can't change the kind */
    function setKind(k) {
        kind = k;

        if (!$('kinds')) return;

        $('kinds').hidden = !!editing;

        [].forEach.call($('kinds').children, function (b) {
            b.setAttribute('aria-pressed', b.getAttribute('data-k') === k ? 'true' : 'false');
        });

        [].forEach.call($('evDlg').querySelectorAll('[data-kind]'), function (d) {
            d.hidden = d.getAttribute('data-kind') !== k;
        });

        $('evRemove').hidden = !editing;
        $('arRenewed').hidden = true;
        $('evTitle').textContent = editing ? KINDS[k].edit : KINDS[k].add;
        $('evAdd').textContent = editing ? 'Save changes' : KINDS[k].btn;
    }

    function startEdit(e) {
        editing = e.id;
        $('evName').value = e.name;
        $('evDate').value = e.date;
        $('evRep').value = e.rep;
        $('evIcon').value = e.icon || '';

        if ($('evCd')) $('evCd').checked = !!e.countdown;

        if ($('kinds')) {
            setKind('ev');
        } else {
            $('evTitle').textContent = KINDS.ev.edit;
            $('evAdd').textContent = 'Save changes';
        }

        openForm();
    }

    /* A birthday or renewal row's Edit: its stored record (not the calendar copy) goes into the form */
    function editLinked(e) {
        var isBd = e.linked === 'birthday', id = e.id.replace(/^(bd|ren)-/, '');
        var rec = dateList(isBd ? BDAY : REN).filter(function (x) {
            return x.id === id;
        })[0];

        if (!rec) return;

        editing = id;

        if (isBd) {
            $('abName').value = rec.name;
            $('abMonth').value = rec.md.slice(0, 2);
            $('abDay').value = +rec.md.slice(3);
            $('abYear').value = rec.year || '';
            $('abNote').value = rec.note || '';
        } else {
            $('arName').value = rec.name;
            $('arDate').value = rec.expires || '';
            $('arEvery').value = rec.every || '';
            $('arLead').value = rec.lead || '';
            $('arNote').value = rec.note || '';
            $('arLapse').checked = !!rec.lapse;
        }

        setKind(isBd ? 'bd' : 'ren');

        /* Renewed: only for a renewal that has a date and is still reminded */
        $('arRenewed').hidden = isBd || !rec.expires || !!rec.lapse;
        openForm();
    }

    /* Same day `years` later; 29 February becomes the 28th in a non-leap year */
    function addYears(k, years) {
        var a = k.split('-').map(Number), y = a[0] + years, dim = new Date(y, a[1], 0).getDate();

        return y + '-' + pad(a[1]) + '-' + pad(Math.min(a[2], dim));
    }

    /* Moves the expiry on by its interval, or clears it to type the new date when there's none; saved with Save changes */
    function renewed() {
        var every = +$('arEvery').value, d = $('arDate').value;

        $('arDate').value = every && DATE.test(d) ? addYears(d, every) : '';
        $('arRenewed').hidden = true;
        $('arDate').focus();
    }

    function openForm() {
        if ($('evDlg') && !$('evDlg').open) $('evDlg').showModal();

        $(KINDS[kind].first).focus();
    }

    /* Empties the form, ready for a new event on the selected day (a birthday or renewal starts on that day too) */
    function resetForm() {
        editing = null;
        $('evName').value = '';
        $('evIcon').value = '';
        $('evDate').value = sel;

        if ($('evCd')) $('evCd').checked = false;

        if ($('kinds')) {
            ['abName', 'abYear', 'abNote', 'arName', 'arNote'].forEach(function (id) {
                $(id).value = '';
            });

            $('abMonth').value = sel.slice(5, 7);
            $('abDay').value = +sel.slice(8);
            $('abDay').setCustomValidity('');
            $('arDate').value = sel;
            $('arEvery').value = '';
            $('arLead').value = '';
            $('arLapse').checked = false;
            setKind('ev');
        } else {
            $('evTitle').textContent = KINDS.ev.add;
            $('evAdd').textContent = KINDS.ev.btn;
        }
    }

    function stopEdit() {
        resetForm();

        if ($('evDlg') && $('evDlg').open) $('evDlg').close();
    }

    /* Saves a birthdays/renewals list and redraws, since Sync doesn't announce a page's own changes back to it */
    function saveDates(k, list) {
        Sync.set(k, list);
        buildLinked();
        stopEdit();
        render();
    }

    function upsert(list, data, prefix) {
        var old = editing && list.filter(function (x) {
            return x.id === editing;
        })[0];

        return old ? list.map(function (x) {
            return x === old ? Object.assign({ id: old.id }, data) : x;
        }) : list.concat(Object.assign({ id: prefix + Date.now() }, data));
    }

    /* The day must exist in that month (29 February with no year, or in a leap year) */
    function saveBirthday() {
        var name = $('abName').value.trim().replace(/\s+/g, ' '), m = +$('abMonth').value, day = +$('abDay').value, year = +$('abYear').value;
        var dim = new Date(year || 2000, m, 0).getDate();

        if (!name) return $('abName').focus();

        $('abDay').setCustomValidity(!day ? 'Enter the day.' : day > dim ? 'That month has ' + dim + ' days' + (m === 2 && dim === 28 ? ' in ' + year : '') + '.' : '');

        if (!$('abDay').reportValidity()) return;

        var data = { name: name, md: pad(m) + '-' + pad(day), note: $('abNote').value.trim() };

        if (year) data.year = year;

        saveDates(BDAY, upsert(dateList(BDAY), data, 'b'));
    }

    function saveRenewal() {
        var name = $('arName').value.trim().replace(/\s+/g, ' ');

        if (!name) return $('arName').focus();

        var data = { name: name, expires: $('arDate').value || '', note: $('arNote').value.trim() };
        var ev = +$('arEvery').value, lead = +$('arLead').value;

        if (ev) data.every = ev;

        if (lead) data.lead = lead;

        if ($('arLapse').checked) data.lapse = true;

        saveDates(REN, upsert(dateList(REN), data, 'r'));
    }

    function saveForm() {
        if (kind === 'bd') return saveBirthday();

        if (kind === 'ren') return saveRenewal();

        addEvent();
    }

    /* Remove, in the popup while editing */
    function removeEditing() {
        if (!editing) return;

        if (kind === 'ev') {
            return removeEvent(state.events.filter(function (x) {
                return x.id === editing;
            })[0] || { id: editing });
        }

        var k = kind === 'bd' ? BDAY : REN, id = editing;

        saveDates(k, dateList(k).filter(function (x) {
            return x.id !== id;
        }));
    }

    function addEvent() {
        var name = $('evName').value.trim(), date = $('evDate').value;

        if (!name) return $('evName').focus();

        if (!DATE.test(date)) return;

        var ev = editing ? state.events.filter(function (x) {
            return x.id === editing;
        })[0] : null;

        var data = { name: name.slice(0, 60), date: date, rep: $('evRep').value, icon: $('evIcon').value.trim().slice(0, 3) };

        if (ev) {
            Object.assign(ev, data);
        } else {
            ev = Object.assign({ id: 'e' + Date.now() }, data);
            state.events.push(ev);
        }

        if ($('evCd')) {
            if ($('evCd').checked) ev.countdown = true; else delete ev.countdown;
        }

        sel = date;

        var p = date.split('-');

        view = new Date(+p[0], +p[1] - 1, 1);
        stopEdit();
        save();
        render();
    }

    if ($('evAdd')) {
        ICONS.forEach(function (p) {
            var b = document.createElement('button');
            b.type = 'button';
            b.textContent = p[1] + '\uFE0E';
            b.title = p[0];
            b.setAttribute('aria-label', 'Icon ' + p[0]);

            b.onclick = function () {
                $('evIcon').value = p[1] + '\uFE0E';
            };

            $('icons').appendChild(b);
        });

        $('evDate').value = todayKey;
        $('evAdd').onclick = saveForm;
        $('evCancel').onclick = stopEdit;

        /* Enter in any text field saves */
        ['evName', 'abName', 'abDay', 'abYear', 'abNote', 'arName', 'arNote'].forEach(function (id) {
            if ($(id)) {
                $(id).onkeydown = function (e) {
                    if (e.key === 'Enter') saveForm();
                };
            }
        });

        if ($('kinds')) {
            $('kinds').onclick = function (e) {
                var b = e.target.closest('[data-k]');

                if (!b) return;

                setKind(b.getAttribute('data-k'));
                $(KINDS[kind].first).focus();
            };

            $('abDay').oninput = function () {
                $('abDay').setCustomValidity('');
            };

            $('evRemove').onclick = removeEditing;
            $('arRenewed').onclick = renewed;
        }

        if ($('evNew')) {
            $('evNew').onclick = function () {
                resetForm();
                openForm();
            };
        }

        /* Closed with Escape or the backdrop: drop a half-made edit */
        if ($('evDlg')) $('evDlg').addEventListener('close', resetForm);

        resetForm();
    }

    /* MARK: Calendar */
    function renderCal() {
        var y = view.getFullYear(), m = view.getMonth();

        $('month').textContent = view.toLocaleString(undefined, { month: 'long', year: 'numeric' });

        /* Only useful when away from today */
        if ($('goToday')) $('goToday').disabled = sel === todayKey && y === new Date().getFullYear() && m === new Date().getMonth();

        var cal = $('cal');
        cal.innerHTML = '';

        var first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate();

        for (var i = 0; i < first; i++) {
            var b = document.createElement('div');
            b.className = 'day empty';
            cal.appendChild(b);
        }

        for (var d = 1; d <= days; d++) {
            var k = y + '-' + pad(m + 1) + '-' + pad(d);
            var el = document.createElement('div');
            el.className = 'day';
            el.textContent = d;

            var total = tasksFor(k).length;

            if (k <= todayKey && total > 0) {
                el.className += ' graded';
                el.style.background = color(fracFor(k));
            }

            if (k === todayKey) el.className += ' today';

            if (k === sel) el.className += ' sel';

            var evs = eventsFor(k);

            if (evs.length) {
                el.className += ' has';
                el.title = evs.map(evLabel).join('\n');

                var ic = evs.filter(function (e) {
                    return e.icon;
                });

                if (ic.length) {
                    var mk = document.createElement('span');
                    mk.className = 'mk';

                    mk.textContent = ic.slice(0, 2).map(function (e) {
                        return e.icon;
                    }).join('') + (ic.length > 2 ? '+' + (ic.length - 2) : '');

                    el.appendChild(mk);
                }
            }

            el.setAttribute('aria-label', d + ' ' + view.toLocaleString(undefined, { month: 'long' }) + (evs.length ? ', ' + evs.length + ' events' : ''));
            el.setAttribute('role', 'button');

            el.onclick = (function (kk) {
                return function () {
                    sel = kk;

                    if ($('evDate') && !editing) $('evDate').value = kk;

                    render();
                };
            })(k);

            cal.appendChild(el);
        }
    }

    if ($('cal')) {
        ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].forEach(function (n) {
            var e = document.createElement('div');
            e.className = 'dow';
            e.textContent = n;
            $('dows').appendChild(e);
        });

        $('prev').onclick = function () {
            view.setMonth(view.getMonth() - 1);
            renderCal();
        };

        $('next').onclick = function () {
            view.setMonth(view.getMonth() + 1);
            renderCal();
        };

        /* Back to the current month, with today selected */
        if ($('goToday')) {
            $('goToday').onclick = function () {
                view = new Date();
                view.setDate(1);
                sel = todayKey;

                if ($('evDate') && !editing) $('evDate').value = todayKey;

                render();
            };
        }
    }

    /* MARK: Day checklist */
    function renderDay() {
        if ($('dayTitle')) {
            var title = niceDate(sel, { weekday: 'long', month: 'short', day: 'numeric' });

            $('dayTitle').textContent = sel === todayKey ? 'Today · ' + title : title;
        }

        var list = tasksFor(sel), n = doneFor(sel), box = $('checks'), frac = fracFor(sel);

        if ($('dayCount')) $('dayCount').textContent = n + ' / ' + list.length + ' done';

        if ($('prog')) {
            $('prog').style.width = (frac * 100) + '%';
            $('prog').style.background = color(frac);
        }

        box.innerHTML = '';

        if (!list.length) {
            var p = document.createElement('p');
            p.className = 'note';
            p.textContent = 'No tasks for this day.';
            box.appendChild(p);

            return;
        }

        var d = state.done[sel] || [];

        list.forEach(function (t) {
            var lab = document.createElement('label');
            lab.className = 't' + (d.indexOf(t.id) > -1 ? ' done' : '');

            var cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = d.indexOf(t.id) > -1;

            cb.onchange = function () {
                setCount(t, sel, cb.checked ? maxOf(t) : 0);
            };

            var sp = document.createElement('span');
            sp.textContent = t.name;
            lab.appendChild(cb);
            lab.appendChild(sp);

            if (maxOf(t) > 1) {
                var c = countOf(t, sel), ctr = document.createElement('div');
                ctr.className = 'ctr';

                [['−', -1, 'Decrease '], ['+', 1, 'Increase ']].forEach(function (b, j) {
                    var btn = document.createElement('button');
                    btn.type = 'button';
                    btn.textContent = b[0];
                    btn.setAttribute('aria-label', b[2] + t.name);
                    btn.disabled = b[1] < 0 ? c <= 0 : c >= maxOf(t);

                    btn.onclick = function (e) {
                        e.preventDefault();
                        setCount(t, sel, c + b[1]);
                    };

                    if (j) {
                        var v = document.createElement('b');
                        v.textContent = c + '/' + maxOf(t);
                        ctr.appendChild(v);
                    }

                    ctr.appendChild(btn);
                });

                lab.appendChild(ctr);
            }

            box.appendChild(lab);
        });
    }

    /* MARK: Managing daily tasks */
    function renderManage() {
        var box = $('manage');
        box.innerHTML = '';

        if (!state.tasks.length) {
            var p = document.createElement('p');
            p.className = 'note';
            p.textContent = 'Add your first daily task above.';
            box.appendChild(p);

            return;
        }

        state.tasks.forEach(function (t) {
            var r = document.createElement('div');
            r.className = 'trow';

            var s = document.createElement('span');
            s.textContent = t.name + (maxOf(t) > 1 ? ' · ×' + maxOf(t) : '');

            var b = document.createElement('button');
            b.textContent = 'Remove';
            b.setAttribute('aria-label', 'Remove ' + t.name);

            b.onclick = function () {
                state.tasks = state.tasks.filter(function (x) {
                    return x.id !== t.id;
                });

                save();
                render();
            };

            r.appendChild(s);
            r.appendChild(b);
            box.appendChild(r);
        });
    }

    function addTask() {
        var inp = $('newTask'), name = inp.value.trim(), mx = $('newMax'), m = Math.min(99, parseInt(mx.value, 10) || 1);

        if (!name) return;

        var t = { id: 't' + Date.now(), name: name, since: todayKey };

        if (m > 1) t.max = m;

        state.tasks.push(t);
        inp.value = '';
        mx.value = '';
        save();
        render();
    }

    if ($('newTask')) {
        $('addBtn').onclick = addTask;

        $('newTask').onkeydown = $('newMax').onkeydown = function (e) {
            if (e.key === 'Enter') addTask();
        };
    }

    function render() {
        if ($('cal')) renderCal();

        if ($('checks')) renderDay();

        if ($('evs')) renderEvs();

        if ($('manage')) renderManage();

        if ($('countdowns')) renderCountdowns();

        if ($('evAll')) renderAll();

        listeners.forEach(function (fn) {
            fn();
        });
    }

    /* Read-only summary for pages that only show an overview (personal/index.html) */
    var listeners = [];

    window.Tasks = {
        today: function () {
            return { done: doneFor(todayKey), total: tasksFor(todayKey).length, frac: fracFor(todayKey) };
        },

        /* Everything counting down (events with ⏱ on, birthdays, renewals): [{ name, icon, days, kind }], most urgent first. days < 0 is an expired renewal; kind is 'birthday', 'renewal' or '' for an event. */
        countdowns: function () {
            return countdownList().map(function (x) {
                return { name: cdName(x.e, x.n), icon: x.e.icon || '', days: x.n, kind: x.e.linked || '' };
            });
        },

        /* How many days ahead countdowns start, unless a renewal asks for more */
        REMIND_DAYS: CD_DAYS,

        onChange: function (fn) {
            listeners.push(fn);
        },

        /* Events kept up to date by another page (the Expenses page's yearly payments): every event whose id starts with `prefix` is replaced by `list` ([{ id, name, date, rep, icon }]). Missing ones are added with the countdown on, name/date/repeat follow the list, and an icon or countdown changed on the Calendar is kept.
           Call it after Sync.ready(), so an older copy on this device can't overwrite newer events. */
        syncEvents: function (prefix, list) {
            var want = {}, changed = false;

            list.forEach(function (e) {
                want[e.id] = e;
            });

            state.events = state.events.filter(function (e) {
                var keep = e.id.indexOf(prefix) !== 0 || want[e.id];

                if (!keep) changed = true;

                return keep;
            });

            list.forEach(function (w) {
                var e = state.events.filter(function (x) {
                    return x.id === w.id;
                })[0];

                if (!e) {
                    state.events.push({ id: w.id, name: w.name.slice(0, 60), date: w.date, rep: w.rep, icon: w.icon || '', countdown: true });
                    changed = true;
                } else if (e.name !== w.name.slice(0, 60) || e.date !== w.date || e.rep !== w.rep) {
                    e.name = w.name.slice(0, 60);
                    e.date = w.date;
                    e.rep = w.rep;
                    changed = true;
                }
            });

            if (changed) {
                save();
                render();
            }

            return changed;
        },

        /* A daily task kept by another page (the Indonesian pages: reviews done, 15-minute study blocks). Adds it (from today) if it's missing, keeps its name and target in step, and raises today's count to n. Counts only go up, so a page never undoes a tick made on the Calendar. Call it after Sync.ready(). */
        syncTask: function (def, n) {
            var t = state.tasks.filter(function (x) {
                return x.id === def.id;
            })[0], changed = false, m = def.max > 1 ? def.max : 1;

            if (!t) {
                t = { id: def.id, name: def.name, since: todayKey };
                state.tasks.push(t);
                changed = true;
            }

            if (t.name !== def.name || maxOf(t) !== m) {
                t.name = def.name;

                if (m > 1) t.max = m; else delete t.max;

                changed = true;
            }

            if (Math.min(n, m) > countOf(t, todayKey)) return setCount(t, todayKey, n);

            if (changed) {
                save();
                render();
            }
        },

        /* Removes a page-owned task (the history of past days stays in the data) */
        dropTask: function (id) {
            var before = state.tasks.length;

            state.tasks = state.tasks.filter(function (x) {
                return x.id !== id;
            });

            if (state.tasks.length !== before) {
                save();
                render();
            }
        }
    };

    /* A page left open past midnight moves on to the new day when it's looked at again */
    document.addEventListener('visibilitychange', function () {
        var k = dkey(new Date());

        if (document.hidden || k === todayKey) return;

        if (sel === todayKey) sel = k;

        todayKey = k;
        render();
    });

    /* Adds tasks, history and events from `from` that `into` doesn't have yet */
    function mergeInto(into, from) {
        var ids = {};

        into.tasks.forEach(function (t) {
            ids[t.id] = 1;
        });

        from.tasks.forEach(function (t) {
            if (!ids[t.id]) into.tasks.push(t);
        });

        Object.keys(from.done).forEach(function (k) {
            var cur = (into.done[k] || []).slice();

            from.done[k].forEach(function (id) {
                if (cur.indexOf(id) < 0) cur.push(id);
            });

            into.done[k] = cur;
        });

        if (!into.counts) into.counts = {};

        /* For counters, keep the higher count of the two copies */
        Object.keys(from.counts || {}).forEach(function (k) {
            var cur = Object.assign({}, into.counts[k]);

            Object.keys(from.counts[k]).forEach(function (id) {
                if (!(cur[id] >= from.counts[k][id])) cur[id] = from.counts[k][id];
            });

            into.counts[k] = cur;
        });

        var eids = {};

        into.events.forEach(function (e) {
            eids[e.id] = 1;
        });

        from.events.forEach(function (e) {
            if (!eids[e.id]) into.events.push(e);
        });
    }

    /* MARK: Import and export */
    if ($('expJson')) {
        var msg = $('dataMsg'), area = $('dataText'), actions = $('impActions'), pending = null;

        var say = function (t) {
            msg.textContent = t;
        };

        var q = function (s) {
            return '"' + String(s).replace(/"/g, '""') + '"';
        };

        var exportJson = function () {
            return JSON.stringify({ app: 'daily-tasks', version: 3, exportedAt: new Date().toISOString(), tasks: state.tasks, done: state.done, counts: state.counts, events: state.events }, null, 2);
        };

        var saveFile = function (name, data) {
            var a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([data], { type: /\.csv$/.test(name) ? 'text/csv' : 'application/json' }));
            a.download = name;
            document.body.appendChild(a);
            a.click();
            a.remove();

            setTimeout(function () {
                URL.revokeObjectURL(a.href);
            }, 1000);

            say('Saved ' + name + '.');
        };

        $('expEv').onclick = function () {
            var rows = ['date,name,repeat,icon,countdown'];

            state.events.forEach(function (e) {
                rows.push(e.date + ',' + q(e.name) + ',' + e.rep + ',' + q(e.icon || '') + ',' + (e.countdown ? 1 : 0));
            });

            saveFile('events-' + todayKey + '.csv', rows.join('\n'));
        };

        $('expJson').onclick = function () {
            saveFile('daily-tasks-' + todayKey + '.json', exportJson());
        };

        $('expCsv').onclick = function () {
            var rows = ['date,task,done,count,target'];

            if (state.tasks.length) {
                var min = state.tasks.reduce(function (a, t) {
                    return t.since < a ? t.since : a;
                }, todayKey);

                for (var k = min; k <= todayKey; k = addDays(k, 1)) {
                    var dn = state.done[k] || [];

                    tasksFor(k).forEach(function (t) {
                        rows.push(k + ',' + q(t.name) + ',' + (dn.indexOf(t.id) > -1 ? 1 : 0) + ',' + countOf(t, k) + ',' + maxOf(t));
                    });
                }
            }

            saveFile('daily-tasks-history-' + todayKey + '.csv', rows.join('\n'));
        };

        var parse = function (text) {
            var o;

            try {
                o = JSON.parse(text);
            } catch (e) {
                return null;
            }

            if (!o || !Array.isArray(o.tasks) || !o.done || typeof o.done !== 'object' || Array.isArray(o.done)) return null;

            var tasks = [], done = {};

            o.tasks.forEach(function (t) {
                if (t && typeof t.id === 'string' && typeof t.name === 'string' && DATE.test(t.since || '')) {
                    var nt = { id: t.id.slice(0, 40), name: t.name.slice(0, 80), since: t.since };

                    if (Number.isInteger(t.max) && t.max > 1) nt.max = Math.min(99, t.max);

                    tasks.push(nt);
                }
            });

            var counts = {};

            if (o.counts && typeof o.counts === 'object')
                Object.keys(o.counts).forEach(function (k) {
                    var c = o.counts[k], out = {};

                    if (!DATE.test(k) || !c || typeof c !== 'object') return;

                    Object.keys(c).forEach(function (id) {
                        if (Number.isInteger(c[id]) && c[id] > 0) out[id] = c[id];
                    });

                    counts[k] = out;
                });

            Object.keys(o.done).forEach(function (k) {
                if (DATE.test(k) && Array.isArray(o.done[k]))
                    done[k] = o.done[k].filter(function (x) {
                        return typeof x === 'string';
                    });
            });

            var events = [];

            (Array.isArray(o.events) ? o.events : []).forEach(function (e) {
                if (e && typeof e.id === 'string' && typeof e.name === 'string' && DATE.test(e.date || '') && REPS[e.rep]) {
                    var ne = { id: e.id.slice(0, 40), name: e.name.slice(0, 60), date: e.date, rep: e.rep, icon: typeof e.icon === 'string' ? e.icon.slice(0, 3) : '' };

                    if (e.countdown === true) ne.countdown = true;

                    events.push(ne);
                }
            });

            return { tasks: tasks, done: done, counts: counts, events: events };
        };

        var stage = function (text) {
            pending = parse(text);

            if (!pending) {
                actions.hidden = true;
                say('That doesn’t look like a Daily Tasks export.');

                return;
            }

            say('Found ' + pending.tasks.length + ' tasks, ' + pending.events.length + ' events and ' + Object.keys(pending.done).length + ' days of history. How should it be imported?');
            actions.hidden = false;
        };

        var finish = function (t) {
            pending = null;
            actions.hidden = true;
            area.hidden = true;
            area.value = '';
            save();
            render();
            say(t);
        };

        $('impFile').onclick = function () {
            $('fileIn').click();
        };

        $('fileIn').onchange = function (e) {
            var f = e.target.files && e.target.files[0];

            if (!f) return;

            var r = new FileReader();

            r.onload = function () {
                stage(String(r.result));
            };

            r.onerror = function () {
                say('Couldn’t read that file.');
            };

            r.readAsText(f);
            e.target.value = '';
        };

        $('impPaste').onclick = function () {
            if (area.hidden) {
                area.hidden = false;
                area.value = '';
                area.focus();
                say('Paste exported JSON, then press the button again.');

                return;
            }

            if (area.value.trim()) {
                stage(area.value);
            } else {
                area.hidden = true;
            }
        };

        $('doMerge').onclick = function () {
            if (!pending) return;

            mergeInto(state, pending);
            finish('Merged into your current data.');
        };

        $('doReplace').onclick = function () {
            if (!pending) return;

            state = { tasks: pending.tasks, done: pending.done, counts: pending.counts, events: pending.events };
            finish('Replaced with imported data.');
        };

        $('doCancel').onclick = function () {
            pending = null;
            actions.hidden = true;
            say('Import cancelled.');
        };

        /* File chooser (File System Access API), where the browser has it */
        var saveAsBtn = $('saveAs'), openBtn = $('openPick');
        var jsonTypes = [{ description: 'JSON file', accept: { 'application/json': ['.json'] } }];

        var pickerError = function (e) {
            if (e && e.name === 'AbortError') {
                say('Cancelled.');
            } else {
                say('The file chooser isn’t available in this view. Use Export JSON or Import JSON… instead.');
            }
        };

        saveAsBtn.hidden = typeof window.showSaveFilePicker !== 'function';
        openBtn.hidden = typeof window.showOpenFilePicker !== 'function';

        saveAsBtn.onclick = async function () {
            try {
                var h = await window.showSaveFilePicker({ suggestedName: 'daily-tasks-' + todayKey + '.json', types: jsonTypes });
                var w = await h.createWritable();

                await w.write(exportJson());
                await w.close();
                say('Saved to ' + h.name + '.');
            } catch (e) {
                pickerError(e);
            }
        };

        openBtn.onclick = async function () {
            try {
                var hs = await window.showOpenFilePicker({ types: jsonTypes, multiple: false });
                var f = await hs[0].getFile();

                stage(await f.text());
            } catch (e) {
                pickerError(e);
            }
        };
    }

    render();
})();
