import { useMemo, useState } from 'react';

/* ============================================================================
 *  Erd.jsx — ER-диаграмма, построенная по данным системного каталога.
 *  Раскладка: колонки = «глубина» таблицы в графе внешних ключей
 *  (0 — независимые справочники, дальше — зависимые таблицы).
 * ========================================================================== */

const HEAD_H = 32;
const ROW_H = 19;
const PAD = 14;
const GAP_X = 96;
const GAP_Y = 30;
const MAX_COL_H = 880;
const MARGIN = 26;

const LOOKUP = '#6ea8fe';
const CORE = '#37d399';
const LINK = '#f5c451';

function colorOf(t) {
    if (!t.fks.length) return LOOKUP;
    if (t.fks.length >= 2) return LINK;
    return CORE;
}

function measure(t) {
    let nameW = 0;
    let typeW = 0;
    t.columns.forEach((c) => {
        nameW = Math.max(nameW, c.name.length);
        typeW = Math.max(typeW, String(c.type).length);
    });
    return {
        w: Math.max(250, Math.min(430, Math.round(66 + nameW * 7.4 + typeW * 6.6))),
        h: HEAD_H + t.columns.length * ROW_H + PAD
    };
}

export function buildLayout(schema) {
    const tables = schema.tables;
    const map = new Map(tables.map((t) => [t.name, t]));
    const depth = new Map();

    const calc = (name, stack) => {
        if (depth.has(name)) return depth.get(name);
        if (stack.includes(name)) return 0;
        const t = map.get(name);
        if (!t) return 0;
        let d = 0;
        t.fks.forEach((fk) => {
            /* ссылка таблицы на саму себя не увеличивает «уровень» */
            if (fk.refTable === name) return;
            if (map.has(fk.refTable)) d = Math.max(d, calc(fk.refTable, [...stack, name]) + 1);
        });
        depth.set(name, d);
        return d;
    };
    tables.forEach((t) => calc(t.name, []));

    const maxLevel = tables.reduce((m, t) => Math.max(m, depth.get(t.name) || 0), 0);
    const columns = [];
    for (let level = 0; level <= maxLevel; level += 1) {
        const names = tables.filter((t) => (depth.get(t.name) || 0) === level)
            .map((t) => t.name).sort();
        let chunk = [];
        let height = 0;
        names.forEach((name) => {
            const m = measure(map.get(name));
            if (chunk.length && height + m.h > MAX_COL_H) {
                columns.push({ level, items: chunk });
                chunk = [];
                height = 0;
            }
            chunk.push(name);
            height += m.h + GAP_Y;
        });
        if (chunk.length) columns.push({ level, items: chunk });
    }

    const pos = {};
    let x = MARGIN;
    let maxY = 0;
    columns.forEach((col) => {
        const width = col.items.reduce((w, n) => Math.max(w, measure(map.get(n)).w), 0);
        let y = MARGIN + 28;
        col.items.forEach((name) => {
            const m = measure(map.get(name));
            pos[name] = { x, y, w: width, h: m.h, level: col.level };
            y += m.h + GAP_Y;
        });
        maxY = Math.max(maxY, y);
        col.x = x;
        x += width + GAP_X;
    });

    return { pos, columns, width: x - GAP_X + MARGIN, height: maxY + MARGIN, map };
}

function levelLabel(level) {
    if (level === 0) return 'УРОВЕНЬ 0 · СПРАВОЧНИКИ';
    if (level === 1) return 'УРОВЕНЬ 1 · ОПЕРАЦИИ И СКЛАД';
    return 'УРОВЕНЬ ' + level + ' · СВЯЗАННЫЕ ТАБЛИЦЫ';
}

function rowCenter(pos, t, columnName) {
    const idx = Math.max(0, t.columns.findIndex((c) => c.name === columnName));
    return pos.y + HEAD_H + idx * ROW_H + ROW_H / 2;
}

function Box({ table, p, hovered, related, onHover, onSelect, onOpen }) {
    const color = colorOf(table);
    const rows = [];

    table.columns.forEach((c, i) => {
        const y = p.y + HEAD_H + i * ROW_H;
        const cy = y + ROW_H / 2 + 4;
        const isPk = table.pk.includes(c.name);
        const isFk = table.fks.some((f) => f.columns.length === 1 && f.columns[0] === c.name);
        rows.push(
            <g key={c.name}>
                {i > 0 && (
                    <line x1={p.x + 1} y1={y} x2={p.x + p.w - 1} y2={y} stroke="#1f2735" strokeWidth="1" />
                )}
                {isPk && <text x={p.x + 10} y={cy} fill="#f5c451" fontSize="9.5" fontWeight="700">PK</text>}
                {!isPk && isFk && <text x={p.x + 10} y={cy} fill={LOOKUP} fontSize="9.5" fontWeight="700">FK</text>}
                <text x={p.x + 34} y={cy} fill="#dfe6f2" fontSize="12">{c.name}</text>
                <text x={p.x + p.w - 10} y={cy} fill="#8390a6" fontSize="11" textAnchor="end">{c.type}</text>
            </g>
        );
    });

    return (
        <g
            className={'tbl' + (hovered ? ' hl' : '')}
            onMouseEnter={() => onHover(table.name)}
            onClick={() => onSelect(table.name)}
            onDoubleClick={() => onOpen && onOpen(table.name)}
            style={{ cursor: 'pointer', opacity: related && !related.has(table.name) ? 0.22 : 1 }}
        >
            <rect
                x={p.x} y={p.y} width={p.w} height={p.h} rx="10"
                fill="#151b26" stroke={color} strokeOpacity="0.55" strokeWidth="1.2"
            />
            <path
                d={`M${p.x} ${p.y + 10} q0,-10 10,-10 h${p.w - 20} q10,0 10,10 v${HEAD_H - 10} h-${p.w} z`}
                fill={color} fillOpacity="0.18"
            />
            <text x={p.x + 12} y={p.y + 21} fill={color} fontSize="13" fontWeight="700">{table.name}</text>
            <text x={p.x + p.w - 12} y={p.y + 21} fill={color} fillOpacity="0.75" fontSize="11" textAnchor="end">
                {table.columns.length} кол.
            </text>
            {rows}
        </g>
    );
}

