-- ============================================================================
--  СУБД «Прокат фильмов» — представления (MySQL 8)
--  Файл:   mysql/03_views.sql
--  Запуск: mysql -u root -p < mysql/03_views.sql
-- ============================================================================
USE film_rental;

-- Файл в кодировке UTF-8 (кириллица в представлениях)
SET NAMES utf8mb4;

-- Каталог фильмов: рейтинги, суммарный остаток, число экземпляров ------------
CREATE OR REPLACE VIEW v_film_catalog AS
SELECT f.film_id,
       f.title,
       f.genre,
       f.duration_minutes,
       f.imdb_rating,
       f.kinopoisk_rating,
       f.release_date,
       COALESCE(w.stock_total, 0)     AS stock_total,
       COALESCE(w.min_stock_total, 0) AS min_stock_total,
       COALESCE(s.items_total, 0)     AS items_total,
       f.is_available
  FROM film f
  LEFT JOIN (SELECT film_id, SUM(stock_qty) AS stock_total, SUM(min_stock) AS min_stock_total
               FROM warehouse
              GROUP BY film_id) w ON w.film_id = f.film_id
  LEFT JOIN (SELECT film_id, COUNT(*) AS items_total
               FROM film_stock
              GROUP BY film_id) s ON s.film_id = f.film_id;

-- Контроль склада ------------------------------------------------------------
CREATE OR REPLACE VIEW v_stock_control AS
SELECT w.warehouse_id,
       f.film_id,
       f.title,
       w.warehouse_address,
       w.shipment_date,
       w.stock_qty,
       w.min_stock,
       (w.stock_qty < w.min_stock) AS below_minimum,
       CASE
           WHEN w.stock_qty = 0           THEN 'нет в наличии'
           WHEN w.stock_qty < w.min_stock THEN 'ниже минимума'
           ELSE 'в норме'
       END AS stock_state
  FROM warehouse w
  JOIN film f ON f.film_id = w.film_id;

-- Продажи «в человеческом виде» ---------------------------------------------
CREATE OR REPLACE VIEW v_sales_detail AS
SELECT s.sale_id,
       s.sale_date,
       c.customer_id,
       c.full_name AS customer_name,
       c.has_bonus_card,
       e.employee_id,
       e.full_name AS employee_name,
       s.film_id,
       s.film_title,
       f.genre,
       s.is_available,
       s.is_online
  FROM sale s
  JOIN customer c ON c.customer_id = s.customer_id
  JOIN employee e ON e.employee_id = s.employee_id
  JOIN film f     ON f.film_id = s.film_id;

-- Сотрудник + последняя запись бухгалтерии + реквизиты банка -----------------
--  Последняя строка бухгалтерии выбирается оконной функцией ROW_NUMBER (MySQL 8),
--  поэтому обходимся без коррелированного подзапроса в ON у outer join.
CREATE OR REPLACE VIEW v_employee_payroll AS
SELECT e.employee_id,
       e.full_name AS employee_name,
       e.hire_date,
       p.payroll_id,
       p.account_number,
       b.bank_name,
       b.bik,
       b.correspondent_account,
       b.kpp,
       b.inn,
       p.shifts_worked,
       p.hours_worked,
       p.remaining_payout,
       p.state,
       p.payout_date,
       p.next_payout_date
  FROM employee e
  LEFT JOIN (
        SELECT p1.*,
               ROW_NUMBER() OVER (PARTITION BY p1.employee_id
                                  ORDER BY p1.next_payout_date DESC, p1.payroll_id DESC) AS rn
          FROM payroll p1
       ) p ON p.employee_id = e.employee_id AND p.rn = 1
  LEFT JOIN bank_detail b ON b.bank_id = p.bank_id;

-- Сводка по покупателям ------------------------------------------------------
CREATE OR REPLACE VIEW v_customer_summary AS
SELECT c.customer_id,
       c.full_name,
       c.gender,
       c.has_bonus_card,
       c.bonus_points,
       COUNT(s.sale_id)                AS sales_count,
       COALESCE(SUM(s.is_online), 0)   AS online_sales_count,
       MAX(s.sale_date)                AS last_sale_date
  FROM customer c
  LEFT JOIN sale s ON s.customer_id = c.customer_id
 GROUP BY c.customer_id, c.full_name, c.gender, c.has_bonus_card, c.bonus_points;

-- Продажи по месяцам ---------------------------------------------------------
CREATE OR REPLACE VIEW v_monthly_sales AS
SELECT DATE_FORMAT(s.sale_date, '%Y-%m-01') AS sale_month,
       COUNT(*)                             AS sales_count,
       SUM(s.is_online)                     AS online_count,
       COUNT(DISTINCT s.customer_id)        AS customers_count,
       COUNT(DISTINCT s.film_id)            AS films_count
  FROM sale s
 GROUP BY DATE_FORMAT(s.sale_date, '%Y-%m-01');
