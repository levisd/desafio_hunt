
import { randomUUID } from 'node:crypto';

const BASE_URL = process.env.BASE_URL || 'http://localhost:8080';

interface EventResponse {
  id: string;
  version: number;
}

interface ReservationResponse {
  id: string;
  eventId: string;
  seatIds: string[];
  status: string;
}

interface SeatResponse {
  id: string;
  status: string;
  reservationId: string | null;
}

async function request(
  path: string,
  method = 'GET',
  data?: unknown,
  headers: Record<string, string> = {},
) {
  return fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
}

async function createEvent() {
  const response = await request('/events', 'POST', {
    name: `Integration Test ${randomUUID()}`,
    startsAt: '2027-03-10T20:00:00Z',
    rows: 2,
    seatsPerRow: 5,
  });

  expect(response.status).toBe(201);
  expect(response.headers.get('etag')).toBe('"1"');

  return (await response.json()) as EventResponse;
}

describe('Seat Reservation API (E2E)', () => {
  jest.setTimeout(60000);

  it('should expose healthy liveness and readiness endpoints', async () => {
    const live = await request('/health/live');
    const ready = await request('/health/ready');

    expect(live.status).toBe(200);
    expect(ready.status).toBe(200);
  });

  it('should create an event with ten available seats', async () => {
    const event = await createEvent();
    const response = await request(`/events/${event.id}/seats`);

    expect(response.status).toBe(200);

    const seats = (await response.json()) as SeatResponse[];

    expect(seats).toHaveLength(10);

    for (const seat of seats) {
      expect(seat.status).toBe('AVAILABLE');
      expect(seat.reservationId).toBeNull();
    }
  });

  it('should prevent lost updates using optimistic locking', async () => {
    const event = await createEvent();

    const missingHeader = await request(
      `/events/${event.id}`,
      'PATCH',
      { name: 'Missing header' },
    );

    expect(missingHeader.status).toBe(428);

    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        request(
          `/events/${event.id}`,
          'PATCH',
          { name: `Concurrent update ${index}` },
          { 'If-Match': '"1"' },
        ),
      ),
    );

    expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
    expect(responses.filter((r) => r.status === 412)).toHaveLength(9);

    const current = await request(`/events/${event.id}`);
    const updated = (await current.json()) as EventResponse;

    expect(updated.version).toBe(2);
    expect(current.headers.get('etag')).toBe('"2"');
  });

  it('should persist idempotency and reject different payloads', async () => {
    const event = await createEvent();
    const key = randomUUID();
    const headers = { 'Idempotency-Key': key };
    const path = `/events/${event.id}/reservations`;

    const first = await request(
      path,
      'POST',
      { seatIds: ['A1', 'A2'] },
      headers,
    );

    expect(first.status).toBe(201);

    const reservation = (await first.json()) as ReservationResponse;

    const replay = await request(
      path,
      'POST',
      { seatIds: ['A1', 'A2'] },
      headers,
    );

    expect(replay.status).toBe(201);

    const repeated = (await replay.json()) as ReservationResponse;

    expect(repeated.id).toBe(reservation.id);

    const conflict = await request(
      path,
      'POST',
      { seatIds: ['A3'] },
      headers,
    );

    expect(conflict.status).toBe(422);
    expect(await conflict.json()).toMatchObject({
      code: 'IDEMPOTENCY_KEY_REUSED',
    });

    const missingKey = await request(path, 'POST', {
      seatIds: ['A4'],
    });

    expect(missingKey.status).toBe(400);
  });

  it('should reject invalid reservations without holding any seat', async () => {
    const event = await createEvent();

    const response = await request(
      `/events/${event.id}/reservations`,
      'POST',
      { seatIds: ['A1', 'Z99'] },
      { 'Idempotency-Key': randomUUID() },
    );

    expect(response.status).toBe(400);

    const result = await request(`/events/${event.id}/seats`);
    const seats = (await result.json()) as SeatResponse[];

    expect(seats.every((seat) => seat.status === 'AVAILABLE')).toBe(true);
    expect(seats.every((seat) => seat.reservationId === null)).toBe(true);
  });

  it('should process payments and maintain consistent seat ownership', async () => {
    const event = await createEvent();

    const response = await request(
      `/events/${event.id}/reservations`,
      'POST',
      { seatIds: ['A1', 'A2'] },
      { 'Idempotency-Key': randomUUID() },
    );

    expect(response.status).toBe(201);

    let reservation = (await response.json()) as ReservationResponse;

    const deadline = Date.now() + 30000;

    while (
      reservation.status === 'PENDING' &&
      Date.now() < deadline
    ) {
      await new Promise((resolve) => setTimeout(resolve, 500));

      const current = await request(`/reservations/${reservation.id}`);

      expect(current.status).toBe(200);

      reservation = (await current.json()) as ReservationResponse;
    }

    expect(['CONFIRMED', 'CANCELLED']).toContain(reservation.status);

    const result = await request(`/events/${event.id}/seats`);
    const seats = (await result.json()) as SeatResponse[];

    const selected = seats.filter((seat) =>
      reservation.seatIds.includes(seat.id),
    );

    expect(selected).toHaveLength(2);

    for (const seat of selected) {
      if (reservation.status === 'CONFIRMED') {
        expect(seat.status).toBe('SOLD');
        expect(seat.reservationId).toBe(reservation.id);
      } else {
        expect(seat.status).toBe('AVAILABLE');
        expect(seat.reservationId).toBeNull();
      }
    }

    expect(seats.some((seat) => seat.status === 'HELD')).toBe(false);
  });
});
