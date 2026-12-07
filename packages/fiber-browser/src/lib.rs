use ckb_types::packed::{CellInput, OutPoint};
use fiber_lsp_sdk::{
    ChainVerifier, FundingVerifier, HostedSession, HostedSessionState, OpeningNetwork,
    OpeningPersistence, PendingRequest, ProcessOutcome, RootKey, RootSigner, SignerError,
    SignerStore, SigningPolicy, SubmitParams, TenantOpeningRpc, VerifiedCell,
};
use serde_json::{json, Value};
use std::collections::HashMap;
use wasm_bindgen::prelude::*;
use wasm_bindgen::JsCast;
use wasm_bindgen_futures::JsFuture;

mod indexed_db;
use indexed_db::{AccountLock, IndexedDbSignerStore};

const SESSION_KEY: &[u8] = b"twillby/session-v1";

// Use the SAME wasm-bindgen JS module instance as the SDK store. Importing the
// source /js/idb.js separately would create a different in-memory unlock-key map.
#[wasm_bindgen(js_name = unlockSignerStore)]
pub async fn unlock_signer_store(name: String, phrase: String) -> Result<(), JsValue> {
    indexed_db::js_unlock_encrypted_store(name, phrase).await
}
#[wasm_bindgen(js_name = lockSignerStore)]
pub fn lock_signer_store(name: String) { indexed_db::js_lock_encrypted_store(name); }
#[wasm_bindgen(js_name = loadWalletData)]
pub async fn load_wallet_data(name: String) -> Result<Option<String>, JsValue> {
    if !name.starts_with("twillby-wallet-v2-") { return Err(JsValue::from_str("Encrypted wallet namespace required")); }
    indexed_db::js_get_value(name,"twillby-member-vault-v2".into()).await
}
#[wasm_bindgen(js_name = storeWalletData)]
pub async fn store_wallet_data(name: String, value: String) -> Result<(), JsValue> {
    if !name.starts_with("twillby-wallet-v2-") || value.len() > 1_000_000 { return Err(JsValue::from_str("Bounded encrypted wallet data required")); }
    indexed_db::js_put_value(name,"twillby-member-vault-v2".into(),value).await
}

/// Decode and verify locally. A tenant transport is not a trusted invoice oracle.
/// Network genesis remains a separate pinned connection check: currency alone
/// cannot distinguish two independent development chains.
#[wasm_bindgen(js_name = decodeSignedInvoice)]
pub fn decode_signed_invoice(encoded: String, currency: String, now_ms: f64) -> Result<String, JsValue> {
    use fiber_types::invoice::CkbInvoice;
    if encoded.len() > 12000 || !matches!(currency.as_str(), "fibd" | "fibt") ||
        !now_ms.is_finite() || now_ms < 0.0 || now_ms.fract() != 0.0 || now_ms > 9007199254740991.0 {
        return Err(JsValue::from_str("Explicit test network and valid wallet clock required"));
    }
    let invoice: CkbInvoice = encoded.parse().map_err(js_error)?;
    if !invoice.is_signed() || invoice.currency.to_string() != currency || invoice.udt_type_script().is_some() {
        return Err(JsValue::from_str("Signed native CKB invoice on the selected network required"));
    }
    invoice.check_signature().map_err(js_error)?;
    let amount = invoice.amount().filter(|v| *v > 0 && *v <= i64::MAX as u128)
        .ok_or_else(|| JsValue::from_str("Positive fixed invoice amount required"))?;
    let expiry = invoice.expiry_time().ok_or_else(|| JsValue::from_str("Explicit invoice expiry required"))?;
    let expires_at = invoice.data.timestamp.checked_add(expiry.as_millis())
        .ok_or_else(|| JsValue::from_str("Invoice expiry overflow"))?;
    if invoice.data.timestamp > now_ms as u128 + 2000 || expires_at <= now_ms as u128 || expires_at > 9007199254740991 {
        return Err(JsValue::from_str("Invoice clock or expiry rejected"));
    }
    let payee = invoice.recover_payee_pub_key().map_err(js_error)?;
    serde_json::to_string(&json!({"currency":currency,"asset":"CKB","amountShannons":amount.to_string(),
        "paymentHash":format!("{:#x}",invoice.payment_hash()),"destination":payee.to_string(),
        "description":invoice.description(),"createdAtMs":invoice.data.timestamp as u64,
        "expiresAtMs":expires_at as u64,"hashAlgorithm":invoice.hash_algorithm()})).map_err(js_error)
}

