# Сервер и восстановление Udana

## Чистая установка

1. Клонируйте этот репозиторий. Сохраните копию `.env.example` как `.env` и ограничьте чтение файла владельцем. Сгенерируйте два отдельных случайных значения командой `openssl rand -hex 32`.
2. Поставьте свой HTTPS-адрес в `WORK_APP_ORIGIN`, например `https://tasks.example.com`. Укажите DNS A/AAAA на свой сервер. Оставьте привязку веб-порта к `127.0.0.1`.
3. Выполните `docker compose up -d --build`. Сервис `migrate` должен завершиться с кодом 0. `web`, `automation`, `csv` и `database` должны работать. PostgreSQL слушает в сети Compose без опубликованного порта. `sslmode=disable` относится к этой приватной Docker-сети. Для удалённого PostgreSQL используйте штатную проверку TLS и при необходимости `DATABASE_CA_CERT`.
4. Настройте HTTPS-прокси. Пример Caddyfile на хосте:

   ```caddyfile
   tasks.example.com {
     reverse_proxy 127.0.0.1:3000
   }
   ```

5. Откройте `/setup` на выбранном домене и используйте `WORK_SETUP_TOKEN` для создания первого администратора. После настройки очистите токен и пересоздайте `web` через `docker compose up -d web`.
6. Проверьте страницу `/login`, вход, создание задачи и загрузку из другого клиента. Просмотрите `docker compose logs --tail=50 web automation csv`. В `web` на внешнем HTTPS сохраняйте один канонический origin для браузера и клиентов.

Для локальной разработки нужны Node.js 24 и отдельный PostgreSQL. В `web/` выполните `npm ci`, создайте `.env.local` с `DATABASE_URL`, `WORK_SETUP_TOKEN` и `WORK_APP_ORIGIN`, затем запустите `npm run db:migrate` и `npm run dev`. Фоновые процессы собираются командами `npm run build:worker` и `node scripts/build-csv-worker.mjs`. Их каталоги статуса задают `WORK_AUTOMATION_STATUS_DIR` и `WORK_CSV_STATUS_DIR`.

## Снимок базы

Сохраните дамп вне VPS и зафиксируйте SHA-256. PostgreSQL содержит задачи, пользователей, обсуждения, журнал, встроенные файлы базы знаний и данные автоматизаций. Для вложений по внешним URL отдельно сохраняйте исходный объект или доступ к нему.

```bash
umask 077
docker compose exec -T database pg_dump -U udana -Fc udana > udana-postgres.dump
sha256sum udana-postgres.dump > udana-postgres.dump.sha256
pg_restore --list udana-postgres.dump > udana-postgres.toc
```

В приватной копии также храните версию исходников, конфигурацию прокси и параметры окружения. Периодически выполняйте пробное восстановление.

## Восстановление из дампа

Создайте новый пустой экземпляр с отдельным именем проекта Compose, отдельным портом и отдельным томом. По умолчанию Compose использует PostgreSQL 17. Для старой базы используйте `--no-owner --no-acl`, чтобы объекты принадлежали новому пользователю `udana`. Если целевая версия PostgreSQL старее исходной, поднимите совместимую версию перед восстановлением.

```bash
docker compose up -d database
docker compose exec -T database pg_isready -U udana -d udana
docker compose exec -T database pg_restore -U udana -d udana --no-owner --no-acl --exit-on-error < udana-postgres.dump
docker compose up -d --build
```

Проверьте количество задач и проектов, вход и открытие вложений. После смены домена заново соберите клиенты с новым адресом. База содержит хеши паролей, поэтому прежние пароли продолжают действовать. Если нужно отозвать старые сессии, очистите `work.auth_sessions` на восстановленной базе перед открытием сервиса.
