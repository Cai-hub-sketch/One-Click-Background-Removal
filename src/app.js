import { removeBackground } from "@imgly/background-removal";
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

function setLoading(isLoading) {
  loadingOverlay.hidden = !isLoading;
  processButton.disabled = isLoading || !sourceFile;
  downloadButton.disabled = isLoading || !resultUrl;
  dropZone.classList.toggle("is-processing", isLoading);
}

function setProgress(key, current, total) {
  const percent = total ? Math.min(100, Math.round((current / total) * 100)) : 0;
  progressBar.style.width = `${percent}%`;
  progressText.textContent = key === "fetch:model"
    ? `下载模型 ${percent}%`
    : key === "compute:inference"
      ? `正在分析图片 ${percent}%`
      : `处理中 ${percent}%`;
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
  statusMessage.textContent = "";
}

async function processImage() {
  if (!sourceFile) return;
  clearResult();
  setLoading(true);
  loadingTitle.textContent = "正在加载 AI 模型";
  progressBar.style.width = "0%";
  progressText.textContent = "准备中…";

  try {
    const blob = await removeBackground(sourceFile, {
      model: "isnet_quint8",
      device: "cpu",
      progress: setProgress,
      output: { format: "image/png", quality: 1 }
    });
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
