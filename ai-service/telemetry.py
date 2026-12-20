"""Lightweight OpenTelemetry instrumentation for Signova AI.

Uses the official OpenTelemetry API/SDK when installed, and gracefully falls back
to an in-process W3C-compatible tracer/metrics recorder so local dev and tests
never fail when OTel packages or an OTLP collector are absent.
"""

from collections import deque
import os
import threading
import time
import uuid

try:
    import resource
except ImportError:  # Windows
    resource = None

try:
    from opentelemetry import metrics, trace
    from opentelemetry.propagate import extract
    from opentelemetry.sdk.metrics import MeterProvider
    from opentelemetry.sdk.metrics.export import PeriodicExportingMetricReader
    from opentelemetry.sdk.resources import Resource
    from opentelemetry.sdk.trace import TracerProvider
    from opentelemetry.sdk.trace.export import BatchSpanProcessor
    from opentelemetry.trace import Status, StatusCode

    OTEL_AVAILABLE = True
except ImportError:
    OTEL_AVAILABLE = False

try:
    from opentelemetry.exporter.otlp.proto.http.metric_exporter import OTLPMetricExporter
    from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter

    OTLP_EXPORTER_AVAILABLE = True
except ImportError:
    OTLP_EXPORTER_AVAILABLE = False


class _NoopSpan:
    def __init__(self, name, attributes=None):
        self.name = name
        self.attributes = dict(attributes or {})
        self.status = "ok"
        self.error = None

    def set_attribute(self, key, value):
        self.attributes[key] = value

    def record_exception(self, exc):
        self.error = str(exc)
        self.status = "error"

    def set_status_error(self, message):
        self.status = "error"
        self.error = str(message)


class _SpanContext:
    def __init__(self, recorder, name, attributes=None, parent_context=None, otel_span_cm=None):
        self._recorder = recorder
        self._name = name
        self._attributes = dict(attributes or {})
        self._parent_context = parent_context
        self._otel_span_cm = otel_span_cm
        self._otel_span = None
        self._noop_span = _NoopSpan(name, attributes)
        self._started_at = 0.0

    def __enter__(self):
        self._started_at = time.perf_counter()
        if self._otel_span_cm is not None:
            self._otel_span = self._otel_span_cm.__enter__()
            return self
        return self

    def set_attribute(self, key, value):
        if value is None:
            return
        self._noop_span.set_attribute(key, value)
        if self._otel_span is not None:
            self._otel_span.set_attribute(key, value)

    def record_exception(self, exc):
        self._noop_span.record_exception(exc)
        if self._otel_span is not None:
            self._otel_span.record_exception(exc)
            if OTEL_AVAILABLE:
                self._otel_span.set_status(Status(StatusCode.ERROR, str(exc)))

    def __exit__(self, exc_type, exc_val, exc_tb):
        duration_ms = round((time.perf_counter() - self._started_at) * 1000.0, 2)
        if exc_val is not None:
            self.record_exception(exc_val)
        self._recorder.record_span(
            name=self._name,
            duration_ms=duration_ms,
            status=self._noop_span.status,
            attributes=self._noop_span.attributes,
            error=self._noop_span.error,
        )
        if self._otel_span_cm is not None:
            return self._otel_span_cm.__exit__(exc_type, exc_val, exc_tb)
        return False


def _read_process_stats():
    rss_mb = None
    try:
        status_path = "/proc/self/status"
        if os.path.exists(status_path):
            with open(status_path, "r", encoding="utf-8") as handle:
                for line in handle:
                    if line.startswith("VmRSS:"):
                        kb = float(line.split()[1])
                        rss_mb = round(kb / 1024.0, 2)
                        break
    except OSError:
        pass
    if rss_mb is None and resource is not None:
        try:
            max_rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
            # Linux reports KiB; macOS reports bytes.
            rss_mb = round(max_rss / 1024.0, 2)
        except Exception:
            rss_mb = None
    return {
        "rss_mb": rss_mb,
        "cpu_count": os.cpu_count() or 1,
    }


