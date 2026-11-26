-- ============================================================================
--  СУБД «Прокат фильмов» — примеры запросов (PostgreSQL)
--  Файл:   postgres/04_queries.sql
--  Запуск: psql -U postgres -f postgres/04_queries.sql
--
--  Каждый пример начинается строкой «-- N. Название» — по ней приложение
--  (кнопка «Выполнить») собирает список примеров в боковой панели.
--  Все примеры отсортированы по темам: сортировки → сложные связи → отчёты →
--  изменения данных и проверки.
-- ============================================================================
SET search_path TO film_rental, public;

-- ----------------------------------------------------------------------------
--  СОРТИРОВКИ: длина, количество слов, даты, вычисляемые выражения
-- ----------------------------------------------------------------------------

-- 1. Сортировка по длине фильма (duration_minutes) ---------------------------
SELECT title, genre, duration_minutes, title_words
  FROM film
 ORDER BY duration_minutes DESC, title
 LIMIT 10;

-- 2. Сортировка по количеству слов в названии (title_words) ------------------
SELECT title, title_words, title_length, genre
  FROM film
 ORDER BY title_words DESC, title_length DESC, title
 LIMIT 10;

-- 3. Сортировка по длине названия в символах (title_length) ------------------
SELECT title, title_length, title_words
  FROM film
 ORDER BY title_length DESC
 LIMIT 10;

-- 4. Сортировка по дате: NULL (ещё не покупал) — в конце ---------------------
SELECT customer_id, full_name, referrer_name, sales_count, last_sale_date
  FROM v_customer_summary
 ORDER BY last_sale_date DESC NULLS LAST, full_name
 LIMIT 15;

-- 5. Несколько ключей сортировки: жанр, затем рейтинг, затем длина -----------
SELECT genre, title, imdb_rating, duration_minutes
  FROM film
 ORDER BY genre ASC, imdb_rating DESC, duration_minutes DESC, title
 LIMIT 20;

-- 6. Сортировка по выражению: позиция первого пробела в названии -------------
SELECT title,
       NULLIF(position(' ' IN title), 0) AS first_space,
       title_length
  FROM film
 ORDER BY NULLIF(position(' ' IN title), 0) DESC NULLS LAST, title
 LIMIT 12;

-- 7. Сортировка по вычисляемому итогу: «минуты продаж» фильма ---------------
SELECT f.title,
       f.duration_minutes,
       count(s.sale_id)                            AS sales,
       count(s.sale_id) * f.duration_minutes       AS minute_sales
  FROM film f
  LEFT JOIN sale s ON s.film_id = f.film_id
 GROUP BY f.film_id, f.title, f.duration_minutes
 ORDER BY minute_sales DESC, f.title
 LIMIT 10;

-- 8. Сортировка по нескольким датам с NULLS LAST (бухгалтерия) ---------------
SELECT full_name, position, state, payout_date, next_payout_date, remaining_payout
  FROM v_employee_payroll
 ORDER BY payout_date DESC NULLS LAST, next_payout_date ASC NULLS LAST, full_name
 LIMIT 15;

-- 9. Постраничный вывод: сортировка + LIMIT/OFFSET ---------------------------
SELECT title, imdb_rating, release_date
  FROM film
 ORDER BY imdb_rating DESC, title
 LIMIT 5 OFFSET 5;

-- ----------------------------------------------------------------------------
--  СЛОЖНЫЕ СВЯЗИ: два ключа на одну таблицу, самоссылки, составные ключи
-- ----------------------------------------------------------------------------

-- 10. Продажа: продавец и консультант — два внешних ключа на employee -------
SELECT s.sale_id,
       s.sale_date::date AS sale_date,
       c.full_name       AS customer,
       e.full_name       AS seller,
       k.full_name       AS consultant,
       s.film_title,
       s.quantity
  FROM sale s
  JOIN customer c      ON c.customer_id = s.customer_id
  JOIN employee e      ON e.employee_id = s.employee_id
  LEFT JOIN employee k ON k.employee_id = s.consultant_id
 ORDER BY s.sale_date DESC
 LIMIT 12;

