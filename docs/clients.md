# Клиенты Windows и Android

Оба клиента подключаются к уже развёрнутому серверу. Проверьте, что по выбранному адресу открывается `/login`, сертификат HTTPS доверенный, а `WORK_APP_ORIGIN` на сервере совпадает с адресом клиента.

## Windows

Требуются Windows x64 и Node.js 24. Из корня проекта выполните в PowerShell:

```powershell
Set-Location desktop
npm ci
npm test
'{"origin":"https://tasks.example.com"}' | Set-Content -Encoding ascii server.json
npm run dist
```

Установщик NSIS появится в `desktop/dist/`. Файл `server.json` упаковывается в сборку. Для локальной разработки можно задать `$env:UDANA_SERVER_ORIGIN='https://tasks.example.com'` и запустить `npm start`. Приложение открывает рабочее пространство только на настроенном домене. Сборка по умолчанию не подписана. Для распространения настройте собственную подпись Windows.

## Android

Нужны JDK 17 или 21, Gradle 8.13 и Android SDK Platform 36. Минимальная версия телефона — Android 8. Настройте Android SDK в Android Studio или через `ANDROID_HOME`.

```bash
cd android
gradle -PudanaOrigin=https://tasks.example.com :app:testDebugUnitTest :app:assembleDebug
```

Тестовый APK находится в `app/build/outputs/apk/debug/`. Для релиза задайте `UDANA_KEYSTORE` и `UDANA_STORE_PASSWORD` для хранилища с алиасом `udana`, затем запустите `:app:assembleRelease` с тем же `-PudanaOrigin`. Храните ключ и пароль за пределами репозитория. Если нужно обновить уже установленную сборку, сохраните идентификатор приложения и прежний ключ подписи и увеличьте `versionCode`.

Нативные экраны покрывают задачи, проекты, входящие и поиск. Глубокая карточка, база знаний и расширенные виды открываются через WebView. Кеш и очередь новых задач и комментариев сохраняются на устройстве. Фоновые уведомления проверяются периодически, поэтому возможна задержка.
