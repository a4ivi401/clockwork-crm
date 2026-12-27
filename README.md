# Clockwork CRM

Личная CRM для учёта рабочего времени фрилансера: проекты-клиенты, этапы, задачи и подзадачи, таймер,
база знаний по задаче и выгрузка xlsx-отчёта о выполненных работах для оплаты.

Интерфейс — на украинском, русском и английском. Отчёт выгружается на любом из трёх языков, независимо от языка интерфейса.

## Возможности

- **Иерархия работ**: проект (клиент) → этап → задача → подзадача. Прогресс считается по выполненным подзадачам и
  поднимается до этапа и проекта.
- **Таймер на подзадачах**: один активный таймер на пользователя, переключение одной кнопкой с отменой,
  комментарий к записи, ручное добавление времени. Быстрый переход и запуск — `⌘K`.
- **Артефакты задачи**: markdown-документы, заметки и файлы (PDF, DOCX, презентации, таблицы, картинки…),
  связанные в граф (React Flow). Редактор с автосохранением, предпросмотр, импорт и скачивание `.md`;
  PDF, изображения, видео/аудио и `.txt` просматриваются прямо в браузере, остальное — скачиванием.
- **Отчёт «Звіт про виконані роботи»** в xlsx: строки по дням (по задачам или подзадачам), итоги формулами,
  сумма в USD и UAH по курсу НБУ на дату отчёта (подтягивается автоматически, можно поправить вручную).
  Каждый отчёт сохраняется в историю как снимок и скачивается повторно без изменений, даже если задачи потом правили.
- **Учёт и суммы**: журнал времени с фильтрами, ставка из профиля или своя для проекта.
- **Безопасность**: самостоятельной регистрации нет — аккаунты создаёт администратор из CLI.
  Сессия в httpOnly-cookie, блокировка входа на 15 минут после 15 неудачных попыток с одного адреса.
  Выход и смена пароля отзывают сессии на сервере.

## Стек

| Часть    | Технологии                                                              |
| -------- | ----------------------------------------------------------------------- |
| Frontend | React 19, Vite, Tailwind CSS 4, HeroUI v3, TanStack Query, React Flow, CodeMirror |
| Backend  | Node.js 24, TypeScript, Express 5, PostgreSQL (`pg`, чистый SQL), zod, ExcelJS |
| Деплой   | Docker Compose: Caddy (статика + HTTPS + прокси `/api`), backend, PostgreSQL 18 |

## Быстрый старт (production)

Нужны Docker и Docker Compose.

```bash
git clone https://github.com/a4ivi401/clockwork-crm.git
cd clockwork-crm
cp .env.example .env        # задайте POSTGRES_PASSWORD и JWT_SECRET (openssl rand -base64 48)
docker compose up -d --build
```

Приложение откроется на `http://localhost` (порт задаётся `HTTP_PORT`). Если вход не сохраняется (Safari или доступ по HTTP с другого
устройства), задайте `COOKIE_SECURE=false`. Миграции БД применяются автоматически при старте.

Создайте первого пользователя:

```bash
docker compose exec backend node dist/cli/user.js create <login> --name "Имя Фамилия"
# без --password пароль сгенерируется и будет выведен один раз
```

### HTTPS на своём домене

Укажите домен в `.env` — Caddy сам получит сертификат Let's Encrypt:

```env
SITE_ADDRESS=crm.example.com
COOKIE_SECURE=true
```

### За Cloudflare (Origin-сертификат)

Если домен проксируется через Cloudflare (оранжевое облако), используйте сертификат Cloudflare Origin CA:

1. Cloudflare → SSL/TLS → Origin Server → **Create Certificate** (RSA, срок до 15 лет).
2. Сохраните сертификат в `certs/origin.pem`, ключ — в `certs/origin.key` (папка не попадает в git).
3. SSL/TLS → Overview: режим **Full (strict)**.
4. В `.env`:

   ```env
   SITE_ADDRESS=crm.example.com
   TLS_MODE=cloudflare
   COOKIE_SECURE=true
   ```

5. `docker compose up -d`.

Caddy не обращается к Let's Encrypt и берёт IP посетителя из `CF-Connecting-IP`, причём только для запросов
с адресов Cloudflare (список в `caddy/Caddyfile`). Поэтому блокировка входа по IP работает и за прокси, а
подделать заголовок в обход Cloudflare нельзя.

### Рядом с другим проектом (уже есть Caddy на 80/443)

Порты 80/443 остаются у существующего Caddy, а Clockwork работает за ним без открытых портов,
через общую Docker-сеть `edge`.

1. Создайте сеть: `docker network create edge`.
2. Подключите к ней Caddy другого проекта в его `docker-compose.yml`:

   ```yaml
   services:
     caddy:
       networks: [default, edge]
   networks:
     edge:
       external: true
   ```

3. Добавьте сайт в его Caddyfile:

   ```caddyfile
   crm.example.com {
   	# tls /certs/origin.pem /certs/origin.key   # если сертификат Cloudflare Origin
   	reverse_proxy clockwork:80 {
   		header_up X-Forwarded-For {client_ip}
   	}
   }
   ```

   Если этот Caddy стоит за Cloudflare, добавьте в его глобальный блок (или объедините с существующим
   `servers`) доверие к Cloudflare, иначе `{client_ip}` будет адресом Cloudflare:

   ```caddyfile
   {
   	servers {
   		trusted_proxies static <диапазоны из caddy/client-ip/direct.caddy>
   		client_ip_headers CF-Connecting-IP
   	}
   }
   ```

