FROM python:3.12-slim AS rust-builder

WORKDIR /build

RUN apt-get update \
  && apt-get upgrade -y --no-install-recommends \
  && apt-get install -y --no-install-recommends curl build-essential \
  && curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal \
  && pip install --no-cache-dir maturin \
  && rm -rf /var/lib/apt/lists/*

ENV PATH="/root/.cargo/bin:${PATH}"

COPY rust_engine ./rust_engine
RUN maturin build --release --manifest-path rust_engine/Cargo.toml --out /wheels

FROM python:3.12-slim

WORKDIR /app

# Install minimal runtime system library required by headless OpenCV on slim images.
RUN apt-get update \
  && apt-get upgrade -y --no-install-recommends \
  && apt-get install -y --no-install-recommends libglib2.0-0 \
  && rm -rf /var/lib/apt/lists/*

COPY requirements-deploy.txt .
COPY --from=rust-builder /wheels/*.whl /tmp/wheels/

# Install CPU-only PyTorch wheels first so CUDA packages are never pulled into
# the public inference image, then install runtime deps and the Rust PyO3 wheel.
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch torchvision \
  && pip install --no-cache-dir -r requirements-deploy.txt \
  && pip install --no-cache-dir /tmp/wheels/*.whl \
  && rm -rf /tmp/wheels

COPY . .

ENV SIGNOVA_AI_HOST=0.0.0.0
ENV SIGNOVA_AI_PORT=8000
ENV SIGNOVA_ALLOWED_ORIGINS=https://signova-6e929.web.app
ENV SIGNOVA_RTMW_ENABLED=0
ENV SIGNOVA_USE_ONNX=true
ENV SIGNOVA_MAX_CONCURRENT_INFERENCES=2
ENV SIGNOVA_INFERENCE_ACQUIRE_TIMEOUT=2.0
ENV OMP_NUM_THREADS=2
ENV MKL_NUM_THREADS=2

EXPOSE 8000

CMD ["sh", "-c", "uvicorn app:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]
