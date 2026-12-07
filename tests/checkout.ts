import { expect, test as base, type Page } from '@playwright/test';

export class Checkout {
  constructor(readonly page: Page) {}

  get nights() { return this.page.getByRole('spinbutton', { name: 'Nights' }); }
  get continueButton() { return this.page.getByRole('button', { name: 'Continue to payment' }); }
  get summary() { return this.page.getByRole('region', { name: 'Booking summary' }); }
  get method() { return this.page.getByLabel('Test payment method'); }
  get payButton() { return this.page.getByRole('button', { name: 'Pay now' }); }
  get alert() { return this.page.getByRole('alert'); }
  get confirmation() { return this.page.getByRole('status'); }

  async book(nights: number) {
    await this.nights.fill(String(nights));
    await this.continueButton.click();
    await expect(this.summary).toBeVisible();
    const id = new URL(this.page.url()).searchParams.get('booking');
    if (!id) throw new Error('Booking ID is missing from the checkout URL');
    return id;
  }
}

export const test = base.extend<{ checkout: Checkout }>({
  checkout: async ({ page }, use) => {
    await page.goto('/');
    await use(new Checkout(page));
  },
});

export { expect };
