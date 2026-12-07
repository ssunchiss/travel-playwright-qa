import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const bookings = new Map();
const rateCents = 12_500;
const assets = new Map([
  ['/', ['text/html; charset=utf-8', 'index.html']],
  ['/checkout.js', ['text/javascript; charset=utf-8', 'checkout.js']],
  ['/style.css', ['text/css; charset=utf-8', 'style.css']],
]);

for (const [path, [type, file]] of assets) {
  assets.set(path, [type, readFileSync(new URL(file, import.meta.url))]);
}

function json(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(value));
}

async function body(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 4096) return null;
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function receipt(booking) {
  const { id, nights, totalCents, paymentId } = booking;
  return {
    id, nights, totalCents, paymentId,
    chargeCount: booking.charges.length,
    chargedCents: booking.charges.reduce((sum, charge) => sum + charge.amountCents, 0),
  };
}

async function handle(request, response) {
  const path = new URL(request.url, 'http://127.0.0.1').pathname;
  if (request.method === 'GET' && assets.has(path)) {
    const [type, content] = assets.get(path);
    response.writeHead(200, {
      'Content-Type': type,
      'Content-Security-Policy': "default-src 'self'; base-uri 'none'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
    });
    response.end(content);
    return;
  }
  if (request.method === 'POST' && path === '/api/bookings') {
    const data = await body(request);
    if (!data || !Number.isInteger(data.nights) || data.nights < 1 || data.nights > 7) {
      return json(response, 422, { error: 'invalid_nights' });
    }
    const booking = {
      id: randomUUID(), nights: data.nights, totalCents: data.nights * rateCents, paymentId: null, charges: [],
    };
    bookings.set(booking.id, booking);
    return json(response, 201, receipt(booking));
  }

  const match = /^\/api\/bookings\/([a-f0-9-]+)(\/pay)?$/.exec(path);
  if (!match || !bookings.has(match[1])) return json(response, 404, { error: 'not_found' });
  const booking = bookings.get(match[1]);
  if (request.method === 'GET' && !match[2]) return json(response, 200, receipt(booking));
  if (request.method !== 'POST' || !match[2]) return json(response, 405, { error: 'method_not_allowed' });

  const data = await body(request);
  const key = request.headers['idempotency-key'];
  if (typeof key !== 'string' || !/^[a-zA-Z0-9-]{1,80}$/.test(key) ||
      !['approved', 'declined'].includes(data?.token)) {
    return json(response, 422, { error: 'invalid_payment' });
  }
  if (booking.paymentId) {
    if (booking.paymentKey === key && data.token === 'approved') {
      return json(response, 200, receipt(booking));
    }
    return json(response, 409, { error: 'already_paid' });
  }
  if (data.token === 'declined') return json(response, 402, { error: 'declined' });
  booking.paymentId = randomUUID();
  booking.paymentKey = key;
  booking.charges.push({ id: booking.paymentId, amountCents: booking.totalCents });
  return json(response, 200, receipt(booking));
}

const port = Number(process.env.PORT ?? 4321);
createServer((request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  void handle(request, response).catch(() => {
    if (!response.headersSent) json(response, 500, { error: 'unexpected_error' });
    else response.end();
  });
}).listen(port, '127.0.0.1', () => console.log(`Listening on http://127.0.0.1:${port}`));
