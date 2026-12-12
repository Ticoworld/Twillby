import {launch,signIn,runtime,APP,text} from './ui-cutover-lib.mjs';
const {b,mk}=await launch('d');const rt=runtime();const p=await mk();
await signIn(p,rt.providerEmail,rt.password);console.log(p.url());
await p.goto(APP+'/app/provider');await p.waitForTimeout(2500);console.log((await text(p)).slice(0,1500));
await p.screenshot({path:process.env.OUT+'/expert-desk.png',fullPage:true});await b.close();