-- 11. Иерархия сотрудников: рекурсивный CTE от директора вниз ---------------
WITH RECURSIVE tree AS (
    SELECT employee_id, full_name, position, manager_id,
           1 AS level,
           full_name::text AS path
      FROM employee
     WHERE manager_id IS NULL

    UNION ALL

    SELECT e.employee_id, e.full_name, e.position, e.manager_id,
           t.level + 1,
           t.path || ' > ' || e.full_name
      FROM employee e
      JOIN tree t ON t.employee_id = e.manager_id
)
SELECT level,
       repeat('   ', level - 1) || full_name AS employee,
       position,
       path
  FROM tree
 ORDER BY path;

-- 12. То же самое через представление v_employee_hierarchy ------------------
SELECT level, full_name, position, manager_id
  FROM v_employee_hierarchy
 ORDER BY level, full_name;

-- 13. Самоссылка покупателей: кто кого привёл -------------------------------
SELECT c.customer_id,
       c.full_name AS customer,
       r.full_name AS referrer,
       c.bonus_points,
       c.sales_count
  FROM v_customer_summary c
  JOIN customer r ON r.customer_id = c.referrer_id
 ORDER BY c.customer_id
 LIMIT 15;

-- 14. Составной ключ: продажа идёт ровно с того склада, где есть фильм ------
SELECT s.sale_id,
       s.film_id,
       s.warehouse_id,
       w.film_id AS warehouse_film_id,
       w.warehouse_address,
       s.film_title
  FROM sale s
  JOIN warehouse w ON w.warehouse_id = s.warehouse_id
                  AND w.film_id = s.film_id
 ORDER BY s.sale_date DESC
 LIMIT 10;

-- 15. Экземпляры на складах: film_stock -> warehouse (два ключа) ------------
SELECT fs.inventory_number,
       fs.title,
       fs.storage_cell,
       w.warehouse_id,
       w.warehouse_address,
       w.stock_qty
  FROM film_stock fs
  JOIN warehouse w ON w.warehouse_id = fs.warehouse_id
                  AND w.film_id = fs.film_id
 ORDER BY w.warehouse_address, fs.inventory_number
 LIMIT 15;

-- 16. Второй ключ на employee: кто утвердил выплату -------------------------
SELECT p.payroll_id,
       e.full_name AS employee,
       e.position,
       a.full_name AS approved_by,
       b.bank_name,
       p.remaining_payout,
       p.state
  FROM payroll p
  JOIN employee e      ON e.employee_id = p.employee_id
  LEFT JOIN employee a ON a.employee_id = p.approved_by
  JOIN bank_detail b   ON b.bank_id = p.bank_id
 ORDER BY p.remaining_payout DESC, e.full_name
 LIMIT 14;

-- 17. Кто кому подчиняется и сколько складов ведёт --------------------------
SELECT e.full_name                AS employee,
       e.position,
       m.full_name                AS manager,
       count(w.warehouse_id)::int AS warehouses_managed
  FROM employee e
  LEFT JOIN employee m  ON m.employee_id = e.manager_id
  LEFT JOIN warehouse w ON w.manager_id = e.employee_id
 GROUP BY e.employee_id, e.full_name, e.position, m.full_name
 ORDER BY warehouses_managed DESC, e.full_name;

-- ----------------------------------------------------------------------------
--  ОТЧЁТЫ: агрегаты, оконные функции, LATERAL, анти-соединения
-- ----------------------------------------------------------------------------

-- 18. Склад: позиции ниже минимального остатка (дефицит) --------------------
SELECT title, warehouse_address, stock_qty, min_stock, deficit
  FROM v_stock_control
 WHERE needs_order
 ORDER BY deficit DESC, stock_qty
 LIMIT 15;

