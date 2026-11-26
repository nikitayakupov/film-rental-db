/* ============================================================================
 *  check-sql.mjs — прогон всех SQL-скриптов репозитория на настоящем PostgreSQL
 *  (PGlite в памяти Node.js). Ничего не пишет на диск: база создаётся заново.
 *
 *  Запуск:  node tools/check-sql.mjs            проверить схему, данные, вьюхи
 *           node tools/check-sql.mjs --examples проверить ещё и примеры запросов
 *
 *  Подсказка: если пример должен падать специально, перед ним ставят
 *  комментарий «-- ОЖИДАЕМАЯ ОШИБКА» — такой провал считается успехом.
 * ========================================================================== */

import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PG_DIR = path.resolve(HERE, '..', '..', 'postgres');

const files = {
    schema: path.join(PG_DIR, '01_schema.sql'),
    seed: path.join(PG_DIR, '02_seed.sql'),
    views: path.join(PG_DIR, '03_views.sql'),
    queries: path.join(PG_DIR, '04_queries.sql')
};

const read = (p) => fs.readFileSync(p, 'utf8');
const lines = [];
const say = (s) => { lines.push(s); console.log(s); };
let failures = 0;

const db = new PGlite();

async function execFile(name, p) {
    const started = Date.now();
    await db.exec(read(p));
    say(`  OK   ${name} (${Date.now() - started} мс)`);
}

async function one(sql) {
    const res = await db.query(sql);
    return res.rows;
}