/// Standard CKB raw transaction hash, independent of signatures/witnesses.
#[wasm_bindgen(js_name = ckbTransactionHash)]
pub fn ckb_transaction_hash(transaction_json: String) -> Result<String, JsValue> {
    use ckb_types::prelude::*;
    let transaction: ckb_jsonrpc_types::Transaction = serde_json::from_str(&transaction_json).map_err(js_error)?;
    let packed: ckb_types::packed::Transaction = transaction.into();
    Ok(format!("0x{}",hex::encode(packed.into_view().hash().as_slice())))
}

/// Derive a standard CKB exit lock from a browser-owned, separately backed-up
/// secret. This never imports the sponsor's key or chooses an LSP destination.
/// The code hash is selected from the wallet's pinned network manifest.
#[wasm_bindgen(js_name = memberExitLock)]
pub fn member_exit_lock(secret_hex: String, code_hash: String) -> Result<String, JsValue> {
    let mut bytes = hex::decode(secret_hex.trim_start_matches("0x")).map_err(js_error)?;
    let mut secret = secp256k1::SecretKey::from_slice(&bytes).map_err(js_error)?;
    bytes.fill(0);
    let public = secp256k1::PublicKey::from_secret_key(secp256k1::SECP256K1, &secret);
    secret.non_secure_erase();
    let hash = ckb_hash::blake2b_256(public.serialize());
    let code = hex::decode(code_hash.trim_start_matches("0x")).map_err(js_error)?;
    if code.len() != 32 { return Err(JsValue::from_str("Pinned CKB sighash code hash required")); }
    serde_json::to_string(&json!({"code_hash": format!("0x{}",hex::encode(code)), "hash_type":"type", "args":format!("0x{}",hex::encode(&hash[..20])), "public_key":hex::encode(public.serialize())})).map_err(js_error)
}

fn session_error(error: impl std::fmt::Display) -> fiber_lsp_sdk::SessionError {
    fiber_lsp_sdk::SessionError::Invalid(error.to_string())
}

async fn browser_rpc(
    target: &str,
    method: &str,
    params: Value,
    token: &str,
) -> Result<Value, String> {
    let global = js_sys::global();
    let function = js_sys::Reflect::get(&global, &JsValue::from_str("twillbyRpc"))
        .map_err(|_| "browser RPC bridge is unavailable".to_owned())?
        .dyn_into::<js_sys::Function>()
        .map_err(|_| "browser RPC bridge is unavailable".to_owned())?;
    let request =
        serde_json::to_string(&params).map_err(|_| "invalid RPC parameters".to_owned())?;
    let promise = function
        .call4(
            &global,
            &JsValue::from_str(target),
            &JsValue::from_str(method),
            &JsValue::from_str(&request),
            &JsValue::from_str(token),
        )
        .map_err(|_| format!("{target} RPC transport failed"))?
        .dyn_into::<js_sys::Promise>()
        .map_err(|_| format!("{target} RPC bridge returned no promise"))?;
    let raw = JsFuture::from(promise)
        .await
        .map_err(|_| format!("{target} RPC transport failed"))?
        .as_string()
        .ok_or_else(|| format!("{target} RPC returned a non-text response"))?;
    let response: Value =
        serde_json::from_str(&raw).map_err(|_| format!("{target} RPC returned invalid JSON"))?;
    if let Some(error) = response.get("error") {
        let code = error
            .get("code")
            .and_then(Value::as_i64)
            .unwrap_or_default();
        let message = error
            .get("message")
            .and_then(Value::as_str)
            .unwrap_or("request rejected");
        return Err(format!("{method} failed ({code}): {message}"));
    }
    response
        .get("result")
        .cloned()
        .ok_or_else(|| format!("{method} returned no result"))
}

#[derive(serde::Deserialize)]
struct BrowserOpeningNetwork {
    funding_lock: ckb_jsonrpc_types::Script,
    commitment_lock: ckb_jsonrpc_types::Script,
    commitment_cell_deps: usize,
    epoch_duration_ms: u64,
    minimum_shutdown_fee: u64,
}

impl From<BrowserOpeningNetwork> for OpeningNetwork {
    fn from(value: BrowserOpeningNetwork) -> Self {
        Self {
            funding_lock: value.funding_lock.into(),
            commitment_lock: value.commitment_lock.into(),
            commitment_cell_deps: value.commitment_cell_deps,
            epoch_duration_ms: value.epoch_duration_ms,
            minimum_shutdown_fee: value.minimum_shutdown_fee,
        }
    }
}

struct BrowserOpeningRpc;

