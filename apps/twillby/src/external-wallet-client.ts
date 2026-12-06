// External connector authorization is kept in this browser tab. It is never
// included in a request to Twillby's API and never contains signing key bytes.
export const externalWalletTokenKey='twillby:external-wallet-session';
export async function externalWallet<T=any>(path:string,body:unknown={}):Promise<T>{
 const token=sessionStorage.getItem(externalWalletTokenKey);
 if(!token)throw Error('Connect your external account session first.');
 const result=await fetch('http://127.0.0.1:18416'+path,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
 const data=await result.json();if(!result.ok)throw Error(data.error||'External account unavailable');return data;
}
