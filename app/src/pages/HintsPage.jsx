import { useMemo, useState } from 'react';
import { HINTS } from '../hints.js';

/* ============================================================================
 *  HintsPage.jsx — страница «Подсказки»: шпаргалка по SQL для этой базы.
 *  Любой фрагмент можно вставить в консоль одной кнопкой (или скопировать).
 * ========================================================================== */

export default function HintsPage({ hidden, onPick }) {
    const [query, setQuery] = useState('');
    const [active, setActive] = useState('all');
    const [copied, setCopied] = useState('');

    const sections = useMemo(() => {
        const needle = query.trim().toLowerCase();
        return HINTS
            .filter((section) => active === 'all' || section.id === active)
            .map((section) => ({
                ...section,
                items: section.items.filter((item) => {
                    if (!needle) return true;
                    const haystack = (item.title + ' ' + item.text + ' ' + (item.sql || '')).toLowerCase();
                    return haystack.includes(needle);
                })
            }))
            .filter((section) => section.items.length > 0);
    }, [query, active]);

    const total = sections.reduce((sum, section) => sum + section.items.length, 0);

    const copy = async (item) => {
        try {
            await navigator.clipboard.writeText(item.sql);
            setCopied(item.title);
            setTimeout(() => setCopied(''), 1500);
        } catch (e) {
            setCopied('');
        }
    };

    return (
        <div className={'page' + (hidden ? ' hidden' : '')}>
            <div className="editor-block">
                <div className="row" style={{ marginTop: 0 }}>
                    <input
                        className="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Поиск: сортировка, слова в названии, NULL, самоссылка, триггер…"
                    />
                    <span className="hint">найдено: {total}</span>
                    {query && <button className="btn ghost small" onClick={() => setQuery('')}>очистить</button>}
                </div>
                <div className="row">
                    <button
                        className={'btn ghost small' + (active === 'all' ? ' active' : '')}
                        onClick={() => setActive('all')}
                    >
                        Все разделы
                    </button>
                    {HINTS.map((section) => (
                        <button
                            key={section.id}
                            className={'btn ghost small' + (active === section.id ? ' active' : '')}
                            onClick={() => setActive(section.id)}
                        >
                            {section.icon} {section.title}
                        </button>
                    ))}
                </div>
            </div>

            <div className="results">
                <p className="hint">
                    Подсказки соответствуют этой базе: имена таблиц и колонок настоящие,
                    каждый фрагмент можно выполнить как есть.
                </p>

                {sections.map((section) => (
                    <div className="hint-section" key={section.id}>
                        <h3>{section.icon} {section.title}</h3>
                        <div className="hint-grid">
                            {section.items.map((item) => (
                                <article className="hint-card" key={item.title}>
                                    <h4>{item.title}</h4>
                                    <p>{item.text}</p>
                                    {item.sql && <pre className="hint-sql">{item.sql}</pre>}
                                    {item.sql && (
                                        <div className="row">
                                            <button className="btn small" onClick={() => onPick(item.sql)}>
                                                Вставить в консоль
                                            </button>
                                            <button className="btn ghost small" onClick={() => copy(item)}>
                                                {copied === item.title ? '✓ скопировано' : 'Копировать'}
                                            </button>
                                        </div>
                                    )}
                                </article>
                            ))}
                        </div>
                    </div>
                ))}

                {total === 0 && (
                    <p className="hint">Ничего не нашлось — попробуйте другой запрос или раздел «Все разделы».</p>
                )}
            </div>
        </div>
    );
}
