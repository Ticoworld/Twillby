const form = document.querySelector('form');
const result = document.querySelector('#result');
const agenda = document.querySelector('#agenda');
let plan;

form.addEventListener('submit', event => {
  event.preventDefault();
  const fields = new FormData(form);
  const title = fields.get('title').trim();
  const outcome = fields.get('outcome').trim();
  const minutes = Number(fields.get('minutes'));
  const introduction = Math.round(minutes * .1);
  const demonstration = Math.round(minutes * .2);
  const wrapUp = Math.round(minutes * .15);
  const practice = minutes - introduction - demonstration - wrapUp;
  const steps = [
    `${introduction} min — Name the outcome and check access needs`,
    `${demonstration} min — Show a worked example`,
    `${practice} min — Practice with a prompt and get feedback`,
    `${wrapUp} min — Compare results and share follow-up material`,
  ];
  document.querySelector('#name').textContent = title;
  document.querySelector('#outcome').textContent = outcome;
  agenda.replaceChildren(...steps.map(step => {
    const entry = document.createElement('li');
    entry.textContent = step;
    return entry;
  }));
  plan = [title, '', outcome, '', ...steps].join('\n');
  result.hidden = false;
});

document.querySelector('#download').addEventListener('click', () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([plan], { type: 'text/plain' }));
  link.download = 'workshop-agenda.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

const purchase = new URLSearchParams(location.hash.slice(1)).get('purchase');
if (purchase) {
  history.replaceState(null, '', location.pathname + location.search);
  const status = document.querySelector('#receipt-status');
  const purchased = document.querySelector('#purchased');
  const retry = document.querySelector('#retry-receipt');

  async function redeemPurchase() {
    retry.hidden = true;
    const started = performance.now();
    status.textContent = 'Checking payment with the provider�';
    try {
      const response = await fetch('/api/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ purchase }),
      });
      const receipt = await response.json();
      if (!response.ok) {
        if (response.status === 403) {
          status.textContent = 'Open your purchase receipt in Twillby to return with a fresh link.';
          return;
        }
        throw Error(receipt.error || 'Payment verification is unavailable.');
      }
      purchased.querySelector('h2').textContent = receipt.title;
      purchased.querySelector('pre').textContent = receipt.markdown;
      purchased.hidden = false;
      status.textContent = 'Payment verified. Your kit is ready.';
      performance.measure('twillby.planner.delivery', { start: started, end: performance.now() });
    } catch {
      status.textContent = 'The kit is still locked. Check the original payment again.';
      retry.hidden = false;
    }
  }
  retry.addEventListener('click', redeemPurchase);
  void redeemPurchase();
}