-- 19. Итоги по жанрам: GROUP BY + HAVING + FILTER ---------------------------
SELECT genre,
       count(*)::int                                  AS films,
       round(avg(duration_minutes), 1)                AS avg_duration,
       count(*) FILTER (WHERE duration_minutes >= 150) AS long_films,
       max(imdb_rating)                               AS best_rating
  FROM film
 GROUP BY genre
HAVING count(*) >= 2
 ORDER BY films DESC, avg_duration DESC;

-- 20. Фильмы, которые ни разу не продавались (LEFT JOIN ... IS NULL) --------
SELECT f.film_id, f.title, f.genre, f.is_available
  FROM film f
  LEFT JOIN sale s ON s.film_id = f.film_id
 WHERE s.sale_id IS NULL
 ORDER BY f.film_id;

-- 21. Последняя продажа по каждому фильму (LATERAL) -------------------------
SELECT f.title,
       last_sale.sale_date::date AS last_sale,
       last_sale.quantity,
       last_sale.warehouse_id
  FROM film f
  LEFT JOIN LATERAL (
        SELECT s.sale_date, s.quantity, s.warehouse_id
          FROM sale s
         WHERE s.film_id = f.film_id
         ORDER BY s.sale_date DESC
         LIMIT 1) last_sale ON true
 ORDER BY last_sale.sale_date DESC NULLS LAST, f.title
 LIMIT 12;

-- 22. Топ-3 фильма в каждом жанре (оконная функция RANK) --------------------
SELECT genre, title, sales, place
  FROM (SELECT f.genre,
               f.title,
               count(s.sale_id) AS sales,
               rank() OVER (PARTITION BY f.genre
                            ORDER BY count(s.sale_id) DESC, f.title) AS place
          FROM film f
          LEFT JOIN sale s ON s.film_id = f.film_id
         GROUP BY f.genre, f.title) t
 WHERE place <= 3
 ORDER BY genre, place;

-- 23. Продажи по месяцам ----------------------------------------------------
SELECT month, sales, copies, customers, online_sales
  FROM v_monthly_sales
 ORDER BY month;

-- 24. Сколько слов в названии и какая средняя длина по жанрам ---------------
SELECT genre,
       count(*)::int                    AS films,
       round(avg(title_words), 2)       AS avg_words,
       max(title_words)                 AS max_words,
       round(avg(duration_minutes), 1)  AS avg_duration
  FROM film
 GROUP BY genre
 ORDER BY avg_words DESC, films DESC;

-- ----------------------------------------------------------------------------
--  ИЗМЕНЕНИЕ ДАННЫХ: триггеры, ограничения, ошибки
-- ----------------------------------------------------------------------------

-- 25. Новая продажа: склад берём из остатков, триггер списывает экземпляр ---
WITH taken AS (
    SELECT w.warehouse_id, w.film_id
      FROM warehouse w
     WHERE w.stock_qty > 3
     ORDER BY w.warehouse_id
     LIMIT 1
)
INSERT INTO sale (customer_id, employee_id, consultant_id,
                  warehouse_id, film_id, quantity, is_online)
SELECT 1, 2, 5, t.warehouse_id, t.film_id, 1, true
  FROM taken t
RETURNING sale_id, film_title, film_id, warehouse_id, quantity;

SELECT warehouse_id, film_id, stock_qty
  FROM warehouse
 ORDER BY warehouse_id
 LIMIT 3;

-- 26. ОЖИДАЕМАЯ ОШИБКА: продажа фильма, которого нет на складе -------------
-- ОЖИДАЕМАЯ ОШИБКА (триггер fn_sale_sync_stock)
INSERT INTO sale (customer_id, employee_id, warehouse_id, film_id)
SELECT 1, 1, w.warehouse_id, w.film_id
  FROM warehouse w
 WHERE w.film_id = (SELECT film_id FROM film WHERE title = 'Дюна')
   AND w.stock_qty = 0;

