-- ============================================================================
--  СУБД «Прокат фильмов» — схема базы данных (MySQL 8.0.16+)
--  Структура повторяет ER-диаграмму (8 сущностей):
--    Покупатель, Таблица продажи, Сотрудник, Бухгалтерия,
--    Реквизиты банка по з/п проекту, Фильмы, Склад, Фильм на складе
--
--  Файл:   mysql/01_schema.sql
--  Запуск: mysql -u root -p < mysql/01_schema.sql
--
--  ВНИМАНИЕ! Скрипт ПЕРЕСОЗДАЁТ базу film_rental (все данные удаляются).
--  Требуется MySQL 8.0.16+ (проверки CHECK) — на 5.7 они игнорируются.
-- ============================================================================

-- Файл в кодировке UTF-8: чтобы кириллица в данных и CHECK читалась верно
SET NAMES utf8mb4;

DROP DATABASE IF EXISTS film_rental;
CREATE DATABASE film_rental
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;
USE film_rental;

-- ============================================================================
-- 1. Покупатель
-- ============================================================================
CREATE TABLE customer (
    customer_id     INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    full_name       VARCHAR(150) NOT NULL,
    gender          ENUM('М', 'Ж') NOT NULL,
    address         VARCHAR(255),
    has_bonus_card  BOOLEAN NOT NULL DEFAULT FALSE,
    bonus_points    INT NOT NULL DEFAULT 0,
    postal_address  VARCHAR(255),
    passport_series VARCHAR(4) NOT NULL,
    passport_number VARCHAR(6) NOT NULL,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT customer_bonus_points_chk   CHECK (bonus_points >= 0),
    CONSTRAINT customer_bonus_card_chk     CHECK (has_bonus_card = 1 OR bonus_points = 0),
    CONSTRAINT customer_passport_series_chk CHECK (passport_series REGEXP '^[0-9]{4}$'),
    CONSTRAINT customer_passport_number_chk CHECK (passport_number REGEXP '^[0-9]{6}$'),
    CONSTRAINT customer_passport_uq        UNIQUE (passport_series, passport_number),
    INDEX customer_full_name_idx (full_name)
) ENGINE = InnoDB;

-- ============================================================================
-- 2. Сотрудник
-- ============================================================================
CREATE TABLE employee (
    employee_id     INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    full_name       VARCHAR(150) NOT NULL,
    address         VARCHAR(255),
    postal_address  VARCHAR(255),
    passport_series VARCHAR(4) NOT NULL,
    passport_number VARCHAR(6) NOT NULL,
    hire_date       DATE NOT NULL,
    created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT employee_passport_series_chk CHECK (passport_series REGEXP '^[0-9]{4}$'),
    CONSTRAINT employee_passport_number_chk CHECK (passport_number REGEXP '^[0-9]{6}$'),
    CONSTRAINT employee_passport_uq         UNIQUE (passport_series, passport_number),
    INDEX employee_full_name_idx (full_name)
) ENGINE = InnoDB;

-- ============================================================================
-- 3. Реквизиты банка по з/п проекту
-- ============================================================================
CREATE TABLE bank_detail (
    bank_id               INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    bank_name             VARCHAR(150) NOT NULL,
    bik                   VARCHAR(9)  NOT NULL,
    correspondent_account VARCHAR(20) NOT NULL,
    kpp                   VARCHAR(9),
    inn                   VARCHAR(12),
    CONSTRAINT bank_detail_name_uq      UNIQUE (bank_name),
    CONSTRAINT bank_detail_bik_chk      CHECK (bik REGEXP '^[0-9]{9}$'),
    CONSTRAINT bank_detail_corr_acc_chk CHECK (correspondent_account REGEXP '^[0-9]{20}$'),
    CONSTRAINT bank_detail_kpp_chk      CHECK (kpp IS NULL OR kpp REGEXP '^[0-9]{9}$'),
    CONSTRAINT bank_detail_inn_chk      CHECK (inn IS NULL OR inn REGEXP '^([0-9]{10}|[0-9]{12})$')
) ENGINE = InnoDB;

