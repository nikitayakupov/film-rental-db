/** Таблица с результатом одного SQL-оператора + сортировка по клику. */

import { useEffect, useMemo, useState } from 'react';

/* ============================================================================
 *  Сортировка полностью на клиенте: порядок строк в ответе сервера не меняется,
 *  поэтому один и тот же результат можно пересортировать по любой колонке:
 *  по длине, по количеству слов, по дате, по числу — без повторного запроса.
 *  Клик по заголовку: по возрастанию → по убыванию → без сортировки.
 *  Shift + клик: добавить колонку вторым (третьим…) ключом сортировки.
 * ========================================================================== */

function formatValue(value) {
    if (value === null || value === undefined) return { text: 'NULL', cls: 'null' };
    if (typeof value === 'boolean') return { text: value ? 'true' : 'false', cls: value ? 'bool-t' : 'bool-f' };
    if (value instanceof Date) {
        return { text: value.toISOString().slice(0, 19).replace('T', ' '), cls: '' };
    }
    if (Array.isArray(value)) return { text: '{' + value.join(',') + '}', cls: '' };
    if (typeof value === 'object') {
        if (typeof value.toFixed === 'function') return { text: String(value), cls: 'num' };
        return { text: JSON.stringify(value), cls: '' };
    }
    if (typeof value === 'number' || typeof value === 'bigint') return { text: String(value), cls: 'num' };
    return { text: String(value), cls: '' };
}

/** NULL всегда в конце; числа и даты сравниваются как числа, строки — по-русски. */
function compareValues(a, b) {
    const aNull = a === null || a === undefined;
    const bNull = b === null || b === undefined;
    if (aNull && bNull) return 0;
    if (aNull) return 1;
    if (bNull) return -1;

    if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    if (typeof a === 'bigint' && typeof b === 'bigint') return a < b ? -1 : a > b ? 1 : 0;
    if (typeof a === 'boolean' && typeof b === 'boolean') return (a ? 1 : 0) - (b ? 1 : 0);
    if (typeof a === 'object' && typeof a.toFixed === 'function'
        && typeof b === 'object' && typeof b.toFixed === 'function') {
        return Number(a) - Number(b);
    }
    return String(a).localeCompare(String(b), 'ru', { numeric: true, sensitivity: 'base' });
}

export default function ResultGrid({ set }) {
    const fields = set.fields || [];
    const rows = set.rows || [];
    const [sort, setSort] = useState([]);

    /* Новый результат — сортировка сбрасывается. */
    useEffect(() => { setSort([]); }, [set]);

    const sortedRows = useMemo(() => {
        if (!sort.length) return rows;
        const copy = rows.slice();
        copy.sort((rowA, rowB) => {
            for (const key of sort) {
                const res = compareValues(rowA[key.name], rowB[key.name]);
                if (res !== 0) return key.dir === 'desc' ? -res : res;
            }
            return 0;
        });
        return copy;
    }, [rows, sort]);

    const toggleSort = (name, additive) => {
        setSort((prev) => {
            const current = prev.find((s) => s.name === name);
            const nextDir = !current ? 'asc' : current.dir === 'asc' ? 'desc' : null;
            const rest = prev.filter((s) => s.name !== name);
            if (!additive) return nextDir ? [{ name, dir: nextDir }] : [];
            return nextDir ? [...rest, { name, dir: nextDir }] : rest;
        });
    };

    if (!rows.length) {
        const affected = set.affectedRows === undefined ? 0 : set.affectedRows;
        return <div className="hint">Строк не возвращено. Затронуто строк: {affected}.</div>;
    }

    if (!fields.length) {
        return <div className="hint">Результат без описания колонок: {JSON.stringify(rows)}</div>;
    }

    return (
        <>
            {sort.length > 0 && (
                <div className="sortbar">
                    <span className="hint">Сортировка:</span>
                    {sort.map((s, i) => (
                        <button
                            key={s.name}
                            className="btn ghost small"
                            title="Убрать этот ключ сортировки"
                            onClick={() => toggleSort(s.name, true)}
                        >
                            {i + 1}. {s.name} {s.dir === 'asc' ? '▲' : '▼'}
                        </button>
                    ))}
                    <button className="btn ghost small" onClick={() => setSort([])}>сбросить</button>
                </div>
            )}
            <table className="grid">
                <thead>
                    <tr>
                        {fields.map((f) => {
                            const idx = sort.findIndex((s) => s.name === f.name);
                            const active = idx >= 0 ? sort[idx] : null;
                            return (
                                <th
                                    key={f.name}
                                    className={'sortable' + (active ? ' sorted' : '')}
                                    onClick={(e) => toggleSort(f.name, e.shiftKey)}
                                    title="Клик — сортировать по колонке, Shift+клик — ещё один ключ"
                                >
                                    {f.name}
                                    {active && (
                                        <span className="sort-mark">
                                            {active.dir === 'asc' ? '▲' : '▼'}{sort.length > 1 ? idx + 1 : ''}
                                        </span>
                                    )}
                                </th>
                            );
                        })}
                    </tr>
                </thead>
                <tbody>
                    {sortedRows.map((row, i) => (
                        <tr key={i}>
                            {fields.map((f) => {
                                const v = formatValue(row[f.name]);
                                return <td key={f.name} className={v.cls}>{v.text}</td>;
                            })}
                        </tr>
                    ))}
                </tbody>
            </table>
        </>
    );
}
