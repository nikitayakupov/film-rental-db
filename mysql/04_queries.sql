-- ============================================================================
--  СУБД «Прокат фильмов» — примеры запросов и операций (MySQL 8)
--  Файл:   mysql/04_queries.sql
--  Запуск: mysql -u root -p < mysql/04_queries.sql
-- ============================================================================
USE film_rental;

-- Файл в кодировке UTF-8 (кириллица в примерах)
SET NAMES utf8mb4;

-- 1. Что есть в наличии ------------------------------------------------------
SELECT film_id, title, genre, imdb_rating, stock_total, is_available
  FROM v_film_catalog
 WHERE is_available = 1
 ORDER BY imdb_rating DESC;

-- 2. Позиции склада ниже минимального остатка --------------------------------
SELECT film_id, title, warehouse_address, stock_qty, min_stock, stock_state
  FROM v_stock_control
 WHERE below_minimum = 1
 ORDER BY stock_qty;

-- 3. Топ-5 фильмов по числу продаж -------------------------------------------
SELECT s.film_id,
       s.film_title,
       COUNT(*)          AS sales_count,
       SUM(s.is_online)  AS online_count
  FROM sale s
 GROUP BY s.film_id, s.film_title
 ORDER BY sales_count DESC, s.film_title
 LIMIT 5;

-- 4. Продажи по сотрудникам --------------------------------------------------
SELECT e.employee_id,
       e.full_name,
       COUNT(s.sale_id)  AS sales_count,
       COALESCE(SUM(s.is_online), 0) AS online_count,
       DATE(MIN(s.sale_date)) AS first_sale,
       DATE(MAX(s.sale_date)) AS last_sale
  FROM employee e
  LEFT JOIN sale s ON s.employee_id = e.employee_id
 GROUP BY e.employee_id, e.full_name
 ORDER BY sales_count DESC;

-- 5. Покупатели с бонусными картами ------------------------------------------
SELECT customer_id, full_name, bonus_points, sales_count, last_sale_date
  FROM v_customer_summary
 WHERE has_bonus_card = 1
 ORDER BY bonus_points DESC;

-- 6. Состояние выплат --------------------------------------------------------
SELECT employee_name, bank_name, account_number, shifts_worked, hours_worked,
       remaining_payout, state, payout_date, next_payout_date
  FROM v_employee_payroll
 ORDER BY remaining_payout DESC;

-- 7. Итоги по месяцам --------------------------------------------------------
SELECT sale_month, sales_count, online_count, customers_count, films_count
  FROM v_monthly_sales
 ORDER BY sale_month;

-- 8. Покупатели без покупок --------------------------------------------------
SELECT c.customer_id, c.full_name
  FROM customer c
 WHERE NOT EXISTS (SELECT 1 FROM sale s WHERE s.customer_id = c.customer_id);

-- 9. Поиск фильма по части названия ------------------------------------------
SELECT film_id, title, genre, release_date, is_available
  FROM film
 WHERE title LIKE '%Начало%'
 ORDER BY release_date DESC;

-- 10. Оформление продажи в транзакции ---------------------------------------
--     Остаток склада уменьшается, «Наличие» пересчитывается триггерами.
START TRANSACTION;

INSERT INTO sale (customer_id, employee_id, film_id, sale_date, is_online)
VALUES (2, 1, 4, NOW(), TRUE);

SELECT film_id, title, stock_total, is_available
  FROM v_film_catalog
 WHERE film_id = 4;

COMMIT;

-- 11. Продажа фильма, которого нет на складе, отклоняется триггером ---------
--     Ожидаемая ошибка: «Фильм отсутствует на складе (остаток 0)»
-- INSERT INTO sale (customer_id, employee_id, film_id) VALUES (1, 1, 7);

-- 12. Приёмка товара на склад ------------------------------------------------
UPDATE warehouse
   SET stock_qty = stock_qty + 5
 WHERE film_id = 7
   AND warehouse_address = 'г. Москва, склад №1, ул. Складская, д. 4';

SELECT film_id, title, stock_total, is_available
  FROM v_film_catalog
 WHERE film_id = 7;

-- 13. Отметка выплаты зарплаты -----------------------------------------------
UPDATE payroll
   SET remaining_payout = 0,
       state            = 'выплачено',
       payout_date      = CURDATE(),
       next_payout_date = DATE_ADD(CURDATE(), INTERVAL 1 MONTH)
 WHERE employee_id = 3;

SELECT employee_name, remaining_payout, state, payout_date, next_payout_date
  FROM v_employee_payroll
 WHERE employee_id = 3;

-- 14. Начисление бонусных баллов ---------------------------------------------
UPDATE customer
   SET bonus_points = bonus_points + 50
 WHERE customer_id = 1;

SELECT customer_id, full_name, bonus_points FROM customer WHERE customer_id = 1;

-- 15. План выполнения запроса ------------------------------------------------
EXPLAIN
SELECT c.full_name, COUNT(*) AS sales_count
  FROM sale s
  JOIN customer c ON c.customer_id = s.customer_id
 GROUP BY c.full_name
 ORDER BY sales_count DESC
 LIMIT 5;
