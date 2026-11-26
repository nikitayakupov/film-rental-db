/* ============================================================================
 *  app.js — страница «Проверка БД»: рендер отчёта по результатам sql-model.js.
 * ========================================================================== */
(function () {
    'use strict';

    var S = window.SqlModel;
    var SQL = window.FILM_RENTAL_SQL || {};

    function byId(id) { return document.getElementById(id); }

    function esc(s) {
        return String(s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function nf(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u2009'); }

    var files = Object.keys(SQL).sort().map(function (k) { return { path: k, text: SQL[k] }; });
    var project = null, groups = [], summary = null, mode = 'all';

    /* ------------------------------------------------------------------ запуск */

    function boot() {
        if (!S) { fail('Не загрузился sql-model.js — проверьте папку assets.'); return; }
        if (!files.length) { fail('Нет вшитых SQL-файлов. Запустите tools/build-web-data.ps1.'); return; }
        try {
            project = S.build(files);
            groups = S.runChecks(project);
            summary = S.summarize(groups);
        } catch (e) {
            fail('Ошибка разбора: ' + (e && e.stack ? e.stack : String(e)));
            return;
        }
        byId('built').textContent = 'данные от ' + (window.FILM_RENTAL_BUILT || '—');
        renderSummary();
        renderStats();
        renderFilters();
        renderChecks();
        renderFiles();
        renderVars();
    }

    function fail(msg) {
        var host = byId('summary');
        if (host) host.innerHTML = '<div class="err">' + esc(msg) + '</div>';
    }

    /* --------------------------------------------------------------- итог */

    function renderSummary() {
        var ok = summary.failed === 0;
        var cls = ok ? 'ok' : 'bad';
        byId('summary').innerHTML =
            '<div class="verdict ' + cls + '">' +
                '<span class="badge">' + (ok ? 'ПРОВЕРКИ ПРОЙДЕНЫ' : 'НАЙДЕНЫ ОШИБКИ: ' + summary.failed) + '</span>' +
                '<span class="meta">групп проверок: <b>' + summary.checks + '</b> · ' +
                    'без замечаний: <b>' + summary.passed + '</b> · ' +
                    'предупреждений: <b>' + summary.warned + '</b> · ' +
                    'проблемных пунктов: <b>' + summary.failedItems + '</b> из <b>' + summary.items + '</b>' +
                '</span>' +
            '</div>';
    }

    /* --------------------------------------------------------------- метрики */

    function statCards(d, label, color) {
        var s = S.stats(d);
        var items = [
            ['Таблиц', s.tables], ['Колонок', s.columns], ['Внешних ключей', s.fks],
            ['CHECK', s.checks], ['UNIQUE', s.uniques], ['Представлений', s.views],
            ['Триггеров', s.triggers], ['Функций и процедур', s.routines],
            ['Индексов', s.indexes], ['Строк в данных', s.rows], ['Инструкций', s.statements]
        ];
        var html = '<div style="grid-column:1/-1;font:600 12px/1 var(--mono);color:' + color +
                   ';letter-spacing:.08em;margin:2px 0 -2px">' + label + '</div>';
        items.forEach(function (it) {
            html += '<div class="stat"><b>' + nf(it[1]) + '</b><span>' + it[0] + '</span></div>';
        });
        return html;
    }

    function renderStats() {
        byId('stats-pg').innerHTML = statCards(project.pg, 'POSTGRESQL', 'var(--accent)');
        byId('stats-my').innerHTML = statCards(project.my, 'MYSQL 8', 'var(--warn)');
        byId('stats-note').textContent = files.length + ' файлов';
    }

    /* --------------------------------------------------------------- фильтры */

    function renderFilters() {
        var host = byId('filters');
        host.innerHTML = '';
        [['all', 'Все проверки'], ['problems', 'Только проблемы']].forEach(function (p) {
            var b = document.createElement('button');
            b.textContent = p[1];
            b.className = mode === p[0] ? 'on' : '';
            b.onclick = function () { mode = p[0]; renderFilters(); renderChecks(); };
            host.appendChild(b);
        });
        var dl = document.createElement('button');
        dl.textContent = '⭳ Скачать отчёт (.md)';
        dl.onclick = downloadReport;
        host.appendChild(dl);

        var a = document.createElement('a');
        a.href = 'schema.html';
        a.textContent = '→ Открыть схему';
        a.style.cssText = 'align-self:center;font-weight:600;font-size:13px';
        host.appendChild(a);
    }

    /* --------------------------------------------------------------- проверки */

    function renderChecks() {
        var host = byId('checks');
        host.innerHTML = '';
        var visible = 0;
        groups.forEach(function (g) {
            var shown = g.results.filter(function (r) { return mode === 'all' || r.status !== 'pass'; });
            if (!shown.length) return;
            var t = document.createElement('div');
            t.className = 'group-title';
            t.textContent = g.label;
            host.appendChild(t);
            shown.forEach(function (r) { host.appendChild(renderCheck(r)); visible++; });
        });
        if (!visible) {
            host.innerHTML = '<div class="card">Проблем нет: все ' + summary.checks + ' групп проверок пройдены.</div>';
        }
        byId('checks-count').textContent = summary.checks + ' групп';
    }

    function renderCheck(r) {
        var d = document.createElement('details');
        d.className = 'check ' + (r.status === 'pass' ? 'ok' : r.status);

        var bad = r.items.filter(function (i) { return !i.ok && !i.soft; }).length;
        var soft = r.items.filter(function (i) { return !i.ok && i.soft; }).length;
        var tag = r.status === 'fail' ? 'ОШИБКА' : (r.status === 'warn' ? 'ВНИМАНИЕ' : 'ОК');

        var s = document.createElement('summary');
        var n = [];
        if (bad) n.push('✗ ' + bad);
        if (soft) n.push('! ' + soft);
        if (!n.length) n.push(r.items.length + ' пунктов');
        s.innerHTML = '<span class="title">' + esc(r.title) + '</span>' +
            '<span class="n">' + n.join(' · ') + '</span>' +
            '<span class="tag ' + (r.status === 'pass' ? 'ok' : r.status) + '">' + tag + '</span>';
        d.appendChild(s);

        var box = document.createElement('div');
        box.className = 'items';
        r.items.forEach(function (it) {
            var row = document.createElement('div');
            row.className = 'item ' + (it.ok ? 'ok' : (it.soft ? 'soft' : 'bad'));
            row.innerHTML = '<span class="ic">' + (it.ok ? '✓' : (it.soft ? '!' : '✗')) + '</span>' +
                            '<span>' + esc(it.text) + '</span>';
            box.appendChild(row);
        });
        d.appendChild(box);
        if (r.status !== 'pass') d.open = mode === 'problems';
        return d;
    }

    /* ------------------------------------------------------------------ файлы */

    function kindsLabel(f) {
        var map = {
            table: 'таблиц', view: 'представлений', trigger: 'триггеров', routine: 'функций/процедур',
            insert: 'INSERT', index: 'индексов', enum: 'ENUM-типов', comment: 'комментариев', control: 'служебных'
        };
        var out = [];
        Object.keys(f.kinds).forEach(function (k) {
            if (k === 'other') return;
            out.push(f.kinds[k] + ' ' + (map[k] || k));
        });
        if (f.others && f.others.length) out.push(f.others.length + ' прочих');
        return out.join(' · ') || '—';
    }

    function renderFiles() {
        var body = byId('files-body');
        body.innerHTML = '';
        byId('files-count').textContent = files.length + ' файлов, ' +
            nf(files.reduce(function (a, f) { return a + f.text.length; }, 0)) + ' символов';

        project.files.slice().sort(function (a, b) { return a.path.localeCompare(b.path); })
            .forEach(function (f) {
                var tr = document.createElement('tr');
                tr.innerHTML =
                    '<td class="path">' + esc(f.path) + '</td>' +
                    '<td class="num">' + f.statements + '</td>' +
                    '<td>' + esc(kindsLabel(f)) + '</td>' +
                    '<td class="num">' + nf(f.text.length) + '</td>' +
                    '<td><button class="open">Показать SQL</button></td>';
                tr.querySelector('button').onclick = function () { showFile(f.path); };
                body.appendChild(tr);
            });
    }

    function showFile(path) {
        var host = byId('file-view');
        if (!host) {
            host = document.createElement('div');
            host.id = 'file-view';
            host.style.marginTop = '14px';
            var card = byId('files-body').closest('.card');
            card.parentNode.insertBefore(host, card.nextSibling);
        }
        var text = SQL[path] || '';
        host.innerHTML = '<div class="card" style="padding:14px 16px">' +
            '<div style="display:flex;align-items:center;gap:12px;margin-bottom:10px">' +
                '<b style="font:13px/1 var(--mono)">' + esc(path) + '</b>' +
                '<span style="color:var(--muted);font-size:13px">' + nf(text.length) + ' символов</span>' +
                '<span style="flex:1"></span>' +
                '<button class="open" id="file-close">Закрыть</button>' +
            '</div>' +
            '<pre class="code" style="max-height:520px">' + highlight(text) + '</pre>' +
        '</div>';
        byId('file-close').onclick = function () { host.innerHTML = ''; };
        host.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    /* ------------------------------------------------- подсветка SQL-текста */

    var KEYWORDS = ('CREATE OR REPLACE TABLE VIEW TRIGGER FUNCTION PROCEDURE RETURNS LANGUAGE DECLARE BEGIN END ' +
        'SELECT FROM WHERE JOIN LEFT RIGHT INNER OUTER ON USING GROUP BY ORDER HAVING LIMIT OFFSET DISTINCT ' +
        'INSERT INTO VALUES UPDATE SET DELETE TRUNCATE RESTART IDENTITY CASCADE CONSTRAINT PRIMARY KEY FOREIGN ' +
        'REFERENCES UNIQUE CHECK DEFAULT NOT NULL AND OR IN EXISTS LIKE ILIKE BETWEEN IS TRUE FALSE ' +
        'INT INTEGER INT4 INT2 SMALLINT BIGINT UNSIGNED AUTO_INCREMENT VARCHAR CHAR TEXT BOOLEAN BOOL NUMERIC ' +
        'DECIMAL REAL DATE TIMESTAMP TIMESTAMPTZ TIME ENUM GENERATED ALWAYS AS IDENTITY SERIAL ALTER DROP ' +
        'IF THEN ELSE ELSIF LOOP RETURNING NEW OLD FOR EACH ROW EXECUTE STATEMENT SIGNAL RESIGNAL HANDLER ' +
        'CALL PREPARE DEALLOCATE IMMEDIATE START TRANSACTION COMMIT ROLLBACK SAVEPOINT COALESCE SUM COUNT MIN ' +
        'MAX AVG CAST CONCAT TRIM BTRI M WITH RECURSIVE OVER PARTITION DELIMITER USE COMMENT INDEX ESCAPE ' +
        'DETERMINISTIC READS SQL DATA MODIFIES SECURITY DEFINER INVOKER CONTINUE SQLEXCEPTION NOTICE EXCEPTION ' +
        'RAISE PARAMETER ROUTINE CAST COLLATE CHARSET ENGINE SCHEMA DATABASE SCHEMABINDING').split(/\s+/);

    var KW = {};
    KEYWORDS.forEach(function (k) { if (k) KW[k] = 1; });

    function highlight(sql) {
        var RX = /(^[ \t]*\\[A-Za-z][^\n]*$)|(--[^\n]*|\/\*[\s\S]*?\*\/)|('(?:[^']|'')*')|(\$\$)|(:{1,2}'?[A-Za-z_]\w*'?|@[A-Za-z_]\w*)|([A-Za-z_]\w*)/gm;
        var out = '', last = 0, m;
        while ((m = RX.exec(sql)) !== null) {
            out += esc(sql.slice(last, m.index));
            last = m.index + m[0].length;
            if (m[1] || m[5]) out += '<span class="v">' + esc(m[0]) + '</span>';
            else if (m[2]) out += '<span class="c">' + esc(m[0]) + '</span>';
            else if (m[3]) out += '<span class="s">' + esc(m[0]) + '</span>';
            else if (m[4]) out += esc(m[0]);
            else if (KW[m[0].toUpperCase()]) out += '<span class="k">' + esc(m[0]) + '</span>';
            else out += esc(m[0]);
        }
        out += esc(sql.slice(last));
        return out;
    }

    /* ------------------------------------------------------------- переменные */

    var VAR_TABS = [
        { id: 'pg', label: 'PostgreSQL — 05_variables.sql', path: 'postgres/05_variables.sql' },
        { id: 'my', label: 'MySQL 8 — 05_variables.sql', path: 'mysql/05_variables.sql' }
    ];

    function renderVars(active) {
        active = active || VAR_TABS[0].id;
        var host = byId('vars-tabs');
        host.innerHTML = '';
        VAR_TABS.forEach(function (t) {
            var b = document.createElement('button');
            b.textContent = t.label;
            b.className = t.id === active ? 'on' : '';
            b.onclick = function () { renderVars(t.id); };
            host.appendChild(b);
        });
        var tab = VAR_TABS.filter(function (t) { return t.id === active; })[0];
        var text = SQL[tab.path];
        byId('vars-code').innerHTML = text
            ? highlight(text)
            : '<span class="c">Файл ' + esc(tab.path) + ' не найден: пересоберите data-embedded.js</span>';
    }

    /* ------------------------------------------------------------------ отчёт */

    function downloadReport() {
        var lines = ['# Проверка БД «Прокат фильмов»', '',
            'Дата: ' + new Date().toLocaleString('ru-RU'), '',
            'Итог: ' + (summary.failed === 0 ? 'проверки пройдены' : 'ошибок: ' + summary.failed), '',
            'Групп проверок: ' + summary.checks + ' · проблемных пунктов: ' +
            summary.failedItems + ' из ' + summary.items, ''];

        groups.forEach(function (g) {
            lines.push('## ' + g.label, '');
            g.results.forEach(function (r) {
                var mark = r.status === 'pass' ? '[OK]' : (r.status === 'warn' ? '[!]' : '[X]');
                lines.push('### ' + mark + ' ' + r.title);
                var problems = r.items.filter(function (i) { return !i.ok; });
                if (!problems.length) lines.push('- нарушений нет, проверок: ' + r.items.length);
                problems.forEach(function (i) { lines.push('- ' + (i.soft ? '(предупреждение) ' : '') + i.text); });
                lines.push('');
            });
        });

        var blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'db-check-report.md';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
