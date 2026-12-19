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
  if (!isLoading) progressBar.classList.remove("is-indeterminate");
}

function clearResult() {
  if (resultUrl) URL.revokeObjectURL(resultUrl);
  resultUrl = null;
  resultPreview.removeAttribute("src");
  downloadButton.disabled = true;
  statusMessage.textContent = "";
}

function selectFile(file) {
  if (!file || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    statusMessage.textContent = "请选择 PNG、JPG 或 WebP 图片。";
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

function setProgress(percent, label, indeterminate = false) {
  progressText.textContent = label;
  progressBar.classList.toggle("is-indeterminate", indeterminate);
  if (!indeterminate) progressBar.style.width = `${percent}%`;
}

function removeBackgroundOnServer(file) {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append("file", file, file.name);

    const request = new XMLHttpRequest();
    request.open("POST", "/api/remove-background");
    request.responseType = "blob";
    request.timeout = 120_000;

    request.upload.addEventListener("progress", (event) => {
      if (!event.lengthComputable) return;
      const percent = Math.round((event.loaded / event.total) * 55);
      setProgress(percent, `正在上传图片 ${Math.round((event.loaded / event.total) * 100)}%`);
    });

    request.upload.addEventListener("load", () => {
      setProgress(55, "服务器正在处理图片…", true);
    });

    request.addEventListener("progress", (event) => {
      if (!event.lengthComputable || request.status < 200 || request.status >= 300) return;
      const percent = 55 + Math.round((event.loaded / event.total) * 45);
      setProgress(percent, "正在接收抠图结果…");
    });

    request.addEventListener("load", async () => {
      if (request.status >= 200 && request.status < 300) {
        resolve(request.response);
        return;
      }

      let message = `服务器请求失败（${request.status}）`;
      try {
        const body = JSON.parse(await request.response.text());
        if (typeof body.detail === "string") message = body.detail;
      } catch {
        // Keep the HTTP status message when the server does not return JSON.
      }
      reject(new Error(message));
    });
    request.addEventListener("error", () => {
      reject(new Error("无法连接抠图服务，请确认后端服务正在运行。"));
    });
    request.addEventListener("timeout", () => {
      reject(new Error("处理超时，请稍后重试。"));
    });
    request.addEventListener("abort", () => {
      reject(new Error("处理已取消。"));
    });

    request.send(formData);
  });
}

async function processImage() {
  if (!sourceFile) return;
  clearResult();
  setLoading(true);
  loadingTitle.textContent = "正在快速处理图片";
  progressBar.style.width = "0%";
  setProgress(0, "正在连接抠图服务…", true);

  try {
    const blob = await removeBackgroundOnServer(sourceFile);
    if (!blob.type.startsWith("image/")) {
      throw new Error("服务返回了无效的图片结果，请重试。");
    }
    resultUrl = URL.createObjectURL(blob);
    resultPreview.src = resultUrl;
    statusMessage.textContent = "抠图完成！";
  } catch (error) {
    console.error(error);
    statusMessage.textContent = error.message || "处理失败，请重试。";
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
