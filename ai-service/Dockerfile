FROM python:3.12-slim

WORKDIR /app

# Install minimal runtime system library required by headless OpenCV on slim images.
RUN apt-get update \
  && apt-get install -y --no-install-recommends libglib2.0-0 \
  && rm -rf /var/lib/apt/lists/*

COPY requirements-deploy.txt .

# Install CPU-only PyTorch wheels first so CUDA packages are never pulled into
# the public inference image, then install the remaining dependencies.
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch torchvision \
  && pip install --no-cache-dir -r requirements-deploy.txt

COPY . .

ENV SIGNOVA_AI_HOST=0.0.0.0
ENV SIGNOVA_AI_PORT=8000
ENV SIGNOVA_ALLOWED_ORIGINS=https://signova-6e929.web.app
ENV SIGNOVA_RTMW_ENABLED=0
ENV SIGNOVA_MAX_CONCURRENT_INFERENCES=1

EXPOSE 8000

CMD ["python", "signova.py", "--ai-only"]
