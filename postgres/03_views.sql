-- ============================================================================
--  СУБД «Прокат фильмов» — представления (PostgreSQL)
--  Файл:   postgres/03_views.sql
--  Запуск: psql -U postgres -f postgres/03_views.sql
--  Требует выполненных postgres/01_schema.sql и postgres/02_seed.sql
--
--  Восемь представлений: витрины для отчётов и «подсказок» по данным.
-- ============================================================================
SET search_path TO film_rental, public;

-- 1. Каталог фильмов: остатки, число слов в названии, продажи -----------------
CREATE OR REPLACE VIEW v_film_catalog AS
SELECT f.film_id,
       f.title,
       f.genre,
       f.duration_minutes,
       f.title_words,
       f.title_length,
       f.imdb_rating,
       f.kinopoisk_rating,
       f.release_date,
       f.box_office,
       f.is_available,
       COALESCE(w.stock_total, 0) AS stock_total,
       COALESCE(w.items_total, 0) AS items_total,
       COALESCE(s.sales_count, 0) AS sales_count,
       COALESCE(s.copies_sold, 0) AS copies_sold,
       s.last_sale_date
  FROM film f
  LEFT JOIN (SELECT film_id,
                    sum(stock_qty)::int AS stock_total,
                    count(*)::int       AS items_total
               FROM warehouse
              GROUP BY film_id) w ON w.film_id = f.film_id
  LEFT JOIN (SELECT film_id,
                    count(*)::int            AS sales_count,
                    COALESCE(sum(quantity), 0)::int AS copies_sold,
                    max(sale_date)           AS last_sale_date
               FROM sale
              GROUP BY film_id) s ON s.film_id = f.film_id;

COMMENT ON VIEW v_film_catalog IS 'Каталог фильмов с остатками и продажами';

-- 2. Продажи «в ширину»: покупатель, продавец, консультант, склад ------------
--    Два разных сотрудника в одной строке — sale.employee_id и consultant_id.
CREATE OR REPLACE VIEW v_sales_detail AS
SELECT s.sale_id,
       s.sale_date,
       s.quantity,
       s.is_online,
       s.customer_id,
       c.full_name  AS customer_name,
       s.employee_id,
       e.full_name  AS employee_name,
       s.consultant_id,
       k.full_name  AS consultant_name,
       s.film_id,
       s.film_title,
       f.genre,
       f.duration_minutes,
       s.warehouse_id,
       w.warehouse_address
  FROM sale s
  JOIN customer c ON c.customer_id = s.customer_id
  JOIN employee e ON e.employee_id = s.employee_id
  LEFT JOIN employee k ON k.employee_id = s.consultant_id
  JOIN film f ON f.film_id = s.film_id
  JOIN warehouse w ON w.warehouse_id = s.warehouse_id;

COMMENT ON VIEW v_sales_detail IS 'Продажи с покупателем, продавцом и консультантом';

-- 3. Контроль склада: остаток, минимум, дефицит, заведующий ------------------
CREATE OR REPLACE VIEW v_stock_control AS
SELECT w.warehouse_id,
       w.film_id,
       f.title,
       f.genre,
       w.warehouse_address,
       w.shipment_date,
       w.stock_qty,
       w.min_stock,
       GREATEST(w.min_stock - w.stock_qty, 0) AS deficit,
       (w.stock_qty < w.min_stock)            AS needs_order,
       w.manager_id,
       e.full_name AS manager_name
  FROM warehouse w
  JOIN film f ON f.film_id = w.film_id
  LEFT JOIN employee e ON e.employee_id = w.manager_id;

COMMENT ON VIEW v_stock_control IS 'Остатки склада с расчётом дефицита';

-- 4. Сотрудники и выплаты: банк, кто утвердил, руководитель ------------------
CREATE OR REPLACE VIEW v_employee_payroll AS
SELECT e.employee_id,
       e.full_name,
       e.position,
       e.hire_date,
       e.manager_id,
       m.full_name  AS manager_name,
       p.payroll_id,
       p.account_number,
       b.bank_name,
       p.shifts_worked,
       p.hours_worked,
       p.remaining_payout,
       p.state,
       p.payout_date,
       p.next_payout_date,
       p.approved_by,
       a.full_name  AS approved_by_name
  FROM employee e
  LEFT JOIN employee m     ON m.employee_id = e.manager_id
  LEFT JOIN payroll p      ON p.employee_id = e.employee_id
  LEFT JOIN bank_detail b  ON b.bank_id = p.bank_id
  LEFT JOIN employee a     ON a.employee_id = p.approved_by;

