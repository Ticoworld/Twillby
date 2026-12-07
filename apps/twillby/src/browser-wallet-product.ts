import {readFileSync} from 'node:fs';import express from 'express';import type {Pool} from 'pg';
import {WalletAdmissionIssuer} from './hosted-wallet-admission.js';import {connectBrowserWallet} from './hosted-wallet-enrollment.js';
import type {AccountNetwork} from './member-account-engine.js';
export type BrowserWalletConfig={walletOrigin:string;brokerReceiptKey:string;lspKey:string;admissionKeyFile:string;viewEndpoint?:string;viewKeyFile?:string};
export function browserWalletProduct(pool:Pool,config:BrowserWalletConfig,origin:string,network:AccountNetwork){
 const issuer=new WalletAdmissionIssuer(Buffer.from(readFileSync(config.admissionKeyFile,'utf8').trim(),'base64'),origin,config.walletOrigin,network);
 if(!/^[A-Za-z0-9_-]{59}$/.test(config.brokerReceiptKey)||!/^(02|03)[0-9a-f]{64}$/.test(config.lspKey))throw Error('Verified browser wallet broker identity required');
 const router=express.Router();const member=(req:express.Request)=>{const id=(req as express.Request&{userId?:string}).userId;if(!id)throw Error('Authenticated member required');return id;};
 router.get('/settings',(_req,res)=>res.json({enabled:true,walletOrigin:config.walletOrigin,network,custody:'Browser-held signing state; separate Hosted LSP transport. Back up active channel state, not only the root key.'}));
 router.post('/admission',async(req,res)=>{try{const memberId=member(req);if((await pool.query('SELECT id FROM member_payment_accounts WHERE member_id=$1 AND network=$2 AND superseded_at IS NULL',[memberId,network])).rowCount)throw Error('Retain connected identity');const issued=issuer.issue(memberId,req.body);await pool.query('INSERT INTO browser_product_admissions(id,member_id,admission) VALUES($1,$2,$3)',[issued.admission.id,memberId,JSON.stringify(issued.admission)]);return res.json(issued);}catch{return res.status(400).json({error:'Browser account admission rejected'});}});
 router.post('/connect',async(req,res)=>{try{return res.json(await connectBrowserWallet(pool,issuer,config.brokerReceiptKey,config.lspKey,member(req),req.body.receipt,req.body.memberSignature));}catch{return res.status(409).json({error:'Browser account binding rejected; retain the original account identity'});}});
 return router;
}
