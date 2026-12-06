//! Offline, single-purpose CKB signer used only for the Pudge qualification.
//!
//! This reads the sponsor's encrypted FNN CKB key and password from protected
//! files, verifies the funding transaction against Pudge and the approved
//! contribution, then signs only inputs controlled by that key. It never takes
//! key bytes or a password on the command line and emits only the signed public
//! transaction.

use std::{
    collections::HashSet,
    io::{self, Read, Write},
    path::PathBuf,
};

use anyhow::{anyhow, ensure, Context, Result};
use ckb_sdk::constants::SIGHASH_TYPE_HASH;
use ckb_types::{packed, prelude::*};
use clap::Parser;
use fnn::ckb::{FundingTx, LocalSigner};
use serde::Deserialize;
use serde_json::{json, Value};
use secp256k1::SecretKey;

#[derive(Debug, Parser)]
#[command(about = "Local Pudge sponsor funding signer")]
struct Args {
    #[arg(long)]
    encrypted_key: PathBuf,
    #[arg(long)]
    password_file: PathBuf,
    #[arg(long, default_value = "http://172.23.32.1:18116")]
    ckb_rpc: String,
    #[arg(long)]
    contracts_manifest: Option<PathBuf>,
    #[arg(long, default_value_t = 20_000_000_000u128)]
    approved_contribution_shannons: u128,
    #[arg(long)]
    describe_lock_script: bool,
    /// Explicit, isolated devnet only; never enables mainnet or arbitrary chains.
    #[arg(long)]
    isolated_devnet: bool,
}

#[derive(Deserialize)]
struct SignRequest {
    unsigned_funding_tx: ckb_jsonrpc_types::Transaction,
}

fn read_signer(args: &Args) -> Result<LocalSigner> {
    let mut password = std::fs::read(&args.password_file)
        .with_context(|| format!("read password file {}", args.password_file.display()))?;
    while matches!(password.last(), Some(b'\n' | b'\r')) {
        password.pop();
    }
    let mut key = fnn::utils::encrypt_decrypt_file::decrypt_from_file(
        &args.encrypted_key,
        &password,
    )
    .map_err(|_| anyhow!("could not decrypt the local CKB key"))?;
    password.fill(0);
    ensure!(key.len() == 32, "decrypted CKB key has an invalid length");
    let secret = SecretKey::from_slice(&key).context("parse decrypted CKB key")?;
    key.fill(0);
    Ok(LocalSigner::new(secret))
}

fn lock_script_for(signer: &LocalSigner) -> packed::Script {
    packed::Script::new_builder()
        .code_hash(SIGHASH_TYPE_HASH.clone())
        .hash_type(ckb_types::core::ScriptHashType::Type)
        .args(signer.pubkey_hash().as_slice().pack())
        .build()
}

fn print_lock_script(lock: &packed::Script) -> Result<()> {
    let rpc_script = json!({
        "code_hash": format!("0x{}", hex::encode(lock.code_hash().raw_data())),
        "hash_type": "type",
        "args": format!("0x{}", hex::encode(lock.args().raw_data()))
    });
    serde_json::to_writer(io::stdout().lock(), &rpc_script)?;
    writeln!(io::stdout().lock())?;
    Ok(())
}

async fn live_cell_output(
    client: &reqwest::Client,
    rpc: &str,
    out_point: &packed::OutPoint,
) -> Result<packed::CellOutput> {
    let tx_hash = format!("0x{}", hex::encode(out_point.tx_hash().raw_data()));
    let index: u32 = out_point.index().unpack();
    let response: Value = client
        .post(rpc)
        .json(&json!({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "get_live_cell",
            "params": [{"tx_hash": tx_hash, "index": format!("0x{index:x}")}, true]
        }))
        .send()
        .await
        .context("query independent Pudge RPC")?
        .error_for_status()
        .context("Pudge RPC returned an HTTP error")?
        .json()
        .await
        .context("decode Pudge get_live_cell response")?;
    ensure!(response.get("error").is_none(), "Pudge get_live_cell returned an RPC error");
    ensure!(response["result"]["status"] == "live", "funding input is not live on Pudge");
    let output: ckb_jsonrpc_types::CellOutput =
        serde_json::from_value(response["result"]["cell"]["output"].clone())
            .context("decode Pudge funding input output")?;
    ensure!(output.type_.is_none(), "typed-asset inputs are outside this CKB funding approval");
    Ok(output.into())
}

