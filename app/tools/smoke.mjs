/* ============================================================================
 *  smoke.mjs — автопроверка приложения в настоящем браузере (puppeteer-core).
 *
 *  Запуск:  node tools/smoke.mjs            (нужен запущенный vite preview/dev)
 *  Переменные: APP_URL, CHROME_PATH, OUT_DIR
 * ========================================================================== */

import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';

const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const APP_URL = process.env.APP_URL || 'http://127.0.0.1:4173/';
const OUT_DIR = process.env.OUT_DIR || process.cwd();

const problems = [];
const checks = [];

function check(name, ok, info) {
    checks.push({ name, ok, info: info === undefined ? '' : info });
    console.log((ok ? 'OK   ' : 'FAIL ') + name + (info ? ' — ' + info : ''));
}

async function runQuery(page, sql) {
    await page.click('textarea.sql');
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyA');
    await page.keyboard.up('Control');
    await page.keyboard.type(sql);
    await page.keyboard.down('Control');
    await page.keyboard.press('Enter');
    await page.keyboard.up('Control');
    await page.waitForFunction(
        () => document.querySelector('.results table.grid, .results .set, .results .error'),
        { timeout: 120000 }
    );
    return page.evaluate(() => {
        const err = document.querySelector('.results .error');
        if (err) return { ok: false, error: err.textContent.trim() };
        const heads = [...document.querySelectorAll('.results table.grid thead th')].map((th) => th.textContent);
        const all = [...document.querySelectorAll('.results table.grid tbody tr')];
        const rows = all.slice(0, 3).map((tr) => [...tr.children].map((td) => td.textContent));
        return { ok: true, heads, count: all.length, rows };
    });
}

const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    defaultViewport: { width: 1680, height: 1050 }
});

