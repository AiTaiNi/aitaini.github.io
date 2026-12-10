/* MARK: Helpers */
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* The to-do list is /assets/todo.js (shared with Today). The exchange rate is site-wide (/assets/fx.js). */

/* MARK: Header */
function header() {
    const h = new Date().getHours();

    $('#hello').textContent = h < 12 ? 'Good morning' : h < 19 ? 'Good afternoon' : 'Good evening';
    $('#date').textContent = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

/* MARK: Exchange rate */
/* The site-wide rate from /assets/fx.js (fetched at most every 12 hours, synced), USD-PEN converter */
function showFx(v) {
    const usd = $('#usd') ? $('#usd').value : 100;

    $('#fx').innerHTML = `
    <div class="fxtop"><div class="big">S/ ${v.rate.toFixed(3)}<small>per $1</small></div>
    <span class="note" style="margin:0">S/ 1 = $${(1 / v.rate).toFixed(4)}</span></div>
    <div class="conv">
      <label>USD<input id="usd" type="number" min="0" step="any" value="${esc(usd)}"></label>
      <label>PEN<input id="pen" type="number" min="0" step="any"></label>
    </div>
    <p class="note">${esc(FX.note(v))}</p>`;

    const u = $('#usd'), p = $('#pen');

    p.value = (u.value * v.rate).toFixed(2);
    u.oninput = () => p.value = (u.value * v.rate).toFixed(2);
    p.oninput = () => u.value = (p.value / v.rate).toFixed(2);
}

FX.on(showFx);

async function loadFx() {
    showFx(await FX.get());
}

/* MARK: Refresh */
$('#refresh').onclick = () => loadAll();

function loadAll() {
    header();
    loadFx();
}
loadAll();
