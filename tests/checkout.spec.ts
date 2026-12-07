import type { APIRequestContext, APIResponse } from '@playwright/test';
import { expect, test } from './checkout.js';

type Booking = {
  id: string;
  nights: number;
  totalCents: number;
  paymentId: string | null;
  chargeCount: number;
  chargedCents: number;
};

async function readJson(response: APIResponse): Promise<Booking> {
  await expect(response).toBeOK();
  return response.json();
}

async function bookingState(request: APIRequestContext, id: string) {
  return readJson(await request.get(`/api/bookings/${id}`));
}

test('displays the server price and restores a paid booking after reload', async ({ checkout, page, request }) => {
  const id = await checkout.book(2);
  await expect(checkout.summary).toContainText('$250.00');
  const pending = await bookingState(request, id);
  expect(pending).toEqual({ id, nights: 2, totalCents: 25000, paymentId: null, chargeCount: 0, chargedCents: 0 });

  await checkout.payButton.click();
  await expect(checkout.confirmation).toHaveText('Payment confirmed');
  const paid = await bookingState(request, id);
  expect(paid.paymentId).toBeTruthy();
  expect(paid).toMatchObject({ chargeCount: 1, chargedCents: 25000 });

  await page.reload();
  await expect(checkout.confirmation).toHaveText('Payment confirmed');
  await expect(checkout.payButton).toBeHidden();
  expect(await bookingState(request, id)).toEqual(paid);
});

test('declined payment leaves a pending booking and permits retry', async ({ checkout, request }) => {
  const id = await checkout.book(1);
  await checkout.method.selectOption('declined');
  await checkout.payButton.click();
  await expect(checkout.alert).toContainText('Payment declined');
  await expect(checkout.confirmation).toBeHidden();
  expect(await bookingState(request, id)).toMatchObject({ paymentId: null, chargeCount: 0 });

  await checkout.method.selectOption('approved');
  await checkout.payButton.click();
  await expect(checkout.confirmation).toHaveText('Payment confirmed');
  await expect(checkout.alert).toBeHidden();
  expect(await bookingState(request, id)).toMatchObject({ chargeCount: 1 });
});

test('replays the same payment after the server commits and the browser loses the response', async ({
  checkout, page, request,
}) => {
  const id = await checkout.book(2);
  const paymentPath = `/api/bookings/${id}/pay`;
  let originalKey: string | undefined;
  let committed: Booking | undefined;
  await page.route(`**${paymentPath}`, async (route) => {
    originalKey = route.request().headers()['idempotency-key'];
    committed = await readJson(await route.fetch());
    await route.abort('failed');
  }, { times: 1 });

  await checkout.payButton.click();
  await expect(checkout.alert).toContainText('Payment status could not be confirmed');
  expect(originalKey).toBeTruthy();
  expect(committed?.paymentId).toBeTruthy();
  expect(await bookingState(request, id)).toEqual(committed);

  const retryPromise = page.waitForRequest((req) => new URL(req.url()).pathname === paymentPath);
  await checkout.payButton.click();
  const retry = await retryPromise;
  expect(retry.headers()['idempotency-key']).toBe(originalKey);
  await expect(checkout.confirmation).toHaveText('Payment confirmed');
  const finalBooking = await bookingState(request, id);
  expect(finalBooking).toEqual(committed);
  expect(finalBooking).toMatchObject({ chargeCount: 1, chargedCents: 25000 });
});

for (const nights of [0, 8]) {
  test(`rejects ${nights} nights without opening payment`, async ({ page, checkout, request }) => {
    await checkout.nights.fill(String(nights));
    await checkout.continueButton.click();
    expect(await checkout.nights.evaluate((input: HTMLInputElement) => input.validity.valid)).toBe(false);
    await expect(checkout.summary).toBeHidden();
    expect(new URL(page.url()).searchParams.has('booking')).toBe(false);

    const response = await request.post('/api/bookings', { data: { nights } });
    expect(response.status()).toBe(422);
    expect(await response.json()).toEqual({ error: 'invalid_nights' });
  });
}

test('keeps the existing booking when a payment request is in flight', async ({ checkout, page, request }) => {
  const id = await checkout.book(7);
  const paymentPath = `/api/bookings/${id}/pay`;
  let release!: () => void;
  const allowPayment = new Promise<void>((resolve) => { release = resolve; });
  try {
    await page.route(`**${paymentPath}`, async (route) => {
      await allowPayment;
      await route.continue();
    }, { times: 1 });
    const inFlight = page.waitForRequest((req) => new URL(req.url()).pathname === paymentPath);
    await checkout.payButton.click();
    await inFlight;
    await expect(checkout.payButton).toBeDisabled();
    expect(await bookingState(request, id)).toMatchObject({ totalCents: 87500, chargeCount: 0 });
  } finally {
    release();
  }
  await expect(checkout.confirmation).toHaveText('Payment confirmed');
  expect(await bookingState(request, id)).toMatchObject({ chargeCount: 1 });
});
