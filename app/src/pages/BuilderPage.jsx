import { useEffect, useMemo, useState } from 'react';
import { runSql } from '../db/client.js';
import { QUERY_TEMPLATES, defaultValues } from '../db/builder.js';
import { describeSet, formatDbError } from '../db/format.js';
import ResultGrid from '../components/ResultGrid.jsx';

/* ============================================================================
 *  BuilderPage.jsx — «Мастер запросов».
 *
 *  Слева — вопросы на русском языке, справа — 1–3 параметра, готовый SQL,
 *  построчное объяснение и кнопки «выполнить здесь» / «открыть в консоли».
 *  Так новичок видит связь между своим вопросом и настоящим запросом.
 * ========================================================================== */

function Field({ field, value, onChange, id }) {
    return (
        <label className="builder-field" htmlFor={id}>
            <span className="builder-field-label">{field.label}</span>
            {field.kind === 'select' ? (
                <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
                    {field.options.map((option) => (
                        <option key={option.value} value={option.value}>
                            {option.label}
                        </option>
                    ))}
                </select>
            ) : (
                <input
                    id={id}
                    type={field.kind === 'number' ? 'number' : 'text'}
                    value={value}
                    min={field.min}
                    max={field.max}
                    step={field.step}
                    onChange={(e) => onChange(e.target.value)}
                />
            )}
            {field.hint && <span className="builder-field-hint">{field.hint}</span>}
        </label>
    );
}

export default function BuilderPage({ hidden, onPick }) {
    const [activeId, setActiveId] = useState(QUERY_TEMPLATES[0].id);
    const active = QUERY_TEMPLATES.find((template) => template.id === activeId) || QUERY_TEMPLATES[0];
    const [values, setValues] = useState(() => defaultValues(active));
    const [sets, setSets] = useState([]);
    const [ms, setMs] = useState(null);
    const [error, setError] = useState('');
    const [running, setRunning] = useState(false);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        setValues(defaultValues(active));
        setSets([]);
        setMs(null);
        setError('');
        setCopied(false);
        /* eslint-disable-next-line react-hooks/exhaustive-deps */
    }, [activeId]);

    const sql = useMemo(() => {
        try {
            return active.build(values);
        } catch (e) {
            return '-- Не удалось собрать запрос: ' + (e.message || String(e));
        }
    }, [active, values]);

    const change = (name, value) => {
        setValues((previous) => ({ ...previous, [name]: value }));
        setCopied(false);
    };

    const reset = () => {
        setValues(defaultValues(active));
        setSets([]);
        setError('');
    };

    const execute = async () => {
        setRunning(true);
        setError('');
        setSets([]);
        setMs(null);
        try {
            const result = await runSql(sql);
            setSets(result.sets);
            setMs(result.ms);
        } catch (e) {
            setError(formatDbError(e));
        } finally {
            setRunning(false);
        }
    };

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(sql);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch (e) {
            setCopied(false);
        }
    };

    return (
        <div className={'page builder-page' + (hidden ? ' hidden' : '')}>
            <div className="builder-intro">
                <div>
                    <h2>🧭 Мастер запросов</h2>
                    <p>
                        Выберите вопрос слева, ответьте на пару уточнений — мастер соберёт SQL
                        и объяснит каждую строку. Ничего печатать не нужно.
                    </p>
                </div>
                <div className="builder-skeleton" aria-label="Из чего состоит SQL-запрос">
                    <code>select</code><span>что показать</span>
                    <code>from</code><span>откуда</span>
                    <code>where</code><span>какие строки</span>
                    <code>order by</code><span>в каком порядке</span>
                    <code>limit</code><span>сколько строк</span>
                </div>
            </div>

            <div className="builder-layout">
                <aside className="builder-list">
                    <h3>Готовые вопросы ({QUERY_TEMPLATES.length})</h3>
                    {QUERY_TEMPLATES.map((template) => (
                        <button
                            key={template.id}
                            data-template={template.id}
                            className={'builder-card' + (template.id === active.id ? ' active' : '')}
                            onClick={() => setActiveId(template.id)}
                            title={template.description}
                        >
                            <span className="builder-card-icon">{template.icon}</span>
                            <span className="builder-card-text">
                                <b>{template.title}</b>
                                <small>{template.question}</small>
                            </span>
                        </button>
                    ))}
                </aside>

                <section className="builder-work">
                    <div className="builder-head">
                        <span className="builder-head-icon">{active.icon}</span>
                        <div>
                            <h3>{active.title}</h3>
                            <p className="builder-question">{active.question}</p>
                            <p className="hint">{active.description}</p>
                        </div>
                    </div>

                    {active.fields.length > 0 && (
                        <div className="builder-form">
                            {active.fields.map((field) => (
                                <Field
                                    key={field.name}
                                    id={'builder-' + active.id + '-' + field.name}
                                    field={field}
                                    value={values[field.name] ?? ''}
                                    onChange={(value) => change(field.name, value)}
                                />
                            ))}
                            <button className="btn ghost small builder-reset" onClick={reset}>
                                Сбросить ответы
                            </button>
                        </div>
                    )}

                    <div className="builder-sql">
                        <div className="set-head">
                            <b>Готовый SQL</b>
                            <span className="tag ok">настоящий PostgreSQL</span>
                        </div>
                        <pre className="builder-code">{sql}</pre>
                        <div className="row">
                            <button className="btn" onClick={execute} disabled={running}>
                                {running ? 'Выполняю…' : '▶ Выполнить здесь'}
                            </button>
                            <button className="btn ghost" onClick={() => onPick(sql)}>
                                Открыть в консоли
                            </button>
                            <button className="btn ghost" onClick={copy}>
                                {copied ? '✓ скопировано' : 'Копировать SQL'}
                            </button>
                            {ms !== null && !error && (
                                <span className="hint">
                                    <span className="tag">{ms.toFixed(1)} мс</span>
                                </span>
                            )}
                        </div>
                    </div>

                    <div className="builder-explain">
                        <h4>Как читать этот запрос</h4>
                        <ul>
                            {active.explain.map((item) => (
                                <li key={item.code}>
                                    <code>{item.code}</code>
                                    <span>{item.text}</span>
                                </li>
                            ))}
                        </ul>
                        {active.resultHint && <p className="builder-tip">💡 {active.resultHint}</p>}
                    </div>

                    <div className="results builder-results">
                        {error && <div className="error">{error}</div>}
                        {!error && sets.length === 0 && (
                            <p className="hint">
                                Нажмите «Выполнить здесь», чтобы увидеть результат, или
                                «Открыть в консоли», чтобы доработать запрос вручную.
                            </p>
                        )}
                        {!error && sets.map((set, index) => {
                            const info = describeSet(set, index);
                            return (
                                <div className="set" key={index}>
                                    <div className="set-head">
                                        <b>{info.title}</b>
                                        <span className={'tag ' + info.cls}>{info.note}</span>
                                    </div>
                                    <ResultGrid set={set} />
                                </div>
                            );
                        })}
                    </div>
                </section>
            </div>
        </div>
    );
}

