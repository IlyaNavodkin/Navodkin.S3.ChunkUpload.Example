import express from "express";
import cors from "cors";
import { PrismaClient } from "@prisma/client";
import AWS from "aws-sdk";
import { v4 as uuidv4 } from "uuid";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const prisma = new PrismaClient();

const PORT = process.env.PORT || 3000;
const MINIO_ENDPOINT = process.env.MINIO_ENDPOINT || "localhost";
const MINIO_PORT = process.env.MINIO_PORT || "9000";
const MINIO_USE_SSL = process.env.MINIO_USE_SSL || "false";
const MINIO_ACCESS_KEY = process.env.MINIO_ACCESS_KEY || "minioadmin";
const MINIO_SECRET_KEY = process.env.MINIO_SECRET_KEY || "minioadmin";
const BUCKET_NAME = process.env.MINIO_BUCKET || "uploads";
const CORS_ORIGIN = process.env.CORS_ORIGIN || "http://localhost:5173";

app.use(
  cors({
    origin: CORS_ORIGIN,
    credentials: true,
  })
);

app.use(express.json());

const s3Client = new AWS.S3({
  endpoint: `http${
    MINIO_USE_SSL === "true" ? "s" : ""
  }://${MINIO_ENDPOINT}:${MINIO_PORT}`,
  accessKeyId: MINIO_ACCESS_KEY,
  secretAccessKey: MINIO_SECRET_KEY,
  s3ForcePathStyle: true,
  signatureVersion: "v4",
  region: "us-east-1",
});

app.post("/api/upload/init", async (req, res) => {
  try {
    const { fileName, fileSize, mimeType, chunkCount } = req.body;

    if (!fileName || !fileSize || !chunkCount) {
      return res.status(400).json({
        error: "Отсутствуют обязательные поля: fileName, fileSize, chunkCount",
      });
    }

    const objectKey = `${uuidv4()}-${fileName}`;

    const multipartParams = {
      Bucket: BUCKET_NAME,
      Key: objectKey,
      ContentType: mimeType || "application/octet-stream",
    };

    const multipartUpload = await s3Client
      .createMultipartUpload(multipartParams)
      .promise();
    const uploadId = multipartUpload.UploadId;

    const chunkUrls = [];
    for (let partNumber = 1; partNumber <= chunkCount; partNumber++) {
      const presignedUrl = s3Client.getSignedUrl("uploadPart", {
        Bucket: BUCKET_NAME,
        Key: objectKey,
        UploadId: uploadId,
        PartNumber: partNumber,
        Expires: 3600,
      });
      chunkUrls.push({
        partNumber,
        url: presignedUrl,
      });
    }

    res.json({
      uploadId,
      objectKey,
      chunkUrls,
    });
  } catch (error) {
    console.error("Ошибка при инициализации загрузки:", error);
    res.status(500).json({
      error: "Ошибка при инициализации загрузки",
      details: error.message,
    });
  }
});

app.post("/api/upload/complete", async (req, res) => {
  try {
    const { uploadId, objectKey, fileName, fileSize, mimeType, parts } =
      req.body;

    if (!uploadId || !objectKey || !fileName || !fileSize || !parts) {
      return res.status(400).json({ error: "Отсутствуют обязательные поля" });
    }

    const completeParams = {
      Bucket: BUCKET_NAME,
      Key: objectKey,
      UploadId: uploadId,
      MultipartUpload: {
        Parts: parts.map((part) => ({
          ETag: part.etag,
          PartNumber: part.partNumber,
        })),
      },
    };

    await s3Client.completeMultipartUpload(completeParams).promise();

    const downloadUrl = s3Client.getSignedUrl("getObject", {
      Bucket: BUCKET_NAME,
      Key: objectKey,
      Expires: 604800,
    });

    const file = await prisma.file.create({
      data: {
        fileName,
        fileSize: parseInt(fileSize),
        mimeType: mimeType || null,
        uploadId,
        objectKey,
        downloadUrl,
      },
    });

    res.json({
      success: true,
      file: {
        id: file.id,
        fileName: file.fileName,
        fileSize: file.fileSize,
        downloadUrl: file.downloadUrl,
        createdAt: file.createdAt,
      },
    });
  } catch (error) {
    console.error("Ошибка при завершении загрузки:", error);
    res.status(500).json({
      error: "Ошибка при завершении загрузки",
      details: error.message,
    });
  }
});

app.get("/api/files", async (req, res) => {
  try {
    const files = await prisma.file.findMany({
      orderBy: {
        createdAt: "desc",
      },
    });
    res.json(files);
  } catch (error) {
    console.error("Ошибка при получении списка файлов:", error);
    res.status(500).json({
      error: "Ошибка при получении списка файлов",
      details: error.message,
    });
  }
});

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

async function initialize() {
  try {
    try {
      await s3Client.headBucket({ Bucket: BUCKET_NAME }).promise();
      console.log(`Bucket "${BUCKET_NAME}" уже существует`);
    } catch (error) {
      if (error.statusCode === 404) {
        await s3Client.createBucket({ Bucket: BUCKET_NAME }).promise();
        console.log(`Bucket "${BUCKET_NAME}" создан успешно`);
      } else {
        throw error;
      }
    }

    app.listen(PORT, () => {
      console.log(`Сервер запущен на порту ${PORT}`);
      console.log(`MinIO endpoint: ${MINIO_ENDPOINT}:${MINIO_PORT}`);
      console.log(`Bucket: ${BUCKET_NAME}`);
      console.log(`CORS origin: ${CORS_ORIGIN}`);
    });
  } catch (error) {
    console.error("Ошибка при инициализации:", error);
    process.exit(1);
  }
}

initialize();

process.on("SIGINT", async () => {
  await prisma.$disconnect();
  process.exit(0);
});
