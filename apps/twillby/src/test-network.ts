export type TestNetwork={mode:'explicit-devnet-only'|'explicit-pudge-only';code:'isolated-devnet'|'pudge-testnet';genesis:string;currency:'Fibd'|'Fibt'};
/** No default and no mainnet path: every financial service selects its network. */
export function testNetwork(mode:unknown):TestNetwork{
 if(mode==='explicit-devnet-only')return {mode,code:'isolated-devnet',genesis:'0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19',currency:'Fibd'};
 if(mode==='explicit-pudge-only')return {mode,code:'pudge-testnet',genesis:'0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606',currency:'Fibt'};
 throw Error('Explicit supported test network required');
}
export function allowTestDeployment(network:TestNetwork,env:NodeJS.ProcessEnv){
 if(env.NODE_ENV!=='production')return;
 if(network.code!=='pudge-testnet'||env.TWILLBY_PUBLIC_ACCESS!=='explicit-testnet-only')throw Error('Explicit public Pudge deployment required');
 const origin=new URL(env.TWILLBY_ORIGIN??'');if(origin.protocol!=='https:'||origin.origin!==env.TWILLBY_ORIGIN)throw Error('Exact public HTTPS origin required');
}
