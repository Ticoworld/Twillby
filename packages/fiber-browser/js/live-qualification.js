import init, { BrowserSigner, memberExitLock, ckbTransactionHash } from "../pkg/twillby_fiber_browser.js";
import {exactOutgoingAuthorization} from './payment-authorization.mjs';
import {signerActor} from './signer-actor.mjs';

const VAULT_KEY = "twillby.browser.qualification.v1";
const CHANNEL_KEY = "twillby.browser.channel.v1";
const FUNDING_ATTEMPT_KEY = "twillby.browser.funding-attempt.v1";
const CLOSE_ATTEMPT_PREFIX = "twillby.browser.close-attempt.v1:";
const qualificationRun=new URL(location.href).searchParams.get('run');
const runHeaders=qualificationRun?{'X-Twillby-Qualification-Run':qualificationRun}:{};
const FEE_BUDGET_SHANNONS = 1_000_000n;
const MAX_OUTGOING_TLC_MS = 86_400_000;
const $ = (id) => document.getElementById(id);
const output = (id, value) => { $(id).textContent = value; };
let config;
let signer;
let vault;
let databaseName;
let currentChannelId = localStorage.getItem(CHANNEL_KEY) || "";
let currentOpening;
let pendingReview;
let pollBusy = false;
let recoveryVerified = false;
let walletActionTail=Promise.resolve(),walletActionCount=0;
function walletAction(action){walletActionCount++;const result=walletActionTail.then(action);walletActionTail=result.then(()=>undefined,()=>undefined);return result.finally(()=>{walletActionCount--;});}
const closeReviewSummaries = new Map();
let fundingSubmissionStarted = localStorage.getItem(FUNDING_ATTEMPT_KEY) === "yes";
let fundingTxHash = localStorage.getItem("twillby.browser.funding-tx.v1") || "";

function restoreMemberExit() {
  if (!config.member_owned_exit) return;
  if (!vault?.member_exit_secret) throw new Error("Member exit key is missing; do not provision or close this account");
  const result = JSON.parse(memberExitLock(vault.member_exit_secret, config.sponsor_lock_script.code_hash));
  config.consumer_exit_lock_script = {code_hash:result.code_hash,hash_type:result.hash_type,args:result.args};
  localStorage.setItem("twillby.browser.member-exit.public.v1", JSON.stringify(config.consumer_exit_lock_script));
}