#[async_trait::async_trait(?Send)]
impl TenantOpeningRpc for BrowserOpeningRpc {
    async fn open_channel_with_external_funding(
        &self,
        token: &str,
        request: fiber_json_types::OpenChannelWithExternalFundingParams,
    ) -> Result<fiber_json_types::OpenChannelWithExternalFundingResult, fiber_lsp_sdk::SessionError>
    {
        let params = serde_json::to_value(request).map_err(session_error)?;
        let result = browser_rpc(
            "fiber",
            "open_channel_with_external_funding",
            json!([params]),
            token,
        )
        .await
        .map_err(session_error)?;
        serde_json::from_value(result).map_err(session_error)
    }
}

struct BrowserFundingVerifier {
    wallet_lock_script: ckb_jsonrpc_types::Script,
}

#[async_trait::async_trait(?Send)]
impl FundingVerifier for BrowserFundingVerifier {
    async fn verify_funding(
        &self,
        request: &fiber_json_types::OpenChannelWithExternalFundingParams,
        result: &fiber_json_types::OpenChannelWithExternalFundingResult,
    ) -> Result<Vec<OutPoint>, fiber_lsp_sdk::SessionError> {
        if request.funding_udt_type_script.is_some()
            || request.funding_lock_script != self.wallet_lock_script
        {
            return Err(session_error(
                "this browser funding path only approves the configured plain CKB sponsor",
            ));
        }
        let mut inputs = Vec::new();
        let mut sponsor_input_capacity = 0u128;
        let mut total_input_capacity = 0u128;
        for input in &result.unsigned_funding_tx.inputs {
            let resolved = browser_rpc(
                "ckb",
                "get_live_cell",
                json!([input.previous_output, true]),
                "",
            )
            .await
            .map_err(session_error)?;
            if resolved.get("status").and_then(Value::as_str) != Some("live") {
                return Err(session_error(
                    "funding input is not independently live on CKB",
                ));
            }
            let output: ckb_jsonrpc_types::CellOutput = serde_json::from_value(
                resolved
                    .get("cell")
                    .and_then(|cell| cell.get("output"))
                    .cloned()
                    .ok_or_else(|| session_error("CKB RPC omitted a live funding output"))?,
            )
            .map_err(session_error)?;
            if output.type_.is_some() {
                return Err(session_error(
                    "typed funding inputs are not approved in this qualification",
                ));
            }
            let capacity = u128::from(output.capacity.value());
            total_input_capacity = total_input_capacity
                .checked_add(capacity)
                .ok_or_else(|| session_error("funding input capacity overflow"))?;
            if output.lock == self.wallet_lock_script {
                sponsor_input_capacity = sponsor_input_capacity
                    .checked_add(capacity)
                    .ok_or_else(|| session_error("sponsor input capacity overflow"))?;
            }
            inputs.push(input.previous_output.clone().into());
        }
        let mut total_output_capacity = 0u128;
        let mut sponsor_change = 0u128;
        for output in &result.unsigned_funding_tx.outputs {
            let capacity = u128::from(output.capacity.value());
            total_output_capacity = total_output_capacity
                .checked_add(capacity)
                .ok_or_else(|| session_error("funding output capacity overflow"))?;
            if output.lock == self.wallet_lock_script && output.type_.is_none() {
                sponsor_change = sponsor_change
                    .checked_add(capacity)
                    .ok_or_else(|| session_error("sponsor change overflow"))?;
            }
        }
        let fee = total_input_capacity
            .checked_sub(total_output_capacity)
            .ok_or_else(|| session_error("funding outputs exceed live input capacity"))?;
        let tx: ckb_types::packed::Transaction = result.unsigned_funding_tx.clone().into();
        let max_fee = u128::from(request.funding_fee_rate.unwrap_or(1000))
            .checked_mul(tx.serialized_size_in_block() as u128 + 1024)
            .ok_or_else(|| session_error("funding fee bound overflow"))?
            / 1000;
        if fee > max_fee {
            return Err(session_error(
                "funding transaction fee exceeds the wallet bound",
            ));
        }
        let debit = sponsor_input_capacity
            .checked_sub(sponsor_change)
            .ok_or_else(|| session_error("sponsor change exceeds verified inputs"))?;
        let contribution = request.funding_amount;
        if debit < contribution || debit > contribution.saturating_add(max_fee) {
            return Err(session_error(
                "sponsor debit differs from approved contribution and fee",
            ));
        }
        Ok(inputs)
    }
}

struct BrowserChainVerifier;

