# Чанковая загрузка файлов

Проект для загрузки больших файлов с использованием чанков (multipart upload) через S3-совместимое API.

## Архитектура

Проект состоит из двух частей:

### Backend (Node.js + Express)

Backend сервер, который:

- Инициализирует multipart upload через S3 API
- Генерирует presigned URLs для загрузки каждого чанка
- Завершает multipart upload после загрузки всех чанков
- Сохраняет метаданные файлов в SQLite базу данных через Prisma

**Важно:** Backend использует **AWS SDK для JavaScript** для работы с S3-совместимым хранилищем через **HTTP API**, а не нативный MinIO клиент. Это позволяет использовать любой S3-совместимый сервис (MinIO, AWS S3, DigitalOcean Spaces и т.д.).

### Frontend (Vue.js + Vite)

Веб-интерфейс для:

- Выбора файлов (drag & drop или через диалог)
- Разбиения файла на чанки (по 5MB)
- Параллельной загрузки чанков через presigned URLs
- Отображения прогресса загрузки
- Просмотра списка загруженных файлов

## Технологии

### Backend

- **Node.js** + **Express** - веб-сервер
- **AWS SDK v2** - работа с S3 API через HTTP
- **Prisma** - ORM для работы с базой данных
- **SQLite** - база данных для хранения метаданных файлов

### Frontend

- **Vue.js 3** - фронтенд фреймворк
- **Vite** - сборщик и dev-сервер
- **Axios** - HTTP клиент

### Хранилище

- **MinIO** - S3-совместимое объектное хранилище (запускается через Docker)

## S3 API

Проект использует стандартный **S3 REST API** для работы с объектным хранилищем:

- `createMultipartUpload` - инициализация multipart upload
- `uploadPart` - загрузка отдельного чанка через presigned URL
- `completeMultipartUpload` - завершение загрузки всех чанков
- `getObject` - получение presigned URL для скачивания

**Документация S3 API:**

- [AWS S3 API Reference](https://docs.aws.amazon.com/AmazonS3/latest/API/Welcome.html)
- [S3 Multipart Upload API](https://docs.aws.amazon.com/AmazonS3/latest/API/API_UploadPart.html)
- [Presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/PresignedUrlUploadObject.html)

## Установка и запуск

### Предварительные требования

- Node.js 18+
- Docker и Docker Compose (для MinIO)
- npm или yarn

### 1. Запуск MinIO

```bash
docker-compose up -d
```

MinIO будет доступен:

- API: http://localhost:9000
- Console: http://localhost:9001
- Credentials: `minioadmin` / `minioadmin`

### 2. Настройка Backend

```bash
cd backend
npm install
```

Создайте файл `.env` в папке `backend`:

```env
PORT=3000
MINIO_ENDPOINT=localhost
MINIO_PORT=9000
MINIO_USE_SSL=false
MINIO_ACCESS_KEY=minioadmin
MINIO_SECRET_KEY=minioadmin
MINIO_BUCKET=uploads
CORS_ORIGIN=http://localhost:5173
```

Инициализируйте базу данных:

```bash
npm run prisma:generate
npm run prisma:migrate
```

Запустите backend:

```bash
npm start
# или для разработки с автоперезагрузкой:
npm run dev
```

Backend будет доступен на http://localhost:3000

### 3. Настройка Frontend

```bash
cd frontend
npm install
```

Запустите frontend:

```bash
npm run dev
```

Frontend будет доступен на http://localhost:5173

## Использование

1. Откройте http://localhost:5173 в браузере
2. Выберите файл (перетащите или нажмите на область загрузки)
3. Нажмите "Загрузить файл"
4. Дождитесь завершения загрузки
5. Файл появится в списке загруженных файлов с возможностью скачать

## Структура проекта

```
sampleChunkUpload/
├── backend/
│   ├── server.js          # Основной сервер
│   ├── package.json
│   ├── .env               # Переменные окружения (создать вручную)
│   └── prisma/
│       ├── schema.prisma  # Схема базы данных
│       └── dev.db         # SQLite база данных (создается автоматически)
├── frontend/
│   ├── src/
│   │   ├── App.vue        # Главный компонент
│   │   ├── main.js
│   │   └── style.css
│   ├── package.json
│   └── vite.config.js
├── docker-compose.yml     # Конфигурация MinIO
└── README.md
```

## API Endpoints

### `POST /api/upload/init`

Инициализирует multipart upload и возвращает presigned URLs для каждого чанка.

**Request:**

```json
{
  "fileName": "example.pdf",
  "fileSize": 10485760,
  "mimeType": "application/pdf",
  "chunkCount": 2
}
```

**Response:**

```json
{
  "uploadId": "xxx",
  "objectKey": "uuid-filename.pdf",
  "chunkUrls": [
    {
      "partNumber": 1,
      "url": "https://..."
    }
  ]
}
```

### `POST /api/upload/complete`

Завершает multipart upload и сохраняет метаданные файла.

**Request:**

```json
{
  "uploadId": "xxx",
  "objectKey": "uuid-filename.pdf",
  "fileName": "example.pdf",
  "fileSize": 10485760,
  "mimeType": "application/pdf",
  "parts": [
    {
      "partNumber": 1,
      "etag": "xxx"
    }
  ]
}
```

### `GET /api/files`

Возвращает список всех загруженных файлов.

### `GET /health`

Проверка здоровья сервера.

## Особенности реализации

- **Чанки по 5MB** - файлы разбиваются на части по 5 мегабайт для эффективной загрузки
- **Presigned URLs** - каждый чанк загружается напрямую в хранилище через временную ссылку
- **Multipart Upload** - используется стандартный S3 multipart upload для больших файлов
- **Прямая загрузка** - чанки загружаются напрямую в хранилище, минуя backend сервер
- **Прогресс в реальном времени** - отображение прогресса загрузки каждого файла

## Лицензия

См. файл LICENSE