class SignovaTelemetry:
    def __init__(self, service_name="signova-ai"):
        self.service_name = service_name
        self.lock = threading.RLock()
        self.otlp_endpoint = os.getenv("OTEL_EXPORTER_OTLP_ENDPOINT", "").strip()
        self.enabled = os.getenv("SIGNOVA_OTEL_ENABLED", "true").strip().lower() not in {"0", "false", "no"}
        self.tracer = None
        self.http_duration_hist = None
        self.inference_duration_hist = None
        self.http_requests_counter = None
        self.http_errors_counter = None
        self.recent_spans = deque(maxlen=50)
        self.http_total = 0
        self.http_errors = 0
        self.http_latency_total_ms = 0.0
        self.inference_total = 0
        self.inference_latency_total_ms = 0.0
        self.inference_max_ms = 0.0
        self._init_otel()

    def _init_otel(self):
        if not self.enabled or not OTEL_AVAILABLE:
            return
        resource_attrs = Resource.create({
            "service.name": self.service_name,
            "deployment.environment": os.getenv("SIGNOVA_ENV", "production" if os.getenv("RENDER") else "local"),
        })
        provider = TracerProvider(resource=resource_attrs)
        metric_readers = []
        if self.otlp_endpoint and OTLP_EXPORTER_AVAILABLE:
            base = self.otlp_endpoint.rstrip("/")
            provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter(endpoint=f"{base}/v1/traces")))
            metric_readers.append(
                PeriodicExportingMetricReader(OTLPMetricExporter(endpoint=f"{base}/v1/metrics"))
            )
        trace.set_tracer_provider(provider)
        meter_provider = MeterProvider(resource=resource_attrs, metric_readers=metric_readers)
        metrics.set_meter_provider(meter_provider)

        self.tracer = trace.get_tracer("signova.ai", "1.0.0")
        meter = metrics.get_meter("signova.ai", "1.0.0")
        self.http_duration_hist = meter.create_histogram(
            name="signova.ai.http.duration",
            unit="ms",
            description="HTTP request duration in ms",
        )
        self.inference_duration_hist = meter.create_histogram(
            name="signova.ai.inference.duration",
            unit="ms",
            description="AI model inference duration in ms",
        )
        self.http_requests_counter = meter.create_counter(
            name="signova.ai.http.requests",
            description="Total HTTP requests received by Signova AI",
        )
        self.http_errors_counter = meter.create_counter(
            name="signova.ai.http.errors",
            description="HTTP 4xx/5xx responses from Signova AI",
        )

    def extract_context(self, headers):
        if not (self.enabled and OTEL_AVAILABLE and headers):
            return None
        carrier = {str(k).lower(): str(v) for k, v in headers.items()}
        return extract(carrier)

    def start_span(self, name, attributes=None, parent_context=None):
        otel_cm = None
        if self.enabled and self.tracer is not None:
            otel_cm = self.tracer.start_as_current_span(
                name,
                context=parent_context,
                attributes={k: v for k, v in (attributes or {}).items() if v is not None},
            )
        return _SpanContext(self, name, attributes=attributes, parent_context=parent_context, otel_span_cm=otel_cm)

    def record_span(self, name, duration_ms, status="ok", attributes=None, error=None):
        attrs = dict(attributes or {})
        with self.lock:
            self.recent_spans.appendleft({
                "id": uuid.uuid4().hex[:12],
                "name": name,
                "duration_ms": duration_ms,
                "status": status,
                "error": error,
                "attributes": attrs,
                "timestamp": time.time(),
            })
            if name == "ai.inference":
                self.inference_total += 1
                self.inference_latency_total_ms += duration_ms
                if duration_ms > self.inference_max_ms:
                    self.inference_max_ms = duration_ms
                if self.inference_duration_hist is not None:
                    self.inference_duration_hist.record(duration_ms, attributes={
                        k: str(v) for k, v in attrs.items() if k in {"endpoint", "model.device", "prediction.uncertain"}
                    })

    def record_http_request(self, method, path, status_code, duration_ms):
        is_error = int(status_code) >= 400
        attrs = {"http.method": method, "http.route": path, "http.status_code": int(status_code)}
        with self.lock:
            self.http_total += 1
            self.http_latency_total_ms += duration_ms
            if is_error:
                self.http_errors += 1
        if self.http_requests_counter is not None:
            self.http_requests_counter.add(1, attributes=attrs)
        if self.http_duration_hist is not None:
            self.http_duration_hist.record(duration_ms, attributes=attrs)
        if is_error and self.http_errors_counter is not None:
            self.http_errors_counter.add(1, attributes=attrs)

    def summary(self):
        with self.lock:
            avg_http = round(self.http_latency_total_ms / self.http_total, 2) if self.http_total else 0.0
            avg_inf = round(self.inference_latency_total_ms / self.inference_total, 2) if self.inference_total else 0.0
            error_rate = round((self.http_errors / self.http_total) * 100.0, 2) if self.http_total else 0.0
            return {
                "otel_sdk_available": OTEL_AVAILABLE,
                "otlp_exporter_available": OTLP_EXPORTER_AVAILABLE,
                "otlp_endpoint_configured": bool(self.otlp_endpoint),
                "service_name": self.service_name,
                "http": {
                    "total_requests": self.http_total,
                    "error_count": self.http_errors,
                    "error_rate_percent": error_rate,
                    "avg_latency_ms": avg_http,
                },
                "inference": {
                    "total_runs": self.inference_total,
                    "avg_latency_ms": avg_inf,
                    "max_latency_ms": self.inference_max_ms,
                },
                "process": _read_process_stats(),
                "recent_spans": list(self.recent_spans)[:15],
            }


telemetry = SignovaTelemetry()