/** Сама диаграмма: связи, таблицы, подсветка и масштаб. */
export default function Erd({ schema, scale, onSelect, onOpen }) {
    const [hovered, setHovered] = useState(null);
    const layout = useMemo(() => buildLayout(schema), [schema]);
    const { pos, columns, width, height, map } = layout;

    const related = useMemo(() => {
        if (!hovered) return null;
        const set = new Set([hovered]);
        const t = map.get(hovered);
        if (t) t.fks.forEach((fk) => set.add(fk.refTable));
        map.forEach((other) => other.fks.forEach((fk) => { if (fk.refTable === hovered) set.add(other.name); }));
        return set;
    }, [hovered, map]);

    const edges = [];

    /* Сколько ключей соединяет каждую пару таблиц: чтобы несколько стрелок
       между одними и теми же таблицами не сливались в одну линию. */
    const pairKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
    const pairTotal = new Map();
    map.forEach((t) => {
        t.fks.forEach((fk) => {
            const k = pairKey(t.name, fk.refTable);
            pairTotal.set(k, (pairTotal.get(k) || 0) + 1);
        });
    });
    const pairSeen = new Map();

    map.forEach((t) => {
        t.fks.forEach((fk) => {
            const from = pos[t.name];
            const to = pos[fk.refTable];
            if (!from || !to) return;

            const k = pairKey(t.name, fk.refTable);
            const total = pairTotal.get(k) || 1;
            const idx = pairSeen.get(k) || 0;
            pairSeen.set(k, idx + 1);
            const shift = (idx - (total - 1) / 2) * 12;
            const active = hovered && (t.name === hovered || fk.refTable === hovered);

            if (t.name === fk.refTable) {
                /* Самоссылка (customer.referrer_id, employee.manager_id):
                   рисуем петлю справа от таблицы. */
                const x = from.x + from.w;
                const yA = rowCenter(from, t, fk.columns[0]);
                const yB = rowCenter(from, t, fk.refColumns[0]);
                const top = Math.min(yA, yB);
                const bottom = Math.max(yA, yB);
                const bulge = 34 + idx * 18;

                edges.push(
                    <path
                        key={t.name + '->' + fk.refTable + ':' + fk.name}
                        d={`M${x},${top} C${x + bulge},${top - 10} ${x + bulge},${bottom + 10} ${x},${bottom}`}
                        fill="none"
                        stroke={active ? '#6ea8fe' : '#39445a'}
                        strokeWidth={active ? 2.4 : 1.4}
                        opacity={hovered && !active ? 0.1 : 1}
                        markerEnd="url(#erd-arrow)"
                    />
                );
                return;
            }

            const y1 = rowCenter(from, t, fk.columns[0]) + shift;
            const y2 = rowCenter(to, map.get(fk.refTable), fk.refColumns[0]) + shift;
            const toRight = to.x > from.x;
            const x1 = toRight ? from.x + from.w : from.x;
            const x2 = toRight ? to.x : to.x + to.w;
            const dx = Math.max(48, Math.abs(x2 - x1) * 0.45);
            const c1 = toRight ? x1 + dx : x1 - dx;
            const c2 = toRight ? x2 - dx : x2 + dx;

            edges.push(
                <path
                    key={t.name + '->' + fk.refTable + ':' + fk.name}
                    d={`M${x1},${y1} C${c1},${y1} ${c2},${y2} ${x2},${y2}`}
                    fill="none"
                    stroke={active ? '#6ea8fe' : '#39445a'}
                    strokeWidth={active ? 2.4 : 1.4}
                    opacity={hovered && !active ? 0.1 : 1}
                    markerEnd="url(#erd-arrow)"
                />
            );
        });
    });

    const levelCaptions = [];
    const seen = new Set();
    columns.forEach((col) => {
        if (seen.has(col.level)) return;
        seen.add(col.level);
        levelCaptions.push(
            <text key={col.level} x={col.x} y={28} fill="#5f6b7f" fontSize="11" letterSpacing="1.4">
                {levelLabel(col.level)}
            </text>
        );
    });

    return (
        <div className="diagram-wrap" onMouseLeave={() => setHovered(null)}>
            <svg
                width={width}
                height={height}
                viewBox={`0 0 ${width} ${height}`}
                style={{ transform: `scale(${scale})` }}
            >
                <defs>
                    <marker id="erd-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                        <path d="M0,0 L10,5 L0,10 z" fill="#5d6b84" />
                    </marker>
                </defs>
                <rect x="0" y="0" width={width} height={height} fill="#0b0e14" />
                {levelCaptions}
                {edges}
                {map.size > 0 && Array.from(map.values()).map((t) => (
                    <Box
                        key={t.name}
                        table={t}
                        p={pos[t.name]}
                        hovered={hovered === t.name}
                        related={related}
                        onHover={setHovered}
                        onSelect={onSelect}
                        onOpen={onOpen}
                    />
                ))}
            </svg>
        </div>
    );
}
