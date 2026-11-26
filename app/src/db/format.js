/* ============================================================================
 *  format.js — общее форматирование результатов и ошибок PGlite.
 *  Используется консолью запросов и «Мастером запросов», чтобы ответы
 *  выглядели одинаково.
 * ========================================================================== */

export function formatDbError(err) {
    const lines = [err.message || String(err)];
    if (err.detail) lines.push('DETAIL: ' + err.detail);
    if (err.hint) lines.push('HINT: ' + err.hint);
    if (err.position) lines.push('POSITION: ' + err.position);
    return lines.join('\n');
}

export function describeSet(set, index) {
    const rows = set.rows || [];
    if (rows.length) {
        return { title: 'Результат ' + (index + 1), note: rows.length + ' строк', cls: 'ok' };
    }
    const affected = set.affectedRows === undefined ? 0 : set.affectedRows;
    return { title: 'Оператор ' + (index + 1), note: 'изменено строк: ' + affected, cls: '' };
}
