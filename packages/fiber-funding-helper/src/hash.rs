//! Public transaction hashing only. No keys, RPC or financial dispatch.
use std::io::{self,Read};
use ckb_types::prelude::*;
fn main()->Result<(),Box<dyn std::error::Error>>{
 let mut input=String::new();io::stdin().take(1_000_001).read_to_string(&mut input)?;
 if input.len()>1_000_000{return Err("Public transaction exceeds bound".into());}
 let tx:ckb_jsonrpc_types::Transaction=serde_json::from_str(&input)?;
 let packed:ckb_types::packed::Transaction=tx.into();
 println!("0x{}",hex::encode(packed.into_view().hash().as_slice()));Ok(())
}
