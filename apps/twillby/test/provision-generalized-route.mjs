// One fresh private route between retained devnet identities. Never retries open.
import assert from 'node:assert/strict';
import {readFileSync,openSync,closeSync,writeFileSync,existsSync} from 'node:fs';
const genesis='0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19',root='//wsl.localhost/Ubuntu/home/timot/twillby-work/';
const observer=readFileSync(root+'tw-wo004-authority/secrets/observer.biscuit','utf8').trim(),operator=readFileSync(root+'tw-wo004-owner/channel-operator-005a-r1.biscuit','utf8').trim();
async function rpc(port,method,params=[],admin=false){const response=await fetch('http://127.0.0.1:'+port,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+(admin?operator:observer)},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(20000)});const result=await response.json();if(result.error)throw Error(method+' rejected '+result.error.code);return result.result;}
const path='../../.runtime/transactions/TW-WO-005A-organizer-two-provider-b-opening-r2.json',left=await rpc(18316,'node_info'),right=await rpc(18415,'node_info');assert.equal(left.chain_hash,genesis);assert.equal(right.chain_hash,genesis);
const channels=async(port,key)=>(await rpc(port,'list_channels',[{include_closed:true}])).channels.filter(c=>c.pubkey===key);
const l=await channels(18316,right.pubkey),r=await channels(18415,left.pubkey);
if(process.argv.includes('--inspect')){console.log(JSON.stringify({left:l,right:r}));process.exit(0);}
if(!process.argv.includes('--open-fresh-isolated-devnet-route'))throw Error('Explicit devnet opening required');
assert.equal(l.length,0);assert.equal(r.length,0);
const capacities={};for(const [label,node]of [['sender',left],['receiver',right]]){const cells=await rpc(8114,'get_cells',[{script:node.default_funding_lock_script,script_type:'lock',script_search_mode:'exact'},'asc','0x64']);capacities[label]=cells.objects.reduce((sum,c)=>sum+BigInt(c.output.capacity),0n).toString();assert.ok(BigInt(capacities[label])>=20000000000n);}
const previous=JSON.parse(readFileSync('../../.runtime/transactions/TW-WO-005A-organizer-two-provider-b-opening-r1.json','utf8'));assert.equal(previous.state,'claimed');
closeSync(openSync(path,'wx',0o600));const record={network:'isolated-devnet',sender:left.pubkey,receiver:right.pubkey,beforeOnchainShannons:capacities,fundingEachShannons:'20000000000',state:'claimed',startedAt:new Date().toISOString(),priorAttempt:{state:previous.state,openingNotClaimed:true,bothPeersHaveNoRoute:true,connectionRejected:'Unauthorized'}};const save=()=>writeFileSync(path,JSON.stringify(record,null,2)+'\n');save();
await rpc(18316,'connect_peer',[{address:right.addresses[0]}],true);record.state='opening-dispatch-claimed';save();
try{record.result=await rpc(18316,'open_channel',[{pubkey:right.pubkey,funding_amount:'0x4a817c800',public:false}],true);record.state='acknowledged';}catch(error){record.state='ambiguous';record.error=error.message;}save();console.log(JSON.stringify(record));
