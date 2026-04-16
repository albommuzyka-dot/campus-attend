# Запуск на Windows (в 2 клика)

1. Установите Node.js LTS: https://nodejs.org/
2. Откройте папку проекта.
3. Выберите режим запуска:
   - `start-server.bat` — локально (`http://localhost:3000`)
   - `start-public.bat` — публично через интернет (ngrok URL)

## Данные для входа

- admin: `admin@campus.local` / `admin123`
- teacher: `teacher@campus.local` / `teacher123`
- teacher2: `teacher2@campus.local` / `teacher123`

## Примечание

- При первом запуске bat-файл сам выполнит `npm install`.
- Если сервер остановился, окно покажет `Server stopped`.
- Для публичного режима может понадобиться токен ngrok:
  - `ngrok config add-authtoken <YOUR_TOKEN>`

## Для macOS (терминал)

```bash
rm -f data/campus-attend.db
npm start
```
npm start
npm run public:tunnel