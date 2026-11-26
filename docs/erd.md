# Соответствие схемы на рисунке и базы данных

Все 8 сущностей диаграммы «СУБД для проката фильмов» перенесены в БД один-к-одному:
названия полей в интерфейсе/документации сохранены, в SQL использованы
латинские имена (ниже — таблица перевода).

## 1. Покупатель → `customer`

| Поле на рисунке | Колонка | Тип (PostgreSQL / MySQL) | Примечание |
|---|---|---|---|
| ID | `customer_id` | `integer identity` / `INT AUTO_INCREMENT` | PK |
| ФИО | `full_name` | `varchar(150)` | индекс по `lower(full_name)` |
| Пол | `gender` | `ENUM('М','Ж')` | |
| Адрес | `address` | `text` / `varchar(255)` | |
| Бонусная карта наличие Да/Нет | `has_bonus_card` | `boolean` / `TINYINT(1)` | `DEFAULT false` |
| Остаток баллов на бонусном счете | `bonus_points` | `integer` | `CHECK >= 0`; без карты всегда 0 |
| Почтовый адрес | `postal_address` | `text` / `varchar(255)` | |
| Серия номер паспорта | `passport_series`, `passport_number` | `varchar(4)`, `varchar(6)` | разбито на два поля, `UNIQUE` пара, `CHECK` на цифры |

## 2. Таблица продажи → `sale`

| Поле на рисунке | Колонка | Тип | Примечание |
|---|---|---|---|
| ID Покупателя | `customer_id` | `integer` | FK → `customer` |
| ID Сотрудника | `employee_id` | `integer` | FK → `employee` |
| ID Фильма | `film_id` | `integer` | FK → `film` |
| Название фильма | `film_title` | `varchar(200)` | снимок названия, заполняется триггером |
| Дата продажи | `sale_date` | `timestamptz` / `DATETIME` | `DEFAULT now()` |
| Наличие Да/Нет | `is_available` | `boolean` | на момент продажи, ставится триггером |
| Онлайн Да/Нет | `is_online` | `boolean` | |
| — | `sale_id` | `integer identity` | PK (в диаграмме не выделен, нужен для уникальности строки) |

## 3. Сотрудник → `employee`

| Поле на рисунке | Колонка | Тип |
|---|---|---|
| ID | `employee_id` | PK |
| ФИО | `full_name` | `varchar(150)` |
| Адрес | `address` | `text` |
| Почтовый адрес | `postal_address` | `text` |
| Серия номер паспорта | `passport_series`, `passport_number` | `varchar(4)`, `varchar(6)` |
| Дата приема на работу | `hire_date` | `date` |

## 4. Бухгалтерия → `payroll`

| Поле на рисунке | Колонка | Тип | Примечание |
|---|---|---|---|
| Номер счета | `account_number` | `varchar(20)` | `CHECK` 20 цифр |
| Наименование банка | `bank_id` | FK → `bank_detail.bank_id` | вместо текста — ссылка на справочник |
| Отработано смен | `shifts_worked` | `integer` | `CHECK >= 0` |
| Отработано часов | `hours_worked` | `numeric(7,2)` | `CHECK >= 0` |
| Остаток выплат | `remaining_payout` | `numeric(12,2)` | `CHECK >= 0` |
| Состояние выплаты | `state` | `ENUM('не выплачено','частично выплачено','выплачено')` | «выплачено» ⇒ остаток = 0 |
| Дата выплаты | `payout_date` | `date` | `UNIQUE (employee_id, payout_date)` |
| Дата следующей выплаты | `next_payout_date` | `date` | `CHECK >= payout_date` |
| — | `employee_id` | FK → `employee` | связь «Сотрудник → Бухгалтерия» |
| — | `payroll_id` | PK | |

## 5. Реквизиты банка по з/п проекту → `bank_detail`

