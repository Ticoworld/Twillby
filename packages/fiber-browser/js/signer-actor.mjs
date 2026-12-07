// wasm-bindgen holds mutable Rust borrows across async calls. Serialize every
// signer operation and cache immutable identity/transport reads outside borrows.
export function signerActor(raw) {
  let tail=Promise.resolve(),closing=false,token;
  const tenantId=raw.tenantId,identityPublicKey=raw.identityPublicKey;
  try{token=raw.tenantTokenForTransport();}catch{}
  const enqueue=fn=>{const result=tail.then(fn);tail=result.then(()=>undefined,()=>undefined);return result;};
  const actor={tenantId,identityPublicKey,tenantTokenForTransport(){if(closing||!token)throw Error('Signer transport is not registered');return token;},close(){if(closing)return tail;closing=true;token=undefined;return enqueue(()=>raw.close());}};
  for(const name of ['takeRootKeyBackupHex','registrationProof','finishRegistration','allocatePendingChannel','retireRejectedOpening','hashPreimageCkb','openTenantChannel','hasVerifiedOpeningExit','openingRecoveryState','authorizeCancellation','authorizePreimageRelease','authorizePayment','authorizeFulfillment','authorizeInvoice','authorizeClose','processChannelSigningStatus','confirmSigningRequest']){
    actor[name]=(...args)=>{if(closing)return Promise.reject(Error('Signer is closing'));return enqueue(async()=>{const result=await raw[name](...args);if(name==='finishRegistration')token=raw.tenantTokenForTransport();return result;});};
  }
  return Object.freeze(actor);
}
