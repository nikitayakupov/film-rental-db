import { useState } from 'react';
import Erd from '../components/Erd.jsx';
import { selectPreview } from '../db/examples.js';

/** Список всех объектов базы — второй режим страницы «Схема». */
function ObjectsView({ schema, onPick }) {
    return (
        <div className="objects">
            <h3>Таблицы ({schema.tables.length})</h3>
            {schema.tables.map((t) => (
                <div className="obj-row" key={t.name}>
                    <span>{t.name}</span>
                    <span className="muted grow">{t.comment}</span>
                    <span className="muted">{t.columns.length} кол.</span>
                    <span className="muted">{t.rows === null ? '—' : t.rows} стр.</span>
                    <button className="btn ghost small" onClick={() => onPick(selectPreview(t.name), 'query')}>
                        select
                    </button>
                </div>
            ))}

            <h3>Представления ({schema.views.length})</h3>
            {schema.views.map((v) => (
                <div className="obj-row" key={v.name}>
                    <span>{v.name}</span>
                    <span className="muted grow">{v.columns.length} колонок</span>
                    <button className="btn ghost small" onClick={() => onPick(selectPreview(v.name, 20), 'query')}>
                        select
                    </button>
                </div>
            ))}

            <h3>Триггеры ({schema.triggers.length})</h3>
            {schema.triggers.map((t) => (
                <div className="obj-row" key={t.name + t.table}>
                    <span>{t.table}</span>
                    <span className="muted grow">{t.definition}</span>
                </div>
            ))}

            <h3>Функции и процедуры ({schema.routines.length})</h3>
            {schema.routines.map((f) => (
                <div className="obj-row" key={f.name + f.args}>
                    <span>{f.name}({f.args})</span>
                    <span className="muted grow">→ {f.returns}</span>
                    <span className="muted">{f.language} · {f.kind}</span>
                </div>
            ))}

            <h3>Перечисления</h3>
            {schema.types.map((t) => (
                <div className="obj-row" key={t.name}>
                    <span>{t.name}</span>
                    <span className="muted grow">({t.labels})</span>
                </div>
            ))}
        </div>
    );
}

/** Страница «Схема БД»: диаграмма связей и список объектов. */
export default function SchemaPage({ schema, hidden, onPick }) {
    const [tab, setTab] = useState('diagram');
    const [scale, setScale] = useState(1);
    const [selected, setSelected] = useState(null);

    if (!schema) {
        return (
            <div className={'page' + (hidden ? ' hidden' : '')}>
                <div className="center">Читаю системный каталог…</div>
            </div>
        );
    }

    const table = schema.tables.find((t) => t.name === selected) || null;
    const fkCount = schema.tables.reduce((n, t) => n + t.fks.length, 0);
    const allFks = schema.tables.flatMap((t) => t.fks.map((fk) => ({ ...fk, table: t.name })));

    const zoom = (delta) => setScale((s) => Math.min(1.8, Math.max(0.5, +(s + delta).toFixed(2))));

    return (
        <div className={'page schema-page' + (hidden ? ' hidden' : '')}>
            <div className="toolbar">
                <button
                    className={'btn ghost small' + (tab === 'diagram' ? ' active' : '')}
                    onClick={() => setTab('diagram')}
                >
                    Диаграмма
                </button>
                <button
                    className={'btn ghost small' + (tab === 'objects' ? ' active' : '')}
                    onClick={() => setTab('objects')}
                >
                    Объекты БД
                </button>
                <span className="spacer" />
                {tab === 'diagram' && (
                    <>
                        <button className="btn ghost small" onClick={() => zoom(-0.1)}>−</button>
                        <span className="hint">{Math.round(scale * 100)}%</span>
                        <button className="btn ghost small" onClick={() => zoom(0.1)}>+</button>
                        <button className="btn ghost small" onClick={() => setScale(1)}>Сброс</button>
                    </>
                )}
                <span className="legend">
                    <span><i style={{ background: '#6ea8fe' }} />справочник</span>
                    <span><i style={{ background: '#37d399' }} />операции</span>
                    <span><i style={{ background: '#f5c451' }} />связка</span>
                </span>
            </div>

            {tab === 'diagram' ? (
                <>
                    <Erd
                        schema={schema}
                        scale={scale}
                        onSelect={setSelected}
                        onOpen={(name) => onPick(selectPreview(name), 'query')}
                    />
                    <div className="panels">
                        <DetailsCard table={table} onPick={onPick} />
                        <FkCard list={allFks} count={fkCount} />
                        <SummaryCard schema={schema} />
                    </div>
                </>
            ) : (
                <ObjectsView schema={schema} onPick={onPick} />
            )}
        </div>
    );
}

function DetailsCard({ table, onPick }) {
    return (
        <div className="card">
            <h4>{table ? 'Таблица ' + table.name : 'Подробности таблицы'}</h4>
            {!table && (
                <ul>
                    <li className="muted">
                        Щёлкните по таблице на диаграмме — здесь появятся её ключи,
                        ограничения и индексы. Двойной щелчок открывает таблицу в консоли.
                    </li>
                </ul>
            )}
            {table && (
                <ul>
                    {table.comment && <li className="muted">{table.comment}</li>}
                    <li>
                        колонок: <code>{table.columns.length}</code>, строк:{' '}
                        <code>{table.rows === null ? '—' : table.rows}</code>
                    </li>
                    {table.pk.length > 0 && <li>PK: <code>{table.pk.join(', ')}</code></li>}
                    {table.fks.map((fk) => (
                        <li key={fk.name}>
                            FK <code>{fk.columns.join(', ')} → {fk.refTable}.{fk.refColumns.join(', ')}</code>
                            {fk.onDelete ? ' · ON DELETE ' + fk.onDelete : ''}
                        </li>
                    ))}
                    {table.uniques.map((u) => (
                        <li key={u.name}>UNIQUE <code>{u.name}</code> (<code>{u.columns.join(', ')}</code>)</li>
                    ))}
                    {table.checks.map((c) => (
                        <li key={c.name}>
                            CHECK <code>{c.name}</code>
                            <span className="muted"> — {c.definition}</span>
                        </li>
                    ))}
                    {table.indexes.map((i) => (
                        <li key={i.name}>INDEX <code>{i.name}</code></li>
                    ))}
                    <li>
                        <button className="btn ghost small" onClick={() => onPick(selectPreview(table.name), 'query')}>
                            Открыть в консоли
                        </button>
                    </li>
                </ul>
            )}
        </div>
    );
}

function FkCard({ list, count }) {
    return (
        <div className="card">
            <h4>Связи ({count})</h4>
            <ul>
                {list.map((fk) => (
                    <li key={fk.table + fk.name}>
                        <code>{fk.table}.{fk.columns.join(',')}</code>
                        <span className="muted"> → </span>
                        <code>{fk.refTable}.{fk.refColumns.join(',')}</code>
                    </li>
                ))}
            </ul>
        </div>
    );
}

function SummaryCard({ schema }) {
    return (
        <div className="card">
            <h4>Итоги</h4>
            <ul>
                <li>таблиц: <code>{schema.tables.length}</code>, представлений: <code>{schema.views.length}</code></li>
                <li>триггеров: <code>{schema.triggers.length}</code>, функций: <code>{schema.routines.length}</code></li>
                <li>перечисления: <code>{schema.types.map((t) => t.name).join(', ') || '—'}</code></li>
                <li>всего строк в таблицах: <code>{schema.totalRows}</code></li>
            </ul>
        </div>
    );
}