-- ============================================================================
-- 4. Бухгалтерия
-- ============================================================================
CREATE TABLE payroll (
    payroll_id       INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    employee_id      INT UNSIGNED NOT NULL,
    bank_id          INT UNSIGNED,
    account_number   VARCHAR(20) NOT NULL,
    shifts_worked    INT NOT NULL DEFAULT 0,
    hours_worked     DECIMAL(7,2) NOT NULL DEFAULT 0,
    remaining_payout DECIMAL(12,2) NOT NULL DEFAULT 0,
    state            ENUM('не выплачено', 'частично выплачено', 'выплачено')
                     NOT NULL DEFAULT 'не выплачено',
    payout_date      DATE,
    next_payout_date DATE,
    created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT payroll_employee_fk FOREIGN KEY (employee_id)
        REFERENCES employee (employee_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT payroll_bank_fk FOREIGN KEY (bank_id)
        REFERENCES bank_detail (bank_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT payroll_account_number_chk CHECK (account_number REGEXP '^[0-9]{20}$'),
    CONSTRAINT payroll_shifts_chk    CHECK (shifts_worked >= 0),
    CONSTRAINT payroll_hours_chk     CHECK (hours_worked >= 0),
    CONSTRAINT payroll_remaining_chk CHECK (remaining_payout >= 0),
    CONSTRAINT payroll_state_chk     CHECK (state <> 'выплачено' OR remaining_payout = 0),
    CONSTRAINT payroll_dates_chk     CHECK (next_payout_date IS NULL
                                             OR payout_date IS NULL
                                             OR next_payout_date >= payout_date),
    CONSTRAINT payroll_employee_date_uq UNIQUE (employee_id, payout_date),
    INDEX payroll_employee_idx (employee_id),
    INDEX payroll_bank_idx (bank_id)
) ENGINE = InnoDB;

-- ============================================================================
-- 5. Фильмы
-- ============================================================================
CREATE TABLE film (
    film_id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    title            VARCHAR(200) NOT NULL,
    genre            VARCHAR(60) NOT NULL,
    duration_minutes SMALLINT UNSIGNED NOT NULL,
    imdb_rating      DECIMAL(3,1),
    kinopoisk_rating DECIMAL(3,1),
    release_date     DATE,
    is_available     BOOLEAN NOT NULL DEFAULT TRUE,
    created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT film_title_date_uq UNIQUE (title, release_date),
    CONSTRAINT film_duration_chk  CHECK (duration_minutes > 0 AND duration_minutes <= 600),
    CONSTRAINT film_imdb_chk      CHECK (imdb_rating IS NULL OR imdb_rating BETWEEN 0 AND 10),
    CONSTRAINT film_kinopoisk_chk CHECK (kinopoisk_rating IS NULL OR kinopoisk_rating BETWEEN 0 AND 10),
    INDEX film_genre_idx (genre),
    INDEX film_title_idx (title)
) ENGINE = InnoDB;

-- ============================================================================
-- 6. Склад
-- ============================================================================
CREATE TABLE warehouse (
    warehouse_id      INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    film_id           INT UNSIGNED NOT NULL,
    shipment_date     DATE,
    stock_qty         INT NOT NULL DEFAULT 0,
    min_stock         INT NOT NULL DEFAULT 0,
    warehouse_address VARCHAR(255) NOT NULL,
    CONSTRAINT warehouse_film_fk FOREIGN KEY (film_id)
        REFERENCES film (film_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT warehouse_stock_chk     CHECK (stock_qty >= 0),
    CONSTRAINT warehouse_min_stock_chk CHECK (min_stock >= 0),
    CONSTRAINT warehouse_film_address_uq UNIQUE (film_id, warehouse_address),
    INDEX warehouse_film_idx (film_id)
) ENGINE = InnoDB;

-- ============================================================================
-- 7. Фильм на складе (физические экземпляры)
-- ============================================================================
CREATE TABLE film_stock (
    stock_item_id    INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    film_id          INT UNSIGNED NOT NULL,
    inventory_number VARCHAR(30) NOT NULL,
    storage_cell     VARCHAR(30),
    title            VARCHAR(200) NOT NULL,
    CONSTRAINT film_stock_film_fk FOREIGN KEY (film_id)
        REFERENCES film (film_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT film_stock_inventory_uq UNIQUE (inventory_number),
    CONSTRAINT film_stock_inventory_chk CHECK (CHAR_LENGTH(TRIM(inventory_number)) > 0),
    INDEX film_stock_film_idx (film_id)
) ENGINE = InnoDB;

-- ============================================================================
-- 8. Таблица продажи
-- ============================================================================
CREATE TABLE sale (
    sale_id      INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    customer_id  INT UNSIGNED NOT NULL,
    employee_id  INT UNSIGNED NOT NULL,
    film_id      INT UNSIGNED NOT NULL,
    film_title   VARCHAR(200) NOT NULL,
    sale_date    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    is_online    BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT sale_customer_fk FOREIGN KEY (customer_id)
        REFERENCES customer (customer_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT sale_employee_fk FOREIGN KEY (employee_id)
        REFERENCES employee (employee_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT sale_film_fk FOREIGN KEY (film_id)
        REFERENCES film (film_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT sale_film_title_chk CHECK (CHAR_LENGTH(TRIM(film_title)) > 0),
    INDEX sale_customer_idx (customer_id),
    INDEX sale_employee_idx (employee_id),
    INDEX sale_film_idx (film_id),
    INDEX sale_date_idx (sale_date)
) ENGINE = InnoDB;

-- ============================================================================
--  ТРИГГЕРЫ и служебные процедуры/функции
-- ============================================================================
DELIMITER $$

-- Пересчёт film.is_available по суммарному остатку на складе -----------------
CREATE PROCEDURE sp_refresh_film_availability(IN p_film_id INT UNSIGNED)
BEGIN
    UPDATE film
       SET is_available = COALESCE(
               (SELECT SUM(w.stock_qty) FROM warehouse w WHERE w.film_id = p_film_id), 0) > 0
     WHERE film_id = p_film_id;
END$$

-- Склад для списания/возврата: сначала позиция с ненулевым остатком ----------
CREATE FUNCTION fn_pick_warehouse(p_film_id INT UNSIGNED)
RETURNS INT UNSIGNED
READS SQL DATA
BEGIN
    DECLARE v_warehouse_id INT UNSIGNED;

    SELECT w.warehouse_id
      INTO v_warehouse_id
      FROM warehouse w
     WHERE w.film_id = p_film_id
     ORDER BY (w.stock_qty > 0) DESC, w.stock_qty DESC, w.warehouse_id
     LIMIT 1;

    RETURN v_warehouse_id;
END$$

-- Изменение остатка склада -> пересчёт «Наличие» у фильма --------------------
--  UPDATE выполняется прямо в триггере (без CALL процедуры), чтобы не зависеть
--  от особенностей вызова процедур из триггеров. Сама процедура
--  sp_refresh_film_availability остаётся для ручного пересчёта.
CREATE TRIGGER trg_warehouse_availability_ins
AFTER INSERT ON warehouse
FOR EACH ROW
BEGIN
    UPDATE film
       SET is_available = COALESCE(
               (SELECT SUM(w.stock_qty) FROM warehouse w WHERE w.film_id = NEW.film_id), 0) > 0
     WHERE film_id = NEW.film_id;
END$$

CREATE TRIGGER trg_warehouse_availability_upd
AFTER UPDATE ON warehouse
FOR EACH ROW
BEGIN
    UPDATE film
       SET is_available = COALESCE(
               (SELECT SUM(w.stock_qty) FROM warehouse w WHERE w.film_id = NEW.film_id), 0) > 0
     WHERE film_id = NEW.film_id;

    IF OLD.film_id <> NEW.film_id THEN
        UPDATE film
           SET is_available = COALESCE(
                   (SELECT SUM(w.stock_qty) FROM warehouse w WHERE w.film_id = OLD.film_id), 0) > 0
         WHERE film_id = OLD.film_id;
    END IF;
END$$

CREATE TRIGGER trg_warehouse_availability_del
AFTER DELETE ON warehouse
FOR EACH ROW
BEGIN
    UPDATE film
       SET is_available = COALESCE(
               (SELECT SUM(w.stock_qty) FROM warehouse w WHERE w.film_id = OLD.film_id), 0) > 0
     WHERE film_id = OLD.film_id;
END$$

-- Продажа: подстановка названия/наличия и контроль остатка -------------------
CREATE TRIGGER trg_sale_before_insert
BEFORE INSERT ON sale
FOR EACH ROW
BEGIN
    DECLARE v_title     VARCHAR(200);
    DECLARE v_available TINYINT;
    DECLARE v_stock     INT;

    SELECT f.title, f.is_available
      INTO v_title, v_available
      FROM film f
     WHERE f.film_id = NEW.film_id;

    IF v_title IS NULL THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Фильм с указанным ID не найден';
    END IF;

    SET NEW.film_title   = v_title;
    SET NEW.is_available = v_available;

    SELECT SUM(w.stock_qty)
      INTO v_stock
      FROM warehouse w
     WHERE w.film_id = NEW.film_id;

    IF v_stock IS NULL OR v_stock <= 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Фильм отсутствует на складе (остаток 0)';
    END IF;
END$$

-- Продажа списывает экземпляр со склада -------------------------------------
CREATE TRIGGER trg_sale_after_insert
AFTER INSERT ON sale
FOR EACH ROW
BEGIN
    DECLARE v_warehouse_id INT UNSIGNED;

    SET v_warehouse_id = fn_pick_warehouse(NEW.film_id);

    IF v_warehouse_id IS NULL THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Для фильма нет записи на складе';
    END IF;

    UPDATE warehouse
       SET stock_qty = stock_qty - 1
     WHERE warehouse_id = v_warehouse_id;
END$$

-- Удаление продажи возвращает экземпляр на склад -----------------------------
CREATE TRIGGER trg_sale_after_delete
AFTER DELETE ON sale
FOR EACH ROW
BEGIN
    DECLARE v_warehouse_id INT UNSIGNED;

    SET v_warehouse_id = fn_pick_warehouse(OLD.film_id);

    UPDATE warehouse
       SET stock_qty = stock_qty + 1
     WHERE warehouse_id = v_warehouse_id;
END$$

-- Смена фильма в продаже ----------------------------------------------------
CREATE TRIGGER trg_sale_before_update
BEFORE UPDATE ON sale
FOR EACH ROW
BEGIN
    DECLARE v_title     VARCHAR(200);
    DECLARE v_available TINYINT;
    DECLARE v_stock     INT;

    IF OLD.film_id <> NEW.film_id THEN
        SELECT f.title, f.is_available
          INTO v_title, v_available
          FROM film f
         WHERE f.film_id = NEW.film_id;

        IF v_title IS NULL THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Фильм с указанным ID не найден';
        END IF;

        SELECT SUM(w.stock_qty)
          INTO v_stock
          FROM warehouse w
         WHERE w.film_id = NEW.film_id;

        IF v_stock IS NULL OR v_stock <= 0 THEN
            SIGNAL SQLSTATE '45000'
                SET MESSAGE_TEXT = 'Фильм отсутствует на складе (остаток 0)';
        END IF;

        SET NEW.film_title   = v_title;
        SET NEW.is_available = v_available;
    END IF;
END$$

CREATE TRIGGER trg_sale_after_update
AFTER UPDATE ON sale
FOR EACH ROW
BEGIN
    DECLARE v_old_warehouse_id INT UNSIGNED;
    DECLARE v_new_warehouse_id INT UNSIGNED;

    IF OLD.film_id <> NEW.film_id THEN
        SET v_old_warehouse_id = fn_pick_warehouse(OLD.film_id);

        UPDATE warehouse
           SET stock_qty = stock_qty + 1
         WHERE warehouse_id = v_old_warehouse_id;

        SET v_new_warehouse_id = fn_pick_warehouse(NEW.film_id);

        UPDATE warehouse
           SET stock_qty = stock_qty - 1
         WHERE warehouse_id = v_new_warehouse_id;
    END IF;
END$$

DELIMITER ;

-- ============================================================================
--  Схема готова: 8 таблиц + триггеры; представления — mysql/03_views.sql,
--  тестовые данные — mysql/02_seed.sql.
-- ============================================================================
