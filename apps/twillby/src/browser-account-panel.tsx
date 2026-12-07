import React,{useEffect,useRef,useState} from 'react';import {api} from './api.js';
export default function BrowserAccountPanel({onChange}:{onChange:()=>Promise<void>}){
 const [settings,setSettings]=useState<any>(),[notice,setNotice]=useState(''),popup=useRef<Window|null>(null),busy=useRef(false),changed=useRef(onChange);changed.current=onChange;
 useEffect(()=>{void api('/member/browser-wallet/settings').then(setSettings).catch(()=>{});},[]);
 useEffect(()=>{if(!settings?.enabled)return;let active=true;
  const listener=async(event:MessageEvent)=>{if(event.origin!==settings.walletOrigin||event.source!==popup.current||event.data?.domain!=='twillby-member-wallet-v1'||typeof event.data.id!=='string'||event.data.id.length>64||!['admission','connect','owner-challenge','owner-connect'].includes(event.data.kind)||JSON.stringify(event.data).length>24000||busy.current)return;busy.current=true;const target=popup.current;
   try{const value=await api('/member/browser-wallet/'+event.data.kind,'POST',event.data.value);if(active)target?.postMessage({domain:'twillby-member-wallet-v1',id:event.data.id,value},settings.walletOrigin);if(event.data.kind==='connect'){setNotice('Browser identity connected. Receiving capacity still needs independent verification.');await changed.current();}}
   catch{if(active)target?.postMessage({domain:'twillby-member-wallet-v1',id:event.data.id,error:true},settings.walletOrigin);setNotice('Account connection needs attention in the independent wallet window.');}
   finally{busy.current=false;}
  };window.addEventListener('message',listener);return()=>{active=false;window.removeEventListener('message',listener);};
 },[settings]);
 if(!settings?.enabled)return null;
 return <section className="card owner-account"><span className="eyebrow">YOUR PAYMENT IDENTITY</span><h2>Keep your earnings across communities.</h2><p>Create or unlock your browser-held account in its separate wallet window. Your signing keys and unlock phrase stay there. Sponsored participation remains available while your channel is being provisioned.</p><button onClick={()=>{popup.current=window.open(settings.walletOrigin+'/account','twillby-independent-member-account','popup,width=820,height=840');if(!popup.current)setNotice('Allow the wallet window to open, then try again.');}}>Open my independent account</button><p className="muted">Test funds only. Preserve this browser profile and current channel state; a root key alone is insufficient for active-channel recovery.</p>{notice&&<p role="status">{notice}</p>}</section>;
}
