use fiber_lsp_sdk::{
    HostedSession, HostedSessionState, PendingRequest, ProcessOutcome, RootKey, RootSigner,
    SignerStore, SigningPolicy, SubmitParams,
};
use std::collections::HashMap;
use wasm_bindgen::prelude::*;

mod indexed_db;
use indexed_db::{AccountLock, IndexedDbSignerStore};

const SESSION_KEY: &[u8] = b"twillby/session-v1";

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
    pub async fn reopen(database_name: String, root_key_hex: String) -> Result<BrowserSigner, JsValue> {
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
        serde_json::to_string(&material).map_err(js_error)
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
        let submit = self.session.confirm(pending, now_ms).await.map_err(js_error)?;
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
