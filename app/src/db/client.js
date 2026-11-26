/* ============================================================================
 *  client.js — локальная база данных в браузере.
 *
 *  Используется PGlite — настоящий PostgreSQL (в текущей сборке 18.x),
 *  скомпилированный в WebAssembly.
 *  Скрипты берутся из каталога ../../postgres без изменений, поэтому в браузере
 *  выполняется ровно тот SQL, который лежит в репозитории.
 *  Данные сохраняются в IndexedDB (idb://), то есть переживают перезагрузку.
 * ========================================================================== */

import { PGlite } from '@electric-sql/pglite';

import schemaSql from '../../../postgres/01_schema.sql?raw';
import seedSql from '../../../postgres/02_seed.sql?raw';
import viewsSql from '../../../postgres/03_views.sql?raw';
import queriesSql from '../../../postgres/04_queries.sql?raw';
import variablesSql from '../../../postgres/05_variables.sql?raw';

export const SCHEMA = 'film_rental';
export const DB_NAME = 'film-rental-db';

/*
 * Версия данных. Меняйте её при изменении postgres/01_schema.sql,
 * postgres/02_seed.sql или postgres/03_views.sql — тогда открытая в браузере
 * старая база из IndexedDB будет автоматически пересоздана.
 */
export const DATA_VERSION = '1000-films-2026-11-16';

export const SOURCES = [
    { path: 'postgres/01_schema.sql', text: schemaSql, role: 'схема: 8 таблиц, типы, ограничения, триггеры' },
    { path: 'postgres/02_seed.sql', text: seedSql, role: 'тестовые данные' },
    { path: 'postgres/03_views.sql', text: viewsSql, role: 'представления и функции' },
    { path: 'postgres/04_queries.sql', text: queriesSql, role: 'примеры запросов' },
    { path: 'postgres/05_variables.sql', text: variablesSql, role: 'переменные, транзакции' }
];

const DB_URL = 'idb://' + DB_NAME;
const SEARCH_PATH = `set search_path to ${SCHEMA}, public;`;

/* Служебная таблица живёт в public, чтобы не попадать в ER-диаграмму
 * (она показывает только 8 таблиц схемы film_rental). */
const META_DDL = `
create table if not exists public.app_meta (
    key        text        primary key,
    value      text        not null,
    updated_at timestamptz not null default now()
);`;

let dbPromise = null;

async function ensureMeta(db) {
    await db.exec(META_DDL);
}

async function readDataVersion(db) {
    await ensureMeta(db);
    const res = await db.query(
        `select value from public.app_meta where key = $1`, ['data_version']);
    return res.rows[0] ? res.rows[0].value : null;
}

async function saveDataVersion(db) {
    await ensureMeta(db);
    await db.query(
        `insert into public.app_meta (key, value)
         values ('data_version', $1)
         on conflict (key) do update
            set value = excluded.value, updated_at = now()`,
        [DATA_VERSION]);
}

async function hasCurrentViews(db) {
    const res = await db.query(
        `select to_regclass('film_rental.v_genre_stats') is not null as ok`);
    return Boolean(res.rows[0] && res.rows[0].ok);
}

/** Устанавливает схему, данные и представления в чистую базу. */
export async function install(db) {
    await db.exec(schemaSql);
    await db.exec(seedSql);
    await db.exec(viewsSql);
    await db.exec(SEARCH_PATH);
    await saveDataVersion(db);
}

async function open() {
    const db = new PGlite(DB_URL);
    await db.waitReady;

    const version = await readDataVersion(db);
    const upToDate = version === DATA_VERSION && await hasCurrentViews(db);
    if (!upToDate) {
        /* База из IndexedDB могла быть создана старой версией приложения:
         * в ней меньше фильмов и нет новых представлений. Пересоздаём её. */
        await install(db);
    } else {
        await db.exec(SEARCH_PATH);
    }
    return db;
}

/** Единственный экземпляр БД на всё приложение. */
export function getDb() {
    if (!dbPromise) {
        dbPromise = open().catch((err) => {
            dbPromise = null;
            throw err;
        });
    }
    return dbPromise;
}

/** Полная переустановка БД (кнопка «Пересоздать БД»). */
export async function resetDb() {
    const db = await getDb();
    await install(db);
    return db;
}

/** Выполняет произвольный SQL (несколько операторов сразу). */
export async function runSql(sql) {
    const db = await getDb();
    await db.exec(SEARCH_PATH);
    const started = performance.now();
    const results = await db.exec(sql);
    const ms = performance.now() - started;
    return { sets: Array.isArray(results) ? results : [results], ms };
}

/** Одиночный запрос с параметрами ($1, $2, ...). */
export async function query(text, params) {
    const db = await getDb();
    return db.query(text, params || []);
}
