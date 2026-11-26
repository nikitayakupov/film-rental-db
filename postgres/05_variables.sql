-- ============================================================================
--  05_variables.sql — как работать с переменными (PostgreSQL)
--
--  Запуск: psql -U postgres -d film_rental -f postgres/05_variables.sql
--  Требует выполненного postgres/01_schema.sql и postgres/02_seed.sql.
--
--  ВАЖНО: это не «одна переменная», а четыре разных механизма:
--    1) \set / :name  — переменные клиента psql (текстовая подстановка);
--    2) DECLARE       — локальные переменные внутри функции/блока PL/pgSQL;
--    3) set_config()  — параметры сессии («глобальные» для соединения);
--    4) p_film_id     — параметр функции (значение передаёт вызывающий).
--
--  Файл безопасен для данных: демонстрационная продажа откатывается (ROLLBACK).
-- ============================================================================
SET search_path TO film_rental, public;

-- ----------------------------------------------------------------------------
--  1. Переменные клиента psql: \set, :name, :'name'
--     Подстановка текстовая, сервер о переменных не знает.
--     :name  — подставить значение как есть (число, идентификатор);
--     :'name' — подставить как строковый литерал вместе с кавычками.
-- ----------------------------------------------------------------------------
\set film_id 4
\set pattern 'Шоушенк'

SELECT film_id, title, genre, is_available
  FROM film
 WHERE film_id = :film_id;

SELECT film_id, title
  FROM film
 WHERE title ILIKE '%' || :'pattern' || '%';

\echo '--- искали фильм с ID' :film_id

-- Интерактивный ввод значения (раскомментируйте при работе в консоли):
-- \prompt 'Введите ID фильма: ' film_id

-- ----------------------------------------------------------------------------
--  2. Результат запроса -> переменные psql (\gset).
--     Запрос обязан вернуть РОВНО одну строку; имена переменных =
--     имена колонок с указанным префиксом.
-- ----------------------------------------------------------------------------
SELECT film_id, title
  FROM film
 WHERE title = 'Начало' \gset film_
\echo 'Из базы взяли: ID =' :film_film_id ', название =' :'film_title'

SELECT warehouse_id, stock_qty
  FROM warehouse
 WHERE film_id = :film_film_id
 ORDER BY stock_qty DESC
 LIMIT 1 \gset wh_
\echo 'Склад' :wh_warehouse_id ', остаток' :wh_stock_qty

-- ----------------------------------------------------------------------------
--  3. Локальные переменные внутри PL/pgSQL (DECLARE ... BEGIN ... END).
--     Ровно так устроены триггеры в 01_schema.sql (v_stock в fn_take_stock).
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    v_film_id integer := 4;      -- объявление с начальным значением
    v_title   varchar(200);      -- объявление без значения
    v_stock   integer;
BEGIN
    SELECT f.title
      INTO v_title               -- результат запроса -> переменная
      FROM film f
     WHERE f.film_id = v_film_id;

    IF v_title IS NULL THEN
        RAISE EXCEPTION 'Фильм с ID % не найден', v_film_id;
    END IF;

    SELECT COALESCE(SUM(w.stock_qty), 0)
      INTO v_stock
      FROM warehouse w
     WHERE w.film_id = v_film_id;

    RAISE NOTICE 'Фильм "%" (ID %), всего на складе: %', v_title, v_film_id, v_stock;
END $$;

-- ----------------------------------------------------------------------------
--  4. Параметры сессии (GUC) — «глобальные» для соединения.
--     Имя своего параметра обязано содержать точку.
-- ----------------------------------------------------------------------------
SELECT set_config('film_rental.film_id', '4', false) AS установлено;

SELECT current_setting('film_rental.film_id')::integer AS film_id_из_настройки;

SET film_rental.pattern = 'Шоушенк';             -- краткая форма для своих параметров
SELECT current_setting('film_rental.pattern') AS pattern;

-- ----------------------------------------------------------------------------
--  5. Параметры наших функций: значение параметра задаёт вызывающий.
--     pg_schema.имя(аргумент) — аргумент может быть числом, :переменной или колонкой.
-- ----------------------------------------------------------------------------
SELECT fn_pick_warehouse(3)           AS склад_с_максимальным_остатком_фильма_3;
SELECT fn_refresh_film_availability(:film_id) AS пересчитано;   -- RETURNS void -> SELECT

-- ----------------------------------------------------------------------------
--  6. Практика: продажа «через переменные».
--     warehouse_id берём функцией fn_pick_warehouse(): продажа списывается
--     именно с того склада, где есть остаток (составной ключ + триггер).
--     film_title и is_available подставляет trg_sale_fill_snapshot,
--     остаток списывает trg_sale_sync_stock.
--     RETURNING показывает, что реально попало в таблицу.
-- ----------------------------------------------------------------------------
\set customer_id 2
\set employee_id 3

BEGIN;

INSERT INTO sale (customer_id, employee_id, warehouse_id, film_id, is_online)
SELECT :customer_id, :employee_id, fn_pick_warehouse(:film_id), :film_id, false
RETURNING sale_id, film_title, warehouse_id, is_available, sale_date;

SELECT film_id, title, stock_total, is_available
  FROM v_film_catalog
 WHERE film_id = :film_id;

ROLLBACK;   -- демонстрация: данные остаются как были

-- ----------------------------------------------------------------------------
--  7. Ожидаемая ошибка: у фильма ID 7 («Дюна») остаток 0 на всех складах.
--     Продажа не пройдёт — триггер вернёт check_violation.
--     SQLERRM — переменная с текстом последнего сообщения.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    INSERT INTO sale (customer_id, employee_id, warehouse_id, film_id, is_online)
    SELECT 2, 3, w.warehouse_id, w.film_id, false
      FROM warehouse w
     WHERE w.film_id = 7
       AND w.stock_qty = 0;

    RAISE NOTICE 'Сюда управление не дойдёт: продажа не должна пройти';
EXCEPTION
    WHEN check_violation THEN
        RAISE NOTICE 'Ожидаемая ошибка перехвачена: %', SQLERRM;
END $$;
