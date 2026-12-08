
import { NodeSDK } from '@opentelemetry/sdk-node';

import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';

import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';

const sdk = new NodeSDK({
  serviceName: process.env.OTEL_SERVICE_NAME || 'seat-reservation',

  traceExporter: new OTLPTraceExporter({
    url:
      process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT ||
      'http://localhost:4318/v1/traces',
  }),

  instrumentations: [
    getNodeAutoInstrumentations({
      '@opentelemetry/instrumentation-fs': {
        enabled: false,
      },
      '@opentelemetry/instrumentation-http': {
        ignoreIncomingRequestHook: (request) =>
          ['/metrics', '/health/live', '/health/ready'].includes(
            request.url || '',
          ),
      },
    }),
  ],
});

sdk.start();

process.once('SIGTERM', () => {
  void sdk.shutdown().catch(console.error);
});

process.once('SIGINT', () => {
  void sdk.shutdown().catch(console.error);
});
