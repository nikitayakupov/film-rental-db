/* ============================================================================
 *  sql-model.js — разбор SQL-файлов проекта «Прокат фильмов» и проверки.
 *
 *  Работает в браузере без единой зависимости (window.SqlModel).
 *  Умеет: делить файл на инструкции с учётом кавычек, комментариев, $$-блоков
 *  и DELIMITER; разбирать CREATE TABLE / VIEW / TRIGGER / FUNCTION / PROCEDURE /
 *  INDEX / TYPE / INSERT; проверять ссылочную целостность имён, ограничения
 *  CHECK на реальных данных и совпадение версий PostgreSQL и MySQL.
 * ========================================================================== */
(function (root) {
    'use strict';

    /* ------------------------------------------------------------------ общее */

    function ws(s) { return String(s).replace(/\s+/g, ' ').trim(); }

    /* Разбиение по разделителю с учётом кавычек и скобок */
    function splitTopLevel(text, sep) {
        var out = [], depth = 0, cur = '', i = 0, n = text.length, q = null;
        while (i < n) {
            var c = text.charAt(i), next = text.charAt(i + 1);
            if (q) {
                cur += c;
                if (c === q) {
                    if (next === q) { cur += next; i += 2; continue; }
                    q = null;
                } else if (c === '\\' && (next === q || next === '\\')) {
                    cur += next; i += 2; continue;
                }
                i++; continue;
            }
            if (c === "'" || c === '"' || c === '`') { q = c; cur += c; i++; continue; }
            if (c === '(') { depth++; cur += c; i++; continue; }
            if (c === ')') { depth--; cur += c; i++; continue; }
            if (c === sep && depth === 0) { out.push(cur); cur = ''; i++; continue; }
            cur += c; i++;
        }
        out.push(cur);
        return out.map(function (x) { return x.trim(); })
                  .filter(function (x) { return x !== ''; });
    }

    /* Индекс закрывающей скобки для открывающей в позиции pos */
    function matchParen(text, pos) {
        var depth = 0, i = pos, n = text.length, q = null;
        while (i < n) {
            var c = text.charAt(i), next = text.charAt(i + 1);
            if (q) {
                if (c === q) { if (next === q) { i += 2; continue; } q = null; }
                else if (c === '\\' && (next === q || next === '\\')) { i += 2; continue; }
                i++; continue;
            }
            if (c === "'" || c === '"' || c === '`') { q = c; i++; continue; }
            if (c === '(') depth++;
            else if (c === ')') { depth--; if (depth === 0) return i; }
            i++;
        }
        return -1;
    }

    /* Удаление комментариев с сохранением переводов строк */
    function stripComments(text) {
        var out = '', i = 0, n = text.length, q = null, dollar = null;
        while (i < n) {
            var c = text.charAt(i), next = text.charAt(i + 1);
            if (dollar) {
                if (text.substr(i, dollar.length) === dollar) { out += dollar; i += dollar.length; dollar = null; continue; }
                out += c; i++; continue;
            }
            if (q) {
                out += c;
                if (c === q) { if (next === q) { out += next; i += 2; continue; } q = null; }
                else if (c === '\\' && (next === q || next === '\\')) { out += next; i += 2; continue; }
                i++; continue;
            }
            if (c === "'" || c === '"' || c === '`') { q = c; out += c; i++; continue; }
            if (c === '$') {
                var dm = /^\$[A-Za-z_0-9]*\$/.exec(text.substr(i, 64));
                if (dm) { dollar = dm[0]; out += dollar; i += dollar.length; continue; }
            }
            if (c === '-' && next === '-') {
                while (i < n && text.charAt(i) !== '\n') i++;
                continue;
            }
            if (c === '/' && next === '*') {
                i += 2;
                while (i < n && !(text.charAt(i) === '*' && text.charAt(i + 1) === '/')) {
                    if (text.charAt(i) === '\n') out += '\n';
                    i++;
                }
                i += 2; continue;
            }
            out += c; i++;
        }
        return out;
    }

    /* ------------------------------------------------- разбиение на инструкции */

    function splitStatements(text) {
        var clean = stripComments(text);
        var lines = clean.split(/\r?\n/), delim = ';', kept = [];
        for (var li = 0; li < lines.length; li++) {
            var dm = /^\s*DELIMITER\s+(\S+)\s*$/i.exec(lines[li]);
            if (dm) { delim = dm[1]; continue; }
            kept.push(lines[li]);
        }
        clean = kept.join('\n');

        var out = [], cur = '', i = 0, n = clean.length, q = null, dollar = null;
        var line = 1, startLine = 1;
        while (i < n) {
            var c = clean.charAt(i), next = clean.charAt(i + 1);
            if (dollar) {
                if (clean.substr(i, dollar.length) === dollar) { cur += dollar; i += dollar.length; dollar = null; continue; }
                if (c === '\n') line++;
                cur += c; i++; continue;
            }
            if (q) {
                cur += c;
                if (c === q) { if (next === q) { cur += next; i += 2; continue; } q = null; }
                else if (c === '\\' && (next === q || next === '\\')) { cur += next; i += 2; continue; }
                if (c === '\n') line++;
                i++; continue;
            }
            if (c === "'" || c === '"' || c === '`') { q = c; cur += c; i++; continue; }
            if (c === '$') {
                var dm2 = /^\$[A-Za-z_0-9]*\$/.exec(clean.substr(i, 64));
                if (dm2) { dollar = dm2[0]; cur += dollar; i += dollar.length; continue; }
            }
            if (clean.substr(i, delim.length) === delim) {
                if (cur.trim()) out.push({ sql: cur.trim(), line: startLine });
                cur = ''; i += delim.length; startLine = line; continue;
            }
            if (c === '\n') line++;
            cur += c; i++;
        }
        if (cur.trim()) out.push({ sql: cur.trim(), line: startLine });
        return out;
    }

    /* ------------------------------------------------------ значения и литералы */

    function parseValue(raw) {
        var s = raw.trim();
        if (/^NULL$/i.test(s)) return null;
        if (/^TRUE$/i.test(s)) return true;
        if (/^FALSE$/i.test(s)) return false;
        if (/^-?\d+(\.\d+)?$/.test(s)) return parseFloat(s);
        var m = /^'([\s\S]*)'$/.exec(s);
        if (m) return m[1].replace(/''/g, "'").replace(/\\'/g, "'");
        m = /^DATE\s+'([\s\S]*)'$/i.exec(s);
        if (m) return m[1];
        return s;       /* выражения и :переменные psql оставляем текстом */
    }

    function literalText(raw) {
        var m = /^'([\s\S]*)'$/.exec(raw.trim());
        return m ? m[1].replace(/''/g, "'") : raw.trim();
    }

    /* Приведение типа к общему виду для сравнения PostgreSQL и MySQL */
    function normType(type, enums) {
        var t = ws(type).toLowerCase();
        var base = t.replace(/\([^)]*\)/g, '')
                    .replace(/\b(unsigned|zerofill|signed)\b/g, ' ')
                    .replace(/\s+/g, ' ').trim();
        if (enums && enums[base]) return 'enum';
        if (/^(integer|int|int4|int2|smallint|bigint|int8|serial|bigserial)$/.test(base)) return 'int';
        if (/^(varchar|character varying|char|character|text|tinytext|mediumtext|longtext)$/.test(base)) return 'text';
        if (/^(boolean|bool|tinyint)$/.test(base)) return 'bool';
        if (/^(numeric|decimal|real|double|double precision|float)$/.test(base)) return 'numeric';
        if (/^(date)$/.test(base)) return 'date';
        if (/^(timestamp|timestamptz|datetime)$/.test(base)) return 'datetime';
        if (/^(time|timetz)$/.test(base)) return 'time';
        return base;
    }

    /* ------------------------------------------------------- разбор инструкций */

    var MODIFIER_RX = /\b(NOT\s+NULL|NULL|DEFAULT|PRIMARY\s+KEY|UNIQUE|REFERENCES|CHECK|GENERATED|AUTO_INCREMENT|COLLATE|COMMENT|ON\s+UPDATE)\b/i;

    function parseColumnDef(text) {
        var m = /^("?[A-Za-zА-Яа-яёЁ_][\w$]*"?)\s+([\s\S]*)$/.exec(text);
        if (!m) return null;
        var name = m[1].replace(/"/g, '').toLowerCase();
        var rest = ws(m[2]);
        var cut = rest.search(MODIFIER_RX);
        var type = cut >= 0 ? rest.slice(0, cut).trim() : rest;
        var tail = cut >= 0 ? rest.slice(cut) : '';

        var col = {
            name: name,
            type: type,
            rawType: type,
            notNull: /NOT\s+NULL/i.test(tail),
            pk: /PRIMARY\s+KEY/i.test(tail),
            unique: /\bUNIQUE\b/i.test(tail),
            autoInc: /AUTO_INCREMENT/i.test(tail),
            identity: /GENERATED[\s\S]*AS\s+IDENTITY/i.test(tail),
            hasDefault: /\bDEFAULT\b/i.test(tail),
            enumValues: null,
            fk: null,
            checks: []
        };

        var em = /^ENUM\s*\(([\s\S]*)\)$/i.exec(type);
        if (em) {
            col.enumValues = [];
            var rv = /'((?:[^']|'')*)'/g, mv;
            while ((mv = rv.exec(em[1])) !== null) col.enumValues.push(mv[1].replace(/''/g, "'"));
            col.type = 'enum';
        }

        var rm = /REFERENCES\s+("?[\w$]+"?)\s*\(\s*("?[\w$]+"?)\s*\)/i.exec(tail);
        if (rm) col.fk = { table: rm[1].replace(/"/g, '').toLowerCase(), column: rm[2].replace(/"/g, '').toLowerCase() };

        var ckx = /CHECK\s*\(/i.exec(tail);
        if (ckx) {
            var open = tail.indexOf('(', ckx.index);
            var close = matchParen(tail, open);
            if (close > 0) col.checks.push(ws(tail.slice(open + 1, close)));
        }
        return col;
    }

    function unquoteIdent(s) { return String(s).trim().replace(/^[`"\[]+|[`"\]]+$/g, ''); }
    function lastPart(s) { var p = unquoteIdent(s).split('.'); return p[p.length - 1].toLowerCase(); }

    function parseColumnList(text) {
        var m = /\(([\s\S]*)\)/.exec(text);
        if (!m) return [];
        return splitTopLevel(m[1], ',')
            .map(function (x) { return lastPart(ws(x).split(/\s+/)[0]); })
            .filter(function (x) { return !!x; });
    }

    function extractParenExpr(text) {
        var open = text.indexOf('(');
        if (open < 0) return null;
        var close = matchParen(text, open);
        return close < 0 ? null : ws(text.slice(open + 1, close));
    }

    function parseForeignKey(rest, name) {
        var cols = [], refTable = null, refCols = [], onDelete = null, onUpdate = null;
        var fm = /^\(([\s\S]*?)\)\s*REFERENCES\s+([\w".`\[\]]+)\s*(?:\(([\s\S]*?)\))?([\s\S]*)$/i.exec(rest);
        if (!fm) return null;
        cols = splitTopLevel(fm[1], ',').map(function (x) { return lastPart(x); });
        refTable = lastPart(fm[2]);
        if (fm[3]) refCols = splitTopLevel(fm[3], ',').map(function (x) { return lastPart(x); });
        var del = /ON\s+DELETE\s+(CASCADE|RESTRICT|SET\s+NULL|NO\s+ACTION|SET\s+DEFAULT)/i.exec(fm[4] || '');
        var upd = /ON\s+UPDATE\s+(CASCADE|RESTRICT|SET\s+NULL|NO\s+ACTION|SET\s+DEFAULT)/i.exec(fm[4] || '');
        if (del) onDelete = ws(del[1]).toUpperCase();
        if (upd) onUpdate = ws(upd[1]).toUpperCase();
        return { name: name, columns: cols, refTable: refTable, refColumns: refCols, onDelete: onDelete, onUpdate: onUpdate };
    }

    function parseCreateTable(sql) {
        var m = /^CREATE\s+(?:TEMPORARY\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([\w".`\[\]]+)\s*\(/i.exec(sql);
        if (!m) return null;
        var open = sql.indexOf('(', m[0].length - 1);
        var close = matchParen(sql, open);
        if (close < 0) return null;

        var table = {
            name: lastPart(m[1]), columns: [], columnMap: {},
            pk: [], uniques: [], fks: [], checks: [], indexes: []
        };

        splitTopLevel(sql.slice(open + 1, close), ',').forEach(function (item) {
            var t = ws(item);
            if (!t) return;

            var cm = /^(?:CONSTRAINT\s+([`"\w$]+)\s+)?(PRIMARY\s+KEY|UNIQUE(?:\s+(?:KEY|INDEX))?|FOREIGN\s+KEY|CHECK|KEY|INDEX)\b/i.exec(t);
            if (cm) {
                var cname = cm[1] ? unquoteIdent(cm[1]) : null;
                var kind = ws(cm[2]).toUpperCase();
                var rest = t.slice(cm[0].length).trim();
                if (kind === 'PRIMARY KEY') {
                    table.pk = parseColumnList(rest);
                } else if (kind.indexOf('UNIQUE') === 0) {
                    table.uniques.push({ name: cname, columns: parseColumnList(rest) });
                } else if (kind === 'FOREIGN KEY') {
                    var fk = parseForeignKey(rest, cname);
                    if (fk) table.fks.push(fk);
                } else if (kind === 'CHECK') {
                    table.checks.push({ name: cname, expr: extractParenExpr(rest) });
                } else {
                    table.indexes.push({ name: cname, columns: parseColumnList(rest) });
                }
                return;
            }

            var col = parseColumnDef(t);
            if (!col) return;
            table.columns.push(col);
            table.columnMap[col.name] = col;
            if (col.pk) table.pk.push(col.name);
            if (col.unique) table.uniques.push({ name: null, columns: [col.name] });
            if (col.fk) {
                table.fks.push({
                    name: null, columns: [col.name], refTable: col.fk.table,
                    refColumns: [col.fk.column], onDelete: null, onUpdate: null
                });
            }
            col.checks.forEach(function (e) { table.checks.push({ name: null, expr: e }); });
        });

        table.columns.forEach(function (c) {
            if (table.pk.indexOf(c.name) >= 0) c.notNull = true;
        });
        return table;
    }

    /* Позиция ключевого слова верхнего уровня (вне скобок и кавычек) */
    function findTopKeyword(text, word) {
        var depth = 0, i = 0, n = text.length, q = null;
        var rx = new RegExp('^' + word + '\\b', 'i');
        while (i < n) {
            var c = text.charAt(i), next = text.charAt(i + 1);
            if (q) {
                if (c === q) { if (next === q) { i += 2; continue; } q = null; }
                else if (c === '\\' && (next === q || next === '\\')) { i += 2; continue; }
                i++; continue;
            }
            if (c === "'" || c === '"' || c === '`') { q = c; i++; continue; }
            if (c === '(') { depth++; i++; continue; }
            if (c === ')') { depth--; i++; continue; }
            if (depth === 0 && /\s/.test(text.charAt(i - 1) || ' ')) {
                var tail = text.slice(i, i + word.length + 1);
                if (rx.test(tail)) return i;
            }
            i++;
        }
        return -1;
    }

    function parseSelectColumns(body) {
        var f = findTopKeyword(body, 'FROM');
        var list = f >= 0 ? body.slice(0, f) : body;
        list = list.replace(/^SELECT\s+(DISTINCT\s+)?/i, '');
        return splitTopLevel(list, ',').map(function (item) {
            var t = ws(item);
            if (t === '*' || /^[\w]+\.\*$/.test(t)) return '*';
            var m = /\s+AS\s+([`"\w$]+)$/i.exec(t);
            if (m) return unquoteIdent(m[1]).toLowerCase();
            var parts = t.split(/\s+/);
            return lastPart(parts[parts.length - 1]).replace(/\)+$/, '');
        }).filter(function (x) { return !!x; });
    }

    function parseCreateView(sql) {
        var m = /^CREATE\s+(?:OR\s+REPLACE\s+)?(?:ALGORITHM\s*=\s*\w+\s+)?(?:DEFINER\s*=\s*\S+\s+)?(?:SQL\s+SECURITY\s+\w+\s+)?VIEW\s+([\w".`\[\]]+)\s*(?:\(([^)]*)\))?\s+AS\s+([\s\S]*)$/i.exec(sql);
        if (!m) return null;
        var body = m[3];
        var cols = m[2] ? parseColumnList('(' + m[2] + ')') : parseSelectColumns(body);
        return { name: lastPart(m[1]), columns: cols, body: body, tables: referencedTables(body) };
    }

    /* Таблицы из FROM/JOIN инструкции (с учётом подзапросов) */
    function referencedTables(body) {
        var out = [], rx = /\b(?:FROM|JOIN)\s+([A-Za-z_][\w$]*)\b/gi, m;
        var known = /^(select|values|lateral|dual)$/i;
        while ((m = rx.exec(body)) !== null) {
            if (!known.test(m[1])) out.push(m[1].toLowerCase());
        }
        return out;
    }

    function parseCreateTrigger(sql) {
        var m = /^CREATE\s+(?:OR\s+REPLACE\s+)?(?:DEFINER\s*=\s*\S+\s+)?TRIGGER\s+([\w".`\[\]]+)\s+(BEFORE|AFTER|INSTEAD\s+OF)\s+((?:INSERT|UPDATE|DELETE)(?:\s+OR\s+(?:INSERT|UPDATE|DELETE))*)\s+ON\s+([\w".`\[\]]+)\s+([\s\S]*)$/i.exec(sql);
        if (!m) return null;
        return {
            name: lastPart(m[1]),
            timing: ws(m[2]).toUpperCase(),
            events: m[3].toUpperCase().split(/\s+OR\s+/).map(ws),
            table: lastPart(m[4]),
            body: m[5]
        };
    }

    function parseRoutine(sql) {
        var m = /^CREATE\s+(?:OR\s+REPLACE\s+)?(?:DEFINER\s*=\s*\S+\s+)?(FUNCTION|PROCEDURE)\s+([\w".`\[\]]+)\s*\(([\s\S]*?)\)\s*([\s\S]*)$/i.exec(sql);
        if (!m) return null;
        var params = splitTopLevel(m[3], ',').map(function (p) {
            var t = ws(p).replace(/^(IN|OUT|INOUT)\s+/i, '');
            var parts = t.split(/\s+/);
            return parts.length > 1 ? { name: lastPart(parts[0]), type: parts.slice(1).join(' ') } : null;
        }).filter(Boolean);
        var rest = m[4];
        return {
            kind: m[1].toUpperCase(),
            name: lastPart(m[2]),
            params: params,
            returnsTrigger: /RETURNS\s+trigger/i.test(rest),
            language: (/LANGUAGE\s+(\w+)/i.exec(rest) || [])[1] || (/DETERMINISTIC/i.test(rest) ? 'sql' : ''),
            deterministic: /DETERMINISTIC/i.test(rest),
            readsSqlData: /READS\s+SQL\s+DATA/i.test(rest),
            body: rest
        };
    }

    function parseInsert(sql) {
        var m = /^INSERT\s+(?:IGNORE\s+)?INTO\s+([\w".`\[\]]+)\s*(?:\(([\s\S]*?)\))?\s*VALUES\s*([\s\S]*)$/i.exec(sql);
        if (!m) return null;
        var cols = m[2] ? splitTopLevel(m[2], ',').map(function (x) { return lastPart(x); }) : null;
        var rest = m[3], rows = [], i = 0;
        while (i < rest.length) {
            var open = rest.indexOf('(', i);
            if (open < 0) break;
            var close = matchParen(rest, open);
            if (close < 0) break;
            rows.push(splitTopLevel(rest.slice(open + 1, close), ',').map(parseValue));
            i = close + 1;
        }
        return { table: lastPart(m[1]), columns: cols, rows: rows };
    }

    function parseCreateIndex(sql) {
        var m = /^CREATE\s+(UNIQUE\s+)?INDEX\s+([\w".`\[\]]+)\s+ON\s+([\w".`\[\]]+)\s*\(([\s\S]*?)\)/i.exec(sql);
        if (!m) return null;
        return { name: lastPart(m[2]), table: lastPart(m[3]), unique: !!m[1], columns: parseColumnList('(' + m[4] + ')') };
    }

    /* Баланс скобок/кавычек/блоков $$ — «синтаксический» уровень проверки */
    function checkStructure(text) {
        var problems = [], i = 0, n = text.length, q = null, dollar = null, depth = 0, line = 1;
        while (i < n) {
            var c = text.charAt(i), next = text.charAt(i + 1);
            if (c === '\n') line++;
            if (dollar) {
                if (text.substr(i, dollar.length) === dollar) { dollar = null; i += dollar.length; continue; }
                i++; continue;
            }
            if (q) {
                if (c === q) { if (next === q) { i += 2; continue; } q = null; }
                else if (c === '\\' && (next === q || next === '\\')) { i += 2; continue; }
                i++; continue;
            }
            if (c === "'" || c === '"' || c === '`') { q = c; i++; continue; }
            if (c === '$') {
                var dm = /^\$[A-Za-z_0-9]*\$/.exec(text.substr(i, 64));
                if (dm) { dollar = dm[0]; i += dollar.length; continue; }
            }
            if (c === '-' && next === '-') { while (i < n && text.charAt(i) !== '\n') i++; continue; }
            if (c === '/' && next === '*') {
                i += 2;
                while (i < n && !(text.charAt(i) === '*' && text.charAt(i + 1) === '/')) {
                    if (text.charAt(i) === '\n') line++;
                    i++;
                }
                i += 2; continue;
            }
            if (c === '(') depth++;
            else if (c === ')') { depth--; if (depth < 0) { problems.push('строка ' + line + ': лишняя «)»'); depth = 0; } }
            i++;
        }
        if (q) problems.push('не закрыта кавычка ' + q);
        if (dollar) problems.push('не закрыт блок ' + dollar);
        if (depth !== 0) problems.push('не сбалансированы скобки, глубина ' + depth);
        return problems;
    }

    /* ------------------------------------------------------ разбор целого файла */

    function parseFile(path, text, dialect) {
        var stmts = splitStatements(text);
        var file = {
            path: path, dialect: dialect, text: text,
            problems: checkStructure(text),
            tables: {}, views: {}, triggers: [], routines: [], indexes: [], inserts: [],
            enums: {}, kinds: {}, statements: stmts.length
        };
        stmts.forEach(function (st) {
            var s = st.sql, kind = 'other', name = '';
            var t;
            if ((t = /^CREATE\s+TYPE\s+([\w".`]+)\s+AS\s+ENUM\s*\(([\s\S]*)\)/i.exec(s))) {
                var vals = [], rv = /'((?:[^']|'')*)'/g, mv;
                while ((mv = rv.exec(t[2])) !== null) vals.push(mv[1].replace(/''/g, "'"));
                file.enums[lastPart(t[1])] = vals; kind = 'enum'; name = lastPart(t[1]);
            } else if (/^CREATE\s+(OR\s+REPLACE\s+)?(TEMPORARY\s+)?TABLE\s/i.test(s)) {
                var tbl = parseCreateTable(s);
                if (tbl) { file.tables[tbl.name] = tbl; kind = 'table'; name = tbl.name; }
            } else if (/^CREATE\s+.*?\bTRIGGER\s/i.test(s)) {
                var trg = parseCreateTrigger(s);
                if (trg) { file.triggers.push(trg); kind = 'trigger'; name = trg.name; }
            } else if (/^CREATE\s+(OR\s+REPLACE\s+)?(FUNCTION|PROCEDURE)\s/i.test(s)) {
                var rt = parseRoutine(s);
                if (rt) { file.routines.push(rt); kind = 'routine'; name = rt.name; }
            } else if (/^CREATE\s+(UNIQUE\s+)?INDEX\s/i.test(s)) {
                var ix = parseCreateIndex(s);
                if (ix) { file.indexes.push(ix); kind = 'index'; name = ix.name; }
            } else if (/^CREATE\s+(OR\s+REPLACE\s+)?.*?\bVIEW\s/i.test(s)) {
                var v = parseCreateView(s);
                if (v) { file.views[v.name] = v; kind = 'view'; name = v.name; }
            } else if (/^INSERT\s+(IGNORE\s+)?INTO\s/i.test(s)) {
                var ins = parseInsert(s);
                if (ins) { file.inserts.push(ins); kind = 'insert'; name = ins.table; }
            } else if (/^COMMENT\s+ON\b/i.test(s)) { kind = 'comment'; }
            else if (/^(SET|USE|DROP|TRUNCATE|CREATE\s+SCHEMA|CREATE\s+DATABASE|ALTER)\b/i.test(s)) { kind = 'control'; }

            file.kinds[kind] = (file.kinds[kind] || 0) + 1;
            if (kind === 'other') {
                file.others = file.others || [];
                file.others.push({ line: st.line, text: s.slice(0, 90) });
            }
        });
        return file;
    }

    /* ------------------------------------------- вычисление выражений CHECK */

    /* Компилирует SQL-предикат в JS-функцию: fn(row) -> true | false | null */
    function compilePredicate(expr) {
        if (!expr) return { ok: false, reason: 'пустое выражение' };
        var s = expr, strings = [], used = [];

        s = s.replace(/'((?:[^']|'')*)'/g, function (m0, inner) {
            strings.push(inner.replace(/''/g, "'"));
            return '\u0001' + (strings.length - 1) + '\u0001';
        });
        function lit(tok) {
            var m = /^\u0001(\d+)\u0001$/.exec(tok);
            return m ? JSON.stringify(strings[+m[1]]) : tok;
        }
        function colRef(name) {
            var i = used.indexOf(String(name).toLowerCase());
            if (i < 0) { used.push(String(name).toLowerCase()); i = used.length - 1; }
            return '\u0002' + i + '\u0002';
        }
        var num = '(?:\\u0001\\d+\\u0001|-?\\d+(?:\\.\\d+)?)';
        var ident = '([A-Za-z_][\\w$]*)';

        s = s.replace(new RegExp(ident + '\\s+BETWEEN\\s+(' + num + ')\\s+AND\\s+(' + num + ')', 'gi'),
            function (m0, c, lo, hi) { return '__between(' + colRef(c) + ',' + lit(lo) + ',' + lit(hi) + ')'; });

        s = s.replace(new RegExp(ident + '\\s*(!~|~|REGEXP|RLIKE)\\s*(\u0001\\d+\u0001)', 'gi'),
            function (m0, c, op, st) {
                return (op === '!~' ? '!__rx(' : '__rx(') + colRef(c) + ',' + lit(st) + ')';
            });

        s = s.replace(/(?:char_length|length)\s*\(\s*(?:b?trim\s*\(\s*([A-Za-z_][\w$]*)\s*\)|([A-Za-z_][\w$]*))\s*\)/gi,
            function (m0, a, b) { return '__len(' + colRef(a || b) + ')'; });

        s = s.replace(new RegExp(ident + '\\s+IS\\s+NOT\\s+NULL', 'gi'),
            function (m0, c) { return '__nn(' + colRef(c) + ')'; });
        s = s.replace(new RegExp(ident + '\\s+IS\\s+NULL', 'gi'),
            function (m0, c) { return '__isnull(' + colRef(c) + ')'; });

        s = s.replace(/<>/g, '!=').replace(/([^<>!=])=/g, '$1===');

        var unsupported = false;
        s = s.replace(/\b([A-Za-z_][\w$]*)\b/g, function (m0) {
            if (/^__(between|rx|len|nn|isnull)$/.test(m0)) return m0;
            var up = m0.toUpperCase();
            if (up === 'AND') return '&&';
            if (up === 'OR') return '||';
            if (up === 'NOT') return '!';
            if (up === 'NULL') return 'null';
            if (up === 'TRUE') return 'true';
            if (up === 'FALSE') return 'false';
            return '__v(' + colRef(m0) + ')';
        });
        if (/\bIS\b|\bLIKE\b|\bIN\b|\bCAST\b|\bCOALESCE\b/i.test(s)) unsupported = true;

        var js = s.replace(/\u0002(\d+)\u0002/g, function (m0, i) { return JSON.stringify(used[+i]); });
        var fn;
        try { fn = new Function('__v', '__rx', '__len', '__nn', '__isnull', '__between', 'return (' + js + ');'); }
        catch (e) { return { ok: false, reason: 'выражение не разобрано' }; }
        if (unsupported) return { ok: false, reason: 'конструкция вне поддержки' };

        return {
            ok: true, used: used, source: js,
            fn: function (row) {
                var v = function (n) { var x = row[n]; return x === undefined ? null : x; };
                var rx = function (n, p) {
                    var x = v(n); if (x === null) return null;
                    try { return new RegExp('^(?:' + p + ')$').test(String(x)); } catch (e) { return null; }
                };
                var len = function (n) { var x = v(n); return x === null ? null : String(x).length; };
                var nn = function (n) { return v(n) !== null; };
                var isnull = function (n) { return v(n) === null; };
                var between = function (n, a, b) { var x = v(n); return x === null ? null : (x >= a && x <= b); };
                try { return fn(v, rx, len, nn, isnull, between); } catch (e) { return null; }
            }
        };
    }

    /* --------------------------------------------------- сборка модели проекта */

    function copyInto(dst, src) {
        Object.keys(src || {}).forEach(function (k) { dst[k] = src[k]; });
    }

    function emptyDialect(name) {
        return {
            name: name, files: [], tables: {}, views: {}, enums: {},
            triggers: [], routines: [], indexes: [], inserts: [], seed: {}
        };
    }

    /* Типы ENUM по имени + индексация тестовых строк (с «вычисляемыми» ID) */
    function finalizeDialect(d) {
        Object.keys(d.tables).forEach(function (tn) {
            var t = d.tables[tn];
            t.columns.forEach(function (c) {
                var et = ws(c.type).toLowerCase();
                if (d.enums[et]) { c.enumType = et; c.enumValues = d.enums[et].slice(); c.type = 'enum'; }
            });
            t.fkCount = t.fks.length;
        });

        d.inserts.forEach(function (ins) {
            var t = d.tables[ins.table];
            if (!t) return;
            var cols = ins.columns && ins.columns.length ? ins.columns : t.columns.map(function (c) { return c.name; });
            var s = d.seed[ins.table] || (d.seed[ins.table] = { rows: [], columns: [] });
            ins.columns = cols;
            ins.file = ins.file || '';
            cols.forEach(function (c) { if (s.columns.indexOf(c) < 0) s.columns.push(c); });
            ins.rows.forEach(function (vals) {
                var row = { __line: ins.line, __file: ins.file };
                cols.forEach(function (cn, i) { row[cn] = vals[i]; });
                s.rows.push(row);
            });
        });

        Object.keys(d.seed).forEach(function (tn) {
            var t = d.tables[tn], s = d.seed[tn];
            if (t.pk.length === 1) {
                var pk = t.pk[0];
                s.pkInferred = s.columns.indexOf(pk) < 0;   /* ID выдаёт счётчик, не файл */
                s.rows.forEach(function (r, i) { if (r[pk] === undefined || r[pk] === null) r[pk] = i + 1; });
            }
        });
        return d;
    }

    function build(files) {
        var project = { files: [], pg: emptyDialect('postgres'), my: emptyDialect('mysql') };
        files.slice().sort(function (a, b) {
            return String(a.path).localeCompare(String(b.path), 'ru');
        }).forEach(function (f) {
            var path = String(f.path).replace(/\\/g, '/');
            var dialect = /^mysql\//i.test(path) ? 'mysql' : 'postgres';
            var pf = parseFile(path, f.text, dialect);
            project.files.push(pf);
            var d = dialect === 'mysql' ? project.my : project.pg;
            d.files.push(pf);
            copyInto(d.tables, pf.tables);
            copyInto(d.views, pf.views);
            copyInto(d.enums, pf.enums);
            pf.triggers.forEach(function (t) { d.triggers.push(t); });
            pf.routines.forEach(function (t) { d.routines.push(t); });
            pf.indexes.forEach(function (t) { t.file = path; d.indexes.push(t); });
            pf.inserts.forEach(function (ins) { ins.file = path; d.inserts.push(ins); });
        });
        finalizeDialect(project.pg);
        finalizeDialect(project.my);
        return project;
    }

    /* ---------------------------------------------------------------- проверки */

    var ER_ENTITIES = ['customer', 'employee', 'bank_detail', 'payroll', 'film', 'warehouse', 'film_stock', 'sale'];

    function result(id, title, level, hint) {
        return { id: id, title: title, level: level || 'error', status: 'pass', items: [], hint: hint || '' };
    }

    function addItem(r, ok, text, soft) {
        if (!ok && !soft) r.status = 'fail';
        if (!ok && soft && r.status === 'pass') r.status = 'warn';
        r.items.push({ ok: !!ok, text: text, soft: !!soft });
        return ok;
    }

    function tableNames(d) { return Object.keys(d.tables).sort(); }

    /* 1. Структура файлов */
    function checkSyntax(d) {
        var r = result('syntax', 'Целостность файлов: скобки, кавычки, блоки $$', 'error');
        d.files.forEach(function (f) {
            if (f.problems.length) {
                f.problems.forEach(function (p) { addItem(r, false, f.path + ': ' + p); });
            } else {
                addItem(r, true, f.path + ' — ' + f.statements + ' инструкций, структура корректна');
            }
        });
        return r;
    }

    /* 2. Набор таблиц против ER-диаграммы */
    function checkTables(d) {
        var r = result('tables', 'Таблицы: все 8 сущностей ER-диаграммы', 'error');
        var have = tableNames(d);
        ER_ENTITIES.forEach(function (t) {
            addItem(r, have.indexOf(t) >= 0, 'сущность ' + t + (have.indexOf(t) >= 0 ? ' — на месте' : ' — НЕ НАЙДЕНА'));
        });
        have.forEach(function (t) {
            if (ER_ENTITIES.indexOf(t) < 0) addItem(r, true, 'дополнительная таблица ' + t);
        });
        return r;
    }

    /* 3. Первичные ключи */
    function checkPrimaryKeys(d) {
        var r = result('pk', 'Первичный ключ есть у каждой таблицы', 'error');
        tableNames(d).forEach(function (tn) {
            var t = d.tables[tn];
            addItem(r, t.pk.length > 0,
                tn + (t.pk.length ? ': PK (' + t.pk.join(', ') + ')' : ': нет первичного ключа'));
        });
        return r;
    }

    /* 4. Внешние ключи: цель существует, тип совпадает */
    function checkForeignKeys(d) {
        var r = result('fk', 'Внешние ключи ведут на существующие таблицы и колонки', 'error');
        tableNames(d).forEach(function (tn) {
            var t = d.tables[tn];
            t.fks.forEach(function (fk) {
                var label = (fk.name || (tn + ' → ' + fk.refTable));
                fk.columns.forEach(function (c) {
                    addItem(r, !!t.columnMap[c], label + ': колонка-источник ' + tn + '.' + c + ' существует');
                });
                var rt = d.tables[fk.refTable];
                if (!addItem(r, !!rt, label + ': таблица ' + fk.refTable + ' существует')) return;
                fk.refColumns.forEach(function (rc) {
                    addItem(r, !!rt.columnMap[rc], label + ': колонка ' + fk.refTable + '.' + rc + ' существует');
                });
                var isKey = fk.refColumns.length === 1 &&
                    (rt.pk.length === 1 && rt.pk[0] === fk.refColumns[0] ||
                     rt.uniques.some(function (u) { return u.columns.length === 1 && u.columns[0] === fk.refColumns[0]; }));
                if (!isKey && fk.refColumns.length === 1) {
                    addItem(r, false, label + ': ' + fk.refTable + '.' + fk.refColumns[0] + ' не PK и не UNIQUE', true);
                }
                var sc = t.columnMap[fk.columns[0]], rc2 = rt.columnMap[fk.refColumns[0]];
                if (sc && rc2) {
                    var a = normType(sc.rawType, d.enums), b = normType(rc2.rawType, d.enums);
                    addItem(r, a === b, label + ': тип ' + sc.rawType + ' ↔ ' + rc2.rawType + (a === b ? ' (совпадает)' : ' (РАЗНЫЕ)'));
                }
                if (!fk.onDelete) addItem(r, false, label + ': не задано ON DELETE', true);
            });
        });
        return r;
    }

    /* 5. Уникальность имён ограничений */
    function checkConstraintNames(d) {
        var r = result('names', 'Имена ограничений уникальны в схеме', 'error');
        var seen = {};
        tableNames(d).forEach(function (tn) {
            var t = d.tables[tn];
            t.uniques.concat(t.checks, t.fks).forEach(function (c) {
                if (!c.name) return;
                if (seen[c.name]) addItem(r, false, 'имя ' + c.name + ' повторяется (' + seen[c.name] + ' и ' + tn + ')');
                else { seen[c.name] = tn; addItem(r, true, c.name + ' — ' + tn); }
            });
        });
        if (!Object.keys(seen).length) addItem(r, false, 'именованные ограничения не найдены', true);
        return r;
    }

    /* 6. Представления */
    function checkViews(d) {
        var r = result('views', 'Представления ссылаются на существующие таблицы и колонки', 'error');
        var names = Object.keys(d.views).sort();
        if (!names.length) { addItem(r, false, 'представления не найдены'); return r; }
        names.forEach(function (vn) {
            var v = d.views[vn], body = v.body, m;
            addItem(r, true, vn + ' — колонок в выборке: ' + (v.columns || []).length);
            v.tables.forEach(function (tn) {
                addItem(r, !!d.tables[tn], vn + ': таблица ' + tn + ' существует');
            });
            var aliasMap = {};
            var arx = /\b(?:FROM|JOIN)\s+([A-Za-z_][\w$]*)\s+(?:AS\s+)?([A-Za-z_][\w$]*)\b/gi;
            while ((m = arx.exec(body)) !== null) {
                var tbl = m[1].toLowerCase(), al = m[2].toLowerCase();
                if (/^(on|where|group|order|having|left|right|inner|outer|full|cross|join|using|as|select|union|limit|offset|window)$/.test(al)) continue;
                aliasMap[al] = d.tables[tbl] ? tbl : null;
            }
            var crx = /\b([a-z_][\w$]*)\.([a-z_][\w$]*)\b/g;
            while ((m = crx.exec(body)) !== null) {
                if (!(m[1] in aliasMap) || !aliasMap[m[1]]) continue;
                var bt = aliasMap[m[1]], bc = m[2];
                addItem(r, !!d.tables[bt].columnMap[bc], vn + ': ссылка ' + m[1] + '.' + bc + ' → ' + bt + '.' + bc);
            }
        });
        return r;
    }

    /* 7. Триггеры */
    function checkTriggers(d) {
        var r = result('triggers', 'Триггеры: таблицы и поля NEW/OLD существуют', 'error');
        if (!d.triggers.length) { addItem(r, false, 'триггеры не найдены'); return r; }
        d.triggers.forEach(function (tg) {
            var t = d.tables[tg.table];
            if (!addItem(r, !!t, tg.name + ': таблица ' + tg.table + ' существует')) return;
            addItem(r, true, tg.name + ' — ' + tg.timing + ' ' + tg.events.join(' OR ') + ' ON ' + tg.table);
            var rx = /\b(NEW|OLD)\.([A-Za-z_][\w$]*)\b/g, m, seen = {};
            while ((m = rx.exec(tg.body)) !== null) {
                var key = m[1] + '.' + m[2];
                if (seen[key]) continue;
                seen[key] = 1;
                addItem(r, !!t.columnMap[m[2].toLowerCase()],
                    tg.name + ': ' + key + ' — колонка ' + tg.table + '.' + m[2] + (t.columnMap[m[2].toLowerCase()] ? '' : ' НЕ НАЙДЕНА'));
            }
            if (/\bCALL\s+[\w.]+\s*\(/i.test(tg.body)) {
                addItem(r, false, tg.name + ': в теле триггера есть CALL — так делать не рекомендуется', true);
            }
        });
        return r;
    }

    /* 8. Функции и процедуры */
    function checkRoutines(d) {
        var r = result('routines', 'Функции и процедуры описаны корректно', 'error');
        if (!d.routines.length) { addItem(r, false, 'функции/процедуры не найдены', true); return r; }
        var names = d.routines.map(function (x) { return x.name; });
        d.routines.forEach(function (rt) {
            var ps = rt.params.map(function (p) { return p.name; }).join(', ');
            addItem(r, true, rt.kind + ' ' + rt.name + '(' + ps + ')' + (rt.returnsTrigger ? ' RETURNS trigger' : ''));
            if (d.name === 'mysql' && rt.kind === 'FUNCTION' && !rt.deterministic && !rt.readsSqlData) {
                addItem(r, false, rt.name + ': функции MySQL нужен DETERMINISTIC или READS SQL DATA', true);
            }
        });
        if (d.name === 'postgres') {
            d.triggers.forEach(function (tg) {
                var m = /EXECUTE\s+(?:FUNCTION|PROCEDURE)\s+([\w".]+)/i.exec(tg.body);
                if (m) addItem(r, names.indexOf(lastPart(m[1])) >= 0,
                    tg.name + ': триггерная функция ' + lastPart(m[1]) + ' существует');
            });
        }
        return r;
    }

    /* 9. INSERT: колонки и количество значений */
    function checkDataColumns(d) {
        var r = result('data-columns', 'INSERT: колонки существуют, число значений совпадает', 'error');
        var rows = 0;
        d.inserts.forEach(function (ins) {
            var t = d.tables[ins.table];
            if (!addItem(r, !!t, 'INSERT INTO ' + ins.table + ' — таблица существует')) return;
            ins.columns.forEach(function (c) {
                addItem(r, !!t.columnMap[c], 'INSERT INTO ' + ins.table + ': колонка ' + c + ' существует');
            });
            ins.rows.forEach(function (vals, idx) {
                rows++;
                addItem(r, vals.length === ins.columns.length,
                    'INSERT INTO ' + ins.table + ', строка ' + (idx + 1) + ': значений ' + vals.length +
                    ', колонок ' + ins.columns.length);
            });
        });
        if (!rows) addItem(r, false, 'тестовые данные не найдены');
        return r;
    }

    /* 10. NOT NULL в данных */
    function checkNotNull(d) {
        var r = result('data-notnull', 'Обязательные колонки заполнены в тестовых данных', 'error');
        var any = false;
        Object.keys(d.seed).forEach(function (tn) {
            var t = d.tables[tn], s = d.seed[tn];
            if (!t) return;
            t.columns.filter(function (c) {
                return c.notNull && !c.hasDefault && !c.identity && !c.autoInc;
            }).forEach(function (c) {
                any = true;
                addItem(r, s.columns.indexOf(c.name) >= 0, tn + '.' + c.name + ' (NOT NULL) есть в списке INSERT');
            });
        });
        if (!any) addItem(r, false, 'нечего проверять', true);
        return r;
    }

    /* 11. ENUM в данных */
    function checkEnumValues(d) {
        var r = result('data-enum', 'Значения ENUM/списков допустимы', 'error');
        var total = 0;
        Object.keys(d.seed).forEach(function (tn) {
            var t = d.tables[tn], s = d.seed[tn];
            if (!t) return;
            t.columns.forEach(function (c) {
                if (!c.enumValues) return;
                s.rows.forEach(function (row, i) {
                    if (row[c.name] === undefined || row[c.name] === null) return;
                    total++;
                    var v = row[c.name];
                    addItem(r, c.enumValues.indexOf(v) >= 0,
                        tn + '.' + c.name + ', строка ' + (i + 1) + ': ' + JSON.stringify(v) +
                        (c.enumValues.indexOf(v) >= 0 ? ' — допустимо' : ' — НЕДОПУСТИМО, ждём ' + JSON.stringify(c.enumValues)));
                });
            });
        });
        if (!total) addItem(r, false, 'ENUM-значения в данных не встретились', true);
        return r;
    }

    /* 12. CHECK на реальных данных */
    function checkChecksOnData(d) {
        var r = result('data-check', 'Ограничения CHECK выполняются на тестовых данных', 'error');
        var evaluated = 0;
        Object.keys(d.seed).forEach(function (tn) {
            var t = d.tables[tn], s = d.seed[tn];
            if (!t) return;
            t.checks.forEach(function (ck) {
                var comp = compilePredicate(ck.expr);
                var label = tn + ' — ' + (ck.name || ws(ck.expr).slice(0, 50));
                if (!comp.ok) { addItem(r, true, label + ': не вычислялось (' + comp.reason + ')'); return; }
                var bad = 0, rows = 0;
                s.rows.forEach(function (row, i) {
                    var missing = comp.used.some(function (c) { return row[c] === undefined; });
                    if (missing) return;
                    rows++; evaluated++;
                    if (comp.fn(row) === false) {
                        bad++;
                        addItem(r, false, label + ': нарушено в строке ' + (i + 1));
                    }
                });
                if (!bad && rows) addItem(r, true, label + ': проверено строк ' + rows);
            });
        });
        if (!evaluated) addItem(r, true, 'ни одно ограничение не удалось вычислить автоматически');
        return r;
    }

    /* 13. UNIQUE на реальных данных */
    function checkUniqueData(d) {
        var r = result('data-unique', 'UNIQUE: в тестовых данных нет дубликатов', 'error');
        var checked = 0;
        Object.keys(d.seed).forEach(function (tn) {
            var t = d.tables[tn], s = d.seed[tn];
            if (!t) return;
            t.uniques.forEach(function (uq) {
                if (!uq.columns.length) return;
                var present = uq.columns.every(function (c) { return s.columns.indexOf(c) >= 0; });
                if (!present) return;
                checked++;
                var seen = {}, dup = 0;
                s.rows.forEach(function (row, i) {
                    var key = JSON.stringify(uq.columns.map(function (c) { return row[c]; }));
                    if (seen[key] !== undefined) {
                        dup++;
                        addItem(r, false, tn + ' (' + uq.columns.join(', ') + '): строки ' +
                            (seen[key] + 1) + ' и ' + (i + 1) + ' совпадают');
                    } else seen[key] = i;
                });
                if (!dup) addItem(r, true, tn + ' (' + uq.columns.join(', ') + '): дубликатов нет среди ' + s.rows.length + ' строк');
            });
        });
        if (!checked) addItem(r, true, 'проверка не потребовалась: UNIQUE-колонок нет в INSERT');
        return r;
    }

    /* 14. «Сироты» внешних ключей в данных */
    function checkFkData(d) {
        var r = result('data-fk', 'Ссылочная целостность данных (нет «сирот»)', 'error');
        Object.keys(d.tables).sort().forEach(function (tn) {
            var t = d.tables[tn], s = d.seed[tn];
            if (!s || !s.rows.length) return;
            t.fks.forEach(function (fk) {
                var sCol = fk.columns[0], rCol = fk.refColumns[0];
                if (s.columns.indexOf(sCol) < 0) return;
                var parent = d.seed[fk.refTable];
                if (!parent || !parent.rows.length) {
                    addItem(r, true, tn + '.' + sCol + ': данных родителя нет в файле — пропущено');
                    return;
                }
                var keys = {};
                parent.rows.forEach(function (pr) { keys[String(pr[rCol])] = 1; });
                var bad = 0;
                s.rows.forEach(function (row, i) {
                    var v = row[sCol];
                    if (v === null || v === undefined) return;
                    if (!keys[String(v)]) {
                        bad++;
                        addItem(r, false, tn + '.' + sCol + ' = ' + v + ' (строка ' + (i + 1) +
                            ') — нет в ' + fk.refTable + '.' + rCol);
                    }
                });
                if (!bad) addItem(r, true, tn + '.' + sCol + ' → ' + fk.refTable + '.' + rCol + ': все значения существуют');
            });
        });
        return r;
    }

    /* 15. Сверка двух СУБД */
    function checkParity(project) {
        var r = result('parity', 'PostgreSQL и MySQL описывают одну и ту же схему', 'error');
        var pg = project.pg, my = project.my;
        var pgT = tableNames(pg), myT = tableNames(my);

        pgT.forEach(function (t) {
            if (!addItem(r, myT.indexOf(t) >= 0, 'таблица ' + t + ' есть в обеих версиях')) return;
            var a = pg.tables[t], b = my.tables[t];
            var ca = a.columns.map(function (c) { return c.name; }).sort();
            var cb = b.columns.map(function (c) { return c.name; }).sort();
            var same = ca.join('|') === cb.join('|');
            addItem(r, same, t + ': колонок ' + ca.length + ' ↔ ' + cb.length + (same ? ' (набор совпадает)' : ' (НАБОР РАЗЛИЧАЕТСЯ)'));
            a.columns.forEach(function (c) {
                var c2 = b.columnMap[c.name];
                if (!c2) return;
                var ta = normType(c.rawType, pg.enums), tb = normType(c2.rawType, my.enums);
                addItem(r, ta === tb, t + '.' + c.name + ': ' + c.rawType + ' ↔ ' + c2.rawType +
                    (ta === tb ? '' : ' (ТИПЫ РАЗНЫЕ)'));
            });
            addItem(r, a.fks.length === b.fks.length, t + ': внешних ключей ' + a.fks.length + ' ↔ ' + b.fks.length);
            addItem(r, a.checks.length === b.checks.length, t + ': CHECK ' + a.checks.length + ' ↔ ' + b.checks.length, true);
            addItem(r, a.uniques.length === b.uniques.length, t + ': UNIQUE ' + a.uniques.length + ' ↔ ' + b.uniques.length, true);
        });
        myT.forEach(function (t) {
            if (pgT.indexOf(t) < 0) addItem(r, false, 'таблица ' + t + ' есть только в MySQL');
        });

        var pv = Object.keys(pg.views).sort(), mv = Object.keys(my.views).sort();
        addItem(r, pv.join('|') === mv.join('|'),
            'представления: ' + pv.length + ' ↔ ' + mv.length + ' (' + pv.join(', ') + ')');

        Object.keys(pg.enums).sort().forEach(function (e) {
            var same = (my.enums[e] || []).join('|') === pg.enums[e].join('|');
            addItem(r, !!my.enums[e] && same,
                'перечисление ' + e + ': ' + (my.enums[e] ? 'есть в обеих версиях' : 'только в PostgreSQL') +
                (my.enums[e] && !same ? ' (значения различаются)' : ''));
        });
        if (my.enums && Object.keys(my.enums).length === 0) {
            addItem(r, true, 'в MySQL перечисления заданы прямо в колонках ENUM(...) — отдельного типа нет');
        }

        Object.keys(pg.seed).forEach(function (tn) {
            var a = pg.seed[tn].rows.length, b = (my.seed[tn] || { rows: [] }).rows.length;
            addItem(r, a === b, 'тестовых строк ' + tn + ': ' + a + ' ↔ ' + b);
        });
        return r;
    }

    function runChecks(project) {
        var groups = [];
        [project.pg, project.my].forEach(function (d) {
            groups.push({
                dialect: d.name,
                label: d.name === 'postgres' ? 'PostgreSQL' : 'MySQL 8',
                results: [
                    checkSyntax(d), checkTables(d), checkPrimaryKeys(d), checkForeignKeys(d),
                    checkConstraintNames(d), checkViews(d), checkTriggers(d), checkRoutines(d),
                    checkDataColumns(d), checkNotNull(d), checkEnumValues(d),
                    checkChecksOnData(d), checkUniqueData(d), checkFkData(d)
                ]
            });
        });
        groups.push({
            dialect: 'both',
            label: 'Сверка PostgreSQL ↔ MySQL',
            results: [checkParity(project)]
        });
        return groups;
    }

    function summarize(groups) {
        var s = { checks: 0, passed: 0, failed: 0, warned: 0, items: 0, failedItems: 0 };
        groups.forEach(function (g) {
            g.results.forEach(function (r) {
                s.checks++;
                if (r.status === 'fail') s.failed++;
                else if (r.status === 'warn') s.warned++;
                else s.passed++;
                r.items.forEach(function (it) {
                    s.items++;
                    if (!it.ok && !it.soft) s.failedItems++;
                });
            });
        });
        return s;
    }

    function stats(d) {
        var s = {
            tables: 0, columns: 0, fks: 0, checks: 0, uniques: 0, pk: 0,
            views: Object.keys(d.views).length, triggers: d.triggers.length,
            routines: d.routines.length, indexes: d.indexes.length,
            rows: 0, statements: 0
        };
        tableNames(d).forEach(function (tn) {
            var t = d.tables[tn];
            s.tables++;
            s.columns += t.columns.length;
            s.fks += t.fks.length;
            s.checks += t.checks.length;
            s.uniques += t.uniques.length;
            s.pk += t.pk.length ? 1 : 0;
        });
        Object.keys(d.seed).forEach(function (tn) { s.rows += d.seed[tn].rows.length; });
        d.files.forEach(function (f) { s.statements += f.statements; });
        return s;
    }

    var api = {
        build: build,
        parseFile: parseFile,
        runChecks: runChecks,
        summarize: summarize,
        stats: stats,
        splitStatements: splitStatements,
        compilePredicate: compilePredicate,
        normType: normType,
        ER_ENTITIES: ER_ENTITIES
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.SqlModel = api;
})(typeof window !== 'undefined' ? window : this);