COMMENT ON VIEW v_employee_payroll IS 'Сотрудник, руководитель, банк и утвердивший выплату';

-- 5. Покупатели: кто привёл, сколько купил -----------------------------------
CREATE OR REPLACE VIEW v_customer_summary AS
SELECT c.customer_id,
       c.full_name,
       c.gender,
       c.has_bonus_card,
       c.bonus_points,
       c.referrer_id,
       r.full_name AS referrer_name,
       COALESCE(s.sales_count, 0) AS sales_count,
       COALESCE(s.copies, 0)      AS copies,
       s.last_sale_date
  FROM customer c
  LEFT JOIN customer r ON r.customer_id = c.referrer_id
  LEFT JOIN (SELECT customer_id,
                    count(*)::int                   AS sales_count,
                    COALESCE(sum(quantity), 0)::int AS copies,
                    max(sale_date)                  AS last_sale_date
               FROM sale
              GROUP BY customer_id) s ON s.customer_id = c.customer_id;

COMMENT ON VIEW v_customer_summary IS 'Покупатели с пригласившим и статистикой покупок';

-- 6. Продажи по месяцам -------------------------------------------------------
CREATE OR REPLACE VIEW v_monthly_sales AS
SELECT date_trunc('month', s.sale_date)::date AS month,
       count(*)::int                          AS sales,
       COALESCE(sum(s.quantity), 0)::int      AS copies,
       count(DISTINCT s.customer_id)::int     AS customers,
       count(*) FILTER (WHERE s.is_online)::int AS online_sales
  FROM sale s
 GROUP BY 1;

COMMENT ON VIEW v_monthly_sales IS 'Продажи по месяцам';

-- 7. Иерархия сотрудников (рекурсивное представление) ------------------------
--    Показывает уровень подчинения и путь от директора до сотрудника.
CREATE OR REPLACE VIEW v_employee_hierarchy AS
WITH RECURSIVE tree AS (
    SELECT e.employee_id,
           e.full_name,
           e.position,
           e.manager_id,
           1 AS level,
           e.full_name::text AS path
      FROM employee e
     WHERE e.manager_id IS NULL

    UNION ALL

    SELECT e.employee_id,
           e.full_name,
           e.position,
           e.manager_id,
           t.level + 1,
           t.path || ' → ' || e.full_name
      FROM employee e
      JOIN tree t ON t.employee_id = e.manager_id
)
SELECT employee_id, full_name, position, manager_id, level, path FROM tree;

COMMENT ON VIEW v_employee_hierarchy IS 'Иерархия подчинения сотрудников (WITH RECURSIVE)';

-- 8. Итоги по жанрам ---------------------------------------------------------
CREATE OR REPLACE VIEW v_genre_stats AS
SELECT f.genre,
       count(DISTINCT f.film_id)::int        AS films,
       round(avg(f.duration_minutes), 1)     AS avg_duration,
       min(f.duration_minutes)               AS min_duration,
       max(f.duration_minutes)               AS max_duration,
       round(avg(f.imdb_rating), 2)          AS avg_imdb,
       COALESCE(sum(s.sales_count), 0)::int  AS sales_count,
       COALESCE(sum(s.copies), 0)::int       AS copies_sold,
       COALESCE(sum(f.box_office), 0)::numeric(15,2) AS total_box_office
  FROM film f
  LEFT JOIN (SELECT film_id,
                    count(*)::int                   AS sales_count,
                    COALESCE(sum(quantity), 0)::int AS copies
               FROM sale
              GROUP BY film_id) s ON s.film_id = f.film_id
 GROUP BY f.genre;

COMMENT ON VIEW v_genre_stats IS 'Сводка по жанрам: фильмы, длина, оценки, продажи';

-- Проверка: сколько строк в каждом представлении -----------------------------
SELECT 'v_film_catalog'        AS view_name, count(*) AS rows FROM v_film_catalog
UNION ALL SELECT 'v_sales_detail',       count(*) FROM v_sales_detail
UNION ALL SELECT 'v_stock_control',      count(*) FROM v_stock_control
UNION ALL SELECT 'v_employee_payroll',   count(*) FROM v_employee_payroll
UNION ALL SELECT 'v_customer_summary',   count(*) FROM v_customer_summary
UNION ALL SELECT 'v_monthly_sales',      count(*) FROM v_monthly_sales
UNION ALL SELECT 'v_employee_hierarchy', count(*) FROM v_employee_hierarchy
UNION ALL SELECT 'v_genre_stats',        count(*) FROM v_genre_stats
ORDER BY view_name;
