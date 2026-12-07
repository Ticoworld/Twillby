import {publicIngress} from './public-ingress.js';import {testNetwork,allowTestDeployment} from './test-network.js';import {readFileSync} from 'node:fs';
const network=testNetwork(process.env.TWILLBY_INGRESS_NETWORK);if(network.code!=='pudge-testnet')throw Error('Public ingress requires Pudge');allowTestDeployment(network,{...process.env,NODE_ENV:'production'});
const port=Number(process.env.TWILLBY_INGRESS_PORT);if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Explicit private ingress port required');
const options={origin:process.env.TWILLBY_ORIGIN!,application:process.env.TWILLBY_INGRESS_APPLICATION!,webhooks:process.env.TWILLBY_INGRESS_WEBHOOKS_FILE?JSON.parse(readFileSync(process.env.TWILLBY_INGRESS_WEBHOOKS_FILE,'utf8')):{}};
const app=publicIngress(options);
const readiness=await fetch(new URL('/api/public-readiness',options.application),{signal:AbortSignal.timeout(5000),redirect:'error'}).then(r=>r.json());
if(readiness.publicAccess!==true||readiness.runtimeVerified!==true||readiness.origin!==options.origin||readiness.network!==network.code||readiness.genesis!==network.genesis||readiness.remoteOwnerApproval!==false)throw Error('Application public Pudge boundary is not ready');
app.listen(port,'127.0.0.1',()=>console.info('Restricted public-testnet application ingress ready'));
