import { useCallback, useRef, useState } from 'react';
import { runSql } from '../db/client.js';
import { describeSet, formatDbError } from '../db/format.js';
import ResultGrid from '../components/ResultGrid.jsx';

const MAX_HISTORY = 10;
const WRITE_RE = /^\s*(insert|update|delete|create|drop|alter|truncate|grant|revoke|comment)\b/im;

/** Страница «Консоль запросов»: редактор SQL, выполнение, результаты, история. */
export default function QueryPage({ sql, setSql, hidden, onSchemaDirty, onOpenBuilder }) {
    const [sets, setSets] = useState([]);
    const [ms, setMs] = useState(null);
    const [error, setError] = useState('');
    const [running, setRunning] = useState(false);
    const [history, setHistory] = useState([]);
    const taRef = useRef(null);

    const execute = useCallback(async (rawInput) => {
        const text = (rawInput === undefined ? sql : rawInput).trim();
        if (!text) return;
        setRunning(true);
        setError('');
        setSets([]);
        setMs(null);
        try {
            const res = await runSql(text);
            setSets(res.sets);
            setMs(res.ms);
            setHistory((h) => [{ text, ms: res.ms, ok: true }, ...h].slice(0, MAX_HISTORY));
            if (WRITE_RE.test(text) && onSchemaDirty) onSchemaDirty();
        } catch (err) {
            setSets([]);
            setMs(null);
            setError(formatDbError(err));
            setHistory((h) => [{ text, ms: null, ok: false }, ...h].slice(0, MAX_HISTORY));
        } finally {
            setRunning(false);
        }
    }, [sql, onSchemaDirty]);

    /* Ctrl+Enter — выполнить всё или выделенный фрагмент */
    const onKeyDown = (e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            const el = taRef.current;
            const selected = el && el.selectionStart !== el.selectionEnd
                ? sql.slice(el.selectionStart, el.selectionEnd)
                : null;
            execute(selected || sql);
        }
    };

    const rowCount = sets.reduce((sum, s) => sum + ((s.rows || []).length), 0);

    return (
        <div className={'page' + (hidden ? ' hidden' : '')}>
            <div className="editor-block">
                <textarea
                    ref={taRef}
                    className="sql"
                    spellCheck="false"
                    value={sql}
                    onChange={(e) => setSql(e.target.value)}
                    onKeyDown={onKeyDown}
                    placeholder="select * from film_rental.film limit 10;"
                />
                <div className="row">
                    <button className="btn" onClick={() => execute()} disabled={running}>
                        {running ? 'Выполняю…' : '▶ Выполнить'}
                    </button>
                    <button className="btn ghost" onClick={() => setSql('')} disabled={running}>Очистить</button>
                    <span className="hint">
                        <kbd>Ctrl</kbd>+<kbd>Enter</kbd> — выполнить; выделенный текст выполняется отдельно
                    </span>
                    <span className="spacer" />
                    {ms !== null && !error && (
                        <span className="hint">
                            <span className="tag ok">{sets.length} оператор(ов)</span>{' '}
                            <span className="tag">{rowCount} строк</span>{' '}
                            <span className="tag">{ms.toFixed(1)} мс</span>
                        </span>
                    )}
                </div>
                {history.length > 0 && (
                    <div className="row">
                        <span className="hint">История:</span>
                        {history.map((h, i) => (
                            <button
                                key={i}
                                className="btn ghost small"
                                title={h.text}
                                onClick={() => setSql(h.text)}
                            >
                                {h.ok ? '✓' : '✕'} {h.text.replace(/\s+/g, ' ').slice(0, 42)}
                            </button>
                        ))}
                    </div>
                )}
                {onOpenBuilder && (
                    <div className="row builder-cta">
                        <span className="hint">
                            Не знаете, с чего начать? Откройте <b>Мастер запросов</b> — там вопросы
                            на русском языке и готовый SQL с объяснением каждой строки.
                        </span>
                        <span className="spacer" />
                        <button className="btn ghost small" onClick={onOpenBuilder}>
                            🧭 Мастер запросов
                        </button>
                    </div>
                )}
            </div>

            <div className="results">
                {error && <div className="error">{error}</div>}
                {!error && sets.length === 0 && (
                    <p className="hint">
                        Запросы выполняются в настоящем PostgreSQL (PGlite/WASM) прямо в браузере.
                        Схема <code>film_rental</code> уже в поисковом пути, поэтому писать
                        <code> film_rental.</code> необязательно.
                    </p>
                )}
                {!error && sets.map((set, i) => {
                    const d = describeSet(set, i);
                    return (
                        <div className="set" key={i}>
                            <div className="set-head">
                                <b>{d.title}</b>
                                <span className={'tag ' + d.cls}>{d.note}</span>
                            </div>
                            <ResultGrid set={set} />
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
