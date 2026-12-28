"""FastAPI ASGI entrypoint for Signova Engine.

Preserves 100% route and JSON schema parity with signova.py while enabling
async request handling, bounded worker threads, OpenTelemetry spans, and
ONNX Runtime / PyTorch inference.
"""

import asyncio
from contextlib import asynccontextmanager
import os
import time

import anyio
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from signova import (
    AI_SERVICE_TOKEN,
    ALLOWED_ORIGINS,
    ENGINE_NAME,
    HOST,
    INFERENCE_ACQUIRE_TIMEOUT,
    MAX_CONCURRENT_INFERENCES,
    MAX_REQUEST_BYTES,
    enrich_prediction,
    get_image_predictor,
    get_landmark_predictor,
    get_prediction_telemetry,
    get_supported_labels,
    get_supported_signs,
    get_wholebody_engine,
    sentence_from_labels,
)
from telemetry import telemetry

inference_semaphore = asyncio.Semaphore(MAX_CONCURRENT_INFERENCES)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if os.getenv("SIGNOVA_PRELOAD_MODELS", "true").strip().lower() in {"1", "true", "yes"}:
        await anyio.to_thread.run_sync(get_landmark_predictor)
    yield


app = FastAPI(title=ENGINE_NAME, version="2.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Request-Id", "traceparent", "tracestate"],
)


import hmac

def _is_authorized(request: Request) -> bool:
    if not AI_SERVICE_TOKEN:
        return HOST in {"127.0.0.1", "localhost", "::1"}
    actual = request.headers.get("authorization") or ""
    expected = f"Bearer {AI_SERVICE_TOKEN}"
    return hmac.compare_digest(actual.encode("utf-8"), expected.encode("utf-8"))


