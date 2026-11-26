-- ============================================================================
--  05_variables.sql — как работать с переменными (MySQL 8)
--
--  Запуск: mysql -u root -p < mysql/05_variables.sql
--  Требует выполненного mysql/01_schema.sql и mysql/02_seed.sql.
--
--  ВАЖНО: в MySQL переменных тоже четыре вида:
--    1) @name          — пользовательская переменная сессии (SET @x := 1);
--    2) DECLARE        — локальная переменная, только внутри BEGIN...END
--                        хранимой процедуры/функции/триггера;
--    3) p_film_id      — входной параметр (IN) процедуры или функции;
--    4) NEW.колонка    — «переменная строки» внутри триггера.
--
--  Файл безопасен для данных: демонстрационная продажа откатывается (ROLLBACK),
--  временные процедуры удаляются сразу после вызова.
-- ============================================================================
USE film_rental;

-- ----------------------------------------------------------------------------
--  1. Пользовательские переменные сессии: SET @имя := значение
--     Типа у них нет: при сравнении приводите явно CAST(... AS UNSIGNED).
-- ----------------------------------------------------------------------------
SET @film_id := 4,
    @pattern := 'Шоушенк';

SELECT film_id, title, genre, is_available
  FROM film
 WHERE film_id = @film_id;

SELECT film_id, title
  FROM film
 WHERE title LIKE CONCAT('%', @pattern, '%');

SELECT CONCAT('Ищем фильм с ID ', @film_id) AS сообщение;

-- ----------------------------------------------------------------------------
--  2. Результат запроса -> переменная: SELECT ... INTO @имя
--     Запрос должен вернуть ровно одну строку (иначе ошибка/предупреждение).
-- ----------------------------------------------------------------------------
SELECT title, is_available
  INTO @title, @available
  FROM film
 WHERE film_id = @film_id;

SELECT COALESCE(SUM(w.stock_qty), 0)
  INTO @stock
  FROM warehouse w
 WHERE w.film_id = @film_id;

SELECT CONCAT('Фильм "', @title, '", наличие: ',
              IF(@available, 'да', 'нет'),
              ', на складе: ', @stock) AS описание;

-- ----------------------------------------------------------------------------
--  3. Локальные переменные DECLARE — только внутри BEGIN...END.
--     Объявления идут первыми, до обработчиков (HANDLER) и курсоров.
--     Так же устроен триггер trg_sale_before_insert (v_title, v_available, v_stock).
-- ----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS demo_variables;

DELIMITER $$
CREATE PROCEDURE demo_variables(IN p_film_id INT UNSIGNED)
BEGIN
    DECLARE v_title VARCHAR(200);        -- объявление без значения
    DECLARE v_stock INT DEFAULT 0;       -- объявление со значением

    SELECT f.title
      INTO v_title                       -- результат запроса -> переменная
      FROM film f
     WHERE f.film_id = p_film_id;

    SELECT COALESCE(SUM(w.stock_qty), 0)
      INTO v_stock
      FROM warehouse w
     WHERE w.film_id = p_film_id;

    SELECT CONCAT('Фильм "', v_title, '" (ID ', p_film_id,
                  '), на складе: ', v_stock) AS результат;
END$$
DELIMITER ;

CALL demo_variables(@film_id);
DROP PROCEDURE demo_variables;           -- убираем за собой

-- ----------------------------------------------------------------------------
--  4. Наши функции и процедуры: параметр p_film_id получает значение аргумента
-- ----------------------------------------------------------------------------
SELECT fn_pick_warehouse(3) AS склад_с_максимальным_остатком_фильма_3;
CALL sp_refresh_film_availability(@film_id);

-- ----------------------------------------------------------------------------
--  5. Динамический SQL: значение передаётся параметром ?, а не склейкой строк
-- ----------------------------------------------------------------------------
SET @sql := 'SELECT film_id, title FROM film WHERE film_id = ?';
PREPARE stmt FROM @sql;
EXECUTE stmt USING @film_id;
DEALLOCATE PREPARE stmt;
-- В MySQL 8.0.19+ внутри хранимых программ есть EXECUTE IMMEDIATE @sql USING ...;

-- ----------------------------------------------------------------------------
--  6. Практика: продажа «через переменные».
--     film_title и is_available подставляет trg_sale_before_insert,
--     остаток списывает trg_sale_after_insert.
-- ----------------------------------------------------------------------------
SET @customer_id := 2,
    @employee_id := 3;

START TRANSACTION;

INSERT INTO sale (customer_id, employee_id, film_id, is_online)
VALUES (@customer_id, @employee_id, @film_id, FALSE);

SELECT sale_id, film_title, is_available, sale_date
  FROM sale
 ORDER BY sale_id DESC
 LIMIT 1;

SELECT film_id, title, stock_total, is_available
  FROM v_film_catalog
 WHERE film_id = @film_id;

ROLLBACK;   -- демонстрация: данные остаются как были

-- ----------------------------------------------------------------------------
--  7. Ожидаемая ошибка: у фильма ID 7 («Дюна») остаток 0.
--     Ловим её обработчиком CONTINUE HANDLER + GET DIAGNOSTICS.
-- ----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS demo_no_stock;

DELIMITER $$
CREATE PROCEDURE demo_no_stock()
BEGIN
    DECLARE v_msg VARCHAR(255) DEFAULT '(сообщения не было)';

    DECLARE CONTINUE HANDLER FOR SQLEXCEPTION
    BEGIN
        GET DIAGNOSTICS CONDITION 1 v_msg = MESSAGE_TEXT;
    END;

    INSERT INTO sale (customer_id, employee_id, film_id, is_online)
    VALUES (2, 3, 7, FALSE);

    SELECT CONCAT('Ожидаемая ошибка перехвачена: ', v_msg) AS результат;
END$$
DELIMITER ;

CALL demo_no_stock();
DROP PROCEDURE demo_no_stock;