#[async_trait::async_trait(?Send)]
impl ChainVerifier for BrowserChainVerifier {
    async fn live_cell(&self, outpoint: &OutPoint) -> Result<VerifiedCell, SignerError> {
        let point: ckb_jsonrpc_types::OutPoint = outpoint.clone().into();
        let result = browser_rpc("ckb", "get_live_cell", json!([point, true]), "")
            .await
            .map_err(|error| {
                SignerError::InvalidContent(format!("independent CKB RPC: {error}"))
            })?;
        if result.get("status").and_then(Value::as_str) != Some("live") {
            return Err(SignerError::InvalidContent(
                "independent CKB RPC reports the funding cell is not live".into(),
            ));
        }
        let cell = result
            .get("cell")
            .ok_or_else(|| SignerError::InvalidContent("CKB RPC omitted the live cell".into()))?;
        let output: ckb_jsonrpc_types::CellOutput =
            serde_json::from_value(cell.get("output").cloned().ok_or_else(|| {
                SignerError::InvalidContent("CKB RPC omitted the live output".into())
            })?)
            .map_err(|error| SignerError::InvalidContent(error.to_string()))?;
        let data: ckb_jsonrpc_types::JsonBytes = serde_json::from_value(
            cell.get("data")
                .and_then(|x| x.get("content"))
                .cloned()
                .ok_or_else(|| {
                    SignerError::InvalidContent("CKB RPC omitted live cell data".into())
                })?,
        )
        .map_err(|error| SignerError::InvalidContent(error.to_string()))?;
        Ok(VerifiedCell {
            output: output.into(),
            data: data.into_bytes().to_vec(),
        })
    }

    async fn verify_commitment_lineage(
        &self,
        _source: fiber_types::Hash256,
        _outpoint: &OutPoint,
    ) -> Result<(), SignerError> {
        Err(SignerError::InvalidContent(
            "browser chain verifier does not authorize on-chain spends".into(),
        ))
    }

    async fn verify_maturity(&self, _inputs: &[CellInput]) -> Result<(), SignerError> {
        Err(SignerError::InvalidContent(
            "browser chain verifier does not authorize on-chain spends".into(),
        ))
    }

    async fn median_time_ms(&self) -> Result<u64, SignerError> {
        let tip = browser_rpc("ckb", "get_tip_header", json!([]), "")
            .await
            .map_err(|error| {
                SignerError::InvalidContent(format!("independent CKB RPC: {error}"))
            })?;
        let hash = tip
            .get("hash")
            .cloned()
            .ok_or_else(|| SignerError::InvalidContent("CKB tip omitted its hash".into()))?;
        let value = browser_rpc("ckb", "get_block_median_time", json!([hash]), "")
            .await
            .map_err(|error| {
                SignerError::InvalidContent(format!("independent CKB RPC: {error}"))
            })?;
        let hex = value
            .as_str()
            .ok_or_else(|| SignerError::InvalidContent("CKB median time is not hex".into()))?;
        u64::from_str_radix(hex.trim_start_matches("0x"), 16).map_err(|error| {
            SignerError::InvalidContent(format!("invalid CKB median time: {error}"))
        })
    }
}

#[async_trait::async_trait(?Send)]
impl OpeningPersistence for IndexedDbSignerStore {
    async fn save_session(
        &self,
        state: &HostedSessionState,
    ) -> Result<(), fiber_lsp_sdk::SessionError> {
        let bytes = serde_json::to_vec(state).map_err(session_error)?;
        self.put(SESSION_KEY, &bytes).await.map_err(session_error)
    }
}

fn js_error(error: impl std::fmt::Display) -> JsValue {
    JsValue::from_str(&error.to_string())
}

fn parse_entity<T: serde::de::DeserializeOwned>(hex: &str, label: &str) -> Result<T, JsValue> {
    serde_json::from_value(serde_json::Value::String(hex.to_owned()))
        .map_err(|error| JsValue::from_str(&format!("invalid {label}: {error}")))
}

async fn persist_session(
    store: &IndexedDbSignerStore,
    session: &HostedSession<IndexedDbSignerStore>,
) -> Result<(), JsValue> {
    let bytes = serde_json::to_vec(session.state()).map_err(js_error)?;
    store.put(SESSION_KEY, &bytes).await.map_err(js_error)
}

#[wasm_bindgen]
pub struct BrowserSigner {
    session: HostedSession<IndexedDbSignerStore>,
    store: IndexedDbSignerStore,
    _lock: AccountLock,
    root_backup_hex: Option<String>,
    pending_confirmations: HashMap<String, PendingRequest>,
}

