import { preload, removeBackground } from "@imgly/background-removal";
import "./styles.css";

const dropZone = document.querySelector("#dropZone");
const fileInput = document.querySelector("#fileInput");
const chooseButton = document.querySelector("#chooseButton");
const emptyState = document.querySelector("#emptyState");
const previewState = document.querySelector("#previewState");
const originalPreview = document.querySelector("#originalPreview");
const resultPreview = document.querySelector("#resultPreview");
const processButton = document.querySelector("#processButton");
const downloadButton = document.querySelector("#downloadButton");
const resetButton = document.querySelector("#resetButton");
const loadingOverlay = document.querySelector("#loadingOverlay");
const loadingTitle = document.querySelector("#loadingTitle");
const progressBar = document.querySelector("#progressBar");
const progressText = document.querySelector("#progressText");
const statusMessage = document.querySelector("#statusMessage");

let sourceFile = null;
let resultUrl = null;
let originalUrl = null;
let isProcessing = false;
let isModelReady = false;
let modelReadyPromise = null;

const processingConfig = {
  publicPath: new URL(`${import.meta.env.BASE_URL}background-removal-data/dist/`, window.location.href).href,
  model: "isnet_quint8",
  device: "cpu",
  progress: setProgress,
  output: { format: "image/png", quality: 1 }
};

function setLoading(isLoading) {
  isProcessing = isLoading;
  loadingOverlay.hidden = !isLoading;
  processButton.disabled = isLoading || !sourceFile;
  downloadButton.disabled = isLoading || !resultUrl;
  dropZone.classList.toggle("is-processing", isLoading);
}

function setProgress(key, current, total) {
  const percent = total ? Math.min(100, Math.round((current / total) * 100)) : 0;
  const label = key.startsWith("fetch:")
    ? `正在加载模型资源 ${percent}%`
    : key === "compute:inference"
      ? `正在分析图片 ${percent}%`
      : `处理中 ${percent}%`;
  if (!isProcessing) {
    if (key.startsWith("fetch:")) statusMessage.textContent = `${label}（首次约 57 MB，后续使用缓存）`;
    return;
  }

  progressBar.classList.remove("is-indeterminate");
  progressBar.style.width = `${percent}%`;
  progressText.textContent = label;
}

function ensureModelReady() {
  if (!modelReadyPromise) {
    modelReadyPromise = preload(processingConfig)
      .then(() => {
        isModelReady = true;
      })
      .catch((error) => {
        modelReadyPromise = null;
        throw error;
      });
  }
  return modelReadyPromise;
}

function clearResult() {
  if (resultUrl) URL.revokeObjectURL(resultUrl);
  resultUrl = null;
  resultPreview.removeAttribute("src");
  downloadButton.disabled = true;
  statusMessage.textContent = "";
}

function selectFile(file) {
  if (!file || !file.type.startsWith("image/")) {
    statusMessage.textContent = "请选择有效的图片文件。";
    return;
  }
  if (file.size > 25 * 1024 * 1024) {
    statusMessage.textContent = "图片不能超过 25 MB。";
    return;
  }

  clearResult();
  sourceFile = file;
  if (originalUrl) URL.revokeObjectURL(originalUrl);
  originalUrl = URL.createObjectURL(file);
  originalPreview.src = originalUrl;
  emptyState.hidden = true;
  previewState.hidden = false;
  processButton.disabled = false;
  resetButton.hidden = false;
  statusMessage.textContent = isModelReady ? "" : "正在后台准备 AI 模型，选好图片后即可开始。";
}

async function processImage() {
  if (!sourceFile) return;
  clearResult();
  setLoading(true);
  loadingTitle.textContent = "正在准备本地 AI 模型";
  progressBar.style.width = "0%";
  progressBar.classList.add("is-indeterminate");
  progressText.textContent = "首次加载约 57 MB，完成后会缓存…";

  try {
    await ensureModelReady();
    const blob = await removeBackground(sourceFile, processingConfig);
    resultUrl = URL.createObjectURL(blob);
    resultPreview.src = resultUrl;
    statusMessage.textContent = "抠图完成！";
  } catch (error) {
    console.error(error);
    statusMessage.textContent = "处理失败，请刷新页面或尝试较小的图片。";
  } finally {
    setLoading(false);
  }
}

function reset() {
  clearResult();
  sourceFile = null;
  fileInput.value = "";
  if (originalUrl) URL.revokeObjectURL(originalUrl);
  originalUrl = null;
  originalPreview.removeAttribute("src");
  emptyState.hidden = false;
  previewState.hidden = true;
  resetButton.hidden = true;
  processButton.disabled = true;
  statusMessage.textContent = "";
}

chooseButton.addEventListener("click", (event) => {
  event.stopPropagation();
  fileInput.click();
});
dropZone.addEventListener("click", () => {
  if (!sourceFile) fileInput.click();
});
dropZone.addEventListener("keydown", (event) => {
  if ((event.key === "Enter" || event.key === " ") && !sourceFile) {
    event.preventDefault();
    fileInput.click();
  }
});
fileInput.addEventListener("change", () => selectFile(fileInput.files[0]));
["dragenter", "dragover"].forEach((name) => {
  dropZone.addEventListener(name, (event) => {
    event.preventDefault();
    dropZone.classList.add("is-dragging");
  });
});
["dragleave", "drop"].forEach((name) => {
  dropZone.addEventListener(name, (event) => {
    event.preventDefault();
    dropZone.classList.remove("is-dragging");
  });
});
dropZone.addEventListener("drop", (event) => selectFile(event.dataTransfer.files[0]));
processButton.addEventListener("click", processImage);
resetButton.addEventListener("click", reset);
downloadButton.addEventListener("click", () => {
  if (!resultUrl) return;
  const link = document.createElement("a");
  const baseName = sourceFile.name.replace(/\.[^.]+$/, "") || "image";
  link.href = resultUrl;
  link.download = `${baseName}-transparent.png`;
  link.click();
});

ensureModelReady()
  .then(() => {
    if (!sourceFile && !isProcessing) statusMessage.textContent = "本地 AI 模型已就绪。";
  })
  .catch((error) => {
    console.error("Background removal model preload failed:", error);
    if (!isProcessing) statusMessage.textContent = "本地模型加载失败，请刷新页面重试。";
  });
