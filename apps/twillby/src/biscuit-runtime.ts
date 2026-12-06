import {readFile} from 'node:fs/promises';
import type * as BiscuitModule from '@biscuit-auth/biscuit-wasm';

// The pinned official package is published for bundlers. Instantiate its
// unmodified wasm-bindgen module with Node's standard WebAssembly API, avoiding
// a process-wide experimental module-loader flag. No cryptography is reimplemented.
let loaded:Promise<typeof BiscuitModule>|undefined;
export function biscuitRuntime(){
 return loaded??=(async()=>{
  const entry=import.meta.resolve('@biscuit-auth/biscuit-wasm');
  const bindings=await import(new URL('./biscuit_bg.js',entry).href);
  const compiled=await WebAssembly.compile(await readFile(new URL('./biscuit_bg.wasm',entry)));
  const imports:WebAssembly.Imports={};
  for(const item of WebAssembly.Module.imports(compiled)){
   if(item.module==='./biscuit_bg.js')imports[item.module]=bindings;
   else if(item.module==='./snippets/biscuit-auth-314ca57174ae0e6d/inline0.js')imports[item.module]=await import(new URL(item.module,entry).href);
   else throw Error('Unsupported pinned Biscuit WASM import');
  }
  const instance=await WebAssembly.instantiate(compiled,imports);
  bindings.__wbg_set_wasm(instance.exports);
  (instance.exports.__wbindgen_start as ()=>void)();
  // Warm the WASM date/policy path before accepting caller-supplied tokens.
  // V8's first compilation can exceed the normal 10 ms authorization budget.
  // The larger startup budget applies only to this fixed, unauthenticated rule.
  for(let attempt=0;attempt<3;attempt++){
   const warmup=new bindings.AuthorizerBuilder();
   warmup.addCode(`time(${new Date().toISOString()}); allow if time($now), $now > 2020-01-01T00:00:00Z;`);
   const authorizer=warmup.buildUnauthenticated();
   try{authorizer.authorizeWithLimits({max_facts:10,max_iterations:10,max_time:{secs:1,nanos:0}});break;}
   catch(error){if(attempt===2||JSON.stringify(error)!=='{"RunLimit":"Timeout"}')throw error;}
   finally{authorizer.free();}
  }
  return bindings as typeof BiscuitModule;
 })();
}