try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') problems.push('console.error: ' + m.text()); });

    await page.goto(APP_URL, { waitUntil: 'load', timeout: 90000 });
    await page.waitForSelector('.sidebar .side-item .cnt', { timeout: 240000 });

    const status = await page.$eval('.status', (el) => el.textContent.trim());
    const tables = await page.$$eval('.sidebar .side-item .cnt', (els) => els.length);
    check('база запущена: ' + status, /PostgreSQL/.test(status));
    check('боковая панель: таблиц в списке', tables === 8, 'найдено: ' + tables);

    const count = await runQuery(page, 'select count(*)::int as films from film;');
    check('select count(*) from film', count.ok && count.rows[0][0] === '1000',
        count.ok ? JSON.stringify(count.rows) : count.error);

    const completeness = await runQuery(
        page,
        `select (select count(*) from customer)::int as customers,
                (select count(distinct genre) from film)::int as genres,
                (select count(*) from sale)::int as sales,
                (select count(*) from customer c
                  where not exists (select 1 from sale s where s.customer_id = c.customer_id))::int as customers_without_sales;`
    );
    const complete = completeness.ok ? completeness.rows[0] : [];
    check('данные: 1000 покупателей, 15 жанров, 2400 продаж',
        completeness.ok && complete[0] === '1000' && complete[1] === '15' &&
        complete[2] === '2400' && complete[3] === '0',
        completeness.ok ? JSON.stringify(complete) : completeness.error);

    const genreStats = await runQuery(
        page,
        'select count(*)::int as n from v_genre_stats where sales_count = 0;'
    );
    check('v_genre_stats: у каждого жанра есть продажи',
        genreStats.ok && genreStats.rows[0][0] === '0',
        genreStats.ok ? 'жанров без продаж: ' + genreStats.rows[0][0] : genreStats.error);

    const catalog = await runQuery(
        page,
        'select film_id, title, genre, stock_total, is_available from v_film_catalog order by imdb_rating desc limit 5;'
    );
    check('представление v_film_catalog', catalog.ok && catalog.count === 5,
        catalog.ok ? catalog.heads.join(', ') + ' — строк: ' + catalog.count : catalog.error);
    await page.screenshot({ path: path.join(OUT_DIR, 'shot-query.png') });

    const ins = await runQuery(
        page,
        'insert into sale (customer_id, employee_id, film_id) values (1, 1, 4)\nreturning sale_id, film_title, is_available;'
    );
    check('INSERT + триггеры (списание со склада)', ins.ok, ins.ok ? JSON.stringify(ins.rows) : ins.error);

    const bad = await runQuery(page, 'insert into sale (customer_id, employee_id, film_id) values (1, 1, 7);');
    check('ошибка триггера при остатке 0', !bad.ok && /отсутствует на складе/.test(bad.error || ''),
        bad.ok ? 'ошибка не возникла' : (bad.error || '').split('\n')[0]);

    // --- «Мастер запросов»: карточки, сборка SQL и выполнение ---
    await page.click('.tabs button:nth-child(2)');
    await page.waitForFunction(() => document.querySelectorAll('.builder-page .builder-card').length > 0, { timeout: 30000 });
    const builder = await page.evaluate(() => ({
        cards: document.querySelectorAll('.builder-page .builder-card').length,
        fields: document.querySelectorAll('.builder-page .builder-field').length
    }));
    check('мастер: карточки вопросов', builder.cards >= 8, 'карточек: ' + builder.cards);
    check('мастер: поля выбранного вопроса', builder.fields >= 1, 'полей: ' + builder.fields);

    await page.click('[data-template="top-grossing"]');
    await page.waitForFunction(
        () => /box_office/.test((document.querySelector('.builder-sql .builder-code') || {}).textContent || ''),
        { timeout: 10000 }
    );
    const topSql = await page.$eval('.builder-sql .builder-code', (el) => el.textContent);
    check('мастер: SQL для «самого кассового»', /order by box_office desc/i.test(topSql), topSql.split('\n')[0]);

    await page.click('.builder-sql .btn');
    await page.waitForFunction(
        () => document.querySelector('.builder-results table.grid, .builder-results .error'),
        { timeout: 120000 }
    );
    const builderResult = await page.evaluate(() => {
        const err = document.querySelector('.builder-results .error');
        if (err) return { ok: false, error: err.textContent.trim() };
        const first = document.querySelector('.builder-results table.grid tbody tr');
        const heads = [...document.querySelectorAll('.builder-results table.grid thead th')].map((th) => th.textContent);
        return {
            ok: true,
            heads,
            first: first ? [...first.children].map((td) => td.textContent) : []
        };
    });
    check('мастер: «самый кассовый» = Аватар',
        builderResult.ok && builderResult.first.includes('Аватар'),
        builderResult.ok ? JSON.stringify(builderResult.first) : builderResult.error);

    await page.click('[data-template="top-per-genre"]');
    await page.waitForFunction(
        () => /row_number\(\)/i.test((document.querySelector('.builder-sql .builder-code') || {}).textContent || ''),
        { timeout: 10000 }
    );
    const changed = await page.$eval('.builder-sql .builder-code', (el) => el.textContent);
    check('мастер: смена вопроса пересобирает SQL', /row_number\(\)/i.test(changed), changed.split('\n')[0]);
    await page.screenshot({ path: path.join(OUT_DIR, 'shot-builder.png') });

    await page.click('.tabs button:nth-child(3)');
    await page.waitForFunction(() => document.querySelectorAll('.diagram-wrap svg g.tbl').length > 0, { timeout: 60000 });
    const svgInfo = await page.evaluate(() => ({
        boxes: document.querySelectorAll('.diagram-wrap svg g.tbl').length,
        edges: document.querySelectorAll('.diagram-wrap svg path[marker-end]').length,
        cards: document.querySelectorAll('.panels .card').length
    }));
    check('диаграмма: ' + svgInfo.boxes + ' таблиц, ' + svgInfo.edges + ' связей',
        svgInfo.boxes >= 8 && svgInfo.edges >= 7);

    await page.click('.diagram-wrap svg g.tbl');
    await page.waitForFunction(
        () => document.querySelector('.panels .card ul li') !== null,
        { timeout: 20000 }
    );
    const details = await page.$eval('.panels .card h4', (el) => el.textContent.trim());
    check('карточка подробностей', /Таблица/.test(details), details);

    await page.screenshot({ path: path.join(OUT_DIR, 'shot-schema.png') });

    await page.click('.toolbar button:nth-child(2)');
    await page.waitForFunction(() => document.querySelectorAll('.objects .obj-row').length > 20, { timeout: 20000 });
    const objects = await page.$$eval('.objects h3', (els) => els.map((e) => e.textContent.trim()));
    check('список объектов', objects.length >= 5, objects.join(' | '));

    // --- пересоздание БД по скриптам postgres/*.sql ---
    await page.click('.tabs button:nth-child(1)');
    await runQuery(page, 'update customer set bonus_points = 999 where customer_id = 1 returning bonus_points;');
    await page.click('.sidebar .btn');
    await page.waitForFunction(() => !document.querySelector('.sidebar .btn').disabled, { timeout: 240000 });
    const afterReset = await runQuery(page, 'select count(*)::int as n from sale;');
    check('пересоздание БД сбрасывает изменения',
        afterReset.ok && afterReset.rows[0][0] === '2400',
        afterReset.ok ? 'продаж: ' + afterReset.rows[0][0] : afterReset.error);

    // --- данные должны сохраняться в IndexedDB между перезагрузками ---
    await runQuery(page, 'update customer set bonus_points = 999 where customer_id = 1 returning bonus_points;');
    await page.reload({ waitUntil: 'load', timeout: 90000 });
    await page.waitForSelector('.sidebar .side-item .cnt', { timeout: 240000 });
    const persisted = await runQuery(page, 'select bonus_points::int as bp from customer where customer_id = 1;');
    check('данные пережили перезагрузку (IndexedDB)',
        persisted.ok && persisted.rows[0][0] === '999',
        persisted.ok ? 'bonus_points = ' + persisted.rows[0][0] : persisted.error);
} catch (e) {
    problems.push('fatal: ' + e.message);
    console.log('FATAL: ' + e.message);
} finally {
    await browser.close();
}

const failed = checks.filter((c) => !c.ok);
const report = { checks, problems, failed: failed.length };
fs.writeFileSync(path.join(OUT_DIR, 'smoke-report.json'), JSON.stringify(report, null, 2), 'utf8');
console.log('---');
console.log('проверок: ' + checks.length + ', провалено: ' + failed.length + ', ошибок страницы: ' + problems.length);
problems.forEach((p) => console.log('! ' + p));
process.exit(failed.length || problems.length ? 1 : 0);