-- 27. Пополнение склада: «Наличие» пересчитывается триггером ----------------
UPDATE warehouse
   SET stock_qty = stock_qty + 5
 WHERE film_id = (SELECT film_id FROM film WHERE title = 'Дюна')
RETURNING warehouse_id, film_id, stock_qty;

SELECT title, is_available
  FROM film
 WHERE title = 'Дюна';

-- 28. Удаление продажи возвращает экземпляр на склад ------------------------
DELETE FROM sale
 WHERE sale_id = (SELECT max(sale_id) FROM sale)
RETURNING sale_id, film_title, quantity, warehouse_id;

-- 29. Все внешние ключи схемы: где 2 ключа на одну таблицу, где составные --
SELECT con.conname                    AS constraint_name,
       cls.relname                    AS from_table,
       ref.relname                    AS to_table,
       pg_get_constraintdef(con.oid)  AS definition
  FROM pg_constraint con
  JOIN pg_class cls   ON cls.oid = con.conrelid
  JOIN pg_namespace n ON n.oid = cls.relnamespace
  JOIN pg_class ref   ON ref.oid = con.confrelid
 WHERE n.nspname = 'film_rental'
   AND con.contype = 'f'
 ORDER BY cls.relname, con.conname;

-- 30. Сводка по базе: сколько строк в каждой таблице ------------------------
SELECT 'bank_detail' AS table_name, count(*) AS rows FROM bank_detail
UNION ALL SELECT 'employee',   count(*) FROM employee
UNION ALL SELECT 'payroll',    count(*) FROM payroll
UNION ALL SELECT 'customer',   count(*) FROM customer
UNION ALL SELECT 'film',       count(*) FROM film
UNION ALL SELECT 'warehouse',  count(*) FROM warehouse
UNION ALL SELECT 'film_stock', count(*) FROM film_stock
UNION ALL SELECT 'sale',       count(*) FROM sale
ORDER BY table_name;

-- ----------------------------------------------------------------------------
--  АНАЛИТИКА: касса, рейтинги, окна — запросы для «Мастера запросов»
-- ----------------------------------------------------------------------------

-- 31. Самый кассовый фильм ---------------------------------------------------
SELECT film_id, title, genre, release_date, box_office, imdb_rating
  FROM film
 WHERE box_office IS NOT NULL
 ORDER BY box_office DESC, title
 LIMIT 1;

-- 32. Топ-3 фильма по рейтингам (IMDB, затем Кинопоиск) ---------------------
SELECT film_id, title, genre, release_date, imdb_rating, kinopoisk_rating, box_office
  FROM film
 ORDER BY imdb_rating DESC NULLS LAST,
          kinopoisk_rating DESC NULLS LAST,
          title
 LIMIT 3;

-- 33. Топ-3 фильма по кассе в каждом жанре (оконная функция) -----------------
SELECT genre, place, title, box_office, imdb_rating
  FROM (SELECT f.genre,
               f.title,
               f.box_office,
               f.imdb_rating,
               row_number() OVER (PARTITION BY f.genre
                                  ORDER BY f.box_office DESC NULLS LAST, f.title) AS place
          FROM film f) t
 WHERE place <= 3
 ORDER BY genre, place;

-- 34. Касса и продажи по жанрам ---------------------------------------------
SELECT genre,
       films,
       total_box_office,
       avg_imdb,
       sales_count,
       copies_sold
  FROM v_genre_stats
 ORDER BY total_box_office DESC, genre;

-- 35. Лучшие покупатели по числу покупок ------------------------------------
SELECT customer_id, full_name, sales_count, copies, last_sale_date
  FROM v_customer_summary
 WHERE sales_count > 0
 ORDER BY sales_count DESC, copies DESC, full_name
 LIMIT 10;

-- 36. Фильмы, собравшие больше средней кассы ---------------------------------
SELECT title, genre, box_office
  FROM film
 WHERE box_office > (SELECT avg(box_office) FROM film)
 ORDER BY box_office DESC, title
 LIMIT 15;


