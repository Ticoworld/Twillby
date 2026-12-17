// Seal existing receipts/screenshots only. Never dispatches or repeats qualification.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync,copyFileSync,constants} from 'node:fs';
import {execFileSync} from 'node:child_process';
const dir='../../docs/evidence/',journey=JSON.parse(readFileSync(dir+'receipts/payout-safety-personal-commerce-devnet-r1.json','utf8')),audit=JSON.parse(readFileSync(dir+'receipts/payout-safety-personal-commerce-audit-r1.json','utf8'));
assert.equal(audit.state,'verified');assert.equal(audit.totalSpentShannons,'600000');assert.equal(audit.feesShannons,'0');assert.equal(journey.after.balances.owner.localShannons,audit.native.owner.local);assert.deepEqual(journey.before.programme,journey.after.programme);assert.equal(journey.localStopOutage.ownerConsentRejected,409);assert.ok(journey.localStopOutage.blockedRequests>0);assert.equal(journey.localStopOutage.activeConsentStatus,200);assert.equal(journey.localStopOutage.revokedBeforeLeaseExpiry,true);assert.ok(new Set(journey.checks).size>=8);
const files=['receipts/payout-safety-personal-commerce-devnet-r1.json','receipts/payout-safety-personal-commerce-audit-r1.json','receipts/payout-safety-pudge-transport-after-relay-reload-r1.json',...new Set(journey.screenshots.map(p=>p.replace('../../docs/evidence/','')))];
const record={checkpoint:'TW-WO-004-PERSONAL-COMMERCE-r1',state:'complete-within-disclosed-isolated-devnet-boundary',completedAt:new Date().toISOString(),clientTimezone:'Africa/Lagos',baseline:'db1528e6c30872cc1c6e1c2b575d8646968c1d74',network:'isolated-devnet',successfulNativePayments:5,cancelledFundedHolds:1,personalExpenditureShannons:audit.totalSpentShannons,routingFeesShannons:audit.feesShannons,communitySpendingChanged:false,overallSpecComplete:false,limitations:['Operator-run bootstrapped native account, not browser-held or separately isolated wallet approval','New account receiving and exit unqualified','Natural funded-TLC expiry and actual lost dispatch acknowledgement unqualified','Generic remote provider connectivity and public Pudge deployment incomplete','No real pilot or scale/capital-efficiency savings claim'],artifacts:files.map(path=>({path,sha256:createHash('sha256').update(readFileSync(dir+path)).digest('hex')}))};
const target=dir+'receipts/payout-safety-personal-commerce-checkpoint-r1.json';let flag='wx';
if(process.argv.includes('--replace-uncommitted-draft')&&existsSync(target)){
 let committed=false;try{execFileSync('git',['cat-file','-e','HEAD:docs/evidence/receipts/payout-safety-personal-commerce-checkpoint-r1.json'],{stdio:'ignore'});committed=true;}catch{}
 if(committed)throw Error('A committed checkpoint seal must never be replaced');
 copyFileSync(target,'../../.runtime/transactions/TW-WO-004-personal-checkpoint-uncommitted-draft-r1.json',constants.COPYFILE_EXCL);flag='w';
}
writeFileSync(target,JSON.stringify(record,null,2)+'\n',{flag});console.log(JSON.stringify({checkpoint:record.checkpoint,state:record.state,artifacts:record.artifacts.length}));
