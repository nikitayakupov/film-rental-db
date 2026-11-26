/* ============================================================================
 *  hints.js — подсказки для консоли запросов.
 *
 *  Каждая подсказка: заголовок, короткое объяснение и (необязательно) готовый
 *  SQL-фрагмент, который можно вставить в редактор одной кнопкой.
 *  Все фрагменты проверяются скриптом tools/check-sql.mjs (режим --examples).
 *  В шаблонах нельзя использовать обратные кавычки и ${...}.
 * ========================================================================== */

export const HINTS = [
    {
        id: 'start',
        title: 'С чего начать',
        icon: '▶',
        items: [
            {
                title: 'Схема уже подключена',
                text: 'Поисковый путь (search_path) — film_rental, public. Писать film_rental.film не нужно, достаточно film. Проверить: select current_schema();'
            },
            {
                title: 'Несколько запросов за раз',
                text: 'Точка с запятой разделяет операторы: каждый вернёт свою таблицу результатов ниже.',
                sql: 'select count(*) as films from film;\nselect count(*) as sales from sale;'
            },
            {
                title: 'Выполнить только выделенное',
                text: 'Выделите мышью часть текста и нажмите Ctrl+Enter — выполнится только фрагмент. Удобно отлаживать длинный запрос по частям.'
            },
            {
                title: 'Комментарии',
                text: 'Однострочный — два дефиса до конца строки, многострочный — /* ... */. Комментарии не влияют на результат и помогают объяснить запрос.'
            }
        ]
    },
    {
        id: 'sort',
        title: 'Сортировка: длина, слова, даты',
        icon: '↕',
        items: [
            {
                title: 'По возрастанию и по убыванию',
                text: 'ORDER BY колонка [ASC|DESC]. По умолчанию — ASC (от меньшего к большему).',
                sql: 'select title, duration_minutes\n  from film\n order by duration_minutes desc\n limit 5;'
            },
            {
                title: 'Сортировка по длине фильма',
                text: 'Длина хранится в film.duration_minutes — сортируем как обычное число.',
                sql: 'select title, duration_minutes\n  from film\n order by duration_minutes desc, title\n limit 10;'
            },
            {
                title: 'Сортировка по количеству слов в названии',
                text: 'film.title_words — вычисляемая колонка: PostgreSQL сам считает слова в названии. Ничего дополнительно писать не нужно.',
                sql: 'select title, title_words, title_length\n  from film\n order by title_words desc, title_length desc, title\n limit 10;'
            },
            {
                title: 'Если вычисляемой колонки нет — считаем сами',
                text: 'array_length(string_to_array(..., ...), 1) — количество слов; length(...) — длина строки в символах.',
                sql: "select title,\n       array_length(string_to_array(title, ' '), 1) as words\n  from film\n order by words desc\n limit 5;"
            },
            {
                title: 'Сортировка по длине названия',
                text: 'title_length — длина названия в символах (вычисляемая колонка film).',
                sql: 'select title, title_length\n  from film\n order by title_length desc\n limit 10;'
            },
            {
                title: 'Сортировка по дате',
                text: 'Даты сортируются как обычно. NULL (например «ещё не покупал») по умолчанию считается самым большим значением — наверх его или вниз решает NULLS FIRST / NULLS LAST.',
                sql: 'select customer_id, full_name, last_sale_date\n  from v_customer_summary\n order by last_sale_date desc nulls last, full_name\n limit 10;'
            },
            {
                title: 'Несколько ключей сортировки',
                text: 'Ключи перечисляются через запятую в порядке приоритета: сначала жанр, внутри жанра — рейтинг, при равенстве — длина.',
                sql: 'select genre, title, imdb_rating, duration_minutes\n  from film\n order by genre, imdb_rating desc, duration_minutes desc\n limit 12;'
            },
            {
                title: 'Сортировка по выражению',
                text: 'В ORDER BY можно ставить любое выражение или псевдоним колонки. NULLIF(...,0) превращает «не найдено» в NULL, чтобы такие строки ушли в конец.',
                sql: "select title, nullif(position(' ' in title), 0) as first_space\n  from film\n order by first_space desc nulls last, title\n limit 10;"
            },
            {
                title: 'Свой порядок через CASE',
                text: 'Если нужен не алфавит, а «важность», задайте порядок CASE-выражением.',
                sql: "select title, genre\n  from film\n order by case genre\n            when 'фантастика' then 1\n            when 'драма' then 2\n            when 'комедия' then 3\n            else 4\n          end, title\n limit 12;"
            },
            {
                title: 'Страницы результата',
                text: 'LIMIT — сколько строк, OFFSET — сколько пропустить. Без ORDER BY порядок строк не гарантирован, поэтому сортировка обязательна.',
                sql: 'select title, imdb_rating\n  from film\n order by imdb_rating desc, title\n limit 5 offset 10;'
            },
            {
                title: 'Сортировка в самой таблице результатов',
                text: 'Клик по заголовку колонки в таблице результата — сортировка по возрастанию, второй клик — по убыванию, третий — сброс. Shift+клик добавляет ключ: например жанр, затем рейтинг.'
            }
        ]
    },
    {
        id: 'filter',
        title: 'Фильтры и NULL',
        icon: '⏷',
        items: [
            {
                title: 'BETWEEN — диапазон',
                text: 'BETWEEN a AND b включает границы. Для дат тоже работает.',
                sql: 'select title, duration_minutes\n  from film\n where duration_minutes between 100 and 130\n order by duration_minutes;'
            },
            {
                title: 'IN — список значений',
                text: 'IN (…) короче, чем несколько OR.',
                sql: "select title, genre\n  from film\n where genre in ('комедия', 'триллер')\n order by genre, title;"
            },
            {
                title: 'LIKE и ILIKE',
                text: 'LIKE учитывает регистр, ILIKE — нет. % — любое количество символов, _ — ровно один символ.',
                sql: "select title\n  from film\n where title ilike '%отец%'\n    or title ilike '%кольца%';"
            },
            {
                title: 'NULL нельзя сравнить через =',
                text: 'Выражение колонка = NULL всегда даёт NULL (то есть «не истина»). Правильно: IS NULL / IS NOT NULL.',
                sql: 'select full_name, sales_count\n  from v_customer_summary\n where last_sale_date is null;'
            },
            {
                title: 'COALESCE и NULLIF',
                text: 'COALESCE(x, 0) подставляет 0 вместо NULL, NULLIF(x, 0) превращает 0 в NULL.',
                sql: "select title,\n       coalesce(imdb_rating, 0) as imdb,\n       nullif(kinopoisk_rating, 0) as kp\n  from film\n order by imdb desc\n limit 5;"
            }
        ]
    },
    {
        id: 'links',
        title: 'Связи таблиц: два ключа, самоссылки, составные',
        icon: '⇄',
        items: [
            {
                title: 'Два внешних ключа на одну таблицу',
                text: 'В sale есть и продавец (employee_id), и консультант (consultant_id) — оба ссылаются на employee. Поэтому employee присоединяется дважды, с разными псевдонимами.',
                sql: 'select s.sale_id, e.full_name as seller, k.full_name as consultant\n  from sale s\n  join employee e      on e.employee_id = s.employee_id\n  left join employee k on k.employee_id = s.consultant_id\n order by s.sale_date desc\n limit 8;'
            },
            {
                title: 'Самоссылка: иерархия сотрудников',
                text: 'employee.manager_id ссылается на employee.employee_id — таблица ссылается сама на себя, поэтому в запросе нужны два псевдонима.',
                sql: 'select e.full_name as employee, e.position, m.full_name as manager\n  from employee e\n  left join employee m on m.employee_id = e.manager_id\n order by e.employee_id;'
            },
            {
                title: 'Самоссылка: кто привёл покупателя',
                text: 'customer.referrer_id тоже самоссылка — так хранится «реферальная» связь покупателей.',
                sql: 'select c.full_name as customer, r.full_name as referrer\n  from customer c\n  join customer r on r.customer_id = c.referrer_id\n order by c.customer_id\n limit 10;'
            },
            {
                title: 'Составной ключ (две колонки)',
                text: 'sale и film_stock ссылаются на warehouse сразу парой (warehouse_id, film_id): продан/положен может быть только тот фильм, который есть на этом складе.',
                sql: 'select s.sale_id, s.warehouse_id, s.film_id, w.warehouse_address\n  from sale s\n  join warehouse w on w.warehouse_id = s.warehouse_id\n                  and w.film_id = s.film_id\n limit 8;'
            },
            {
                title: 'Рекурсивный запрос по иерархии',
                text: 'WITH RECURSIVE: сначала директор (manager_id IS NULL), затем подчинённые — по одному уровню за шаг.',
                sql: 'with recursive tree as (\n    select employee_id, full_name, 1 as level\n      from employee where manager_id is null\n    union all\n    select e.employee_id, e.full_name, t.level + 1\n      from employee e join tree t on t.employee_id = e.manager_id\n)\nselect level, full_name from tree order by level, full_name;'
            },
            {
                title: 'Как читать ER-диаграмму',
                text: 'На странице «Схема БД» стрелка идёт от зависимой таблицы к справочнику. Если между двумя таблицами несколько ключей, рисуется несколько стрелок; петля у таблицы — ссылка на саму себя.'
            }
        ]
    },
    {
        id: 'aggr',
        title: 'Агрегаты и оконные функции',
        icon: 'Σ',
        items: [
            {
                title: 'COUNT, SUM, AVG, GROUP BY',
                text: 'GROUP BY собирает строки в группы, агрегаты считают по каждой группе.',
                sql: 'select genre, count(*) as films, round(avg(duration_minutes), 1) as avg_len\n  from film\n group by genre\n order by films desc;'
            },
            {
                title: 'HAVING — фильтр по группе',
                text: 'WHERE фильтрует строки до группировки, HAVING — уже посчитанные группы.',
                sql: 'select genre, count(*) as films\n  from film\n group by genre\nhaving count(*) >= 3\n order by films desc;'
            },
            {
                title: 'FILTER — условный агрегат',
                text: 'count(*) FILTER (WHERE …) считает только подходящие строки, заменяя SUM(CASE …).',
                sql: 'select genre,\n       count(*) as films,\n       count(*) filter (where duration_minutes >= 150) as long_films\n  from film\n group by genre\n order by films desc;'
            },
            {
                title: 'Оконные функции: место внутри группы',
                text: 'OVER (PARTITION BY … ORDER BY …) считает ранг/сумму, не сворачивая строки в группы.',
                sql: 'select genre, title, sales,\n       rank() over (partition by genre order by sales desc) as place\n  from (select f.genre, f.title, count(s.sale_id) as sales\n          from film f left join sale s on s.film_id = f.film_id\n         group by f.genre, f.title) t\n order by genre, place\n limit 12;'
            },
            {
                title: 'LATERAL: последняя продажа каждого фильма',
                text: 'LATERAL позволяет подзапросу видеть колонки предыдущей таблицы — так берут «одну самую свежую строку на group».',
                sql: 'select f.title, last_sale.sale_date::date as last_sale\n  from film f\n  left join lateral (\n        select s.sale_date from sale s\n         where s.film_id = f.film_id\n         order by s.sale_date desc limit 1) last_sale on true\n order by last_sale.sale_date desc nulls last\n limit 8;'
            },
            {
                title: 'Анти-соединение: кто ничего не купил',
                text: 'LEFT JOIN + «ключ справа IS NULL» — классический способ найти строки без пары.',
                sql: 'select f.film_id, f.title\n  from film f\n  left join sale s on s.film_id = f.film_id\n where s.sale_id is null\n order by f.film_id;'
            }
        ]
    },
    {
        id: 'write',
        title: 'Изменение данных и триггеры',
        icon: '✎',
        items: [
            {
                title: 'Продажа: нужен склад',
                text: 'В sale обязателен warehouse_id — склад, с которого списываются экземпляры. Удобно брать его подзапросом по остаткам.',
                sql: 'insert into sale (customer_id, employee_id, warehouse_id, film_id, quantity)\nselect 1, 2, w.warehouse_id, w.film_id, 1\n  from warehouse w\n where w.stock_qty > 3\n order by w.warehouse_id\n limit 1\nreturning sale_id, film_title, warehouse_id;'
            },
            {
                title: 'Триггер сам уменьшает остаток',
                text: 'После вставки продажи trg_sale_sync_stock уменьшает warehouse.stock_qty на quantity. Название фильма и «Наличие» тоже подставляет триггер.',
                sql: 'select warehouse_id, film_id, stock_qty\n  from warehouse\n order by warehouse_id\n limit 5;'
            },
            {
                title: 'Пополнение склада',
                text: 'UPDATE остатка включает триггер trg_warehouse_sync_availability — film.is_available пересчитывается автоматически.',
                sql: 'update warehouse\n   set stock_qty = stock_qty + 1\n where warehouse_id = 1\nreturning warehouse_id, stock_qty;'
            },
            {
                title: 'Транзакция и откат',
                text: 'BEGIN … ROLLBACK — изменения не сохранятся. В консоли приложения весь введённый текст выполняется как один пакет.',
                sql: 'begin;\nupdate warehouse set stock_qty = stock_qty + 1 where warehouse_id = 1;\nselect stock_qty from warehouse where warehouse_id = 1;\nrollback;'
            },
            {
                title: 'Вернуть данные как было',
                text: 'Кнопка «Пересоздать БД» в боковой панели заново прогоняет postgres/01..03 — база станет ровно такой, как после установки.'
            }
        ]
    },
    {
        id: 'errors',
        title: 'Частые ошибки',
        icon: '!',
        items: [
            {
                title: '«column ... must appear in the GROUP BY clause»',
                text: 'Каждая колонка в SELECT должна быть либо в GROUP BY, либо внутри агрегатной функции (count/sum/avg/min/max).'
            },
            {
                title: '«null value in column warehouse_id violates not-null constraint»',
                text: 'При вставке продажи забыт склад: укажите warehouse_id и film_id, который на этом складе есть, — иначе сработает составной внешний ключ.'
            },
            {
                title: 'Ошибка триггера «Фильм ID … отсутствует на складе»',
                text: 'Остаток на выбранном складе равен нулю. Пополните склад (update warehouse set stock_qty = stock_qty + N …) или продавайте с другого склада.'
            },
            {
                title: 'Ошибка «Цикл в иерархии»',
                text: 'Триггер trg_employee_no_cycle не даёт сделать сотрудника подчинённым самому себе — напрямую или через цепочку руководителей.'
            },
            {
                title: '«syntax error at or near …»',
                text: 'Чаще всего забыта точка с запятой или кавычка. Кириллические строки пишут в одинарных кавычках: where title = \'Начало\'.'
            },
            {
                title: 'Мета-команды psql (\\dt, \\d, \\gset) не работают',
                text: 'Это команды клиента psql, а не сервера. Список таблиц и колонок — в боковой панели и на странице «Схема БД», а описание таблиц доступно через information_schema и pg_catalog.'
            },
            {
                title: 'После ошибки пакет отменяется',
                text: 'Если в одном пакете несколько операторов, ошибка в любом из них откатывает весь пакет. Запускайте проблемный оператор отдельно.'
            }
        ]
    }
];
