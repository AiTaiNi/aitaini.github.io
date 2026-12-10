/* Scan to Files: photos of paper (the phone's camera, or any image) → corners dragged onto the paper's corners → straightened
   pages → one PDF, uploaded through the Files page's own upload (window.Files.upload, from script.js).
   Everything happens in the browser; only the finished PDF is uploaded. The PDF is written here too (JPEG pages), so
   there's no library to load. */
(() => {
    const $ = id => document.getElementById(id);
    const SRC_MAX = 3000;    /* longest side of a photo kept for editing */
    const OUT_MAX = 2000;    /* longest side of a finished page (about 170 dpi on A4) */
    const JPEG_Q = .82;

    const dlg = $('scanDlg'), svg = $('scSvg'), view = $('scView'), say = t => $('scMsg').textContent = t;
    const pages = [];        /* { src: canvas, quad, out: canvas } */
    let queue = [], cur = null, look = 'color';

    function el(tag, props, kids) {
        const e = document.createElement(tag);

        Object.assign(e, props || {});
        (kids || []).forEach(k => k != null && e.append(k));

        return e;
    }

    const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });

    /* MARK: Opening */
    $('scanOpen').onclick = () => {
        if (!dlg.open) dlg.showModal();
        drawPages();

        if (!pages.length && !cur) $('scPick').click();
    };

    $('scPick').onchange = e => {
        queue = queue.concat([...e.target.files].filter(f => /^image\//.test(f.type)));
        e.target.value = '';
        nextPhoto();
    };

    async function nextPhoto() {
        if (cur || !queue.length) return;

        const f = queue.shift();

        say('Opening the photo…');

        try {
            /* createImageBitmap turns phone photos upright from their EXIF orientation */
            const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
            const k = Math.min(1, SRC_MAX / Math.max(bmp.width, bmp.height)), src = canvas(bmp.width * k, bmp.height * k);

            src.getContext('2d').drawImage(bmp, 0, 0, src.width, src.height);
            bmp.close && bmp.close();
            edit({ src, quad: guess(src) });
            say('');
        } catch {
            say('That photo couldn’t be opened.');
            nextPhoto();
        }
    }

    /* MARK: Finding the paper
       A first guess, to drag from: the bright area that stands out from the background. The photo is shrunk, made grey,
       and split at a brightness between the paper and what's around it (Otsu's method); the corners are the bright points
       furthest along each diagonal. Falls back to a frame just inside the photo when nothing clear stands out. */
    function guess(src) {
        const S = 200, k = S / Math.max(src.width, src.height), w = Math.round(src.width * k), h = Math.round(src.height * k);
        const c = canvas(w, h), x = c.getContext('2d');

        x.drawImage(src, 0, 0, w, h);

        const px = x.getImageData(0, 0, w, h).data, g = new Uint8Array(w * h), hist = new Array(256).fill(0);

        for (let i = 0; i < g.length; i++) hist[g[i] = (px[i * 4] * 299 + px[i * 4 + 1] * 587 + px[i * 4 + 2] * 114) / 1000 | 0]++;

        let sum = 0, sumB = 0, wB = 0, best = 0, t = 128;

        hist.forEach((n, i) => sum += i * n);

        for (let i = 0; i < 256; i++) {
            wB += hist[i];

            if (!wB || wB === g.length) continue;

            sumB += i * hist[i];

            const mB = sumB / wB, mF = (sum - sumB) / (g.length - wB), v = wB * (g.length - wB) * (mB - mF) ** 2;

            if (v > best) { best = v; t = i; }
        }

        const inset = () => { const m = .06; return [[m, m], [1 - m, m], [1 - m, 1 - m], [m, 1 - m]].map(([a, b]) => [a * src.width, b * src.height]); };
        const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(() => null), score = [-Infinity, -Infinity, -Infinity, -Infinity];
        const dirs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        let bright = 0;

        for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
            if (g[yy * w + xx] <= t) continue;

            bright++;
            dirs.forEach(([dx, dy], i) => {
                const s = dx * xx + dy * yy;

                if (s > score[i]) { score[i] = s; pts[i] = [xx, yy]; }
            });
        }

        const share = bright / g.length;

        /* Paper should be a good part of the photo but not all of it */
        if (share < .12 || share > .97 || pts.some(p => !p)) return inset();

        const q = pts.map(([a, b]) => [a / k, b / k]);

        return area(q) / (src.width * src.height) < .1 ? inset() : q;
    }

    const area = q => Math.abs(q.reduce((s, p, i) => { const n = q[(i + 1) % 4]; return s + p[0] * n[1] - n[0] * p[1]; }, 0)) / 2;

    /* MARK: Editing one page */
    function edit(page) {
        cur = page;
        $('scEdit').hidden = false;
        $('scList').hidden = true;
        drawEdit();
    }

    function drawEdit() {
        const { src, quad } = cur, w = src.width, h = src.height, r = Math.max(w, h) * .022;

        /* The stage takes the photo's shape, as wide as the popup allows and at most 62% of the screen's height */
        const fit = Math.min($('scEdit').clientWidth, innerHeight * .62 * w / h);

        view.width = w;
        view.height = h;
        view.getContext('2d').drawImage(src, 0, 0);
        $('scStage').style.width = fit + 'px';
        $('scStage').style.height = fit * h / w + 'px';
        svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
        svg.querySelector('polygon').setAttribute('points', quad.map(p => p.join(',')).join(' '));
        svg.querySelector('polygon').style.strokeWidth = r / 4;
        svg.querySelectorAll('circle').forEach((c, i) => {
            c.setAttribute('cx', quad[i][0]);
            c.setAttribute('cy', quad[i][1]);
            c.setAttribute('r', r);
            c.style.strokeWidth = r / 5;
        });
    }

    /* Corner handles: pointer position → photo pixels through the SVG's own transform */
    let drag = -1;

    function toPhoto(e) {
        const p = svg.createSVGPoint();

        p.x = e.clientX;
        p.y = e.clientY;

        const q = p.matrixTransform(svg.getScreenCTM().inverse());

        return [Math.max(0, Math.min(cur.src.width, q.x)), Math.max(0, Math.min(cur.src.height, q.y))];
    }

    svg.addEventListener('pointerdown', e => {
        if (!cur) return;

        /* The nearest corner, so a touch near (not exactly on) a handle still grabs it */
        const p = toPhoto(e), d = cur.quad.map(q => Math.hypot(q[0] - p[0], q[1] - p[1])), i = d.indexOf(Math.min(...d));

        if (d[i] > Math.max(cur.src.width, cur.src.height) * .12) return;

        drag = i;
        svg.setPointerCapture(e.pointerId);
        e.preventDefault();
    });

    svg.addEventListener('pointermove', e => {
        if (drag < 0) return;

        cur.quad[drag] = toPhoto(e);
        drawEdit();
    });

    const endDrag = () => drag = -1;

    svg.addEventListener('pointerup', endDrag);
    svg.addEventListener('pointercancel', endDrag);

    /* A quarter turn clockwise; the corners turn with it */
    $('scRotate').onclick = () => {
        const s = cur.src, r = canvas(s.height, s.width), x = r.getContext('2d');

        x.translate(r.width, 0);
        x.rotate(Math.PI / 2);
        x.drawImage(s, 0, 0);
        cur.quad = cur.quad.map(([a, b]) => [s.height - b, a]);
        cur.quad = [cur.quad[3], cur.quad[0], cur.quad[1], cur.quad[2]];
        cur.src = r;
        drawEdit();
    };

    $('scWhole').onclick = () => {
        const { width: w, height: h } = cur.src;

        cur.quad = [[0, 0], [w, 0], [w, h], [0, h]];
        drawEdit();
    };

    $('scDrop').onclick = () => {
        cur = null;
        showList();
        nextPhoto();
    };

    $('scUse').onclick = () => {
        say('Straightening…');

        /* Let the message paint before the work */
        setTimeout(() => {
            cur.out = warp(cur.src, cur.quad);

            if (!pages.includes(cur)) pages.push(cur);

            cur = null;
            say('');
            showList();
            nextPhoto();
        }, 20);
    };

    function showList() {
        $('scEdit').hidden = true;
        $('scList').hidden = false;
        drawPages();
    }

    /* MARK: Straightening
       Maps the output rectangle onto the dragged corners (a projective transform: Heckbert's square-to-quad), and reads
       each output pixel from the photo with bilinear sampling. */
    function warp(src, q) {
        const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
        let w = Math.max(len(q[0], q[1]), len(q[3], q[2])), h = Math.max(len(q[0], q[3]), len(q[1], q[2]));
        const k = Math.min(1, OUT_MAX / Math.max(w, h));

        w = Math.round(w * k);
        h = Math.round(h * k);

        const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
        const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
        let g = 0, hh = 0;

        if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) {
            const den = dx1 * dy2 - dx2 * dy1;

            g = (dx3 * dy2 - dx2 * dy3) / den;
            hh = (dx1 * dy3 - dx3 * dy1) / den;
        }

        const a = x1 - x0 + g * x1, b = x3 - x0 + hh * x3, d = y1 - y0 + g * y1, e = y3 - y0 + hh * y3;
        const sw = src.width, shh = src.height, sp = src.getContext('2d').getImageData(0, 0, sw, shh).data;
        const out = canvas(w, h), ox = out.getContext('2d'), img = ox.createImageData(w, h), op = img.data;

        for (let j = 0; j < h; j++) {
            const v = (j + .5) / h;

            for (let i = 0; i < w; i++) {
                const u = (i + .5) / w, z = g * u + hh * v + 1;
                let sx = (a * u + b * v + x0) / z - .5, sy = (d * u + e * v + y0) / z - .5;

                sx = Math.max(0, Math.min(sw - 1.001, sx));
                sy = Math.max(0, Math.min(shh - 1.001, sy));

                const ix = sx | 0, iy = sy | 0, fx = sx - ix, fy = sy - iy, p = (iy * sw + ix) * 4, o = (j * w + i) * 4;

                for (let c = 0; c < 3; c++) {
                    const t = sp[p + c] + (sp[p + 4 + c] - sp[p + c]) * fx, bt = sp[p + sw * 4 + c] + (sp[p + sw * 4 + 4 + c] - sp[p + sw * 4 + c]) * fx;

                    op[o + c] = t + (bt - t) * fy;
                }

                op[o + 3] = 255;
            }
        }

        ox.putImageData(img, 0, 0);

        return out;
    }

    /* MARK: Look of the finished pages
       Grey: plain greyscale. Document: greyscale with the paper pushed to white and the ink darkened (levels from the page's
       own brightness: the darkest 2% become black, the brightest third white). */
    function finished(page) {
        if (look === 'color') return page.out;

        const c = canvas(page.out.width, page.out.height), x = c.getContext('2d');

        x.drawImage(page.out, 0, 0);

        const img = x.getImageData(0, 0, c.width, c.height), p = img.data, n = p.length / 4, l = new Uint8Array(n), hist = new Array(256).fill(0);

        for (let i = 0; i < n; i++) hist[l[i] = (p[i * 4] * 299 + p[i * 4 + 1] * 587 + p[i * 4 + 2] * 114) / 1000 | 0]++;

        let lo = 0, hi = 255;

        if (look === 'doc') {
            const at = f => { let s = 0; for (let i = 0; i < 256; i++) if ((s += hist[i]) >= n * f) return i; return 255; };

            lo = at(.02);
            hi = Math.max(lo + 30, at(.66));
        }

        for (let i = 0; i < n; i++) {
            let v = (l[i] - lo) * 255 / (hi - lo);

            v = v < 0 ? 0 : v > 255 ? 255 : v;
            p[i * 4] = p[i * 4 + 1] = p[i * 4 + 2] = look === 'doc' ? 255 * (v / 255) ** 1.6 : v;
        }

        x.putImageData(img, 0, 0);

        return c;
    }

    /* MARK: Page list */
    function drawPages() {
        $('scPages').replaceChildren(...pages.map((pg, i) => {
            const th = canvas(1, 1), k = 160 / Math.max(pg.out.width, pg.out.height);

            th.width = Math.round(pg.out.width * k);
            th.height = Math.round(pg.out.height * k);
            th.getContext('2d').drawImage(finished(pg), 0, 0, th.width, th.height);

            const fix = el('button', { type: 'button', textContent: 'Adjust', onclick: () => edit(pg) });
            const rm = el('button', { type: 'button', textContent: '×', className: 'rm', onclick: () => { pages.splice(i, 1); drawPages(); } });
            const left = el('button', { type: 'button', textContent: '‹', hidden: i === 0, onclick: () => { pages.splice(i - 1, 0, pages.splice(i, 1)[0]); drawPages(); } });

            rm.setAttribute('aria-label', 'Remove page ' + (i + 1));
            left.setAttribute('aria-label', 'Move page ' + (i + 1) + ' earlier');

            return el('figure', {}, [th, el('figcaption', {}, [el('span', { textContent: i + 1 }), left, fix, rm])]);
        }));

        $('scEmpty').hidden = pages.length > 0;
        $('scSave').disabled = !pages.length;
        $('scLook').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === look));

        if (!$('scName').value) $('scName').value = 'Scan ' + new Date().toLocaleDateString('en-CA') + ' ' + new Date().toTimeString().slice(0, 5).replace(':', '-');
    }

    $('scLook').onclick = e => {
        const b = e.target.closest('button');

        if (b) { look = b.dataset.v; drawPages(); }
    };

    $('scAdd').onclick = () => $('scPick').click();

    $('scCancel').onclick = () => {
        pages.length = 0;
        queue = [];
        cur = null;
        $('scName').value = '';
        showList();
        dlg.close();
    };

    /* MARK: PDF
       One page per scan, each a JPEG drawn at A4 width (595 pt) and its own height. */
    async function pdf(images) {
        const enc = new TextEncoder(), parts = [], offs = [];
        let pos = 0;
        const put = d => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); pos += b.length; };
        const obj = (n, body) => { offs[n] = pos; put(n + ' 0 obj\n'); body(); put('\nendobj\n'); };
        const count = images.length, kids = images.map((_, i) => (3 + i * 3) + ' 0 R').join(' ');

        put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
        obj(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'));
        obj(2, () => put('<< /Type /Pages /Kids [' + kids + '] /Count ' + count + ' >>'));

        images.forEach((im, i) => {
            const n = 3 + i * 3, W = 595, H = Math.round(595 * im.h / im.w), draw = 'q ' + W + ' 0 0 ' + H + ' 0 0 cm /Im Do Q';

            obj(n, () => put('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /XObject << /Im ' + (n + 2) + ' 0 R >> >> /Contents ' + (n + 1) + ' 0 R >>'));
            obj(n + 1, () => { put('<< /Length ' + draw.length + ' >>\nstream\n' + draw + '\nendstream'); });
            obj(n + 2, () => {
                put('<< /Type /XObject /Subtype /Image /Width ' + im.w + ' /Height ' + im.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + im.jpg.length + ' >>\nstream\n');
                put(im.jpg);
                put('\nendstream');
            });
        });

        const total = 3 + count * 3, xref = pos;

        put('xref\n0 ' + total + '\n0000000000 65535 f \n' + offs.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join(''));
        put('trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');

        return new Blob(parts, { type: 'application/pdf' });
    }

    $('scSave').onclick = async () => {
        if (!pages.length) return;

        const btn = $('scSave');

        btn.disabled = true;
        say('Making the PDF…');

        /* Greyscale pages are still RGB JPEGs from the canvas, so they're declared as RGB */
        const images = await Promise.all(pages.map(async pg => {
            const c = finished(pg), blob = await new Promise(r => c.toBlob(r, 'image/jpeg', JPEG_Q));

            return { w: c.width, h: c.height, jpg: new Uint8Array(await blob.arrayBuffer()) };
        }));

        const name = ($('scName').value.trim() || 'Scan').replace(/\.pdf$/i, '') + '.pdf';
        const file = new File([await pdf(images)], name, { type: 'application/pdf' });

        say('');

        const [ok] = await window.Files.upload([file]);

        btn.disabled = false;

        if (ok) $('scCancel').onclick();
        else say('Not uploaded. The pages are kept here; try again.');
    };
})();
