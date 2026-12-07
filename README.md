# Travel Playwright QA

Browser tests for a local hotel checkout built with Playwright and TypeScript. The key case covers a payment that succeeds on the server while the browser loses the response. The test retries the request from the checkout UI and verifies the same idempotency key, the same receipt, and one charge in the demo ledger.

## Quick start

Use Node.js 24 LTS and npm. From the repository root:

```bash
npm ci
npx playwright install --only-shell chromium firefox webkit
npm run typecheck
npm test
```

On Linux, use `npx playwright install --with-deps --only-shell chromium firefox webkit` if system browser libraries are missing. The first setup downloads dependencies and browser binaries. The suite itself starts a server on `127.0.0.1:4321` and uses synthetic bookings and payment methods. The port must be free.

`npm start` runs the checkout for manual exploration at that address. Restarting it clears its in-memory bookings and charges.

## What the suite checks

| Scenario | Assertions |
| --- | --- |
| Booking and successful payment | The summary shows the server price. A receipt appears and remains available after reload. |
| Decline and retry | The first attempt leaves a pending booking with zero charges. The approved retry records one payment. |
| Lost payment response | Playwright forwards the original request to the server and drops the response to the page. A UI retry reuses the key and returns the original payment ID. The ledger contains one charge. |
| Invalid stay length | The browser blocks 0 and 8 nights. A direct API request for either value returns HTTP 422. |
| Payment in progress | A gated network request holds the payment in flight. The payment button is disabled and the ledger is empty until the request reaches the server. |

The tests run on desktop Chromium, desktop Firefox, and WebKit with an emulated iPhone 13 profile. Each case creates an isolated browser context and, where needed, a new booking. The suite uses role and label locators plus explicit browser or network events to synchronize its assertions.

## Test code and diagnostics

- [Checkout scenarios](tests/checkout.spec.ts) combine browser assertions with API reads of booking state.
- [Checkout fixture](tests/checkout.ts) contains reusable locators and booking setup.
- [Playwright config](playwright.config.ts) starts the local app and wires up browser profiles, HTML and JUnit reports, and traces and screenshots on failure.
- [GitHub Actions workflow](.github/workflows/playwright.yml) installs the locked dependencies, type-checks, runs the suite, and retains the reports.

```bash
npm test -- --project=chromium
npm test -- --grep "loses the response"
npm run report
```

For interactive UI mode, install the full Chromium build with `npx playwright install chromium`, then run `npm test -- --ui`.

The app is a local test fixture with an in-memory ledger and simulated payments. Device emulation covers the mobile browser layout and input behavior on a desktop host.
