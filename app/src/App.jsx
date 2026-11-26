import { useCallback, useEffect, useState } from 'react';
import QueryPage from './pages/QueryPage.jsx';
import BuilderPage from './pages/BuilderPage.jsx';
import SchemaPage from './pages/SchemaPage.jsx';
import HintsPage from './pages/HintsPage.jsx';
import Sidebar from './components/Sidebar.jsx';
import { getDb, query, resetDb } from './db/client.js';
import { loadSchema } from './db/introspect.js';

const DEFAULT_SQL = `-- Ctrl+Enter — выполнить запрос (или только выделенный фрагмент)
-- Клик по заголовку колонки в результате — сортировка по этой колонке.
select film_id, title, genre, duration_minutes, title_words, stock_total
  from v_film_catalog
 order by duration_minutes desc
 limit 10;`;

const PAGES = ['query', 'builder', 'schema', 'hints'];

function currentPage() {
    const hash = String(window.location.hash || '').replace(/^#\/?/, '');
    return PAGES.includes(hash) ? hash : 'query';
}

export default function App() {
    const [page, setPage] = useState(currentPage);
    const [ready, setReady] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [schema, setSchema] = useState(null);
    const [sql, setSql] = useState(DEFAULT_SQL);
    const [version, setVersion] = useState('');

    /* Запуск базы: PGlite поднимается в браузере, затем читается каталог. */
    useEffect(() => {
        let alive = true;
        (async () => {
            try {
                await getDb();
                const [s, v] = await Promise.all([loadSchema(), query('select version() as v')]);
                if (!alive) return;
                setSchema(s);
                const raw = v.rows[0].v;
                const m = /^PostgreSQL (\d+(?:\.\d+)?)/i.exec(raw);
                setVersion(m ? 'PostgreSQL ' + m[1] + ' · PGlite' : 'PostgreSQL · PGlite');
                setReady(true);
            } catch (e) {
                if (alive) setError(e.message || String(e));
            }
        })();
        return () => { alive = false; };
    }, []);

    useEffect(() => {
        const onHash = () => setPage(currentPage());
        window.addEventListener('hashchange', onHash);
        return () => window.removeEventListener('hashchange', onHash);
    }, []);

    const go = useCallback((target) => {
        setPage(target);
        const hash = '#/' + target;
        if (window.location.hash !== hash) window.location.hash = hash;
    }, []);

    const onPick = useCallback((text, target) => {
        setSql(text);
        go(target || 'query');
    }, [go]);

    const refreshSchema = useCallback(async () => {
        try {
            setSchema(await loadSchema());
        } catch (e) {
            setError(e.message || String(e));
        }
    }, []);

    const onReset = useCallback(async () => {
        setBusy(true);
        setError('');
        try {
            await resetDb();
            await refreshSchema();
        } catch (e) {
            setError(e.message || String(e));
        } finally {
            setBusy(false);
        }
    }, [refreshSchema]);

    return (
        <div className="app">
            <header className="topbar">
                <div className="brand">
                    🎬 Прокат фильмов <small>локальная PostgreSQL в браузере</small>
                </div>
                <nav className="tabs">
                    <button className={page === 'query' ? 'active' : ''} onClick={() => go('query')}>
                        Консоль запросов
                    </button>
                    <button className={page === 'builder' ? 'active' : ''} onClick={() => go('builder')}>
                        Мастер запросов
                    </button>
                    <button className={page === 'schema' ? 'active' : ''} onClick={() => go('schema')}>
                        Схема БД
                    </button>
                    <button className={page === 'hints' ? 'active' : ''} onClick={() => go('hints')}>
                        Подсказки
                    </button>
                </nav>
                <span className="spacer" />
                <span className="status" title={version || ''}>
                    <span className={'dot ' + (error ? 'err' : ready ? 'ok' : 'wait')} />
                    {error ? 'ошибка базы' : ready ? version || 'PostgreSQL' : 'запускаю PostgreSQL…'}
                </span>
            </header>

            <div className="body">
                <Sidebar schema={schema} onPick={onPick} onReset={onReset} busy={busy} />
                <div className="content">
                    {error && (
                        <div className="results">
                            <div className="error">{'Не удалось запустить базу данных:\n' + error}</div>
                        </div>
                    )}
                    {!error && (
                        <>
                            <QueryPage
                                sql={sql}
                                setSql={setSql}
                                hidden={page !== 'query'}
                                onSchemaDirty={refreshSchema}
                                onOpenBuilder={() => go('builder')}
                            />
                            <BuilderPage hidden={page !== 'builder'} onPick={onPick} />
                            <SchemaPage schema={schema} hidden={page !== 'schema'} onPick={onPick} />
                            <HintsPage hidden={page !== 'hints'} onPick={onPick} />
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}
