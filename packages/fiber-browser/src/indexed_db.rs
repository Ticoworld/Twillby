use fiber_lsp_sdk::SignerStore;
use wasm_bindgen::prelude::*;

#[wasm_bindgen(module = "/js/idb.js")]
extern "C" {
    #[wasm_bindgen(catch, js_name = unlockEncryptedStore)]
    pub async fn js_unlock_encrypted_store(name: String, phrase: String) -> Result<(), JsValue>;
    #[wasm_bindgen(js_name = lockEncryptedStore)]
    pub fn js_lock_encrypted_store(name: String);
    #[wasm_bindgen(catch, js_name = openDatabase)]
    async fn js_open_database(name: String) -> Result<(), JsValue>;
    #[wasm_bindgen(catch, js_name = entryCount)]
    async fn js_entry_count(name: String) -> Result<u32, JsValue>;
    #[wasm_bindgen(catch, js_name = getValue)]
    pub async fn js_get_value(name: String, key: String) -> Result<Option<String>, JsValue>;
    #[wasm_bindgen(catch, js_name = insertIfAbsent)]
    async fn js_insert_if_absent(name: String, key: String, value: String)
        -> Result<bool, JsValue>;
    #[wasm_bindgen(catch, js_name = compareAndSwap)]
    async fn js_compare_and_swap(
        name: String,
        key: String,
        expected: Option<String>,
        replacement: String,
    ) -> Result<bool, JsValue>;
    #[wasm_bindgen(catch, js_name = putValue)]
    pub async fn js_put_value(name: String, key: String, value: String) -> Result<(), JsValue>;
    #[wasm_bindgen(catch, js_name = deleteValue)]
    async fn js_delete_value(name: String, key: String) -> Result<(), JsValue>;
    #[wasm_bindgen(catch, js_name = acquireAccountLock)]
    async fn js_acquire_account_lock(name: String) -> Result<String, JsValue>;
    #[wasm_bindgen(js_name = releaseAccountLock)]
    fn js_release_account_lock(token: String);
}

#[derive(Clone)]
pub struct IndexedDbSignerStore {
    database_name: String,
}

impl IndexedDbSignerStore {
    pub fn new(database_name: String) -> Self {
        Self { database_name }
    }

    pub async fn open(&self) -> Result<(), JsValue> {
        js_open_database(self.database_name.clone()).await
    }

    pub async fn entry_count(&self) -> Result<u32, JsValue> {
        js_entry_count(self.database_name.clone()).await
    }
}

pub struct AccountLock {
    token: String,
}

impl AccountLock {
    pub async fn acquire(database_name: &str) -> Result<Self, JsValue> {
        let token = js_acquire_account_lock(database_name.to_owned()).await?;
        Ok(Self { token })
    }
}

impl Drop for AccountLock {
    fn drop(&mut self) {
        js_release_account_lock(self.token.clone());
    }
}

#[cfg_attr(target_arch = "wasm32", async_trait::async_trait(?Send))]
#[cfg_attr(not(target_arch = "wasm32"), async_trait::async_trait)]
impl SignerStore for IndexedDbSignerStore {
    type Error = String;

    async fn get(&self, key: &[u8]) -> Result<Option<Vec<u8>>, Self::Error> {
        let value = js_get_value(self.database_name.clone(), hex::encode(key))
            .await
            .map_err(js_error_string)?;
        value
            .map(|value| hex::decode(value).map_err(|error| error.to_string()))
            .transpose()
    }

    async fn insert_if_absent(&self, key: &[u8], value: &[u8]) -> Result<bool, Self::Error> {
        js_insert_if_absent(
            self.database_name.clone(),
            hex::encode(key),
            hex::encode(value),
        )
        .await
        .map_err(js_error_string)
    }

    async fn compare_and_swap(
        &self,
        key: &[u8],
        expected: Option<&[u8]>,
        replacement: &[u8],
    ) -> Result<bool, Self::Error> {
        js_compare_and_swap(
            self.database_name.clone(),
            hex::encode(key),
            expected.map(hex::encode),
            hex::encode(replacement),
        )
        .await
        .map_err(js_error_string)
    }

    async fn put(&self, key: &[u8], value: &[u8]) -> Result<(), Self::Error> {
        js_put_value(
            self.database_name.clone(),
            hex::encode(key),
            hex::encode(value),
        )
        .await
        .map_err(js_error_string)
    }

    async fn delete(&self, key: &[u8]) -> Result<(), Self::Error> {
        js_delete_value(self.database_name.clone(), hex::encode(key))
            .await
            .map_err(js_error_string)
    }
}

fn js_error_string(error: JsValue) -> String {
    error
        .as_string()
        .unwrap_or_else(|| "IndexedDB operation failed".to_owned())
}
