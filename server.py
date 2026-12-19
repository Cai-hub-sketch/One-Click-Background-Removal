import asyncio
import ctypes
import gc
import json
import logging
import os
import sys
import time
from contextlib import asynccontextmanager
from io import BytesIO
from pathlib import Path
from typing import Any

import numpy as np
import onnxruntime as ort
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from PIL import Image, UnidentifiedImageError

ROOT = Path(__file__).resolve().parent
MODEL_ASSETS = ROOT / "public" / "background-removal-data" / "dist"
MODEL_KEY = "/models/isnet_quint8"
MODEL_SIZE = 1024
MAX_UPLOAD_BYTES = 25 * 1024 * 1024
MAX_IMAGE_PIXELS = 40_000_000
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger("background-removal")

session: ort.InferenceSession | None = None
input_name: str | None = None
service_ready = False
inference_lock = asyncio.Semaphore(1)


def release_memory() -> None:
    gc.collect()
    if sys.platform == "linux":
        try:
            ctypes.CDLL(None).malloc_trim(0)
        except AttributeError:
            logger.warning("glibc malloc_trim is unavailable; memory is reclaimed by the runtime.")


def load_model() -> tuple[ort.InferenceSession, str]:
    resource_map = json.loads((MODEL_ASSETS / "resources.json").read_text())
    entry: dict[str, Any] | None = resource_map.get(MODEL_KEY)
    if entry is None:
        raise RuntimeError(f"Model metadata is missing: {MODEL_KEY}")

    model_parts = []
    expected_offset = 0
    for chunk in entry["chunks"]:
        name = chunk["name"]
        start, end = chunk["offsets"]
        if Path(name).name != name or start != expected_offset or end <= start:
            raise RuntimeError(f"Invalid model chunk metadata: {name}")
        part = (MODEL_ASSETS / name).read_bytes()
        if len(part) != end - start:
            raise RuntimeError(f"Invalid model chunk size: {name}")
        model_parts.append(part)
        expected_offset = end

    model_data = b"".join(model_parts)
    if len(model_data) != entry["size"]:
        raise RuntimeError("The model asset size does not match its metadata.")

    options = ort.SessionOptions()
    options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    options.intra_op_num_threads = min(max(os.cpu_count() or 1, 1), 4)
    options.inter_op_num_threads = 1
    model_session = ort.InferenceSession(
        model_data,
        sess_options=options,
        providers=[
            ("CPUExecutionProvider", {"arena_extend_strategy": "kSameAsRequested"})
        ],
    )
    model_input = model_session.get_inputs()[0]
    return model_session, model_input.name


def remove_background(image_data: bytes) -> bytes:
    if session is None or input_name is None:
        raise RuntimeError("The background-removal model is not ready.")

    with Image.open(BytesIO(image_data)) as image:
        if image.format not in ALLOWED_FORMATS:
            raise HTTPException(status_code=415, detail="仅支持 JPG、PNG 或 WebP 图片。")
        if image.width * image.height > MAX_IMAGE_PIXELS:
            raise HTTPException(status_code=413, detail="图片尺寸过大，请缩小后重试。")
        original = image.convert("RGBA")

    resized = original.convert("RGB").resize(
        (MODEL_SIZE, MODEL_SIZE),
        Image.Resampling.BILINEAR,
    )
    pixels = np.asarray(resized, dtype=np.float32)
    tensor = np.ascontiguousarray(((pixels - 128.0) / 256.0).transpose(2, 0, 1)[None, ...])
    prediction = session.run(None, {input_name: tensor})[0]
    mask = np.squeeze(prediction)
    if mask.ndim != 2:
        raise RuntimeError(f"Unexpected model mask shape: {prediction.shape}")

    alpha = Image.fromarray(
        np.clip(mask * 255.0, 0, 255).astype(np.uint8)
    ).resize(original.size, Image.Resampling.BILINEAR)
    original.putalpha(alpha)

    output = BytesIO()
    original.save(output, format="PNG", optimize=True)
    return output.getvalue()


@asynccontextmanager
async def lifespan(_: FastAPI):
    global session, input_name, service_ready
    started_at = time.perf_counter()
    session, input_name = load_model()
    service_ready = True
    logger.info("Model ready in %.2fs", time.perf_counter() - started_at)
    yield
    session = None
    input_name = None
    service_ready = False


app = FastAPI(title="One-Click Background Removal", lifespan=lifespan)


@app.get("/api/health")
async def health() -> dict[str, str | bool]:
    return {"ready": service_ready, "model": "isnet_quint8"}


@app.post("/api/remove-background")
async def remove_background_endpoint(file: UploadFile = File(...)) -> Response:
    global session, input_name

    if file.content_type not in {"image/jpeg", "image/png", "image/webp"}:
        raise HTTPException(status_code=415, detail="仅支持 JPG、PNG 或 WebP 图片。")

    try:
        image_data = await file.read(MAX_UPLOAD_BYTES + 1)
    finally:
        await file.close()

    if not image_data:
        raise HTTPException(status_code=400, detail="上传的图片为空。")
    if len(image_data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="图片不能超过 25 MB。")

    try:
        async with inference_lock:
            try:
                if session is None:
                    session, input_name = await asyncio.to_thread(load_model)
                result = await asyncio.to_thread(remove_background, image_data)
            finally:
                session = None
                input_name = None
                await asyncio.to_thread(release_memory)
    except HTTPException:
        raise
    except UnidentifiedImageError as error:
        raise HTTPException(status_code=400, detail="无法识别这张图片，请换一张试试。") from error
    except Image.DecompressionBombError as error:
        raise HTTPException(status_code=413, detail="图片尺寸过大，请缩小后重试。") from error
    except Exception as error:
        logger.exception("Background removal failed")
        raise HTTPException(status_code=500, detail="抠图失败，请稍后重试。") from error

    return Response(
        content=result,
        media_type="image/png",
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )


dist_dir = ROOT / "dist"
if dist_dir.is_dir():
    app.mount("/", StaticFiles(directory=dist_dir, html=True), name="frontend")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        app,
        host=os.getenv("HOST", "0.0.0.0"),
        port=int(os.getenv("PORT", "8000")),
        workers=1,
    )
