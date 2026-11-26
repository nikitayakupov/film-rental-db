/* ============================================================================
 *  introspect.js — читает устройство живой базы: таблицы, колонки, ключи,
 *  ограничения, индексы, триггеры, функции, представления и количество строк.
 *  Всё берётся из системного каталога PostgreSQL, поэтому схема в приложении
 *  всегда совпадает с реальной базой.
 * ========================================================================== */

import { query, SCHEMA } from './client.js';

const SQL_COLUMNS = `
select c.relname                        as table_name,
       a.attname                        as column_name,
       format_type(a.atttypid, a.atttypmod) as data_type,
       a.attnotnull                     as not_null,
       pg_get_expr(d.adbin, d.adrelid)  as column_default,
       a.attnum                         as ordinal
  from pg_attribute a
  join pg_class c     on c.oid = a.attrelid
  join pg_namespace n on n.oid = c.relnamespace
  left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
 where n.nspname = $1 and c.relkind in ('r','p','v','m')
   and a.attnum > 0 and not a.attisdropped
 order by c.relname, a.attnum`;

const SQL_RELATIONS = `
select c.relname as name,
       c.relkind as kind,
       obj_description(c.oid, 'pg_class') as comment
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = $1 and c.relkind in ('r','p','v','m')
 order by c.relkind, c.relname`;

const SQL_CONSTRAINTS = `
select con.conname                          as name,
       con.contype                          as kind,
       cls.relname                          as table_name,
       pg_get_constraintdef(con.oid)        as definition,
       ref.relname                          as ref_table,
       (select array_agg(att.attname order by k.n)
          from unnest(con.conkey) with ordinality as k(attnum, n)
          join pg_attribute att on att.attrelid = con.conrelid and att.attnum = k.attnum) as columns,
       (select array_agg(att.attname order by k.n)
          from unnest(con.confkey) with ordinality as k(attnum, n)
          join pg_attribute att on att.attrelid = con.confrelid and att.attnum = k.attnum) as ref_columns
  from pg_constraint con
  join pg_class cls   on cls.oid = con.conrelid
  join pg_namespace n on n.oid = cls.relnamespace
  left join pg_class ref on ref.oid = con.confrelid
 where n.nspname = $1 and con.contype in ('p','f','u','c')
 order by cls.relname, con.contype, con.conname`;

const SQL_INDEXES = `
select c.relname as table_name,
       i.relname as index_name,
       pg_get_indexdef(x.indexrelid) as definition
  from pg_index x
  join pg_class c     on c.oid = x.indrelid
  join pg_class i     on i.oid = x.indexrelid
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = $1
 order by c.relname, i.relname`;

const SQL_TRIGGERS = `
select t.tgname                    as name,
       c.relname                   as table_name,
       pg_get_triggerdef(t.oid)    as definition
  from pg_trigger t
  join pg_class c     on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = $1 and not t.tgisinternal
 order by c.relname, t.tgname`;

const SQL_ROUTINES = `
select p.proname                                    as name,
       p.prokind                                    as kind,
       pg_get_function_identity_arguments(p.oid)     as args,
       pg_get_function_result(p.oid)                as returns,
       l.lanname                                    as language
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  join pg_language l  on l.oid = p.prolang
 where n.nspname = $1
 order by p.proname`;

const SQL_TYPES = `
select t.typname as name,
       string_agg(e.enumlabel, ', ' order by e.enumsortorder) as labels
  from pg_type t
  join pg_namespace n on n.oid = t.typnamespace
  join pg_enum e      on e.enumtypid = t.oid
 where n.nspname = $1
 group by t.typname
 order by t.typname`;

function toList(value) {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string' && value.startsWith('{')) {
        return value.slice(1, -1).split(',').map((s) => s.replace(/^"|"$/g, '')).filter(Boolean);
    }
    return [];
}

function parseOnDelete(definition) {
    const m = /on delete (set null|set default|no action|cascade|restrict)/i.exec(definition || '');
    return m ? m[1].toUpperCase() : '';
}

/** Полная модель схемы для страницы «Схема БД» и боковой панели. */
export async function loadSchema() {
    const [rel, cols, cons, idx, trg, fn, types] = await Promise.all([
        query(SQL_RELATIONS, [SCHEMA]),
        query(SQL_COLUMNS, [SCHEMA]),
        query(SQL_CONSTRAINTS, [SCHEMA]),
        query(SQL_INDEXES, [SCHEMA]),
        query(SQL_TRIGGERS, [SCHEMA]),
        query(SQL_ROUTINES, [SCHEMA]),
        query(SQL_TYPES, [SCHEMA])
    ]);

    const relations = rel.rows.map((r) => ({
        name: r.name,
        kind: r.kind,
        isView: r.kind === 'v' || r.kind === 'm',
        comment: r.comment || '',
        columns: [],
        pk: [],
        fks: [],
        uniques: [],
        checks: [],
        indexes: []
    }));
    const byName = new Map(relations.map((r) => [r.name, r]));

    cols.rows.forEach((row) => {
        const t = byName.get(row.table_name);
        if (!t) return;
        t.columns.push({
            name: row.column_name,
            type: row.data_type,
            notNull: row.not_null === true,
            default: row.column_default || '',
            ordinal: Number(row.ordinal)
        });
    });

    cons.rows.forEach((row) => {
        const t = byName.get(row.table_name);
        if (!t) return;
        const columns = toList(row.columns);
        if (row.kind === 'p') t.pk = columns;
        else if (row.kind === 'u') t.uniques.push({ name: row.name, columns, definition: row.definition });
        else if (row.kind === 'c') t.checks.push({ name: row.name, definition: row.definition });
        else if (row.kind === 'f') {
            t.fks.push({
                name: row.name,
                columns,
                refTable: row.ref_table,
                refColumns: toList(row.ref_columns),
                onDelete: parseOnDelete(row.definition),
                definition: row.definition
            });
        }
    });

    idx.rows.forEach((row) => {
        const t = byName.get(row.table_name);
        if (t) t.indexes.push({ name: row.index_name, definition: row.definition });
    });

    const tables = relations.filter((r) => !r.isView);
    const views = relations.filter((r) => r.isView);

    await Promise.all(tables.map(async (t) => {
        try {
            const res = await query(`select count(*)::int as n from ${SCHEMA}.${t.name}`);
            t.rows = res.rows[0].n;
        } catch (e) {
            t.rows = null;
        }
    }));

    return {
        tables,
        views,
        triggers: trg.rows.map((r) => ({ name: r.name, table: r.table_name, definition: r.definition })),
        routines: fn.rows.map((r) => ({
            name: r.name,
            args: r.args || '',
            returns: r.returns || '',
            language: r.language,
            kind: r.kind === 'p' ? 'процедура' : 'функция'
        })),
        types: types.rows.map((r) => ({ name: r.name, labels: r.labels || '' })),
        totalRows: tables.reduce((sum, t) => sum + (t.rows || 0), 0)
    };
}
