/* ============================================================================
 *  examples.js — готовые примеры запросов.
 *
 *  Они не написаны руками в JS, а вырезаны из настоящего файла
 *  postgres/04_queries.sql по маркерам «-- 1. Название ---».
 *  Поэтому список примеров всегда соответствует SQL в репозитории.
 * ========================================================================== */

import queriesSql from '../../../postgres/04_queries.sql?raw';

export function splitExamples(text) {
    const lines = String(text).split(/\r?\n/);
    const blocks = [];
    let title = null;
    let body = [];

    const flush = () => {
        if (!title) return;
        const sql = body.join('\n').trim();
        if (sql && /[a-zA-Z]/.test(sql)) blocks.push({ title, sql });
        body = [];
    };

    lines.forEach((line) => {
        const head = /^--\s*(\d+)\.\s*(.*)$/.exec(line);
        if (head) {
            flush();
            title = (head[1] + '. ' + head[2]).replace(/[-\s]+$/, '').trim();
            return;
        }
        if (title === null) return;
        body.push(line);
    });
    flush();

    return blocks;
}

export const EXAMPLES = splitExamples(queriesSql);

/** Запрос «показать таблицу» для боковой панели и страницы схемы. */
export function selectPreview(tableName, limit = 50) {
    return `select *\n  from film_rental.${tableName}\n limit ${limit};`;
}