4. В `.env` Clockwork:

   ```env
   COMPOSE_FILE=docker-compose.yml:docker-compose.edge.yml
   COOKIE_SECURE=true
   PUBLIC_URL=https://crm.example.com
   ```

5. `docker compose up -d --build` в Clockwork, затем перезапустите Caddy другого проекта.

### Установка как приложение

Clockwork — PWA: открывается без панели браузера, со своей иконкой.

- **iPhone / iPad (Safari)**: «Поделиться» → «На экран «Домой»».
- **Mac (Safari 17+)**: «Файл» → «Добавить в Dock».
- **Chrome / Edge**: значок установки в адресной строке.

Приложение на iOS хранит cookie отдельно от Safari, поэтому при первом запуске нужно войти ещё раз.
Скачивание файлов там идёт через меню «Поделиться» → «Сохранить в Файлы».
Service worker кэширует только оболочку SPA (`/`, `/assets/*`); данные `/api` всегда берутся из сети.

### Управление пользователями

```bash
docker compose exec backend node dist/cli/user.js list
docker compose exec backend node dist/cli/user.js passwd <login> [--password ...]
docker compose exec backend node dist/cli/user.js delete <login> --yes   # удаляет все данные пользователя
```

## MCP: подключение ИИ-ассистентов

Сервер MCP (Streamable HTTP) доступен по адресу `https://<ваш-домен>/api/mcp`. Отдельный процесс не нужен — он работает внутри backend.

**Claude (веб, Desktop, телефон)** — Settings → Connectors → Add custom connector, вставьте адрес сервера. Claude откроет CRM, вы войдёте и выберете права. Нужен публичный HTTPS; если backend стоит за вторым прокси (edge-режим), задайте `PUBLIC_URL`. Разрешены только адреса возврата Claude.

**Claude Code** — `claude mcp add --transport http clockwork-crm https://<ваш-домен>/api/mcp`, затем `/mcp` для входа.

**Другие клиенты и скрипты** — токен: меню пользователя → «MCP-подключения» → «Добавить токен» (показывается один раз, рядом готовые конфиги).

Подключения и токены отзываются на той же странице.

| Право | Что разрешает |
| --- | --- |
| `read` | проекты, задачи, артефакты, поиск, журнал времени, таймер, курс НБУ, превью отчётов |
| `time:write` | таймер, ручные записи, правка времени |
| `time:delete` | удаление записей времени |
| `reports:write` | сохранение отчётов (включает `read`) |
| `work:write` | создание и изменение проектов, этапов, задач, подзадач, артефактов |

Смена пароля не отзывает токены и подключения — отзывайте их на той же странице или из консоли:

```bash
docker compose exec backend node dist/cli/token.js create|list|revoke|delete <login> ...
```

## Переменные окружения

| Переменная          | По умолчанию   | Описание                                               |
| ------------------- | -------------- | ------------------------------------------------------ |
| `POSTGRES_PASSWORD` | —              | Пароль БД (обязательно)                                |
| `JWT_SECRET`        | —              | Секрет подписи сессий, не короче 32 символов (обязательно) |
| `APP_TIMEZONE`      | `Europe/Kyiv`  | Часовой пояс, по которому записи группируются по дням в отчёте |
| `SITE_ADDRESS`      | `:80`          | Домен для автоматического HTTPS или `:80` для HTTP     |
| `COOKIE_SECURE`     | `true`         | `false` — только для работы по HTTP без TLS            |
| `PUBLIC_URL`        | —              | Публичный адрес сайта. Обязателен для MCP, если `SITE_ADDRESS` — не сам домен (edge-режим) |
| `HTTP_PORT` / `HTTPS_PORT` | `80` / `443` | Порты на хосте                                   |
| `MAX_UPLOAD_MB`     | `50`           | Максимальный размер файла артефакта (файлы лежат в томе `uploads`). Если впереди стоит nginx, поднимите и его `client_max_body_size` |

## Разработка

```bash
cp backend/.env.example backend/.env               # задайте POSTGRES_PASSWORD (он же в DATABASE_URL)
docker compose --env-file backend/.env -f docker-compose.dev.yml up -d   # PostgreSQL на 127.0.0.1:5433

cd backend
npm install
npm run user:dev -- create demo --name "Demo" --password demo12345
npm run dev                                        # API на :3000

cd ../frontend
npm install
npm run dev                                        # SPA на :5173, /api проксируется на :3000
```

Проверки перед коммитом:

```bash
cd backend && npm run typecheck
cd frontend && npx tsc -b --noEmit && npm run build
```

## Структура

```
backend/            API: src/modules/<модуль>/{Repository → Service → Controller}, миграции в src/migrations
frontend/           SPA: src/api (клиент и хуки), src/features (страницы), src/components, src/i18n
caddy/              Caddyfile и Dockerfile, который собирает SPA
design/             Макеты (clockwork.pen, Pencil) и описание поведения интерфейса (INTERACTIONS.md)
docker-compose.yml  Production: caddy + backend + db
```

Подробные соглашения по архитектуре — в [CLAUDE.md](CLAUDE.md).

### Переводы

Ключи интерфейса — исходные русские строки: текст оборачивается в `t('…')`, перевод добавляется в
`frontend/src/i18n/en.ts` и `uk.ts` (сборка не пройдёт, если ключа нет). Сообщения сервера — в
`backend/src/core/i18n/messages.ts`, подписи xlsx-отчёта — в `backend/src/modules/exports/ReportLabels.ts`.
