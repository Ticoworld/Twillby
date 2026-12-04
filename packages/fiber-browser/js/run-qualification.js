import init, { BrowserSigner } from "../pkg/twillby_fiber_browser.js";

const button = document.querySelector("#run");
const output = document.querySelector("#result");

button.addEventListener("click", async () => {
  button.disabled = true;
  output.textContent = "Building a new local signer account…";
  let signer;
  let backup = "";
  try {
    output.textContent = "Loading the browser WASM signer…";
    await init();
    output.textContent = "Opening a fresh IndexedDB account…";
    const database = `twillby-browser-qualification-${crypto.randomUUID()}`;
    signer = await BrowserSigner.createFresh(database);
    output.textContent = "Allocating the first channel signer…";
    const tenant = signer.tenantId;
    const identityKey = signer.identityPublicKey;
    backup = signer.takeRootKeyBackupHex();
    const first = await signer.allocatePendingChannel();
    output.textContent = "Closing the signer safely…";
    signer.close();
    signer = undefined;

    output.textContent = "Reopening signer from browser storage…";
    signer = await BrowserSigner.reopen(database, backup);
    backup = "";
    output.textContent = "Checking recovered channel signer…";
    const second = await signer.allocatePendingChannel();
    if (signer.tenantId !== tenant || signer.identityPublicKey !== identityKey || first !== second) {
      throw new Error("reopened signer did not reproduce its identity and channel material");
    }
    signer.close();
    signer = undefined;
    output.textContent = "PASS: browser signer identity and pending channel material survived close and reopen. No key, token, or preimage was displayed.";
  } catch (error) {
    signer?.close();
    backup = "";
    output.textContent = `FAILED: ${error instanceof Error ? error.message : "unknown browser signer error"}`;
  } finally {
    button.disabled = false;
  }
});