async fn sign(args: &Args, signer: &LocalSigner, sponsor_lock: &packed::Script) -> Result<()> {
    let manifest_path = args
        .contracts_manifest
        .as_ref()
        .context("--contracts-manifest is required when signing")?;
    let manifest: Value = serde_json::from_slice(
        &std::fs::read(manifest_path).context("read Pudge contracts manifest")?,
    )
    .context("parse Pudge contracts manifest")?;
    let is_devnet = args.isolated_devnet;
    if is_devnet {
        ensure!(manifest["network"] == "isolated devnet", "manifest is not the isolated devnet");
        ensure!(args.ckb_rpc == "http://127.0.0.1:8114" || args.ckb_rpc == "http://127.0.0.1:8114/", "devnet RPC must be local");
    } else {
        ensure!(manifest["network"] == "pudge-testnet", "manifest is not for Pudge testnet");
    }
    let funding_contract: ckb_jsonrpc_types::Script = serde_json::from_value(
        manifest["contracts"]["funding-lock"]["fiber_script"].clone(),
    )
    .context("decode Pudge funding-lock deployment")?;
    let funding_contract: packed::Script = funding_contract.into();

    let mut input = Vec::new();
    io::stdin()
        .read_to_end(&mut input)
        .context("read unsigned funding transaction from stdin")?;
    let request: SignRequest = serde_json::from_slice(&input)
        .context("parse unsigned funding transaction")?;
    input.fill(0);
    let tx: packed::Transaction = request.unsigned_funding_tx.into();
    let tx = tx.into_view();
    ensure!(!tx.inputs().is_empty(), "funding transaction has no inputs");
    ensure!(!tx.outputs().is_empty(), "funding transaction has no outputs");
    ensure!(tx.outputs().len() == tx.outputs_data().len(), "outputs and output data differ");

    // The first output must be the Pudge Fiber channel funding cell. Every
    // remaining output must return to a script that supplied an input.
    let channel_output = tx.outputs().get(0).expect("nonempty checked");
    ensure!(
        channel_output.lock().code_hash() == funding_contract.code_hash()
            && channel_output.lock().hash_type() == funding_contract.hash_type()
            && channel_output.lock().args().raw_data().len() == 20,
        "first output is not the Pudge Fiber funding-lock cell"
    );
    ensure!(
        channel_output.type_().to_opt().is_none(),
        "typed-asset channel funding is outside this CKB approval"
    );

    let client = reqwest::Client::builder()
        .no_proxy()
        .timeout(std::time::Duration::from_secs(20))
        .build()?;
    if is_devnet {
        let genesis: Value = client.post(&args.ckb_rpc)
            .json(&json!({"jsonrpc":"2.0","id":1,"method":"get_block_by_number","params":["0x0"]}))
            .send().await?.error_for_status()?.json().await?;
        ensure!(genesis["result"]["header"]["hash"] == "0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19", "unexpected devnet genesis");
        let code = genesis["result"]["transactions"][0]["outputs_data"][6].as_str().context("missing genesis funding lock")?;
        let bytes = ckb_types::bytes::Bytes::from(hex::decode(code.trim_start_matches("0x"))?);
        ensure!(funding_contract.code_hash() == packed::CellOutput::calc_data_hash(&bytes), "funding lock differs from devnet genesis");
        ensure!(funding_contract.hash_type() == ckb_types::core::ScriptHashType::Data2.into(), "unexpected devnet funding hash type");
    }
    let mut funding_inputs = HashSet::new();
    let mut input_locks = Vec::<packed::Script>::new();
    let mut sponsor_capacity = 0u128;
    let mut total_input_capacity = 0u128;
    for input in tx.inputs() {
        let out_point = input.previous_output();
        let cell = live_cell_output(&client, &args.ckb_rpc, &out_point).await?;
        let capacity: u64 = cell.capacity().unpack();
        total_input_capacity = total_input_capacity
            .checked_add(u128::from(capacity))
            .context("input capacity overflow")?;
        let lock = cell.lock();
        if !input_locks.contains(&lock) {
            input_locks.push(lock.clone());
        }
        if lock == *sponsor_lock {
            funding_inputs.insert(out_point);
            sponsor_capacity = sponsor_capacity
                .checked_add(u128::from(capacity))
                .context("sponsor input capacity overflow")?;
        }
    }
    ensure!(!funding_inputs.is_empty(), "transaction has no live input controlled by sponsor key");

    let mut sponsor_change = 0u128;
    let mut total_output_capacity = 0u128;
    for (index, output) in tx.outputs().into_iter().enumerate() {
        let capacity: u64 = output.capacity().unpack();
        total_output_capacity = total_output_capacity
            .checked_add(u128::from(capacity))
            .context("output capacity overflow")?;
        ensure!(
            tx.outputs_data().get(index).unwrap().raw_data().is_empty(),
            "nonempty output data is outside this CKB funding approval"
        );
        let lock = output.lock();
        if index == 0 {
            continue;
        }
        ensure!(
            input_locks.contains(&lock),
            "funding transaction pays a non-channel output to an unrecognized script"
        );
        if lock == *sponsor_lock {
            sponsor_change = sponsor_change
                .checked_add(u128::from(capacity))
                .context("sponsor change overflow")?;
        }
    }
    let channel_capacity: u64 = channel_output.capacity().unpack();
    ensure!(
        u128::from(channel_capacity) >= args.approved_contribution_shannons,
        "channel output is smaller than the approved sponsor contribution"
    );
    let fee = total_input_capacity
        .checked_sub(total_output_capacity)
        .ok_or_else(|| anyhow!("funding outputs exceed all live inputs"))?;
    let max_fee = 1_000u128 * (tx.data().serialized_size_in_block() as u128 + 1024) / 1000;
    ensure!(fee <= max_fee, "funding transaction fee exceeds the 1000 shannons/byte budget");
    let sponsor_debit = sponsor_capacity
        .checked_sub(sponsor_change)
        .ok_or_else(|| anyhow!("sponsor change exceeds sponsor input capacity"))?;
    ensure!(
        sponsor_debit >= args.approved_contribution_shannons
            && sponsor_debit <= args.approved_contribution_shannons + max_fee,
        "sponsor debit differs from approved contribution plus bounded fee"
    );

    let signed = signer
        .sign_funding_tx(
            FundingTx::from(tx),
            args.ckb_rpc.clone(),
            sponsor_lock,
            Some(&funding_inputs),
        )
        .await
        .context("sign sponsor-controlled funding inputs")?;
    let signed_view = signed
        .into_inner()
        .context("signed funding transaction is absent")?;
    let signed_tx = ckb_jsonrpc_types::Transaction::from(signed_view.data());
    serde_json::to_writer(io::stdout().lock(), &signed_tx)?;
    writeln!(io::stdout().lock())?;
    Ok(())
}

#[tokio::main]
async fn main() -> Result<()> {
    let args = Args::parse();
    let signer = read_signer(&args)?;
    let sponsor_lock = lock_script_for(&signer);
    if args.describe_lock_script {
        return print_lock_script(&sponsor_lock);
    }
    sign(&args, &signer, &sponsor_lock).await
}
