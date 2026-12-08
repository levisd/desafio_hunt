
import {
  Registry,
  Counter,
  Histogram,
  collectDefaultMetrics,
} from 'prom-client';

export const metricsRegistry = new Registry();

collectDefaultMetrics({
  register: metricsRegistry,
});

export const httpRequestsTotal = new Counter({
  name: 'http_requests_total',
  help: 'Total de requisicoes HTTP',
  labelNames: ['method', 'route', 'status_code'],
  registers: [metricsRegistry],
});

export const httpRequestDuration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duracao das requisicoes HTTP em segundos',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5],
  registers: [metricsRegistry],
});

export const reservationsCreated = new Counter({
  name: 'reservations_created_total',
  help: 'Total de reservas criadas',
  registers: [metricsRegistry],
});

export const reservationsConfirmed = new Counter({
  name: 'reservations_confirmed_total',
  help: 'Total de reservas confirmadas',
  registers: [metricsRegistry],
});

export const reservationsCanceled = new Counter({
  name: 'reservations_canceled_total',
  help: 'Total de reservas canceladas',
  registers: [metricsRegistry],
});

export const reservationConflicts = new Counter({
  name: 'reservation_conflicts_total',
  help: 'Total de conflitos por codigo de erro',
  labelNames: ['code'],
  registers: [metricsRegistry],
});

export const reservationProcessingDuration = new Histogram({
  name: 'reservation_processing_duration_seconds',
  help: 'Tempo entre criacao e finalizacao da reserva',
  labelNames: ['status'],
  buckets: [0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60],
  registers: [metricsRegistry],
});

