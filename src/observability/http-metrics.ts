
import { Request, Response, NextFunction } from 'express';
import { trace } from '@opentelemetry/api';

import {
  httpRequestsTotal,
  httpRequestDuration,
} from './metrics';

export function httpMetrics(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const start = process.hrtime.bigint();

  const spanContext = trace.getActiveSpan()?.spanContext();

  const traceId = spanContext?.traceId;
  const spanId = spanContext?.spanId;

  if (traceId) {
    res.setHeader('X-Trace-Id', traceId);
  }

  res.on('finish', () => {
    if (req.path === '/metrics') {
      return;
    }

    const duration =
      Number(process.hrtime.bigint() - start) / 1e9;

    const labels = {
      method: req.method,
      route: req.route?.path || 'unmatched',
      status_code: String(res.statusCode),
    };

    httpRequestsTotal.inc(labels);
    httpRequestDuration.observe(labels, duration);

    console.log(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: res.statusCode >= 500 ? 'error' : 'info',
        service: 'api',
        trace_id: traceId || null,
        span_id: spanId || null,
        method: req.method,
        route: labels.route,
        status_code: res.statusCode,
        duration_ms: Math.round(duration * 1000),
      }),
    );
  });

  next();
}