#[wasm_bindgen]
impl BrowserSigner {
    /// Create a new signer account in an empty IndexedDB database.
    /// Export the root backup outside this browser database.
    #[wasm_bindgen(js_name = createFresh)]
    pub async fn create_fresh(database_name: String) -> Result<BrowserSigner, JsValue> {
        let store = IndexedDbSignerStore::new(database_name.clone());
        store.open().await?;
        let lock = AccountLock::acquire(&database_name).await?;
        if store.entry_count().await? != 0 {
            return Err(JsValue::from_str(
                "signer database is not empty; refusing to overwrite existing state",
            ));
        }

        let created = RootSigner::create_random(store.clone())
            .await
            .map_err(js_error)?;
        let session = HostedSession::new(created.root_signer).with_policy(SigningPolicy::Manual);
        persist_session(&store, &session).await?;
        let root_backup_hex = hex::encode(created.root_key_backup.expose_secret());
        Ok(BrowserSigner {
            session,
            store,
            _lock: lock,
            root_backup_hex: Some(root_backup_hex),
            pending_confirmations: HashMap::new(),
        })
    }

    /// Reopen an existing signer using its root backup. Active channel recovery also
    /// requires the original IndexedDB state to remain intact.
    #[wasm_bindgen(js_name = reopen)]
    pub async fn reopen(
        database_name: String,
        root_key_hex: String,
    ) -> Result<BrowserSigner, JsValue> {
        let store = IndexedDbSignerStore::new(database_name.clone());
        store.open().await?;
        let lock = AccountLock::acquire(&database_name).await?;
        let secret = hex::decode(root_key_hex).map_err(js_error)?;
        let secret: [u8; 32] = secret
            .try_into()
            .map_err(|_| JsValue::from_str("root key backup must be exactly 32 bytes"))?;
        let root = RootSigner::open(RootKey::import(secret).map_err(js_error)?, store.clone())
            .await
            .map_err(js_error)?;
        let encoded_state = store
            .get(SESSION_KEY)
            .await
            .map_err(js_error)?
            .ok_or_else(|| {
                JsValue::from_str(
                    "signer state has no session recovery record; refusing to reopen partially",
                )
            })?;
        let state: HostedSessionState = serde_json::from_slice(&encoded_state).map_err(js_error)?;
        let session = HostedSession::new(root)
            .with_state(state)
            .with_policy(SigningPolicy::Manual);
        Ok(BrowserSigner {
            session,
            store,
            _lock: lock,
            root_backup_hex: None,
            pending_confirmations: HashMap::new(),
        })
    }

    /// One-time export of the newly generated root key backup. Never log this value.
    #[wasm_bindgen(js_name = takeRootKeyBackupHex)]
    pub fn take_root_key_backup_hex(&mut self) -> Result<String, JsValue> {
        self.root_backup_hex
            .take()
            .ok_or_else(|| JsValue::from_str("no unclaimed root backup is available"))
    }

    #[wasm_bindgen(getter, js_name = tenantId)]
    pub fn tenant_id(&self) -> String {
        self.session.tenant_id().as_str().to_owned()
    }

    #[wasm_bindgen(getter, js_name = identityPublicKey)]
    pub fn identity_public_key(&self) -> String {
        self.session.identity_public_key().to_string()
    }

    /// Build the client-signed tenant registration proof. The provider operator token stays server-side.
    #[wasm_bindgen(js_name = registrationProof)]
    pub fn registration_proof(
        &self,
        trusted_lsp_node_id_hex: String,
        request_id_hex: String,
        signed_at_ms: u64,
    ) -> Result<String, JsValue> {
        let node_id = parse_entity::<fiber_types::Pubkey>(&trusted_lsp_node_id_hex, "LSP node id")?;
        let request_id = parse_entity::<fiber_types::Hash256>(&request_id_hex, "request id")?;
        let proof = self
            .session
            .begin_registration(node_id, request_id, signed_at_ms)
            .map_err(js_error)?;
        serde_json::to_string(&proof).map_err(js_error)
    }

    /// Persist the tenant token returned by the provider after registration.
    #[wasm_bindgen(js_name = finishRegistration)]
    pub async fn finish_registration(&mut self, result_json: String) -> Result<(), JsValue> {
        let result: fiber_json_types::RegisterLspTenantResult =
            serde_json::from_str(&result_json).map_err(js_error)?;
        self.session.finish_registration(result).map_err(js_error)?;
        persist_session(&self.store, &self.session).await
    }

    /// Allocate (or reopen) the pending channel signer and return public opening material.
    #[wasm_bindgen(js_name = allocatePendingChannel)]
    pub async fn allocate_pending_channel(&mut self) -> Result<String, JsValue> {
        let material = self
            .session
            .allocate_pending_channel()
            .await
            .map_err(js_error)?;
        persist_session(&self.store, &self.session).await?;
        // The SDK's internal material serializes byte vectors as arrays. The
        // RPC request type requires hex strings for each public nonce.
        let rpc_material = fiber_lsp_sdk::json::open_material_to_rpc(&material);
        serde_json::to_string(&rpc_material).map_err(js_error)
    }

