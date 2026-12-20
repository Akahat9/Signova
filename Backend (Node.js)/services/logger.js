const crypto = require('crypto');

const telemetryState = {
  httpTotal: 0,
  httpErrors: 0,
  httpLatencyTotalMs: 0,
  aiTotal: 0,
  aiErrors: 0,
  aiLatencyTotalMs: 0,
  recentSpans: [],
};

function requestId(req) {
  const supplied = String(req.headers?.['x-request-id'] || '').trim();
  if (/^[a-zA-Z0-9._:-]{8,128}$/.test(supplied)) return supplied;
  return crypto.randomUUID();
}

function parseOrCreateTraceContext(req) {
  const incoming = String(req.headers?.traceparent || '').trim();
  const match = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/i.exec(incoming);
  const traceId = match ? match[1].toLowerCase() : crypto.randomBytes(16).toString('hex');
  const parentSpanId = match ? match[2].toLowerCase() : '';
  const spanId = crypto.randomBytes(8).toString('hex');
  const traceparent = `00-${traceId}-${spanId}-01`;
  return { traceId, spanId, parentSpanId, traceparent };
}

function exportOtlpSpan(span) {
  const endpoint = String(process.env.OTEL_EXPORTER_OTLP_ENDPOINT || '').trim();
  if (!endpoint || typeof fetch !== 'function') return;
  const startNano = String(BigInt(span.startMs) * 1000000n);
  const endNano = String(BigInt(span.endMs) * 1000000n);
  const body = {
    resourceSpans: [{
      resource: {
        attributes: [
          { key: 'service.name', value: { stringValue: 'signova-backend' } },
        ],
      },
      scopeSpans: [{
        scope: { name: 'signova.backend', version: '1.0.0' },
        spans: [{
          traceId: span.traceId,
          spanId: span.spanId,
          parentSpanId: span.parentSpanId || undefined,
          name: span.name,
          kind: span.kind || 2,
          startTimeUnixNano: startNano,
          endTimeUnixNano: endNano,
          attributes: Object.entries(span.attributes || {}).map(([key, value]) => ({
            key,
            value: typeof value === 'number'
              ? { doubleValue: value }
              : { stringValue: String(value) },
          })),
          status: { code: span.statusCode >= 400 ? 2 : 1 },
        }],
      }],
    }],
  };
  fetch(`${endpoint.replace(/\/+$/, '')}/v1/traces`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(2500),
  }).catch(() => {});
}

function recordSpan(span) {
  telemetryState.recentSpans.unshift({
    name: span.name,
    traceId: span.traceId,
    spanId: span.spanId,
    durationMs: span.durationMs,
    statusCode: span.statusCode,
    timestamp: new Date(span.endMs).toISOString(),
  });
  if (telemetryState.recentSpans.length > 30) {
    telemetryState.recentSpans.length = 30;
  }
  exportOtlpSpan(span);
}

function recordAiCall(durationMs, statusCode, traceContext = {}) {
  telemetryState.aiTotal += 1;
  telemetryState.aiLatencyTotalMs += durationMs;
  if (statusCode >= 400 || statusCode === 0) telemetryState.aiErrors += 1;
  const endMs = Date.now();
  recordSpan({
    name: 'signova-backend -> signova-ai',
    kind: 3,
    traceId: traceContext.traceId || crypto.randomBytes(16).toString('hex'),
    spanId: crypto.randomBytes(8).toString('hex'),
    parentSpanId: traceContext.spanId || '',
    startMs: Math.max(0, endMs - durationMs),
    endMs,
    durationMs,
    statusCode,
    attributes: { 'http.status_code': statusCode },
  });
}

function getTelemetrySummary() {
  const avgHttp = telemetryState.httpTotal
    ? Number((telemetryState.httpLatencyTotalMs / telemetryState.httpTotal).toFixed(2))
    : 0;
  const avgAi = telemetryState.aiTotal
    ? Number((telemetryState.aiLatencyTotalMs / telemetryState.aiTotal).toFixed(2))
    : 0;
  const errorRate = telemetryState.httpTotal
    ? Number(((telemetryState.httpErrors / telemetryState.httpTotal) * 100).toFixed(2))
    : 0;
  return {
    service: 'signova-backend',
    otlpEndpointConfigured: Boolean(String(process.env.OTEL_EXPORTER_OTLP_ENDPOINT || '').trim()),
    http: {
      totalRequests: telemetryState.httpTotal,
      errorCount: telemetryState.httpErrors,
      errorRatePercent: errorRate,
      avgLatencyMs: avgHttp,
    },
    aiUpstream: {
      totalCalls: telemetryState.aiTotal,
      errorCount: telemetryState.aiErrors,
      avgLatencyMs: avgAi,
    },
    recentSpans: telemetryState.recentSpans.slice(0, 15),
  };
}

function write(level, event, fields = {}) {
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    service: 'signova-backend',
    event,
    ...fields,
  };
  const output = JSON.stringify(payload);
  if (level === 'error') console.error(output);
  else console.log(output);
}

function instrumentRequest(req, res) {
  const id = requestId(req);
  const trace = parseOrCreateTraceContext(req);
  const startedAt = Date.now();
  req.signovaRequestId = id;
  res.signovaRequestId = id;
  req.signovaTraceparent = trace.traceparent;
  req.signovaTrace = trace;
  res.once?.('finish', () => {
    const endMs = Date.now();
    const durationMs = endMs - startedAt;
    telemetryState.httpTotal += 1;
    telemetryState.httpLatencyTotalMs += durationMs;
    if (res.statusCode >= 400) telemetryState.httpErrors += 1;
    const path = String(req.url || '').split('?')[0];
    recordSpan({
      name: `HTTP ${req.method} ${path}`,
      kind: 2,
      traceId: trace.traceId,
      spanId: trace.spanId,
      parentSpanId: trace.parentSpanId,
      startMs: startedAt,
      endMs,
      durationMs,
      statusCode: res.statusCode,
      attributes: {
        'http.method': req.method,
        'http.route': path,
        'http.status_code': res.statusCode,
      },
    });
    write('info', 'http_request_completed', {
      requestId: id,
      traceId: trace.traceId,
      method: req.method,
      path,
      statusCode: res.statusCode,
      durationMs,
    });
  });
  return id;
}

module.exports = {
  getTelemetrySummary,
  instrumentRequest,
  recordAiCall,
  requestId,
  write,
};