@app.middleware("http")
async def signova_observability_and_security(request: Request, call_next):
    started_at = time.perf_counter()
    raw_path = request.url.path
    path = raw_path[4:] if raw_path.startswith("/api/") else raw_path
    parent_ctx = telemetry.extract_context(request.headers)

    with telemetry.start_span(
        f"HTTP {request.method} {path}",
        attributes={"http.method": request.method, "http.route": path},
        parent_context=parent_ctx,
    ) as http_span:
        if request.method == "OPTIONS":
            # Let CORSMiddleware attach proper preflight headers
            response = await call_next(request)
        elif path != "/health" and not _is_authorized(request):
            response = JSONResponse(status_code=401, content={"error": "Authentication required"})
        else:
            content_length = request.headers.get("content-length")
            if content_length and content_length.isdigit() and int(content_length) > MAX_REQUEST_BYTES:
                response = JSONResponse(status_code=413, content={"error": "Request body is too large"})
            else:
                response = await call_next(request)

        status_code = getattr(response, "status_code", 500)
        http_span.set_attribute("http.status_code", status_code)
        telemetry.record_http_request(
            request.method,
            path,
            status_code,
            round((time.perf_counter() - started_at) * 1000.0, 2),
        )
        request_id = request.headers.get("x-request-id", "")
        if request_id and len(request_id) <= 128 and all(ch.isalnum() or ch in "._:-" for ch in request_id):
            response.headers["X-Request-Id"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        response.headers["Cache-Control"] = "no-store"
        return response


@app.get("/health")
@app.get("/api/health")
async def health():
    return {"service": "Signova AI", "engine": ENGINE_NAME, "status": "ok"}


@app.get("/")
@app.get("/api/")
async def root():
    return {
        "service": "Signova AI",
        "engine": ENGINE_NAME,
        "status": "ok",
        "endpoints": [
            "/health",
            "/ready",
            "/signs",
            "/metrics",
            "/telemetry",
            "/prediction-telemetry",
            "/wholebody/status",
            "/wholebody/metrics",
            "/wholebody/frame",
            "/predict-sequence",
            "/predict-sequence-v2",
            "/predict-landmarks",
            "/predict-image",
            "/sentence",
        ],
    }


@app.get("/ready")
@app.get("/api/ready")
async def ready():
    image = await anyio.to_thread.run_sync(get_image_predictor)
    predictor = await anyio.to_thread.run_sync(get_landmark_predictor)
    supported_labels = await anyio.to_thread.run_sync(get_supported_labels)
    wholebody = await anyio.to_thread.run_sync(get_wholebody_engine)
    return {
        "service": "Signova AI",
        "engine": ENGINE_NAME,
        "status": "ok",
        "image_model_available": image.available(),
        "landmark_model_available": predictor.mlp_predictor.available(),
        "sequence_model_available": predictor.sequence_predictor.available(),
        "sequence_models": predictor.sequence_predictor.available_models(),
        "asl_vocabulary": predictor.sequence_predictor.asl_vocabulary_summary(),
        "supported_label_count": len(supported_labels),
        "sign_catalog_endpoint": "/signs",
        "wholebody": wholebody.status(),
    }


@app.get("/metrics")
@app.get("/api/metrics")
async def metrics():
    predictor = await anyio.to_thread.run_sync(get_landmark_predictor)
    return {
        "engine": ENGINE_NAME,
        "primary_metric": "f1_macro",
        "note": "Macro F1 is the best headline metric for imbalanced sign datasets.",
        "sequence_models": predictor.sequence_predictor.available_models(),
        "metrics": predictor.sequence_predictor.metrics(),
        "asl_vocabulary": predictor.sequence_predictor.asl_vocabulary_summary(),
        "otel": telemetry.summary(),
    }


@app.get("/telemetry")
@app.get("/api/telemetry")
async def get_telemetry():
    return telemetry.summary()


@app.get("/signs")
@app.get("/api/signs")
async def signs():
    predictor = await anyio.to_thread.run_sync(get_landmark_predictor)
    return {
        "engine": ENGINE_NAME,
        "asl_vocabulary": predictor.sequence_predictor.asl_vocabulary_summary(),
        "signs": await anyio.to_thread.run_sync(get_supported_signs),
    }


@app.get("/wholebody/status")
@app.get("/api/wholebody/status")
async def wholebody_status():
    engine = await anyio.to_thread.run_sync(get_wholebody_engine)
    return engine.status()


@app.get("/wholebody/metrics")
@app.get("/api/wholebody/metrics")
async def wholebody_metrics():
    engine = await anyio.to_thread.run_sync(get_wholebody_engine)
    return engine.runtime_metrics()


@app.get("/prediction-telemetry")
@app.get("/api/prediction-telemetry")
async def prediction_telemetry_report():
    predictor = await anyio.to_thread.run_sync(get_landmark_predictor)
    return get_prediction_telemetry().report(predictor)


async def _acquire_inference_slot():
    try:
        await asyncio.wait_for(inference_semaphore.acquire(), timeout=INFERENCE_ACQUIRE_TIMEOUT)
        return True
    except asyncio.TimeoutError:
        return False


def _validate_session_id(payload: dict):
    session_id = str(payload.get("session_id") or "")
    if not session_id or len(session_id) > 128:
        return None
    return session_id


@app.post("/predict-landmarks")
@app.post("/api/predict-landmarks")
async def predict_landmarks(request: Request):
    if not await _acquire_inference_slot():
        return JSONResponse(status_code=503, content={"error": "AI service is busy"})
    try:
        payload = await request.json()
        landmarks = payload.get("landmarks")
        if not landmarks:
            return JSONResponse(status_code=400, content={"error": "Missing landmarks"})

        def _run():
            with telemetry.start_span("ai.inference", attributes={"endpoint": "/predict-landmarks"}) as span:
                predictor = get_landmark_predictor()
                prediction = enrich_prediction(predictor.predict(landmarks), payload)
                span.set_attribute("model.device", str(getattr(predictor.sequence_predictor, "device", "cpu")))
                span.set_attribute("prediction.label", prediction.get("label"))
                span.set_attribute("prediction.confidence", prediction.get("confidence"))
                span.set_attribute("prediction.uncertain", bool(prediction.get("is_uncertain")))
                span.set_attribute("prediction.selected_model", prediction.get("selected_model") or prediction.get("source"))
                return prediction

        return await anyio.to_thread.run_sync(_run)
    finally:
        inference_semaphore.release()


@app.post("/predict-sequence")
@app.post("/api/predict-sequence")
async def predict_sequence(request: Request):
    if not await _acquire_inference_slot():
        return JSONResponse(status_code=503, content={"error": "AI service is busy"})
    try:
        payload = await request.json()
        frames = payload.get("frames") or []
        if not frames:
            return JSONResponse(status_code=400, content={"error": "Missing frames"})

        def _run():
            with telemetry.start_span(
                "ai.inference",
                attributes={"endpoint": "/predict-sequence", "sequence.frames": len(frames)},
            ) as span:
                predictor = get_landmark_predictor()
                prediction = enrich_prediction(predictor.predict_sequence(frames, payload), payload)
                span.set_attribute("model.device", str(getattr(predictor.sequence_predictor, "device", "cpu")))
                span.set_attribute("prediction.label", prediction.get("label"))
                span.set_attribute("prediction.confidence", prediction.get("confidence"))
                span.set_attribute("prediction.uncertain", bool(prediction.get("is_uncertain")))
                span.set_attribute("prediction.selected_model", prediction.get("selected_model") or prediction.get("source"))
                return prediction

        return await anyio.to_thread.run_sync(_run)
    finally:
        inference_semaphore.release()


@app.post("/wholebody/frame")
@app.post("/api/wholebody/frame")
async def wholebody_frame(request: Request):
    if not await _acquire_inference_slot():
        return JSONResponse(status_code=503, content={"error": "AI service is busy"})
    try:
        payload = await request.json()
        session_id = _validate_session_id(payload)
        if not session_id:
            return JSONResponse(status_code=400, content={"error": "A valid session_id is required"})
        image_base64 = payload.get("image")
        if not image_base64:
            return JSONResponse(status_code=400, content={"error": "Missing image"})

        def _run():
            engine = get_wholebody_engine()
            if not getattr(engine, "enabled", True):
                return {
                    "session_id": session_id,
                    "enabled": False,
                    "available": False,
                    "status": "disabled",
                    "people": [],
                    "people_count": 0,
                    "active_person_id": None,
                }
            with telemetry.start_span("ai.landmark_extraction", attributes={"endpoint": "/wholebody/frame"}):
                result = engine.process_base64(
                    image_base64,
                    session_id=session_id,
                    timestamp=payload.get("timestamp"),
                    include_landmarks=payload.get("include_landmarks", False) is True,
                    person_id=payload.get("person_id"),
                    lock_person=bool(payload.get("lock_person")),
                )
            if payload.get("predict"):
                frames, person_id = get_wholebody_engine().sequence_frames(
                    result["session_id"],
                    payload.get("person_id") or result.get("active_person_id"),
                )
                if frames:
                    with telemetry.start_span(
                        "ai.inference",
                        attributes={"endpoint": "/wholebody/frame", "sequence.frames": len(frames)},
                    ) as span:
                        predictor = get_landmark_predictor()
                        prediction = enrich_prediction(predictor.predict_sequence(frames, payload), payload)
                        span.set_attribute("model.device", str(getattr(predictor.sequence_predictor, "device", "cpu")))
                        span.set_attribute("prediction.label", prediction.get("label"))
                        span.set_attribute("prediction.uncertain", bool(prediction.get("is_uncertain")))
                    prediction["person_id"] = person_id
                    result["prediction"] = prediction
            return result

        return await anyio.to_thread.run_sync(_run)
    finally:
        inference_semaphore.release()


@app.post("/predict-sequence-v2")
@app.post("/api/predict-sequence-v2")
async def predict_sequence_v2(request: Request):
    if not await _acquire_inference_slot():
        return JSONResponse(status_code=503, content={"error": "AI service is busy"})
    try:
        payload = await request.json()
        session_id = _validate_session_id(payload)
        if not session_id:
            return JSONResponse(status_code=400, content={"error": "A valid session_id is required"})

        def _run():
            frames, person_id = get_wholebody_engine().sequence_frames(session_id, payload.get("person_id"))
            if not frames:
                return None
            with telemetry.start_span(
                "ai.inference",
                attributes={"endpoint": "/predict-sequence-v2", "sequence.frames": len(frames)},
            ) as span:
                predictor = get_landmark_predictor()
                prediction = enrich_prediction(predictor.predict_sequence(frames, payload), payload)
                span.set_attribute("model.device", str(getattr(predictor.sequence_predictor, "device", "cpu")))
                span.set_attribute("prediction.label", prediction.get("label"))
                span.set_attribute("prediction.uncertain", bool(prediction.get("is_uncertain")))
            prediction["session_id"] = session_id
            prediction["person_id"] = person_id
            prediction["tracking_source"] = "wholebody_active_signer"
            prediction["sequence_frame_count"] = len(frames)
            return prediction

        prediction = await anyio.to_thread.run_sync(_run)
        if prediction is None:
            return JSONResponse(status_code=400, content={"error": "No tracked sequence for this session/person"})
        return prediction
    finally:
        inference_semaphore.release()


@app.post("/wholebody/session/clear")
@app.post("/api/wholebody/session/clear")
async def clear_wholebody_session(request: Request):
    payload = await request.json()
    session_id = _validate_session_id(payload)
    if not session_id:
        return JSONResponse(status_code=400, content={"error": "A valid session_id is required"})
    cleared = await anyio.to_thread.run_sync(lambda: get_wholebody_engine().clear_session(session_id))
    return {"session_id": session_id, "cleared": cleared}


@app.post("/predict-image")
@app.post("/api/predict-image")
async def predict_image(request: Request):
    if not await _acquire_inference_slot():
        return JSONResponse(status_code=503, content={"error": "AI service is busy"})
    try:
        payload = await request.json()
        image_base64 = payload.get("image")
        if not image_base64:
            return JSONResponse(status_code=400, content={"error": "Missing image"})

        def _run():
            with telemetry.start_span("ai.inference", attributes={"endpoint": "/predict-image"}) as span:
                img_predictor = get_image_predictor()
                prediction = img_predictor.predict_base64(image_base64)
                span.set_attribute("model.device", str(getattr(img_predictor, "device", "cpu")))
                span.set_attribute("prediction.label", prediction.get("label"))
                span.set_attribute("prediction.confidence", prediction.get("confidence"))
                return prediction

        return await anyio.to_thread.run_sync(_run)
    finally:
        inference_semaphore.release()


@app.post("/sentence")
@app.post("/api/sentence")
async def sentence(request: Request):
    payload = await request.json()
    return {
        "sentence": sentence_from_labels(
            payload.get("labels", []),
            payload.get("output_language", "English"),
        )
    }
