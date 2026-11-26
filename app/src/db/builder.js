/* ============================================================================
 *  builder.js — «Мастер запросов»: готовые вопросы на человеческом языке.
 *
 *  Пользователь выбирает карточку, отвечает на 1–3 вопроса (жанр, сколько
 *  строк показать), а мастер собирает настоящий SQL. Шаблоны написаны под
 *  схему film_rental и проверяются в tools/check-sql.mjs.
 *
 *  Правило безопасности: все значения подставляются в SQL только через
 *  числа с ограничением диапазона или через экранирование одинарной кавычки.
 * ========================================================================== */

export const GENRES = [
    'драма', 'комедия', 'боевик', 'фантастика', 'триллер',
    'ужасы', 'спорт', 'мелодрама', 'детектив', 'приключения',
    'фэнтези', 'анимация', 'документальный', 'криминал', 'военный'
];

const GENRE_OPTIONS = [
    { value: '', label: 'любой жанр' },
    ...GENRES.map((genre) => ({ value: genre, label: genre }))
];

const LIMIT_OPTIONS = [1, 3, 5, 10, 20, 50].map((n) => ({
    value: String(n),
    label: String(n)
}));

/** Целое число в безопасном диапазоне. */
function int(value, fallback, min, max) {
    const n = Number.parseInt(value, 10);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
}