const toHex = (number) => `0x${BigInt(number).toString(16)}`;
const fromHex = (value) => BigInt(value || "0x0");
const wasmTimeMs = () => BigInt(Date.now());
const shannons = (value) => {
  const n = BigInt(value);
  const whole = n / 100_000_000n;
  const fraction = (n % 100_000_000n).toString().padStart(8, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction} CKB` : `${whole} CKB`;
};
const bytesToHex = (bytes) => `0x${Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("")}`;

async function loadConfig() {
  const response = await fetch("/api/config", { cache: "no-store",headers:runHeaders });
  if (!response.ok) throw new Error("local qualification config is unavailable");
  config = await response.json();
  output("runtime", `${config.network} · Fiber ${config.fiber_rpc_url}\nLSP identity: ${config.lsp_node_id}\nSponsor and chain secrets remain outside the browser page.`);
}

window.twillbyRpc = async (target, method, paramsJson, token) => {
  const body = { jsonrpc: "2.0", id: crypto.randomUUID(), method, params: JSON.parse(paramsJson) };
  const url = target === "fiber" ? config.fiber_rpc_url : "/api/ckb";
  const headers = { "Content-Type": "application/json" };
  if(target!=='fiber')Object.assign(headers,runHeaders);
  if (target === "fiber" && token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(url, {
    method: "POST",
    mode: target === "fiber" ? "cors" : "same-origin",
    cache: "no-store",
    referrerPolicy: "no-referrer",
    headers,
    body: JSON.stringify(body),
  });
  return await response.text();
};

async function directRpc(method, params) {
  if (!signer) throw new Error("unlock the browser signer first");
  const raw = await window.twillbyRpc("fiber", method, JSON.stringify(params), signer.tenantTokenForTransport());
  const body = JSON.parse(raw);
  if (body.error) throw new Error(`${method} failed (${body.error.code}): ${body.error.message}`);
  return body.result;
}

async function apiPost(path, value) {
  const response = await fetch(path, {
    method: "POST",
    cache: "no-store",
    referrerPolicy: "no-referrer",
    headers: { "Content-Type": "application/json",...runHeaders },
    body: JSON.stringify(value),
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || `local helper failed (${response.status})`);
  return body;
}

async function deriveVaultKey(passphrase, salt) {
  const source = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 310_000, hash: "SHA-256" },
    source,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function saveVault() {
  const passphrase = $("passphrase").value;
  if (!passphrase || !vault || !databaseName) throw new Error("unlock phrase is required to protect browser recovery data");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveVaultKey(passphrase, salt);
  const plaintext = new TextEncoder().encode(JSON.stringify(vault));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  plaintext.fill(0);
  localStorage.setItem(VAULT_KEY, JSON.stringify({
    version: 1,
    database_name: databaseName,
    salt: bytesToHex(salt),
    iv: bytesToHex(iv),
    ciphertext: bytesToHex(new Uint8Array(ciphertext)),
  }));
}

async function openVault(passphrase) {
  const envelope = JSON.parse(localStorage.getItem(VAULT_KEY) || "null");
  if (!envelope || envelope.version !== 1) throw new Error("no saved browser signer is available");
  const salt = Uint8Array.from(envelope.salt.slice(2).match(/.{2}/g), (b) => parseInt(b, 16));
  const iv = Uint8Array.from(envelope.iv.slice(2).match(/.{2}/g), (b) => parseInt(b, 16));
  const ciphertext = Uint8Array.from(envelope.ciphertext.slice(2).match(/.{2}/g), (b) => parseInt(b, 16));
  const key = await deriveVaultKey(passphrase, salt);
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  const decoded = new TextDecoder().decode(plaintext);
  new Uint8Array(plaintext).fill(0);
  return { database: envelope.database_name, value: JSON.parse(decoded) };
}

function setAccountButtons(ready) {
  // Registration is the action that makes the other tenant-scoped controls ready.
  // Keep it available while a signer exists but has not yet received a tenant token.
  for (const id of ["allocate", "open", "recovery", "fund", "reconcile", "close", "invoice", "pay"]) $(id).disabled = !ready;
  // The current helper exposes only the sponsor CKB lock. Never offer a browser
  // close that would route consumer funds to an address not controlled by them.
  $("close").disabled = !ready || !config?.consumer_exit_lock_script;
  $("fund").disabled = !ready || !recoveryVerified || fundingSubmissionStarted;
  $("retire").disabled = !ready || !config?.member_owned_exit || Boolean(currentChannelId) || fundingSubmissionStarted;
  $("saveInvoice").disabled = !ready || !vault?.pending_invoices?.[localStorage.getItem('twillby.browser.invoice-hash.v1')];
}

function refreshCreateButton() {
  const field = $("passphrase");
  const savedAccount = Boolean(localStorage.getItem(VAULT_KEY));
  const meetsMinimum = field.value.length >= 12;
  $("create").disabled = !meetsMinimum || savedAccount || Boolean(signer);
  if (savedAccount) {
    output("passphrase-help", "A saved browser account exists here. Enter its phrase and choose Unlock saved account.");
  } else if (!meetsMinimum) {
    output("passphrase-help", "Use at least 12 characters. The phrase stays in this browser and is never logged.");
  } else {
    output("passphrase-help", "Minimum length met. The phrase stays in this browser and is never logged.");
  }
}

function showAccount() {
  if (!signer) return;
  let registered = false;
  try { signer.tenantTokenForTransport(); registered = true; } catch (_) {}
  output("account", `Tenant ID: ${signer.tenantId}\nBrowser identity: ${signer.identityPublicKey}\nHosted LSP registration: ${registered ? "ready" : "required"}\nSigner state: IndexedDB; unlock data: AES-GCM encrypted in this browser profile.`);
  $("register").disabled = registered;
  setAccountButtons(registered);
}

function showChannelSnapshot(extra = "") {
  if (!currentChannelId) {
    output("channel", extra || "No channel is open.");
    return;
  }
  output("channel", `Channel ID: ${currentChannelId}\n${extra}`);
}

async function createAccount() {
  const passphrase = $("passphrase").value;
  if (passphrase.length < 12) throw new Error("use a local unlock phrase of at least 12 characters");
  if (localStorage.getItem(VAULT_KEY)) throw new Error("a saved account exists; unlock it or use a separate browser profile");
  await init();
  databaseName = `twillby-browser-${crypto.randomUUID()}`;
  signer = signerActor(await BrowserSigner.createFresh(databaseName));
  const backup = await signer.takeRootKeyBackupHex();
  vault = { root_backup_hex: backup, pending_invoices: {}, pending_payments: {} };
  if (config.member_owned_exit) {
    vault.member_exit_secret = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
    restoreMemberExit();
  }
  await saveVault();
  showAccount();
  output("account", `Fresh browser account created.\nTenant ID: ${signer.tenantId}\nIdentity: ${signer.identityPublicKey}\nRoot backup is encrypted locally and was not displayed.`);
}

async function unlockAccount() {
  const passphrase = $("passphrase").value;
  if (!passphrase) throw new Error("enter the local unlock phrase");
  await init();
  const opened = await openVault(passphrase);
  databaseName = opened.database;
  vault = opened.value;
  restoreMemberExit();
  await signer?.close();
  signer = signerActor(await BrowserSigner.reopen(databaseName, vault.root_backup_hex));
  showAccount();
  await reconcile();
}

async function registerTenant() {
  if (!signer) throw new Error("create or unlock an account first");
  const requestId = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
  const proof = JSON.parse(await signer.registrationProof(config.lsp_node_id, requestId, wasmTimeMs()));
  const response = await apiPost("/api/register", proof);
  if (response.error) throw new Error(`Hosted LSP registration failed (${response.error.code}): ${response.error.message}`);
  if (!response.result?.access_token) throw new Error("Hosted LSP returned no tenant token");
  await signer.finishRegistration(JSON.stringify(response.result));
  showAccount();
}

async function allocateChannel() {
  const material = JSON.parse(await signer.allocatePendingChannel());
  output("channel", `Allocated durable browser channel signer.\nBase keys: ${Object.keys(material.base_public_keys || {}).join(", ")}\nThe private channel signer remains in browser IndexedDB.`);
}

async function retireRejectedSetup() {
  if (!config.member_owned_exit || currentChannelId || fundingSubmissionStarted || Object.keys(vault.pending_payments||{}).length || Object.keys(vault.pending_invoices||{}).length) throw Error('Only an unbound, unfunded setup may be retired');
  const proof=JSON.parse(await signer.registrationProof(config.lsp_node_id,bytesToHex(crypto.getRandomValues(new Uint8Array(32))),wasmTimeMs()));
  const result=await apiPost('/api/rejected-opening',{proof});
  await signer.finishRegistration(JSON.stringify(result.registration));
  await signer.retireRejectedOpening(JSON.stringify(result.rejected));
  localStorage.setItem('twillby.browser.retired-opening.public.v1',JSON.stringify(result.rejected));
  output('channel','Rejected unfunded setup retired through the pinned SDK. Root identity retained; a new channel signer/nonce will be allocated. Active channels are never retired here.');
}

async function openChannel() {
  const material = JSON.parse(await signer.allocatePendingChannel());
  const request = {
    pubkey: config.lsp_node_id,
    public: false,
    funding_amount: config.member_owned_exit ? "0x2540be400" : "0x4a817c800",
    funding_udt_type_script: null,
    shutdown_script: config.member_owned_exit ? config.consumer_exit_lock_script : config.sponsor_lock_script,
    funding_lock_script: config.sponsor_lock_script,
    funding_lock_script_cell_deps: null,
    commitment_delay_epoch: "0x10000000001",
    commitment_fee_rate: "0x3e8",
    funding_fee_rate: null,
    tlc_expiry_delta: null,
    tlc_min_value: null,
    tlc_fee_proportional_millionths: null,
    max_tlc_value_in_flight: null,
    max_tlc_number_in_flight: null,
    external_channel_signer: material,
  };
  output("channel", "Persisting opening intent and requesting a hosted channel…");
  currentOpening = JSON.parse(await signer.openTenantChannel(JSON.stringify(request), JSON.stringify(config.opening_network)));
  currentChannelId = currentOpening.channel_id;
  localStorage.setItem(CHANNEL_KEY, currentChannelId);
  vault.channel_funding ||= {};
  vault.channel_funding[currentChannelId]={tx_hash:ckbTransactionHash(JSON.stringify(currentOpening.unsigned_funding_tx)),index:'0x0'};
  await saveVault();
  await apiPost("/api/opening", {
    channel_id: currentChannelId,
    unsigned_funding_tx: currentOpening.unsigned_funding_tx,
    opening_context: currentOpening.opening_context,
  });
  showChannelSnapshot("Opening saved locally. Review and approve both initial commitment requests in the signer panel. Do not submit CKB funding until both recovery lanes are verified.");
  await reconcile();
}

function signatureKind(status) {
  if (!status) return "unknown";
  if (typeof status.type === "string") return status.type;
  if (typeof status === "string") return status;
  return Object.keys(status)[0] || "unknown";
}

async function checkRecovery() {
  if (!signer || !currentChannelId) throw new Error("open a channel first");
  const records = JSON.parse(await signer.openingRecoveryState(currentChannelId));
  const local = records.some((r) => r.for_remote === false && r.version === 1 && r.complete_signature);
  const remoteRecord = records.some((r) => r.for_remote === true && r.version === 1);
  const remote = records.some((r) => r.for_remote === true && r.version === 1 && r.complete_signature);
  // The pinned SDK's opening-exit contract requires a fully signed local
  // commitment; the remote lane normally has no peer partial at this stage.
  // Restrict that experimentally justified gate to this exact devnet helper.
  const devnetExperiment = config.network === "isolated devnet" && config.devnet_local_exit_experiment === true;
  const complete = config.member_owned_exit
    ? (await signer.hasVerifiedOpeningExit(currentChannelId)) && local && remoteRecord
    : local && (devnetExperiment ? remoteRecord : remote);
  recoveryVerified = complete;
  if (devnetExperiment) window.twillbyDevelopmentRecovery = records.map((r) => ({ for_remote: r.for_remote, version: r.version, complete: Boolean(r.complete_signature) }));
  showChannelSnapshot(`Initial recovery lanes: local ${local ? "verified" : "pending"}; remote ${remote ? "verified" : remoteRecord ? "recorded; peer aggregate unavailable" : "pending"}.\n${devnetExperiment ? "Devnet experiment uses SDK local-exit gate.\n" : ""}Sponsor funding gate: ${complete ? "open for external wallet signing" : "closed"}.`);
  $("fund").disabled = !complete || fundingSubmissionStarted;
  return complete;
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

async function chainRpc(method, params) {
  const raw = await window.twillbyRpc("ckb", method, JSON.stringify(params), "");
  const body = JSON.parse(raw);
  if (body.error) throw new Error(`${method} failed (${body.error.code}): ${body.error.message}`);
  return body.result;
}

function signingCloseTransaction(status) {
  if (status?.type !== "SignatureRequired" || status.transition !== "SendClosingSigned") return undefined;
  const signable = status.content?.content;
  if (signable?.type !== "CooperativeCloseTransaction" || !signable.transaction) return undefined;
  return signable.transaction;
}

async function authorizeCloseRequest(status) {
  const transaction = signingCloseTransaction(status);
  if (!transaction) return undefined;
  const consumerExitScript = config?.consumer_exit_lock_script;
  if (!consumerExitScript) throw new Error("cooperative close is disabled until a consumer-controlled CKB exit script is configured and ownership is verified");
  if (!currentChannelId || !signer) throw new Error("cooperative close has no active browser signer");
  const channel = await channelSnapshot();
  if (!channel) throw new Error("cooperative close channel is not visible to this tenant");
  const raw = transaction.raw || transaction.inner || transaction;
  const inputs = raw.inputs || [];
  const outputs = raw.outputs || [];
  const outputsData = raw.outputs_data || [];
  if (inputs.length !== 1 || outputs.length !== 2 || outputsData.length !== 2) {
    throw new Error("close request must spend one funding cell and create two plain CKB outputs");
  }
  const outpoint = channel.channel_outpoint || "";
  if (!/^0x[0-9a-f]{72}$/i.test(outpoint)) throw new Error("channel funding outpoint is malformed");
  const expectedHash = outpoint.slice(0, 66).toLowerCase();
  const indexBytes = outpoint.slice(66).match(/.{2}/g) || [];
  const expectedIndex = Number.parseInt(indexBytes.reverse().join(""), 16);
  const previous = inputs[0].previous_output;
  if (!previous || previous.tx_hash?.toLowerCase() !== expectedHash || Number(fromHex(previous.index)) !== expectedIndex) {
    throw new Error("close request does not spend this browser channel funding outpoint");
  }
  const live = await chainRpc("get_live_cell", [previous, true]);
  if (live.status !== "live" || !live.cell?.output || live.cell.output.type) {
    throw new Error("independent CKB RPC did not verify a live plain-CKB channel funding cell");
  }
  if (outputsData.some((data) => data !== "0x")) throw new Error("close request includes unexpected output data");
  const expectedLocalScript = canonical(consumerExitScript);
  const localIndexes = outputs.flatMap((item, index) => canonical(item.lock) === expectedLocalScript ? [index] : []);
  if (localIndexes.length !== 1) throw new Error("close request does not pay exactly one output to the configured CKB-controlled destination");
  const totalOutput = outputs.reduce((sum, item) => sum + fromHex(item.capacity), 0n);
  const fee = fromHex(live.cell.output.capacity) - totalOutput;
  if (fee < 0n || fee > FEE_BUDGET_SHANNONS) throw new Error("cooperative close fee is outside the 0–0.01 CKB approval bound");
  const outputsReview = outputs.map((item, index) => ({
    index,
    capacity_shannons: fromHex(item.capacity).toString(),
    capacity: shannons(fromHex(item.capacity)),
    destination_script: item.lock,
    consumer_destination: index === localIndexes[0],
  }));
  await signer.authorizeClose(currentChannelId, fee.toString(), fee.toString(), "0");
  const summary = {
    network: config.network,
    transaction_hash: ckbTransactionHash(JSON.stringify({...raw,witnesses:transaction.witnesses||raw.witnesses||[]})),
    transaction_fee_shannons: fee.toString(),
    transaction_fee: shannons(fee),
    outputs: outputsReview,
    ckb_funding_cell_status: live.status,
    sdk_checks: "funding outpoint, balance accounting, and both shutdown scripts are validated again before signing",
  };
  closeReviewSummaries.set(String(status.request_id).replace(/^0x/i, ""), summary);
  localStorage.setItem('twillby.browser.close-hash.public.v1:'+currentChannelId,summary.transaction_hash);
  return summary;
}

async function requestCooperativeClose() {
  if (!signer || !currentChannelId) throw new Error("open a browser consumer channel first");
  const consumerExitScript = config?.consumer_exit_lock_script;
  if (!consumerExitScript) throw new Error("cooperative close is disabled until a consumer-controlled CKB exit script is configured and ownership is verified");
  const key = `${CLOSE_ATTEMPT_PREFIX}${currentChannelId}`;
  if (localStorage.getItem(key)) {
    await reconcile();
    throw new Error("a close request was already attempted; reconcile the same channel instead of repeating it");
  }
  const channel = await channelSnapshot();
  const state = typeof channel?.state === "object" ? channel.state.state_name : channel?.state;
  if (state !== "ChannelReady" || (channel.pending_tlcs || []).length !== 0) {
    throw new Error("cooperative close requires a ready channel with no unresolved TLCs");
  }
  localStorage.setItem(key, "requested");
  try {
    await directRpc("shutdown_channel", [{
      channel_id: currentChannelId,
      close_script: consumerExitScript,
      fee_rate: "0x3e8",
      force: false,
    }]);
    output("channel", "Cooperative close requested once. Review every browser signing prompt and reconcile the same channel until its CKB transaction is committed.");
  } catch (error) {
    output("channel", `Close response is ambiguous (${error instanceof Error ? error.message : "transport error"}). Reconcile this channel; the close request will not be resent automatically.`);
    throw error;
  }
  await reconcile();
}

async function submitSponsorFunding() {
  if (!(await checkRecovery())) throw new Error("both initial recovery lanes must be verified before funding");
  if (fundingSubmissionStarted) throw new Error("funding submission was already attempted; reconcile channel state instead of resubmitting");
  const response = await fetch("/api/signed-opening", { cache: "no-store",headers:runHeaders });
  if (!response.ok) throw new Error("sponsor-signed transaction is not ready");
  const signed = await response.json();
  const statusResult = await directRpc("get_channel_signing_status", [{ channel_id: currentChannelId }]);
  const kind = signatureKind(statusResult.status);
  if (kind !== "NoSignatureRequired") throw new Error(`channel still has a signing request (${kind}); reconcile before funding`);
  fundingSubmissionStarted = true;
  localStorage.setItem(FUNDING_ATTEMPT_KEY, "yes");
  try {
    const result = await directRpc("submit_signed_funding_tx", [{
      channel_id: currentChannelId,
      signed_funding_tx: signed.signed_funding_tx,
    }]);
    fundingTxHash = result.funding_tx_hash || "";
    if (fundingTxHash) localStorage.setItem("twillby.browser.funding-tx.v1", fundingTxHash);
    output("channel", `Funding submitted once through the tenant RPC.\nTransaction: ${fundingTxHash || "pending acknowledgement"}\nReconcile channel and CKB state; this page will not resubmit after an ambiguous response.`);
  } catch (error) {
    output("channel", `Funding response is ambiguous (${error instanceof Error ? error.message : "transport error"}).\nThe original channel and transaction will be queried; do not retry this submission.`);
    throw error;
  }
  await reconcile();
}

async function pollSignatureRequest() {
  if (!signer || !currentChannelId || pendingReview) return;
  await authorizePendingQuotes();
  await authorizeOutgoingFulfillments();
  const response = await directRpc("get_channel_signing_status", [{ channel_id: currentChannelId }]);
  if (!response || !response.status) return;
  await authorizeCloseRequest(response.status);
  const review = JSON.parse(await signer.processChannelSigningStatus(currentChannelId, JSON.stringify(response.status), wasmTimeMs()));
  if (review.result === "confirmation_required") {
    review.close_summary = closeReviewSummaries.get(String(response.status.request_id || "").replace(/^0x/i, ""));
    pendingReview = review;
    renderReview();
  }
}

async function authorizePendingQuotes() {
  for (const [hash, payment] of Object.entries(vault?.pending_payments || {})) {
    if (payment.sdk_authorized !== false || payment.channel_id !== currentChannelId) continue;
    if (!payment.authorization) {
      const quote = await directRpc('get_payment', [{payment_hash:hash}]);
      if (quote.status === 'Failed') continue;
      payment.authorization = exactOutgoingAuthorization({...payment,payment_hash:hash},quote);
      await saveVault();
    }
    await signer.authorizePayment(currentChannelId,JSON.stringify(payment.authorization));
    payment.sdk_authorized=true;
    localStorage.setItem('twillby.browser.outgoing-quote.public.v1',JSON.stringify({paymentHash:hash,invoiceAmount:payment.invoice_amount_shannons,maximumFee:payment.fee_budget_shannons,exactFirstHopAmount:String(payment.authorization.amount)}));
    await saveVault();
  }
}

async function authorizeOutgoingFulfillments() {
  for(const [hash,payment] of Object.entries(vault?.pending_payments||{})) {
    if(payment.channel_id!==currentChannelId||payment.resolution==='fulfill'||payment.sdk_authorized!==true)continue;
    const outcome=await directRpc('get_payment',[{payment_hash:hash}]);
    if(outcome.status!=='Success'&&outcome.status!=='Succeeded')continue;
    if(outcome.payment_hash!==hash||!/^0x[0-9a-f]{64}$/.test(outcome.payment_preimage||''))throw Error('Successful payment lacks matching fulfillment proof');
    await signer.authorizeFulfillment(currentChannelId,hash,outcome.payment_preimage);
    delete outcome.payment_preimage;
    payment.resolution='fulfill';
    await saveVault();
  }
}

function renderReview() {
  const host = $("approval");
  host.replaceChildren();
  if (!pendingReview) return;
  const box = document.createElement("div");
  box.className = "review";
  const heading = document.createElement("strong");
  heading.textContent = "Manual signature approval required";
  const details = document.createElement("pre");
  details.className = "mono";
  details.textContent = JSON.stringify({
    intent: pendingReview.intent,
    channel_id: pendingReview.channel_id,
    request_id: pendingReview.request_id,
    content_hash: pendingReview.content_hash,
    signing_message: pendingReview.signing_message,
    commitment: pendingReview.commitment,
    warnings: pendingReview.warnings,
    cooperative_close: pendingReview.close_summary,
  }, null, 2);
  const note = document.createElement("p");
  note.className = "small";
  note.textContent = "Confirm only after checking the displayed request hash, intent, balance transition, close fee, and destinations. This action signs the exact SDK-verified request.";
  const approve = document.createElement("button");
  approve.textContent = "Approve and submit this signature";
  approve.addEventListener("click", ()=>{void walletAction(approveSignature).catch(error=>output('runtime','Signature stopped safely: '+(error instanceof Error?error.message:typeof error==='string'?error:'signer error').replace(/(?:0x)?[0-9a-f]{64,}/gi,'[identifier]').slice(0,500)));}, { once: true });
  box.append(heading, details, note, approve);
  host.append(box);
}

async function approveSignature() {
  if (!pendingReview || !signer) return;
  const review = pendingReview;
  pendingReview = undefined;
  renderReview();
  const submission = JSON.parse(await signer.confirmSigningRequest(review.request_id, wasmTimeMs()));
  const response = await directRpc(submission.method, [submission.params]);
  output("channel", `Approved one SDK-verified ${review.intent} signing request.\nSubmission response: ${JSON.stringify(response)}\nWaiting for the next protocol round…`);
  await reconcile();
}

async function channelSnapshot() {
  if (!currentChannelId) return undefined;
  const result = await directRpc("list_channels", [{ include_closed: true }]);
  return (result.channels || []).find((c) => c.channel_id === currentChannelId);
}

async function verifyCooperativeExit(channel) {
  const txHash = channel?.shutdown_transaction_hash||localStorage.getItem('twillby.browser.close-hash.public.v1:'+currentChannelId);
  if (!txHash) return undefined;
  vault.closed_transactions ||= {};
  const saved = vault.closed_transactions[txHash];
  if (saved?.status === "committed") return saved;
  const response = await chainRpc("get_transaction", [txHash, "0x2"]);
  const status = response?.tx_status || {};
  const tx = response?.transaction;
  if (!tx || status.status !== "committed") {
    if (saved?.checked_at_ms && Date.now() - saved.checked_at_ms < 10_000) return saved;
    const pending = { status: status.status || "unknown", block_hash: status.block_hash || null, outputs: [], checked_at_ms: Date.now() };
    vault.closed_transactions[txHash] = pending;
    await saveVault();
    return pending;
  }
  const previousOutput = tx.inputs?.[0]?.previous_output;
  const expectedFunding=vault.channel_funding?.[currentChannelId];
  if(!expectedFunding||previousOutput?.tx_hash!==expectedFunding.tx_hash||fromHex(previousOutput?.index)!==fromHex(expectedFunding.index))throw Error('Close proof must spend the locally recorded SDK-verified funding transaction');
  const fundingTransaction = previousOutput?.tx_hash
    ? await chainRpc("get_transaction", [previousOutput.tx_hash, "0x2"])
    : undefined;
  const inputCapacity = fundingTransaction?.transaction?.outputs?.[Number(fromHex(previousOutput?.index))]?.capacity;
  const outputTotal = (tx.outputs || []).reduce((sum, item) => sum + fromHex(item.capacity), 0n);
  const feeAmount = inputCapacity === undefined ? null : fromHex(inputCapacity) - outputTotal;
  if (feeAmount !== null && feeAmount < 0n) throw new Error("close transaction outputs exceed the independently verified funding input");
  const fee = feeAmount === null ? null : feeAmount.toString();
  const outputs = [];
  for (const [index, item] of (tx.outputs || []).entries()) {
    const live = await chainRpc("get_live_cell", [{ tx_hash: txHash, index: toHex(index) }, true]);
    outputs.push({
      index,
      capacity_shannons: fromHex(item.capacity).toString(),
      lock: item.lock,
      live_status: live.status,
    });
  }
  const receipt = {
    status: "committed",
    block_hash: status.block_hash || null,
    block_number: status.block_number || null,
    input_capacity_shannons: inputCapacity === undefined ? null : fromHex(inputCapacity).toString(),
    fee_shannons: fee,
    outputs,
    verified_by_independent_ckb_rpc: true,
  };
  vault.closed_transactions[txHash] = receipt;
  await saveVault();
  return receipt;
}

async function createInvoice() {
  if (!signer || !currentChannelId) throw new Error("open and fund a consumer channel first");
  const amount = BigInt($("receiveAmount").value.trim());
  if (amount < 1n || amount > 10_000_000_000n) throw new Error("invoice amount must be between 1 shannon and 100 CKB");
  const preimageBytes = crypto.getRandomValues(new Uint8Array(32));
  const preimage = bytesToHex(preimageBytes);
  const hash = await signer.hashPreimageCkb(preimage);
  const invoiceResult = await directRpc("new_invoice", [{
    amount: toHex(amount),
    description: "Twillby browser qualification hold invoice",
    currency: config.currency,
    payment_hash: hash,
    expiry: "0x15180",
    final_expiry_delta: "0x5265c00",
    hash_algorithm: "ckb_hash",
    allow_mpp: false,
    allow_trampoline_routing: true,
  }]);
  const invoiceData = invoiceResult.invoice?.data;
  if (invoiceData?.payment_hash !== hash) throw new Error("LSP invoice hash differs from the local browser preimage");
  const now = Date.now();
  const authorization = {
    payment_hash: hash,
    hash_algorithm: "ckb_hash",
    inbound: true,
    // The UI caps the amount at 100 CKB, well below Number.MAX_SAFE_INTEGER.
    // The SDK PaymentAuthorization wire type expects a JSON integer, not a string.
    amount: Number(amount),
    expires_at_ms: now + 86_400_000,
    min_tlc_expiry_delta_ms: 60_000,
    max_tlc_expiry_ms: now + 604_800_000,
  };
  try {
    await signer.authorizeInvoice(currentChannelId, JSON.stringify(authorization), preimage);
    vault.pending_invoices ||= {};
    vault.pending_invoices[hash] = {
      channel_id: currentChannelId,
      preimage,
      amount_shannons: amount.toString(),
      invoice_address: invoiceResult.invoice_address,
      settlement_submitted: false,
    };
    await saveVault();
  } catch (error) {
    try { await directRpc("cancel_invoice", [{ payment_hash: hash }]); } catch (_) {}
    preimageBytes.fill(0);
    throw error;
  }
  preimageBytes.fill(0);
  localStorage.setItem("twillby.browser.invoice-hash.v1", hash);
  $("saveInvoice").disabled = false;
  output("invoiceStatus", `Invoice ready for ${shannons(amount)}.\nPayment hash: ${hash}\nStatus: Open\nPreimage: encrypted in this browser profile; it is not displayed or sent until chain verification succeeds.\n\n${invoiceResult.invoice_address}`);
}

async function saveInvoiceForPayer() {
  const hash = localStorage.getItem("twillby.browser.invoice-hash.v1");
  const entry = vault?.pending_invoices?.[hash];
  if (!entry) throw new Error("no current hosted invoice is available");
  await apiPost("/api/hosted-invoice", {
    payment_hash: hash,
    invoice_address: entry.invoice_address,
    amount_shannons: entry.amount_shannons,
    currency: config.currency,
    network: config.network,
  });
  output("invoiceStatus", `Invoice saved for the separate sponsor payer.\nPayment hash: ${hash}\nAmount: ${shannons(entry.amount_shannons)}\nThe browser will reconcile this same payment after reload.`);
}

async function pollIncomingInvoices() {
  if (!vault?.pending_invoices) return;
  for (const [hash, invoice] of Object.entries(vault.pending_invoices)) {
    const result = await directRpc("get_invoice", [{ payment_hash: hash }]);
    const status = result.status;
    invoice.settlement_attempted ||= false;
    if (status === "Received" && !invoice.settlement_attempted) {
      const channel = await channelSnapshot();
      const matching = (channel?.pending_tlcs || []).some((tlc) => tlc.payment_hash === hash);
      if (matching) {
        const protection = await signer.authorizePreimageRelease(invoice.channel_id, hash, invoice.preimage, wasmTimeMs());
        localStorage.setItem("twillby.browser.claimability.public.v1", JSON.stringify({paymentHash:hash,channelId:invoice.channel_id,verifiedAt:new Date().toISOString(),commitment:JSON.parse(protection)}));
        // Persist before the disclosure call so an ambiguous acknowledgement never
        // causes an automatic repeated preimage release after polling or reload.
        invoice.settlement_attempted = true;
        await saveVault();
        try {
          // This direct RPC is the protocol-defined disclosure point for settlement.
          await directRpc("settle_invoice", [{ payment_hash: hash, payment_preimage: invoice.preimage }]);
          output("invoiceStatus", `Received TLC independently checked against the configured chain.\nPreimage release authorized by the SDK and sent directly to the LSP settlement RPC once.\nWaiting for Paid status and channel reconciliation.\nPayment hash: ${hash}`);
        } catch (error) {
          output("invoiceStatus", `Settlement acknowledgement is ambiguous (${error instanceof Error ? error.message : "transport error"}).\nThe original invoice and channel will be reconciled; the preimage will not be resent automatically.\nPayment hash: ${hash}`);
        }
      }
    }
    if (status === "Paid") {
      delete vault.pending_invoices[hash];
      await saveVault();
      output("invoiceStatus", `Paid and reconciled.\nPayment hash: ${hash}\nThe preimage was erased from the browser vault after settlement.`);
    } else if (status === "Cancelled" || status === "Expired") {
      const channel = await channelSnapshot();
      if (!channel?.pending_tlcs?.some((tlc) => tlc.payment_hash === hash)) {
        delete vault.pending_invoices[hash];
        await saveVault();
      }
      output("invoiceStatus", `Invoice ${status}.\nPayment hash: ${hash}\nUnresolved channel state remains encrypted until the client reconciles it.`);
    } else if (status === "Received") {
      output("invoiceStatus", invoice.settlement_attempted
        ? `Payment remains Received after one settlement attempt.\nReconcile this original invoice and its TLC before any further action.\nPayment hash: ${hash}`
        : `Payment received by the Hosted LSP.\nWaiting for the matching TLC to appear in the browser channel before releasing the preimage.\nPayment hash: ${hash}`);
    }
  }
}

function invoiceFields(parsed) {
  const invoice = parsed?.invoice;
  const data = invoice?.data || {};
  const attributes = data.attrs || [];
  const algorithmAttribute = attributes.find((attr) => attr.hash_algorithm !== undefined)?.hash_algorithm;
  return {
    address: $("paymentInvoice").value.trim(),
    payment_hash: data.payment_hash,
    amount_shannons: invoice?.amount,
    hash_algorithm: algorithmAttribute || "ckb_hash",
    currency: invoice?.currency,
  };
}

async function payInvoice() {
  if (!currentChannelId) throw new Error("consumer channel is not ready");
  const encoded = $("paymentInvoice").value.trim();
  const parsedBody = await apiPost("/api/parse-invoice", { invoice: encoded });
  if (parsedBody.error) throw new Error(`invoice parse failed (${parsedBody.error.code}): ${parsedBody.error.message}`);
  const fields = invoiceFields(parsedBody.result);
  if (!fields.payment_hash || !fields.amount_shannons || fields.currency !== config.currency) throw new Error("invoice must be a fixed-amount CKB invoice on this test network");
  const amount = fromHex(fields.amount_shannons);
  if (amount < 1n || amount > 10_000_000_000n) throw new Error("invoice amount exceeds the 100 CKB qualification limit");
  const paymentHash = fields.payment_hash;
  const existing = vault.pending_payments?.[paymentHash];
  if (existing) {
    const previous = await directRpc("get_payment", [{ payment_hash: paymentHash }]);
    output("paymentStatus", `Original payment reconciled instead of resubmitted.\nStatus: ${previous.status}\nFee: ${previous.fee ? shannons(fromHex(previous.fee)) : "pending"}\nPayment hash: ${paymentHash}`);
    return;
  }
  const now = Date.now();
  vault.pending_payments ||= {};
  vault.pending_payments[paymentHash] = {
    channel_id: currentChannelId,
    invoice_address: fields.address,
    invoice_amount_shannons: amount.toString(),
    fee_budget_shannons: FEE_BUDGET_SHANNONS.toString(),
    hash_algorithm:fields.hash_algorithm,
    expires_at_ms:now+3_000_000,
    max_tlc_expiry_ms:now+MAX_OUTGOING_TLC_MS,
    sdk_authorized:false,
    submitted: false,
  };
  await saveVault();
  try {
    const result = await directRpc("send_payment", [{
      invoice: encoded,
      max_fee_amount: toHex(FEE_BUDGET_SHANNONS),
      timeout: "0x258",
      tlc_expiry_limit:toHex(MAX_OUTGOING_TLC_MS),
      ...(config.member_owned_exit ? {trampoline_hops:[config.lsp_node_id]} : {}),
    }]);
    vault.pending_payments[paymentHash].submitted = true;
    await saveVault();
    output("paymentStatus", `Payment submitted once.\nStatus: ${result.status}\nInvoice amount: ${shannons(amount)}\nMaximum fee authorization: ${shannons(FEE_BUDGET_SHANNONS)}\nPayment hash: ${paymentHash}`);
  } catch (error) {
    // A lost HTTP acknowledgement is reconciled by hash; this code never resends.
    const reconciled = await directRpc("get_payment", [{ payment_hash: paymentHash }]).catch(() => undefined);
    output("paymentStatus", `Send response ambiguous. Original payment queried by hash; it will not be resubmitted.\nStatus: ${reconciled?.status || "not yet indexed"}\nPayment hash: ${paymentHash}`);
    if (!reconciled) throw error;
  }
}

async function pollPayments() {
  if (!vault?.pending_payments) return;
  for (const [hash, item] of Object.entries(vault.pending_payments)) {
    const result = await directRpc("get_payment", [{ payment_hash: hash }]);
    const state = result.status;
    const channel = await channelSnapshot();
    output("paymentStatus", `Status: ${state}\nInvoice amount: ${shannons(item.invoice_amount_shannons)}\nFee: ${result.fee ? shannons(fromHex(result.fee)) : "pending"}\nConsumer balances: local ${shannons(fromHex(channel?.local_balance))} · remote ${shannons(fromHex(channel?.remote_balance))}\nPending TLCs: ${channel?.pending_tlcs?.length ?? "unknown"}\nPayment hash: ${hash}`);
    if ((state === "Success" || state === "Succeeded") && (channel?.pending_tlcs || []).length === 0) {
      item.reconciled = true;
      item.final_fee_shannons = result.fee ? fromHex(result.fee).toString() : null;
      await saveVault();
    }
  }
}

async function reconcile() {
  if (!signer) return;
  showAccount();
  const channel = await channelSnapshot();
  if (channel) {
    const state = typeof channel.state === "object" ? channel.state.state_name : channel.state;
    const exit = await verifyCooperativeExit(channel);
    showChannelSnapshot(`State: ${state} · enabled ${channel.enabled}\nLocal balance: ${shannons(fromHex(channel.local_balance))} · remote balance: ${shannons(fromHex(channel.remote_balance))}\nPending TLCs: ${(channel.pending_tlcs || []).length}\nFunding outpoint: ${channel.channel_outpoint || "not committed"}\nFunding transaction: ${fundingTxHash || "not yet recorded"}\nClose transaction: ${channel.shutdown_transaction_hash || "none"}${exit ? `\nIndependent CKB status: ${exit.status}; outputs ${exit.outputs.map((item) => `${item.index}: ${shannons(item.capacity_shannons)} (${item.live_status})`).join(" · ")}` : ""}`);
  }
  await pollIncomingInvoices();
  await pollPayments();
  if (currentChannelId) await checkRecovery().catch(() => {});
}

async function poll() {
  if (!signer || pollBusy) return;
  pollBusy = true;
  try {
    if (currentChannelId) {
      await pollSignatureRequest();
      await pollIncomingInvoices();
      await pollPayments();
      const channel = await channelSnapshot();
      if (channel) {
        const state = typeof channel.state === "object" ? channel.state.state_name : channel.state;
        const exit = await verifyCooperativeExit(channel);
        showChannelSnapshot(`State: ${state} · enabled ${channel.enabled}\nLocal balance: ${shannons(fromHex(channel.local_balance))} · remote balance: ${shannons(fromHex(channel.remote_balance))}\nPending TLCs: ${(channel.pending_tlcs || []).length}\nFunding outpoint: ${channel.channel_outpoint || "not committed"}\nFunding transaction: ${fundingTxHash || "not yet recorded"}\nClose transaction: ${channel.shutdown_transaction_hash || "none"}${exit ? `\nIndependent CKB status: ${exit.status}; outputs ${exit.outputs.map((item) => `${item.index}: ${shannons(item.capacity_shannons)} (${item.live_status})`).join(" · ")}` : ""}`);
      }
    }
  } catch (error) {
    const message = (error instanceof Error ? error.message : typeof error === "string" ? error : "unknown RPC error").replace(/(?:0x)?[0-9a-f]{64,}/gi, "[identifier]").slice(0,500);
    output("runtime", `Live reconciliation issue: ${message}`);
  } finally {
    pollBusy = false;
  }
}

function bind(id, fn) {
  $(id).addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try { await walletAction(fn); }
    catch (error) {
      const message = (error instanceof Error ? error.message : typeof error === "string" ? error : "unknown error").replace(/(?:0x)?[0-9a-f]{32,}/gi, "[redacted]").slice(0, 500);
      if (id === "create") output("account", `Account not created: ${message}`);
      else output("runtime", `Action stopped safely: ${message}`);
    } finally {
      if (signer) {
        showAccount();
        if (id === "unlock") button.disabled = false;
      } else if (id === "create") refreshCreateButton();
      else button.disabled = false;
    }
  });
}

bind("create", createAccount);
bind("unlock", unlockAccount);
bind("register", registerTenant);
bind("allocate", allocateChannel);
bind("open", openChannel);
bind("retire", retireRejectedSetup);
bind("recovery", checkRecovery);
bind("fund", submitSponsorFunding);
bind("reconcile", reconcile);
bind("close", requestCooperativeClose);
bind("invoice", createInvoice);
bind("saveInvoice", saveInvoiceForPayer);
bind("pay", payInvoice);

$("passphrase").addEventListener("input", refreshCreateButton);
refreshCreateButton();

loadConfig().catch((error) => output("runtime", error.message));
setInterval(()=>{if(!pollBusy&&walletActionCount===0)void walletAction(poll);}, 1500);