| Поле на рисунке | Колонка | Тип | Примечание |
|---|---|---|---|
| Наименование банка | `bank_name` | `varchar(150)` | `UNIQUE`, ключ связи |
| БИК | `bik` | `varchar(9)` | 9 цифр |
| Корреспондентский счет (корр. счет) | `correspondent_account` | `varchar(20)` | 20 цифр |
| КПП банка | `kpp` | `varchar(9)` | 9 цифр |
| ИНН банка | `inn` | `varchar(12)` | 10 или 12 цифр |
| — | `bank_id` | PK | |

## 6. Фильмы → `film`

| Поле на рисунке | Колонка | Тип | Примечание |
|---|---|---|---|
| ID | `film_id` | PK | |
| Название фильма | `title` | `varchar(200)` | `UNIQUE (title, release_date)` |
| Жанр | `genre` | `varchar(60)` | индекс |
| Длина фильма | `duration_minutes` | `smallint` | минуты, 1..600 |
| Оценка IMDB | `imdb_rating` | `numeric(3,1)` | 0..10 |
| Оценка Кинопоиск | `kinopoisk_rating` | `numeric(3,1)` | 0..10 |
| Дата выхода | `release_date` | `date` | |
| — (добавлено) | `box_office` | `numeric(15,2)` | кассовые сборы, `CHECK >= 0`, индекс `DESC` для отчёта «самый кассовый фильм» |
| — (вычисляемые) | `title_words` / `title_length` | `integer` | `GENERATED ... STORED`: число слов и длина названия для сортировок |
| Наличие Да/Нет | `is_available` | `boolean` | пересчитывается триггером по остаткам склада |

## 7. Склад → `warehouse`

| Поле на рисунке | Колонка | Тип | Примечание |
|---|---|---|---|
| ID фильма | `film_id` | FK → `film` | `UNIQUE (film_id, warehouse_address)` |
| Дата отгрузки | `shipment_date` | `date` | |
| Остаток на складе | `stock_qty` | `integer` | `CHECK >= 0`, уменьшается при продаже |
| Минимальный остаток | `min_stock` | `integer` | `CHECK >= 0`, для отчёта «ниже минимума» |
| Адрес склада | `warehouse_address` | `text` | |
| — | `warehouse_id` | PK | |

## 8. Фильм на складе → `film_stock`

| Поле на рисунке | Колонка | Тип | Примечание |
|---|---|---|---|
| ID по названию | `film_id` | FK → `film` | в диаграмме ключ взят «по названию» |
| Инвентарный номер | `inventory_number` | `varchar(30)` | `UNIQUE` |
| Ячейка / Место хранения | `storage_cell` | `varchar(30)` | |
| Название | `title` | `varchar(200)` | дубль названия для отчётов |
| — | `stock_item_id` | PK | |

## Связи (стрелки на рисунке)

```
customer 1 ──── * sale * ──── 1 employee        (ID покупателя, ID сотрудника)
film     1 ──── * sale                          (ID фильма)
employee 1 ──── * payroll * ──── 1 bank_detail  (Сотрудник → Бухгалтерия → Банк)
film     1 ──── * warehouse                     (Склад: ID фильма)
film     1 ──── * film_stock                    (Фильм на складе: ID по названию)
```

## Что добавлено сверх рисунка (и почему)

* **Суррогатные PK** (`sale_id`, `warehouse_id`, `stock_item_id`, `payroll_id`, `bank_id`) —
  нужны для однозначной идентификации строки и внешних ключей.
* **«Да/Нет» → `boolean`** вместо текста: удобнее фильтровать и индексировать.
* **«Состояние выплаты» → ENUM** — фиксированный список значений.
* **Разбивка «Серия номер паспорта»** на два поля + `CHECK` на цифры.
* **`bank_name` вынесен в справочник** `bank_detail` (иначе реквизиты дублировались бы
  в каждой строке бухгалтерии).
* **Технические поля**: `created_at` (аудит), индексы по FK и по названиям для поиска.
* **Триггеры**: продажа уменьшает остаток склада, удаление продажи — возвращает;
  `film.is_available` всегда соответствует сумме остатков на складе.
