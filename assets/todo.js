/* To-do list, shared by personal/dashboard and personal/today. It sits in the daily tasks' card, under the checklist, but
   keeps its own data: one list that isn't per day, synced as dash-todo: [{ id, text, done }].
   Runs when the page has #todos (+ #todoForm #todoText #todoCount). Styles: /assets/tasks.css ("To do"). */
(() => {
    const KEY = 'dash-todo', $ = id => document.getElementById(id);

    if (!$('todos')) return;

    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    /* On a device's first sync, items from both copies are kept (matched by id, server copy wins) */
    Sync.use([KEY], {
        merge: { [KEY]: (local, remote) => remote.concat(local.filter(l => !remote.some(r => r.id === l.id))) }
    });
    Sync.on(KEY, draw);

    const todos = () => { const v = Sync.get(KEY, []); return Array.isArray(v) ? v : []; };

    function save(list) {
        Sync.set(KEY, list);
        draw();
    }

    function draw() {
        const list = todos(), left = list.filter(t => !t.done).length;

        if ($('todoCount')) $('todoCount').textContent = list.length ? left + ' left' : '';

        $('todos').innerHTML = list.length ? list.map(t => `
        <label class="t${t.done ? ' done' : ''}" data-id="${esc(t.id)}">
          <input type="checkbox"${t.done ? ' checked' : ''}>
          <span>${esc(t.text)}</span>
          <button type="button" class="del" aria-label="Delete ${esc(t.text)}">Delete</button>
        </label>`).join('') : '<p class="note">Nothing to do.</p>';
    }

    $('todoForm').onsubmit = e => {
        e.preventDefault();

        const text = $('todoText').value.trim();

        if (!text) return;

        save(todos().concat({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text, done: false }));
        $('todoText').value = '';
    };

    $('todos').onchange = e => {
        const id = e.target.closest('[data-id]').dataset.id;

        save(todos().map(t => t.id === id ? { ...t, done: e.target.checked } : t));
    };

    $('todos').onclick = e => {
        if (!e.target.classList.contains('del')) return;

        /* Inside the label, so stop the click from also toggling the checkbox */
        e.preventDefault();

        const id = e.target.closest('[data-id]').dataset.id;

        save(todos().filter(t => t.id !== id));
    };

    draw();
})();