    /// Retire only an unbound pending signer after a verified native rejection.
    /// The pinned SDK refuses any signer with a recorded channel binding. This
    /// never deletes/replaces an active channel, root identity or signed nonce.
    #[wasm_bindgen(js_name = retireRejectedOpening)]
    pub async fn retire_rejected_opening(&mut self, rejection_json: String) -> Result<(), JsValue> {
        let rejected: Value = serde_json::from_str(&rejection_json).map_err(js_error)?;
        if rejected.get("channel_outpoint") != Some(&Value::Null)
            || rejected.pointer("/state/state_name").and_then(Value::as_str) != Some("Closed")
            || !rejected.pointer("/state/state_flags").and_then(Value::as_str).unwrap_or("").contains("FUNDING_ABORTED")
        { return Err(JsValue::from_str("Definitively rejected unfunded opening required")); }
        self.session.abandon_pending_channel_opening().await.map_err(js_error)?;
        persist_session(&self.store, &self.session).await
    }

    /// Hash a client-owned preimage with Fiber's CKBHash algorithm without sending it anywhere.
    #[wasm_bindgen(js_name = hashPreimageCkb)]
    pub fn hash_preimage_ckb(&self, preimage_hex: String) -> Result<String, JsValue> {
        let preimage = parse_entity::<fiber_types::Hash256>(&preimage_hex, "payment preimage")?;
        let hash = fiber_types::HashAlgorithm::CkbHash.hash(preimage.as_ref());
        Ok(format!("0x{}", hex::encode(hash)))
    }

    /// Open a browser-signed tenant channel after independent CKB input and fee verification.
    /// The sponsor funding signature remains in the separate local funding wallet.
    #[wasm_bindgen(js_name = openTenantChannel)]
    pub async fn open_tenant_channel(
        &mut self,
        request_json: String,
        network_json: String,
    ) -> Result<String, JsValue> {
        let request: fiber_json_types::OpenChannelWithExternalFundingParams =
            serde_json::from_str(&request_json).map_err(js_error)?;
        let network: BrowserOpeningNetwork = serde_json::from_str(&network_json).map_err(js_error)?;
        let network: OpeningNetwork = network.into();
        let wallet_lock_script = request.funding_lock_script.clone();
        let rpc = BrowserOpeningRpc;
        let wallet = BrowserFundingVerifier { wallet_lock_script };
        let result = self
            .session
            .open_tenant_channel(request, &network, &rpc, &wallet, &self.store)
            .await
            .map_err(js_error)?;
        persist_session(&self.store, &self.session).await?;
        serde_json::to_string(&result).map_err(js_error)
    }

    /// True only after the SDK has verified and durably recorded the initial local recovery lane.
    #[wasm_bindgen(js_name = hasVerifiedOpeningExit)]
    pub async fn has_verified_opening_exit(&self, channel_id_hex: String) -> Result<bool, JsValue> {
        let channel_id = parse_entity::<fiber_types::Hash256>(&channel_id_hex, "channel id")?;
        self.session
            .channel_signer(channel_id)
            .await
            .map_err(js_error)?
            .has_verified_opening_exit()
            .await
            .map_err(js_error)
    }

    /// Expose only public recovery facts needed to gate wallet funding signatures.
    #[wasm_bindgen(js_name = openingRecoveryState)]
    pub async fn opening_recovery_state(&self, channel_id_hex: String) -> Result<String, JsValue> {
        let channel_id = parse_entity::<fiber_types::Hash256>(&channel_id_hex, "channel id")?;
        let records = self
            .session
            .channel_signer(channel_id)
            .await
            .map_err(js_error)?
            .recovery_records()
            .await
            .map_err(js_error)?;
        let safe: Vec<_> = records
            .iter()
            .map(|record| {
                json!({
                    "for_remote": record.reference.for_remote,
                    "version": record.reference.version,
                    "complete_signature": record.complete_signature.is_some()
                })
            })
            .collect();
        serde_json::to_string(&safe).map_err(js_error)
    }

    /// Authorize failing one previously approved unresolved payment after invoice cancellation.
    #[wasm_bindgen(js_name = authorizeCancellation)]
    pub async fn authorize_cancellation(
        &self,
        channel_id_hex: String,
        payment_hash_hex: String,
    ) -> Result<(), JsValue> {
        let channel_id = parse_entity::<fiber_types::Hash256>(&channel_id_hex, "channel id")?;
        let payment_hash = parse_entity::<fiber_types::Hash256>(&payment_hash_hex, "payment hash")?;
        self.session
            .channel_signer(channel_id)
            .await
            .map_err(js_error)?
            .authorize_cancellation(payment_hash)
            .await
            .map_err(js_error)
    }

