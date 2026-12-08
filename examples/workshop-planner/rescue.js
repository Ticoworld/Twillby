// Embedded customer rescue for Workshop Planner. Drop-in: add <div id="rescue"></div> and <script type="module" src="./rescue.js"></script>.
// The button never talks to Twillby directly. It asks Planner's own server, which holds the sponsor key and calls
// POST /api/sponsor-integrations/handoff (see docs/design/FRONTEND_NOTES.md), then sends the customer to the private link.
const root = document.querySelector('#rescue');
if (root) {
  root.innerHTML = '<h2>Stuck?</h2><p>Get an expert to help you, paid by your workshop sponsor. It costs you nothing.</p><button type="button" id="rescue-go">Get funded help</button><p role="status" id="rescue-status"></p>';
  const go = root.querySelector('#rescue-go'), status = root.querySelector('#rescue-status');
  go.addEventListener('click', async () => {
    go.disabled = true; status.textContent = 'Asking for your private link…';
    // One opaque key per support request, kept for this tab so a retry returns the same link.
    let key = sessionStorage.getItem('planner:rescue-key');
    if (!key) { key = 'planner-' + crypto.randomUUID().replaceAll('-', ''); sessionStorage.setItem('planner:rescue-key', key); }
    try {
      const response = await fetch('/api/rescue', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({requestKey: key})});
      const body = await response.json();
      if (!response.ok || typeof body.url !== 'string') throw Error(body.error || 'Funded help is unavailable right now.');
      location.assign(body.url);
    } catch (error) { status.textContent = error.message; go.disabled = false; }
  });
}
