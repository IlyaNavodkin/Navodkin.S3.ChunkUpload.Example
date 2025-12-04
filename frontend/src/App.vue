<template>
  <div id="app">
    <div class="container">
      <h1>📤 Чанковая загрузка файлов</h1>

      <div
        class="upload-area"
        :class="{ dragover: isDragging }"
        @click="triggerFileInput"
        @dragover.prevent="isDragging = true"
        @dragleave.prevent="isDragging = false"
        @drop.prevent="handleDrop"
      >
        <input
          ref="fileInput"
          type="file"
          class="file-input"
          @change="handleFileSelect"
        />
        <p>Перетащите файл сюда или нажмите для выбора</p>
      </div>

      <button
        class="upload-button"
        :disabled="uploading || !selectedFile"
        @click="handleUpload"
      >
        {{
          uploading
            ? "Загрузка..."
            : selectedFile
            ? "Загрузить файл"
            : "Выберите файл"
        }}
      </button>

      <div v-if="currentUpload" class="progress-container">
        <div class="progress-item">
          <div class="file-info">
            <span class="file-name">{{ currentUpload.fileName }}</span>
            <span class="file-size">{{
              formatFileSize(currentUpload.fileSize)
            }}</span>
          </div>
          <div class="progress-bar">
            <div
              class="progress-fill"
              :style="{ width: currentUpload.progress + '%' }"
            ></div>
          </div>
          <div class="status" :class="currentUpload.status">
            {{ getStatusText(currentUpload.status) }}
          </div>
        </div>
      </div>

      <div v-if="uploadedFiles.length > 0" class="files-list">
        <h2>Загруженные файлы</h2>
        <div v-for="file in uploadedFiles" :key="file.id" class="file-item">
          <div class="file-item-info">
            <div class="file-item-name">{{ file.fileName }}</div>
            <div class="file-item-meta">
              {{ formatFileSize(file.fileSize) }} •
              {{ formatDate(file.createdAt) }}
            </div>
          </div>
          <a :href="file.downloadUrl" target="_blank" class="download-button">
            Скачать
          </a>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import axios from "axios";

const API_BASE_URL = "http://localhost:3000/api";
const CHUNK_SIZE = 5 * 1024 * 1024;

export default {
  name: "App",
  data() {
    return {
      selectedFile: null,
      isDragging: false,
      uploading: false,
      currentUpload: null,
      uploadedFiles: [],
    };
  },
  mounted() {
    this.loadFiles();
  },
  methods: {
    triggerFileInput(event) {
      this.$refs.fileInput.click();
    },
    handleFileSelect(event) {
      const file = event.target.files[0];
      if (file) {
        this.selectedFile = file;
      }
    },
    handleDrop(event) {
      this.isDragging = false;
      const file = event.dataTransfer.files[0];
      if (file) {
        this.selectedFile = file;
      }
    },
    async handleUpload() {
      if (!this.selectedFile) {
        alert("Пожалуйста, выберите файл");
        return;
      }

      this.uploading = true;
      const file = this.selectedFile;
      const chunkCount = Math.ceil(file.size / CHUNK_SIZE);

      this.currentUpload = {
        fileName: file.name,
        fileSize: file.size,
        progress: 0,
        status: "uploading",
      };

      try {
        const initResponse = await axios.post(`${API_BASE_URL}/upload/init`, {
          fileName: file.name,
          fileSize: file.size,
          mimeType: file.type,
          chunkCount,
        });

        const { uploadId, objectKey, chunkUrls } = initResponse.data;

        const parts = [];
        for (let i = 0; i < chunkCount; i++) {
          const start = i * CHUNK_SIZE;
          const end = Math.min(start + CHUNK_SIZE, file.size);
          const chunk = file.slice(start, end);
          const chunkUrl = chunkUrls[i].url;

          const uploadResponse = await fetch(chunkUrl, {
            method: "PUT",
            body: chunk,
            headers: {
              "Content-Type": file.type || "application/octet-stream",
            },
          });

          if (!uploadResponse.ok) {
            throw new Error(`Ошибка загрузки чанка ${i + 1}`);
          }

          let etag =
            uploadResponse.headers.get("ETag") ||
            uploadResponse.headers.get("etag") ||
            "";
          etag = etag.replace(/"/g, "");

          if (!etag) {
            throw new Error(`Не удалось получить ETag для чанка ${i + 1}`);
          }

          parts.push({
            partNumber: i + 1,
            etag: etag,
          });

          this.currentUpload.progress = Math.round(
            ((i + 1) / chunkCount) * 100
          );
        }

        const completeResponse = await axios.post(
          `${API_BASE_URL}/upload/complete`,
          {
            uploadId,
            objectKey,
            fileName: file.name,
            fileSize: file.size,
            mimeType: file.type,
            parts,
          }
        );

        this.currentUpload.status = "success";
        this.currentUpload.progress = 100;

        await this.loadFiles();

        this.selectedFile = null;
        this.$refs.fileInput.value = "";

        setTimeout(() => {
          this.currentUpload = null;
        }, 3000);
      } catch (error) {
        console.error("Ошибка при загрузке:", error);
        this.currentUpload.status = "error";
        alert(
          "Ошибка при загрузке файла: " +
            (error.response?.data?.error || error.message)
        );
      } finally {
        this.uploading = false;
      }
    },
    async loadFiles() {
      try {
        const response = await axios.get(`${API_BASE_URL}/files`);
        this.uploadedFiles = response.data;
      } catch (error) {
        console.error("Ошибка при загрузке списка файлов:", error);
      }
    },
    formatFileSize(bytes) {
      if (bytes === 0) return "0 Bytes";
      const k = 1024;
      const sizes = ["Bytes", "KB", "MB", "GB"];
      const i = Math.floor(Math.log(bytes) / Math.log(k));
      return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + " " + sizes[i];
    },
    formatDate(dateString) {
      const date = new Date(dateString);
      return date.toLocaleString("ru-RU");
    },
    getStatusText(status) {
      const statusMap = {
        uploading: "Загрузка...",
        success: "✓ Файл успешно загружен",
        error: "✗ Ошибка при загрузке",
      };
      return statusMap[status] || status;
    },
  },
};
</script>