    /// Authorize a preimage only after checking the approved funding output and CKB median time.
    /// The caller must immediately send it to the LSP settlement RPC and erase its local copy.
    #[wasm_bindgen(js_name = authorizePreimageRelease)]
    pub async fn authorize_preimage_release(
        &self,
        channel_id_hex: String,
        payment_hash_hex: String,
        preimage_hex: String,
        now_ms: u64,
    ) -> Result<String, JsValue> {
        let channel_id = parse_entity::<fiber_types::Hash256>(&channel_id_hex, "channel id")?;
        let payment_hash = parse_entity::<fiber_types::Hash256>(&payment_hash_hex, "payment hash")?;
        let preimage = parse_entity::<fiber_types::Hash256>(&preimage_hex, "payment preimage")?;
        let record = self
            .session
            .channel_signer(channel_id)
            .await
            .map_err(js_error)?
            .authorize_preimage_release(payment_hash, preimage, now_ms, &BrowserChainVerifier)
            .await
            .map_err(js_error)?;
        serde_json::to_string(&record).map_err(js_error)
    }

    /// Persist a locally approved fixed-amount outgoing payment authorization.
    #[wasm_bindgen(js_name = authorizeFulfillment)]
    pub async fn authorize_fulfillment(&self, channel_id_hex: String, payment_hash_hex: String, preimage_hex: String) -> Result<(), JsValue> {
        let channel_id = parse_entity::<fiber_types::Hash256>(&channel_id_hex, "channel id")?;
        let hash = parse_entity::<fiber_types::Hash256>(&payment_hash_hex, "payment hash")?;
        let preimage = parse_entity::<fiber_types::Hash256>(&preimage_hex, "fulfillment preimage")?;
        self.session.channel_signer(channel_id).await.map_err(js_error)?.authorize_fulfillment(hash, preimage).await.map_err(js_error)
    }

    /// Persist a locally approved fixed-amount outgoing payment authorization.
    #[wasm_bindgen(js_name = authorizePayment)]
    pub async fn authorize_payment(
        &self,
        channel_id_hex: String,
        authorization_json: String,
    ) -> Result<(), JsValue> {
        let channel_id = parse_entity::<fiber_types::Hash256>(&channel_id_hex, "channel id")?;
        let authorization: fiber_lsp_sdk::PaymentAuthorization =
            serde_json::from_str(&authorization_json).map_err(js_error)?;
        self.session
            .channel_signer(channel_id)
            .await
            .map_err(js_error)?
            .authorize_payment(authorization)
            .await
            .map_err(js_error)
    }

    /// Register a locally created invoice after checking its preimage. The SDK does not persist
    /// the preimage; callers must keep it client-side and release it only after chain verification.
    #[wasm_bindgen(js_name = authorizeInvoice)]
    pub async fn authorize_invoice(
        &self,
        channel_id_hex: String,
        authorization_json: String,
        preimage_hex: String,
    ) -> Result<(), JsValue> {
        let channel_id = parse_entity::<fiber_types::Hash256>(&channel_id_hex, "channel id")?;
        let preimage = parse_entity::<fiber_types::Hash256>(&preimage_hex, "payment preimage")?;
        let authorization: fiber_lsp_sdk::PaymentAuthorization =
            serde_json::from_str(&authorization_json).map_err(js_error)?;
        self.session
            .channel_signer(channel_id)
            .await
            .map_err(js_error)?
            .authorize_invoice(authorization, preimage)
            .await
            .map_err(js_error)
    }

    /// Authorize one exact cooperative-close fee after the browser independently verifies the
    /// live funding input and output arithmetic. The SDK still validates the destination scripts
    /// and transaction against the durable channel binding before it will sign.
    #[wasm_bindgen(js_name = authorizeClose)]
    pub async fn authorize_close(
        &self,
        channel_id_hex: String,
        fee_shannons: String,
        local_fee_share_shannons: String,
        remote_fee_share_shannons: String,
    ) -> Result<(), JsValue> {
        let channel_id = parse_entity::<fiber_types::Hash256>(&channel_id_hex, "channel id")?;
        let parse_amount =
            |value: String, label: &str| value.parse::<u64>().map_err(|_| JsValue::from_str(label));
        let authorization = fiber_lsp_sdk::CloseAuthorization {
            fee: parse_amount(fee_shannons, "invalid close fee")?,
            local_fee_share: parse_amount(local_fee_share_shannons, "invalid local close fee")?,
            remote_fee_share: parse_amount(remote_fee_share_shannons, "invalid remote close fee")?,
        };
        self.session
            .channel_signer(channel_id)
            .await
            .map_err(js_error)?
            .authorize_close(authorization)
            .await
            .map_err(js_error)
    }

