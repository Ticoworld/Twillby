//! Print only public recovery-record metadata from the native SDK signer store.
//! No signatures, transactions, preimages, tokens, or key material are emitted.

use std::path::PathBuf;

use anyhow::{Context, Result};
use clap::Parser;
use fiber_lsp_sdk_agent::{Agent, AgentConfig, HttpFiberRpc};
use fiber_types::{Hash256, Pubkey};
use serde_json::json;

#[derive(Debug, Parser)]
#[command(about = "Inspect public recovery-record metadata from a Twillby signer store")]
struct Args {
    #[arg(long)]
    store: PathBuf,
    #[arg(long)]
    status_file: PathBuf,
    #[arg(long)]
    channel_id: String,
    #[arg(long)]
    lsp_node_id: String,
}

fn decode_hash(value: &str) -> Result<Hash256> {
    let bytes = hex::decode(value.trim_start_matches("0x")).context("decode channel ID")?;
    let bytes: [u8; 32] = bytes.try_into().map_err(|_| anyhow::anyhow!("channel ID must be 32 bytes"))?;
    Ok(Hash256::from(bytes))
}

fn decode_pubkey(value: &str) -> Result<Pubkey> {
    let bytes = hex::decode(value.trim_start_matches("0x")).context("decode LSP node ID")?;
    Pubkey::from_slice(&bytes).context("parse LSP node ID")
}

#[tokio::main]
async fn main() -> Result<()> {
    let args = Args::parse();
    let rpc = HttpFiberRpc::new("http://127.0.0.1:18227", String::new())?;
    let agent = Agent::open(
        rpc,
        AgentConfig {
            store_dir: args.store,
            status_file: Some(args.status_file),
            lsp_node_id: decode_pubkey(&args.lsp_node_id)?,
        },
    )
    .await?;
    let channel_id = decode_hash(&args.channel_id)?;
    let key_id = agent
        .binding(channel_id)
        .context("channel ID is not bound to this signer store")?;
    let signer = agent.open_channel(key_id).await?;
    let records = signer.recovery_records().await?;
    let safe_records: Vec<_> = records
        .iter()
        .map(|record| {
            json!({
                "for_remote": record.reference.for_remote,
                "version": record.reference.version,
                "transaction_hash": record.reference.tx_hash.to_string(),
                "complete_signature_verified": record.complete_signature.is_some(),
            })
        })
        .collect();
    println!(
        "{}",
        json!({"channel_id": args.channel_id, "recovery_records": safe_records})
    );
    Ok(())
}