try {
    say('--- скрипты ---');
    await execFile('01_schema.sql', files.schema);
    await execFile('02_seed.sql', files.seed);
    await execFile('03_views.sql', files.views);

    say('--- строки в таблицах ---');
    const tables = ['bank_detail', 'employee', 'payroll', 'customer', 'film',
        'warehouse', 'film_stock', 'sale'];
    for (const t of tables) {
        const r = await one(`select count(*)::int as n from film_rental.${t}`);
        say(`  ${t.padEnd(12)} ${r[0].n}`);
    }

    say('--- объекты схемы ---');
    const obj = await one(`
        select (select count(*) from pg_constraint c
                  join pg_namespace n on n.oid = c.connamespace
                 where n.nspname = 'film_rental' and c.contype = 'f')::int as fks,
               (select count(*) from pg_class c
                  join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'film_rental' and c.relkind = 'v')::int as views,
               (select count(*) from pg_trigger t
                  join pg_class c on c.oid = t.tgrelid
                  join pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'film_rental' and not t.tgisinternal)::int as triggers,
               (select count(*) from pg_proc p
                  join pg_namespace n on n.oid = p.pronamespace
                 where n.nspname = 'film_rental')::int as functions`);
    const o = obj[0];
    say(`  внешних ключей: ${o.fks}, представлений: ${o.views}, ` +
        `триггеров: ${o.triggers}, функций: ${o.functions}`);

    say('--- целостность данных ---');
    const broken = await one(`
        select (select count(*) from film_rental.film f
                 where f.is_available is distinct from exists (
                       select 1 from film_rental.warehouse w
                        where w.film_id = f.film_id and w.stock_qty > 0))::int as availability_mismatch,
               (select count(*) from film_rental.sale s
                  join film_rental.warehouse w on w.warehouse_id = s.warehouse_id
                 where w.film_id <> s.film_id)::int as sale_wrong_warehouse,
               (select count(*) from film_rental.sale s
                 where s.consultant_id = s.employee_id)::int as consultant_eq_employee`);
    const b = broken[0];
    const integrityOk = b.availability_mismatch === 0 && b.sale_wrong_warehouse === 0 &&
        b.consultant_eq_employee === 0;
    say(`  ${integrityOk ? 'OK  ' : 'FAIL'} наличие/склад/консультант: ` +
        `расхождений ${b.availability_mismatch}, чужих складов ${b.sale_wrong_warehouse}, ` +
        `консультант = продавец ${b.consultant_eq_employee}`);
    if (!integrityOk) failures += 1;

    if (process.argv.includes('--examples')) {
        say('--- примеры запросов (каждый в транзакции с откатом) ---');
        const text = read(files.queries);
        const blocks = [];
        let cur = null;
        let expect = false;
        text.split(/\r?\n/).forEach((line) => {
            const head = /^--\s*(\d+)\.\s*(.*)$/.exec(line);
            if (head) {
                if (cur) { cur.expectError = expect; blocks.push(cur); }
                cur = { no: head[1], title: head[2].replace(/[-\s]+$/, '').trim(), sql: [] };
                expect = false;
                return;
            }
            if (/ОЖИДАЕМАЯ ОШИБКА/i.test(line)) expect = true;
            if (cur) cur.sql.push(line);
        });
        if (cur) { cur.expectError = expect; blocks.push(cur); }

        for (const block of blocks) {
            const sql = block.sql.join('\n').trim();
            if (!sql) continue;
            try {
                await db.exec('begin');
                await db.exec(sql);
                await db.exec('rollback');
                if (block.expectError) {
                    failures += 1;
                    say(`  FAIL ${block.no}. ${block.title} — ожидалась ошибка`);
                } else {
                    say(`  OK   ${block.no}. ${block.title}`);
                }
            } catch (e) {
                try { await db.exec('rollback'); } catch { /* уже откатились */ }
                const msg = String(e.message || e).split('\n')[0];
                if (block.expectError) {
                    say(`  OK   ${block.no}. ${block.title} — ошибка ожидаема: ${msg}`);
                } else {
                    failures += 1;
                    say(`  FAIL ${block.no}. ${block.title} — ${msg}`);
                }
            }
        }

        /* SQL-фрагменты из app/src/hints.js — тоже должны выполняться */
        const hintsFile = path.resolve(HERE, '..', 'src', 'hints.js');
        if (fs.existsSync(hintsFile)) {
            say('--- подсказки: SQL-фрагменты из src/hints.js ---');
            const source = read(hintsFile);
            const re = /sql:\s*'((?:[^'\\]|\\.)*)'/g;
            let match;
            let n = 0;
            while ((match = re.exec(source)) !== null) {
                const sql = match[1]
                    .replace(/\\n/g, '\n')
                    .replace(/\\'/g, "'")
                    .replace(/\\\\/g, '\\');
                n += 1;
                try {
                    await db.exec('begin');
                    await db.exec(sql);
                    await db.exec('rollback');
                    say(`  OK   подсказка #${n}`);
                } catch (e) {
                    try { await db.exec('rollback'); } catch { /* уже откатились */ }
                    failures += 1;
                    say(`  FAIL подсказка #${n} — ` + String(e.message || e).split('\n')[0]);
                }
            }
            say(`  (фрагментов: ${n})`);
        }
    }

        /* Шаблоны «Мастера запросов» — каждый должен собираться и выполняться */
        const builderFile = path.resolve(HERE, '..', 'src', 'db', 'builder.js');
        if (fs.existsSync(builderFile)) {
            say('--- мастер запросов: шаблоны из src/db/builder.js ---');
            const { QUERY_TEMPLATES, defaultValues } = await import(pathToFileURL(builderFile).href);
            for (const template of QUERY_TEMPLATES) {
                const base = defaultValues(template);
                const variants = [base];

                /* Второй вариант: последние значения всех полей — проверяем
                   и пустые, и заполненные ветки сборки SQL. */
                const alt = { ...base };
                template.fields.forEach((field) => {
                    if (field.kind === 'select' && field.options.length > 1) {
                        alt[field.name] = field.options[field.options.length - 1].value;
                    } else if (field.kind === 'number') {
                        alt[field.name] = String(field.max == null ? field.value : field.max);
                    } else if (field.kind === 'text') {
                        alt[field.name] = 'а';
                    }
                });
                variants.push(alt);

                let okCount = 0;
                for (const [index, values] of variants.entries()) {
                    let sql = '';
                    try {
                        sql = template.build(values);
                        await db.query(sql);
                        okCount += 1;
                    } catch (e) {
                        failures += 1;
                        say(`  FAIL ${template.id} (вариант ${index + 1}) — ` +
                            String(e.message || e).split('\n')[0]);
                        if (sql) say('       SQL: ' + sql.replace(/\s+/g, ' ').slice(0, 160));
                    }
                }
                if (okCount === variants.length) {
                    say(`  OK   ${template.id}: выполнены все варианты (${variants.length})`);
                }
            }
            say(`  (шаблонов: ${QUERY_TEMPLATES.length})`);
        }

        say(failures ? `--- провалов: ${failures}` : '--- всё хорошо');
} catch (e) {
    failures += 1;
    say('FATAL: ' + (e.message || String(e)));
} finally {
    await db.close();
}

process.exit(failures ? 1 : 0);
