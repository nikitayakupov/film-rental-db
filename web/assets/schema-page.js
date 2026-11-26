/* ============================================================================
 *  schema-page.js — ER-диаграмма БД «Прокат фильмов».
 *  Читает create table из вшитого SQL и рисует схему в SVG (без библиотек).
 * ========================================================================== */
(function () {
    'use strict';

    var S = window.SqlModel;
    var SQL = window.FILM_RENTAL_SQL || {};

    var HEAD_H = 32, ROW_H = 19, PAD = 14, GAP_X = 96, GAP_Y = 30, MAX_COL_H = 880;

    var ROLE = {
        bank_detail: '#6ea8fe', customer: '#6ea8fe', employee: '#6ea8fe', film: '#6ea8fe',
        sale: '#37d399', payroll: '#37d399', warehouse: '#37d399', film_stock: '#f5c451'
    };

    var tables = {}, pos = {}, model = null, scale = 1, markup = '';

    function esc(s) {
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function byId(id) { return document.getElementById(id); }

    function measure(t) {
        var nameW = 0, typeW = 0;
        t.columns.forEach(function (c) {
            nameW = Math.max(nameW, c.name.length);
            typeW = Math.max(typeW, String(c.rawType || c.type).length);
        });
        var w = 62 + nameW * 7.4 + typeW * 6.6;
        return {
            w: Math.max(250, Math.min(430, Math.round(w))),
            h: HEAD_H + t.columns.length * ROW_H + PAD
        };
    }

    /* Глубина таблицы в графе связей: 0 — независимый справочник */
    function depths() {
        var memo = {};
        function depth(name, stack) {
            if (memo[name] !== undefined) return memo[name];
            if (stack.indexOf(name) >= 0) return 0;
            stack.push(name);
            var d = 0, t = tables[name];
            t.fks.forEach(function (fk) {
                if (tables[fk.refTable]) d = Math.max(d, depth(fk.refTable, stack) + 1);
            });
            stack.pop();
            memo[name] = d;
            return d;
        }
        Object.keys(tables).forEach(function (n) { depth(n, []); });
        return memo;
    }

    function layout() {
        var lv = depths(), maxLevel = 0;
        Object.keys(lv).forEach(function (n) { maxLevel = Math.max(maxLevel, lv[n]); });

        var columns = [], x = 24 + 6, y0 = 24 + 26;
        for (var l = 0; l <= maxLevel; l++) {
            var names = Object.keys(tables).filter(function (n) { return lv[n] === l; }).sort();
            var chunk = [], height = 0;
            names.forEach(function (n) {
                var m = measure(tables[n]);
                if (chunk.length && height + m.h > MAX_COL_H) {
                    columns.push({ level: l, items: chunk });
                    chunk = []; height = 0;
                }
                chunk.push(n);
                height += m.h + GAP_Y;
            });
            if (chunk.length) columns.push({ level: l, items: chunk });
        }

        var maxY = 0;
        columns.forEach(function (col) {
            var w = 0;
            col.items.forEach(function (n) { w = Math.max(w, measure(tables[n]).w); });
            var y = y0;
            col.items.forEach(function (n) {
                var m = measure(tables[n]);
                pos[n] = { x: x, y: y, w: w, h: m.h, level: col.level };
                y += m.h + GAP_Y;
            });
            maxY = Math.max(maxY, y);
            col.x = x; col.w = w;
            x += w + GAP_X;
        });
        return { width: x - GAP_X + 24, height: maxY + 24, columns: columns };
    }

    /* --------------------------------------------------------------- рисование */

    function rowCenterY(name, colName) {
        var t = tables[name], p = pos[name], idx = 0;
        for (var i = 0; i < t.columns.length; i++) {
            if (t.columns[i].name === colName) { idx = i; break; }
        }
        return p.y + HEAD_H + idx * ROW_H + ROW_H / 2;
    }

    function edgesMarkup() {
        var out = [];
        Object.keys(tables).sort().forEach(function (tn) {
            var t = tables[tn], p = pos[tn];
            t.fks.forEach(function (fk) {
                var rp = pos[fk.refTable];
                if (!rp) return;
                var y1 = rowCenterY(tn, fk.columns[0]);
                var y2 = rowCenterY(fk.refTable, fk.refColumns[0]);
                var toRight = rp.x > p.x;
                var x1 = toRight ? p.x + p.w : p.x;
                var x2 = toRight ? rp.x : rp.x + rp.w;
                var dx = Math.max(48, Math.abs(x2 - x1) * 0.45);
                var c1 = toRight ? x1 + dx : x1 - dx;
                var c2 = toRight ? x2 - dx : x2 + dx;
                out.push('<path class="edge" data-a="' + tn + '" data-b="' + fk.refTable + '" d="M' + x1 + ',' + y1 +
                    ' C' + c1 + ',' + y1 + ' ' + c2 + ',' + y2 + ' ' + x2 + ',' + y2 +
                    '" fill="none" stroke="#39445a" stroke-width="1.4" marker-end="url(#arrow)"/>');
            });
        });
        return out.join('');
    }

    function boxMarkup(tn) {
        var t = tables[tn], p = pos[tn], color = ROLE[tn] || '#8b96a8', s = [];
        s.push('<g class="tbl" data-table="' + tn + '">');
        s.push('<rect x="' + p.x + '" y="' + p.y + '" width="' + p.w + '" height="' + p.h + '" rx="10" ' +
            'fill="#151b26" stroke="' + color + '" stroke-opacity="0.55" stroke-width="1.2"/>');
        s.push('<path d="M' + p.x + ' ' + (p.y + 10) + ' q0,-10 10,-10 h' + (p.w - 20) + ' q10,0 10,10 v' +
            (HEAD_H - 10) + ' h-' + p.w + ' z" fill="' + color + '" fill-opacity="0.18"/>');
        s.push('<text x="' + (p.x + 12) + '" y="' + (p.y + 21) + '" fill="' + color +
            '" font-size="13" font-weight="700">' + esc(tn) + '</text>');
        s.push('<text x="' + (p.x + p.w - 12) + '" y="' + (p.y + 21) + '" fill="' + color +
            '" fill-opacity="0.75" font-size="11" text-anchor="end">' + t.columns.length + ' кол.</text>');

        var y = p.y + HEAD_H;
        t.columns.forEach(function (c) {
            var cy = y + ROW_H / 2 + 4;
            var isPk = t.pk.indexOf(c.name) >= 0;
            var isFk = t.fks.some(function (f) { return f.columns.length === 1 && f.columns[0] === c.name; });
            if (isPk) {
                s.push('<text x="' + (p.x + 10) + '" y="' + cy + '" fill="#f5c451" font-size="9.5" font-weight="700">PK</text>');
            } else if (isFk) {
                s.push('<text x="' + (p.x + 10) + '" y="' + cy + '" fill="#6ea8fe" font-size="9.5" font-weight="700">FK</text>');
            }
            s.push('<text x="' + (p.x + 34) + '" y="' + cy + '" fill="#dfe6f2" font-size="12">' + esc(c.name) + '</text>');
            s.push('<text x="' + (p.x + p.w - 10) + '" y="' + cy + '" fill="#8390a6" font-size="11" text-anchor="end">' +
                esc(c.rawType || c.type) + '</text>');
            y += ROW_H;
            if (y < p.y + p.h - 4) {
                s.push('<line x1="' + (p.x + 1) + '" y1="' + y + '" x2="' + (p.x + p.w - 1) + '" y2="' + y +
                    '" stroke="#1f2735" stroke-width="1"/>');
            }
        });
        s.push('</g>');
        return s.join('');
    }

    function render() {
        var dims = layout(), parts = [], seen = {};

        parts.push('<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" ' +
            'markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#5d6b84"/></marker></defs>');
        parts.push('<rect x="0" y="0" width="' + dims.width + '" height="' + dims.height + '" fill="#0b0e14"/>');

        dims.columns.forEach(function (col) {
            if (seen[col.level]) return;
            seen[col.level] = 1;
            var label = 'УРОВЕНЬ ' + col.level + (col.level === 0 ? ' · СПРАВОЧНИКИ'
                : col.level === 1 ? ' · ОПЕРАЦИИ И СКЛАД' : ' · УЧЁТ ЭКЗЕМПЛЯРОВ');
            parts.push('<text x="' + col.x + '" y="34" fill="#5f6b7f" font-size="11" font-family="sans-serif" ' +
                'letter-spacing="1.4">' + label + '</text>');
        });

        parts.push(edgesMarkup());
        Object.keys(tables).sort().forEach(function (tn) { parts.push(boxMarkup(tn)); });

        markup = parts.join('');
        var svg = byId('diagram');
        svg.setAttribute('width', dims.width);
        svg.setAttribute('height', dims.height);
        svg.setAttribute('viewBox', '0 0 ' + dims.width + ' ' + dims.height);
        svg.innerHTML = markup;
        bindEvents();
    }

    /* ------------------------------------------------------------- интерактив */

    function relatedTables(name) {
        var out = [name];
        tables[name].fks.forEach(function (f) { out.push(f.refTable); });
        Object.keys(tables).forEach(function (k) {
            tables[k].fks.forEach(function (f) { if (f.refTable === name) out.push(k); });
        });
        return out;
    }

    function highlight(name, on) {
        var svg = byId('diagram');
        var edges = svg.querySelectorAll('.edge');
        var boxes = svg.querySelectorAll('.tbl');
        if (!on) {
            svg.classList.remove('focus');
            Array.prototype.forEach.call(edges, function (e) { e.classList.remove('hl'); });
            Array.prototype.forEach.call(boxes, function (b) { b.classList.remove('hl'); });
            return;
        }
        svg.classList.add('focus');
        var rel = relatedTables(name);
        Array.prototype.forEach.call(edges, function (e) {
            var a = e.getAttribute('data-a'), b = e.getAttribute('data-b');
            if (a === name || b === name) e.classList.add('hl'); else e.classList.remove('hl');
        });
        Array.prototype.forEach.call(boxes, function (bx) {
            if (rel.indexOf(bx.getAttribute('data-table')) >= 0) bx.classList.add('hl');
            else bx.classList.remove('hl');
        });
    }

    function showDetails(name) {
        var t = tables[name], html = [];
        html.push('<li><b>' + esc(name) + '</b> — колонок ' + t.columns.length +
            (t.pk.length ? ', PK (' + esc(t.pk.join(', ')) + ')' : ', без PK') + '</li>');
        t.fks.forEach(function (f) {
            html.push('<li>FK ' + esc(f.columns.join(', ')) + ' → <code>' + esc(f.refTable) + '.' +
                esc(f.refColumns.join(', ')) + '</code>' + (f.onDelete ? ' · ON DELETE ' + esc(f.onDelete) : '') + '</li>');
        });
        t.uniques.forEach(function (u) {
            html.push('<li>UNIQUE ' + (u.name ? '<code>' + esc(u.name) + '</code> ' : '') +
                '(' + esc(u.columns.join(', ')) + ')</li>');
        });
        t.checks.forEach(function (c) {
            html.push('<li>CHECK ' + (c.name ? '<code>' + esc(c.name) + '</code> ' : '') +
                '<span style="color:#c9d3e3">' + esc(String(c.expr).slice(0, 90)) + '</span></li>');
        });
        var idx = (model.pg.indexes || []).filter(function (i) { return i.table === name; });
        idx.forEach(function (i) {
            html.push('<li>INDEX <code>' + esc(i.name) + '</code> (' + esc(i.columns.join(', ')) + ')</li>');
        });
        byId('details').innerHTML = html.join('');
    }

    function bindEvents() {
        var svg = byId('diagram');
        Array.prototype.forEach.call(svg.querySelectorAll('.tbl'), function (g) {
            var name = g.getAttribute('data-table');
            g.addEventListener('mouseenter', function () { highlight(name, true); });
            g.addEventListener('mouseleave', function () { highlight(name, false); });
            g.addEventListener('click', function () { showDetails(name); });
        });
    }

    function applyZoom() {
        byId('diagram').style.transform = 'scale(' + scale.toFixed(2) + ')';
        byId('zoom-label').textContent = Math.round(scale * 100) + '%';
    }

    function download() {
        var svg = byId('diagram').cloneNode(true);
        svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        svg.removeAttribute('style');
        Array.prototype.forEach.call(svg.querySelectorAll('.hl'), function (n) { n.classList.remove('hl'); });
        var style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
        style.textContent = 'text{font-family:Consolas,"Courier New",monospace}';
        svg.insertBefore(style, svg.firstChild);

        var data = '<?xml version="1.0" encoding="UTF-8"?>\n' + svg.outerHTML;
        var blob = new Blob([data], { type: 'image/svg+xml;charset=utf-8' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'film-rental-schema.svg';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    }

    /* ------------------------------------------------------------------ запуск */

    function boot() {
        if (!S || !Object.keys(SQL).length) {
            byId('diagram').outerHTML = '<div class="err">Не загрузились данные: ' +
                'проверьте assets/data-embedded.js и assets/sql-model.js.</div>';
            return;
        }
        var files = Object.keys(SQL).sort().map(function (k) { return { path: k, text: SQL[k] }; });
        model = S.build(files);
        tables = model.pg.tables;

        byId('built').textContent = 'данные от ' + (window.FILM_RENTAL_BUILT || '—');
        render();

        byId('zoom-in').onclick = function () { scale = Math.min(1.8, scale + 0.1); applyZoom(); };
        byId('zoom-out').onclick = function () { scale = Math.max(0.5, scale - 0.1); applyZoom(); };
        byId('zoom-reset').onclick = function () { scale = 1; applyZoom(); };
        byId('download').onclick = download;
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