/** Строка внутри SQL-литерала: одна кавычка превращается в две. */
function text(value) {
    return String(value == null ? '' : value).replace(/'/g, "''");
}

function genreCondition(genre, column = 'genre') {
    return genre ? `\n   and ${column} = '${text(genre)}'` : '';
}

const SORTS = {
    rating: 'imdb_rating desc nulls last, kinopoisk_rating desc nulls last, title',
    box_office: 'box_office desc nulls last, title',
    year: 'release_date desc nulls last, title',
    duration: 'duration_minutes desc, title',
    title: 'title'
};

const SHOW_TABLES = {
    film: { table: 'film', label: 'фильмы (film)' },
    customer: { table: 'customer', label: 'покупатели (customer)' },
    sale: { table: 'sale', label: 'продажи (sale)' },
    warehouse: { table: 'warehouse', label: 'склад (warehouse)' },
    v_film_catalog: { table: 'v_film_catalog', label: 'каталог (v_film_catalog)' }
};

export const QUERY_TEMPLATES = [
    {
        id: 'show-table',
        icon: '▦',
        title: 'Просто показать таблицу',
        question: 'Хочу посмотреть, что лежит в базе',
        description: 'Самый простой запрос: выбрать таблицу и ограничить число строк. С него удобно начинать знакомство с данными.',
        fields: [
            {
                name: 'table',
                label: 'Какую таблицу показать',
                kind: 'select',
                value: 'film',
                options: Object.entries(SHOW_TABLES).map(([value, item]) => ({ value, label: item.label })),
                hint: 'SELECT * означает «показать все колонки». Название таблицы пишется после FROM.'
            },
            {
                name: 'limit',
                label: 'Сколько строк показать',
                kind: 'select',
                value: '20',
                options: LIMIT_OPTIONS,
                hint: 'LIMIT 20 — не выводить больше 20 строк, чтобы таблица читалась.'
            }
        ],
        build(values) {
            const chosen = SHOW_TABLES[values.table] || SHOW_TABLES.film;
            const limit = int(values.limit, 20, 1, 100);
            return `select *\n  from ${chosen.table}\n limit ${limit};`;
        },
        explain: [
            { code: 'select *', text: 'покажи все колонки таблицы' },
            { code: 'from film', text: 'возьми данные из таблицы film (фильмы)' },
            { code: 'limit 20', text: 'остановись после 20 строк' }
        ]
    },
    {
        id: 'top-grossing',
        icon: '💰',
        title: 'Самый кассовый фильм',
        question: 'Какой фильм собрал больше всех денег?',
        description: 'Сортируем фильмы по кассовым сборам (film.box_office) по убыванию и берём первую строку. Можно выбрать жанр и показать больше фильмов.',
        fields: [
            {
                name: 'genre',
                label: 'Жанр',
                kind: 'select',
                value: '',
                options: GENRE_OPTIONS,
                hint: 'Пусто — среди всех фильмов. Иначе добавится условие WHERE genre = …'
            },
            {
                name: 'limit',
                label: 'Сколько фильмов показать',
                kind: 'select',
                value: '1',
                options: LIMIT_OPTIONS,
                hint: 'Для ответа «самый кассовый» достаточно 1. Можно посмотреть топ-3 или топ-10.'
            }
        ],
        build(values) {
            const limit = int(values.limit, 1, 1, 100);
            const genre = String(values.genre || '');
            return `select film_id, title, genre, release_date, box_office, imdb_rating
  from film
 where box_office is not null${genreCondition(genre)}
 order by box_office desc, title
 limit ${limit};`;
        },
        explain: [
            { code: 'select title, box_office', text: 'покажи название и кассовые сборы' },
            { code: 'from film', text: 'источник — таблица фильмов' },
            { code: 'where box_office is not null', text: 'пропусти фильмы без данных о кассе' },
            { code: 'order by box_office desc', text: 'сначала самые большие сборы' },
            { code: 'limit 1', text: 'оставь только первую строку — это и есть ответ' }
        ],
        resultHint: 'Первая строка результата — самый кассовый фильм (по полю box_office).'
    },
    {
        id: 'top-rated',
        icon: '⭐',
        title: 'Лучшие фильмы по рейтингу',
        question: 'Какие фильмы самые высоко оценённые?',
        description: 'Сортируем по оценке IMDb, при равенстве — по Кинопоиску. Можно ограничить жанр и минимальную оценку.',
        fields: [
            {
                name: 'genre',
                label: 'Жанр',
                kind: 'select',
                value: '',
                options: GENRE_OPTIONS,
                hint: 'Например, «фантастика» — тогда в результат попадут только фантастические фильмы.'
            },
            {
                name: 'minRating',
                label: 'Минимальный рейтинг IMDb',
                kind: 'number',
                value: '0',
                min: 0,
                max: 10,
                step: 0.1,
                hint: '0 — без ограничения. 8.5 — только очень высокие оценки.'
            },
            {
                name: 'limit',
                label: 'Сколько фильмов показать',
                kind: 'select',
                value: '10',
                options: LIMIT_OPTIONS,
                hint: 'ORDER BY задаёт порядок, LIMIT — сколько строк оставить.'
            }
        ],
        build(values) {
            const limit = int(values.limit, 10, 1, 100);
            const genre = String(values.genre || '');
            const min = Number(values.minRating);
            const minRating = Number.isFinite(min) ? Math.min(10, Math.max(0, min)) : 0;
            const minCondition = minRating > 0 ? `\n   and imdb_rating >= ${minRating.toFixed(1)}` : '';
            return `select film_id, title, genre, release_date, imdb_rating, kinopoisk_rating, box_office
  from film
 where imdb_rating is not null${minCondition}${genreCondition(genre)}
 order by imdb_rating desc nulls last, kinopoisk_rating desc nulls last, title
 limit ${limit};`;
        },
        explain: [
            { code: 'where imdb_rating is not null', text: 'убираем фильмы без оценки' },
            { code: 'order by imdb_rating desc', text: 'сначала самые высокие оценки IMDb' },
            { code: 'kinopoisk_rating desc', text: 'при равенстве смотрим на Кинопоиск' },
            { code: 'limit 10', text: 'показываем только первые 10 строк' }
        ],
        resultHint: 'Верхняя строка — лучший фильм по версии IMDb.'
    },
    {
        id: 'top3-rating',
        icon: '🥇',
        title: 'Топ-3 фильма по рейтингам',
        question: 'Покажи ровно три лучших фильма',
        description: 'Готовый ответ на вопрос «топ-3 по рейтингу»: сортировка по IMDb и Кинопоиску плюс LIMIT 3. Число строк можно изменить.',
        fields: [
            {
                name: 'genre',
                label: 'Жанр',
                kind: 'select',
                value: '',
                options: GENRE_OPTIONS,
                hint: 'Можно получить топ-3 внутри одного жанра.'
            },
            {
                name: 'limit',
                label: 'Сколько мест на пьедестале',
                kind: 'select',
                value: '3',
                options: LIMIT_OPTIONS,
                hint: 'По умолчанию 3 — ровно как в вопросе.'
            }
        ],
        build(values) {
            const limit = int(values.limit, 3, 1, 100);
            const genre = String(values.genre || '');
            return `select film_id, title, genre, release_date, imdb_rating, kinopoisk_rating, box_office
  from film
 where imdb_rating is not null${genreCondition(genre)}
 order by imdb_rating desc nulls last, kinopoisk_rating desc nulls last, title
 limit ${limit};`;
        },
        explain: [
            { code: 'top-3', text: 'это обычный SELECT с ORDER BY и LIMIT 3' },
            { code: 'order by imdb_rating desc', text: 'сначала самая высокая оценка' },
            { code: 'limit 3', text: 'первые три строки и есть топ-3' }
        ],
        resultHint: 'Строки идут сверху вниз: 1-е, 2-е и 3-е место.'
    },

    {
        id: 'top-per-genre',
        icon: '🏆',
        title: 'Топ-3 в каждом жанре',
        question: 'Кто лидер в каждом жанре?',
        description: 'Оконная функция row_number() нумерует фильмы внутри каждого жанра, а внешний запрос оставляет только первые N мест. Это уже сложный, но очень полезный запрос.',
        fields: [
            {
                name: 'metric',
                label: 'По какому показателю выбирать',
                kind: 'select',
                value: 'imdb_rating',
                options: [
                    { value: 'imdb_rating', label: 'по рейтингу IMDb' },
                    { value: 'box_office', label: 'по кассовым сборам' }
                ],
                hint: 'Можно выбрать лучших по оценке или самых кассовых внутри жанра.'
            },
            {
                name: 'places',
                label: 'Сколько мест в каждом жанре',
                kind: 'select',
                value: '3',
                options: LIMIT_OPTIONS,
                hint: 'Например, 3 — топ-3 в каждом жанре.'
            }
        ],
        build(values) {
            const places = int(values.places, 3, 1, 50);
            const byBoxOffice = values.metric === 'box_office';
            const metric = byBoxOffice ? 'f.box_office' : 'f.imdb_rating';
            return `select genre, place, title, imdb_rating, box_office
  from (
        select f.genre,
               f.title,
               f.imdb_rating,
               f.box_office,
               row_number() over (
                   partition by f.genre
                   order by ${metric} desc nulls last, f.title
               ) as place
          from film f
       ) ranked
 where place <= ${places}
 order by genre, place;`;
        },
        explain: [
            { code: 'partition by f.genre', text: 'нумеруем отдельно внутри каждого жанра' },
            { code: 'order by … desc', text: 'лучший фильм получает place = 1' },
            { code: 'where place <= 3', text: 'оставляем только первые три места' },
            { code: 'order by genre, place', text: 'результат сгруппирован по жанрам' }
        ],
        resultHint: 'В каждом жанре будет не больше N строк — по одной на место.'
    },
    {
        id: 'by-genre',
        icon: '🎭',
        title: 'Фильмы выбранного жанра',
        question: 'Покажи фильмы одного жанра',
        description: 'Простой фильтр WHERE по жанру и настраиваемая сортировка. Хороший пример того, как меняется ORDER BY.',
        fields: [
            {
                name: 'genre',
                label: 'Жанр',
                kind: 'select',
                value: 'драма',
                options: GENRE_OPTIONS.filter((option) => option.value),
                hint: 'WHERE genre = … оставляет только выбранный жанр.'
            },
            {
                name: 'sort',
                label: 'Сортировка',
                kind: 'select',
                value: 'rating',
                options: [
                    { value: 'rating', label: 'по рейтингу IMDb' },
                    { value: 'box_office', label: 'по кассовым сборам' },
                    { value: 'year', label: 'по году выпуска' },
                    { value: 'duration', label: 'по длине фильма' },
                    { value: 'title', label: 'по названию' }
                ],
                hint: 'ORDER BY управляет тем, какая строка окажется первой.'
            },
            {
                name: 'limit',
                label: 'Сколько строк показать',
                kind: 'select',
                value: '20',
                options: LIMIT_OPTIONS,
                hint: 'LIMIT уменьшает размер результата.'
            }
        ],
        build(values) {
            const genre = String(values.genre || 'драма');
            const sort = SORTS[values.sort] || SORTS.rating;
            const limit = int(values.limit, 20, 1, 100);
            return `select film_id, title, release_date, duration_minutes,
       imdb_rating, kinopoisk_rating, box_office
  from film
 where genre = '${text(genre)}'
 order by ${sort}
 limit ${limit};`;
        },
        explain: [
            { code: "where genre = 'драма'", text: 'фильтр: только выбранный жанр' },
            { code: 'order by imdb_rating desc', text: 'порядок строк задаёт выбранная сортировка' },
            { code: 'limit 20', text: 'не больше 20 строк в ответе' }
        ]
    },

    {
        id: 'search-title',
        icon: '🔎',
        title: 'Найти фильм по названию',
        question: 'Как найти фильм, если помню только часть названия?',
        description: 'ILIKE ищет подстроку без учёта регистра: % означает «любые символы» до и после запроса. Можно дополнительно выбрать жанр.',
        fields: [
            {
                name: 'q',
                label: 'Часть названия',
                kind: 'text',
                value: 'Дюна',
                hint: 'Например, «Дюн» найдёт «Дюна». Пустое поле покажет все фильмы.'
            },
            {
                name: 'genre',
                label: 'Жанр',
                kind: 'select',
                value: '',
                options: GENRE_OPTIONS,
                hint: 'Необязательное уточнение.'
            }
        ],
        build(values) {
            const q = String(values.q || '').trim();
            const genre = String(values.genre || '');
            const where = [];
            if (q) where.push(`title ilike '%${text(q)}%'`);
            if (genre) where.push(`genre = '${text(genre)}'`);
            return `select film_id, title, genre, release_date, imdb_rating, box_office
  from film${where.length ? `\n where ${where.join('\n   and ')}` : ''}
 order by imdb_rating desc nulls last, title
 limit 20;`;
        },
        explain: [
            { code: "title ilike '%Дюн%'", text: 'ищем эту подстроку в названии' },
            { code: '%…%', text: 'знак процента заменяет любые символы' },
            { code: 'ilike', text: 'как like, но не обращает внимания на регистр' }
        ]
    },
    {
        id: 'best-sellers',
        icon: '🛒',
        title: 'Что покупают чаще всего',
        question: 'Какие фильмы продаются лучше других?',
        description: 'LEFT JOIN присоединяет продажи к фильмам, GROUP BY считает количество продаж, SUM — число проданных экземпляров. Фильмы без продаж тоже попадут в результат с нулём.',
        fields: [
            {
                name: 'genre',
                label: 'Жанр',
                kind: 'select',
                value: '',
                options: GENRE_OPTIONS,
                hint: 'Можно посмотреть лидеров продаж внутри жанра.'
            },
            {
                name: 'limit',
                label: 'Сколько фильмов показать',
                kind: 'select',
                value: '10',
                options: LIMIT_OPTIONS,
                hint: 'Сортировка идёт по числу продаж, затем по числу экземпляров.'
            }
        ],
        build(values) {
            const genre = String(values.genre || '');
            const limit = int(values.limit, 10, 1, 100);
            const genreWhere = genre ? `\n where f.genre = '${text(genre)}'` : '';
            return `select f.film_id,
       f.title,
       f.genre,
       count(s.sale_id)::int              as sales,
       coalesce(sum(s.quantity), 0)::int  as copies
  from film f
  left join sale s on s.film_id = f.film_id${genreWhere}
 group by f.film_id, f.title, f.genre
 order by sales desc, copies desc, f.title
 limit ${limit};`;
        },
        explain: [
            { code: 'left join sale', text: 'присоединяем продажи; фильмы без продаж сохраняются' },
            { code: 'group by f.film_id', text: 'считаем сразу по каждому фильму' },
            { code: 'count(s.sale_id) as sales', text: 'сколько раз фильм покупали' },
            { code: 'sum(s.quantity) as copies', text: 'сколько экземпляров продали' }
        ]
    },

    {
        id: 'best-customers',
        icon: '👥',
        title: 'Лучшие покупатели',
        question: 'Кто покупает чаще всех?',
        description: 'Готовое представление v_customer_summary уже содержит число покупок и дату последней. Остаётся отфильтровать и отсортировать.',
        fields: [
            {
                name: 'minSales',
                label: 'Минимум покупок',
                kind: 'number',
                value: '1',
                min: 0,
                max: 100000,
                step: 1,
                hint: 'WHERE sales_count >= … отбрасывает редких покупателей.'
            },
            {
                name: 'limit',
                label: 'Сколько покупателей показать',
                kind: 'select',
                value: '10',
                options: LIMIT_OPTIONS,
                hint: 'LIMIT работает после сортировки.'
            }
        ],
        build(values) {
            const minSales = int(values.minSales, 1, 0, 100000);
            const limit = int(values.limit, 10, 1, 100);
            return `select customer_id, full_name, sales_count, copies, last_sale_date
  from v_customer_summary
 where sales_count >= ${minSales}
 order by sales_count desc, copies desc, full_name
 limit ${limit};`;
        },
        explain: [
            { code: 'from v_customer_summary', text: 'представление уже считает продажи по каждому покупателю' },
            { code: 'where sales_count >= 1', text: 'оставляем только тех, кто что-то купил' },
            { code: 'order by sales_count desc', text: 'самые активные — сверху' }
        ]
    },
    {
        id: 'genre-money',
        icon: '📊',
        title: 'Касса и продажи по жанрам',
        question: 'Какие жанры приносят больше всего?',
        description: 'Представление v_genre_stats заранее считает количество фильмов, средний рейтинг, кассу и продажи по каждому жанру. Это пример готовой аналитической витрины.',
        fields: [
            {
                name: 'sort',
                label: 'По чему сортировать',
                kind: 'select',
                value: 'total_box_office',
                options: [
                    { value: 'total_box_office', label: 'по общей кассе' },
                    { value: 'sales_count', label: 'по числу продаж' },
                    { value: 'avg_imdb', label: 'по среднему рейтингу' },
                    { value: 'films', label: 'по числу фильмов' }
                ],
                hint: 'Сортировка по убыванию: лидер окажется сверху.'
            },
            {
                name: 'limit',
                label: 'Сколько жанров показать',
                kind: 'select',
                value: '20',
                options: LIMIT_OPTIONS,
                hint: 'В базе 15 жанров, поэтому 20 покажет все.'
            }
        ],
        build(values) {
            const sort = ['sales_count', 'avg_imdb', 'films'].includes(values.sort)
                ? values.sort
                : 'total_box_office';
            const limit = int(values.limit, 20, 1, 100);
            return `select genre, films, avg_imdb, total_box_office, sales_count, copies_sold
  from v_genre_stats
 order by ${sort} desc, genre
 limit ${limit};`;
        },
        explain: [
            { code: 'from v_genre_stats', text: 'готовая сводка по жанрам — без GROUP BY в запросе' },
            { code: 'total_box_office', text: 'сумма кассовых сборов всех фильмов жанра' },
            { code: 'order by total_box_office desc', text: 'самый прибыльный жанр — первым' }
        ]
    },
    {
        id: 'above-average',
        icon: '📈',
        title: 'Фильмы с кассой выше средней',
        question: 'Кто собрал больше среднего?',
        description: 'Подзапрос (SELECT avg(box_office) FROM film) считает среднюю кассу, а внешний запрос оставляет фильмы выше этого порога. Так работают сравнения с агрегатом.',
        fields: [
            {
                name: 'times',
                label: 'Во сколько раз выше средней',
                kind: 'number',
                value: '1',
                min: 0.1,
                max: 100,
                step: 0.1,
                hint: '1 — просто выше средней. 3 — втрое выше средней кассы.'
            },
            {
                name: 'limit',
                label: 'Сколько фильмов показать',
                kind: 'select',
                value: '15',
                options: LIMIT_OPTIONS,
                hint: 'Самые кассовые из прошедших порог — сверху.'
            }
        ],
        build(values) {
            const times = Number(values.times);
            const factor = Number.isFinite(times) ? Math.min(100, Math.max(0.1, times)) : 1;
            const limit = int(values.limit, 15, 1, 100);
            return `select title, genre, box_office, imdb_rating
  from film
 where box_office > (select avg(box_office) from film) * ${factor.toFixed(1)}
 order by box_office desc, title
 limit ${limit};`;
        },
        explain: [
            { code: 'select avg(box_office)', text: 'подзапрос считает среднюю кассу по всем фильмам' },
            { code: 'where box_office > …', text: 'оставляем только фильмы выше порога' },
            { code: '* 1.0', text: 'коэффициент позволяет поднять планку' }
        ]
    }
];

/** Значения полей по умолчанию для выбранного шаблона. */
export function defaultValues(template) {
    const values = {};
    template.fields.forEach((field) => {
        values[field.name] = String(field.value == null ? '' : field.value);
    });
    return values;
}

