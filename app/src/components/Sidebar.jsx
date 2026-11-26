import { EXAMPLES, selectPreview } from '../db/examples.js';
import { SOURCES } from '../db/client.js';

/** Боковая панель: таблицы, представления, готовые примеры запросов. */
export default function Sidebar({ schema, onPick, onReset, busy }) {
    const tables = schema ? schema.tables : [];
    const views = schema ? schema.views : [];

    return (
        <aside className="sidebar">
            <h3>Таблицы ({tables.length})</h3>
            {tables.map((t) => (
                <button
                    key={t.name}
                    className="side-item"
                    title={t.comment || t.name}
                    onClick={() => onPick(selectPreview(t.name), 'query')}
                >
                    <span className="lbl">{t.name}</span>
                    <span className="cnt">{t.rows === null ? '—' : t.rows}</span>
                </button>
            ))}

            {views.length > 0 && (
                <>
                    <h3>Представления ({views.length})</h3>
                    {views.map((v) => (
                        <button
                            key={v.name}
                            className="side-item"
                            title={'select * from ' + v.name}
                            onClick={() => onPick(selectPreview(v.name), 'query')}
                        >
                            <span className="lbl">{v.name}</span>
                        </button>
                    ))}
                </>
            )}

            <h3>Примеры ({EXAMPLES.length})</h3>
            {EXAMPLES.map((ex) => (
                <button
                    key={ex.title}
                    className="side-item"
                    title={ex.title}
                    onClick={() => onPick(ex.sql, 'query')}
                >
                    <span className="lbl">{ex.title}</span>
                </button>
            ))}

            <h3>База данных</h3>
            <button className="btn ghost small" onClick={onReset} disabled={busy}>
                {busy ? 'Пересоздаю…' : 'Пересоздать БД'}
            </button>

            <h3>SQL-скрипты</h3>
            {SOURCES.map((s) => (
                <div key={s.path} className="hint" title={s.role} style={{ padding: '3px 8px' }}>
                    {s.path}
                </div>
            ))}
        </aside>
    );
}
