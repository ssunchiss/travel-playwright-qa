const bookingForm = document.querySelector('#booking');
const paymentForm = document.querySelector('#payment');
const summary = document.querySelector('#summary');
const error = document.querySelector('#error');
const confirmation = document.querySelector('#confirmation');
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

let booking;

function showError(message) {
  error.textContent = message;
  error.hidden = !message;
}

function render(value) {
  booking = value;
  bookingForm.hidden = true;
  summary.hidden = false;
  document.querySelector('#night-count').textContent = String(value.nights);
  document.querySelector('#total').textContent = money.format(value.totalCents / 100);
  paymentForm.hidden = Boolean(value.paymentId);
  confirmation.hidden = !value.paymentId;
  confirmation.textContent = value.paymentId ? 'Payment confirmed' : '';
}

function post(url, data, headers = {}) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(data),
  });
}

bookingForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = bookingForm.querySelector('button');
  button.disabled = true;
  showError('');
  try {
    const response = await post('/api/bookings', { nights: Number(bookingForm.elements.nights.value) });
    if (!response.ok) throw new Error('Booking failed');
    const value = await response.json();
    const url = new URL(window.location.href);
    url.searchParams.set('booking', value.id);
    history.replaceState(null, '', url);
    render(value);
  } catch {
    showError('Booking could not be created. Try again.');
  } finally {
    button.disabled = false;
  }
});

paymentForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = paymentForm.querySelector('button');
  button.disabled = true;
  showError('');
  try {
    const response = await post(
      `/api/bookings/${booking.id}/pay`, { token: paymentForm.elements.token.value },
      { 'Idempotency-Key': `payment-${booking.id}` },
    );
    if (response.status === 402) {
      showError('Payment declined. Choose another test method and try again.');
    } else {
      if (!response.ok) throw new Error('Payment could not be confirmed');
      render(await response.json());
    }
  } catch {
    showError('Payment status could not be confirmed. Retry to check the outcome.');
  } finally {
    button.disabled = false;
  }
});

const savedBooking = new URL(window.location.href).searchParams.get('booking');
if (savedBooking) {
  bookingForm.hidden = true;
  try {
    const response = await fetch(`/api/bookings/${encodeURIComponent(savedBooking)}`);
    if (!response.ok) throw new Error('Booking not found');
    render(await response.json());
  } catch {
    bookingForm.hidden = false;
    showError('The previous booking could not be restored.');
  }
}