    /// Reconcile one LSP signing status locally. Manual policy always returns a review request
    /// for explicit user approval; the adapter never silently submits a signature.
    #[wasm_bindgen(js_name = processChannelSigningStatus)]
    pub async fn process_channel_signing_status(
        &mut self,
        channel_id_hex: String,
        status_json: String,
        now_ms: u64,
    ) -> Result<String, JsValue> {
        let channel_id = parse_entity::<fiber_types::Hash256>(&channel_id_hex, "channel id")?;
        let status: fiber_json_types::ChannelSigningStatus =
            serde_json::from_str(&status_json).map_err(js_error)?;
        let outcome = self
            .session
            .handle_channel_status(channel_id, status, now_ms)
            .await
            .map_err(js_error)?;
        let response = match outcome {
            ProcessOutcome::Idle => serde_json::json!({ "result": "idle" }),
            ProcessOutcome::Denied => serde_json::json!({ "result": "denied" }),
            ProcessOutcome::ReadyToSubmit(_) => {
                return Err(JsValue::from_str(
                    "manual signing policy unexpectedly prepared an automatic submission",
                ));
            }
            ProcessOutcome::NeedConfirmation(pending) => {
                let request_id = hex::encode(pending.request_id.as_ref());
                let review = pending.prepared.review();
                let commitment = pending.prepared.commitment_review().map(|value| {
                    serde_json::json!({
                        "for_remote": value.for_remote,
                        "version": value.version,
                        "previous_local_amount": value.previous_local_amount.to_string(),
                        "local_amount": value.local_amount.to_string(),
                        "remote_amount": value.remote_amount.to_string(),
                        "has_outbound_changes": value.has_outbound_changes
                    })
                });
                let content = serde_json::to_value(pending.prepared.content()).map_err(js_error)?;
                let result = serde_json::json!({
                    "result": "confirmation_required",
                    "channel_id": hex::encode(pending.channel_id.as_ref()),
                    "request_id": request_id,
                    "intent": format!("{:?}", review.intent),
                    "content_hash": hex::encode(review.content_hash),
                    "signing_message": hex::encode(review.signing_message),
                    "warnings": review.warnings.iter().map(|warning| format!("{:?}", warning)).collect::<Vec<_>>(),
                    "commitment": commitment,
                    "content": content
                });
                self.pending_confirmations.insert(request_id, pending);
                result
            }
        };
        persist_session(&self.store, &self.session).await?;
        serde_json::to_string(&response).map_err(js_error)
    }

    /// Sign the exact reviewed request after an explicit confirmation in the UI.
    #[wasm_bindgen(js_name = confirmSigningRequest)]
    pub async fn confirm_signing_request(
        &mut self,
        request_id_hex: String,
        now_ms: u64,
    ) -> Result<String, JsValue> {
        let request_id = hex::decode(&request_id_hex).map_err(js_error)?;
        let request_id_hex = hex::encode(request_id);
        let pending = self
            .pending_confirmations
            .get(&request_id_hex)
            .cloned()
            .ok_or_else(|| JsValue::from_str("no reviewed request matches that id"))?;
        let submit = self
            .session
            .confirm(pending, now_ms)
            .await
            .map_err(js_error)?;
        let (method, params) = match submit {
            SubmitParams::Channel(params) => (
                "submit_channel_signature",
                serde_json::to_value(params).map_err(js_error)?,
            ),
            SubmitParams::Watchtower(params) => (
                "submit_watchtower_signature",
                serde_json::to_value(params).map_err(js_error)?,
            ),
        };
        self.pending_confirmations.remove(&request_id_hex);
        persist_session(&self.store, &self.session).await?;
        serde_json::to_string(&serde_json::json!({ "method": method, "params": params }))
            .map_err(js_error)
    }

    /// Access token for in-memory use by an authenticated Fiber transport. Never persist or log it.
    #[wasm_bindgen(js_name = tenantTokenForTransport)]
    pub fn tenant_token_for_transport(&self) -> Result<String, JsValue> {
        self.session
            .tenant_token()
            .map(str::to_owned)
            .ok_or_else(|| JsValue::from_str("hosted session is not registered"))
    }

    /// Release the cross-tab account lock when this signer session is no longer active.
    pub fn close(self) {}
}
