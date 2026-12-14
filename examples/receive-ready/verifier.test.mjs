import assert from 'node:assert/strict';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {openVerifier} from './verifier.mjs';

test('a restart reconciles the original dispatch and milestone while rejecting a substituted invoice', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'receive-ready-'));
  const verifierNode = '02' + '1'.repeat(64);
  const customerNode = '03' + '2'.repeat(64);
  const outboundHash = '0x' + 'a'.repeat(64);
  const inboundHash = '0x' + 'b'.repeat(64);
  let sent = 0;
  let inboundSettled = false;
  let outboundSettled = false;
  let challenge;
  let callback;
  const invoice = (payee, payment_hash) => ({invoice: {
    amount: '0xa', currency: 'Fibt', signature: 'fixture',
    data: {timestamp: Date.now(), payment_hash, attrs: [
      {description: challenge}, {payee_public_key: payee}, {expiry_time: '0x258'},
    ]},
  }});
  const rpc = async (method, [request] = []) => {
    switch (method) {
      case 'node_info':
        return {pubkey: verifierNode, chain_hash: '0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606'};
      case 'new_invoice':
        challenge = request.description;
        return {invoice_address: 'fibt-outbound'};
      case 'parse_invoice':
        if (request.invoice === 'fibt-other') return invoice(verifierNode, inboundHash);
        if (request.invoice === 'fibt-inbound') return invoice(customerNode, inboundHash);
        return invoice(verifierNode, outboundHash);
      case 'get_invoice':
        return {status: outboundSettled ? 'Paid' : 'Open'};
      case 'list_channels':
        return {channels: [{state: {state_name: 'ChannelReady'}}]};
      case 'send_payment':
        sent++;
        throw Error('Fixture simulates losing the acknowledgement');
      case 'get_payment':
        if (!sent) throw Object.assign(Error(), {code: 'payment_not_found'});
        return {payment_hash: inboundHash, status: inboundSettled ? 'Success' : 'Inflight', fee: '0x0'};
      default:
        assert.fail(method);
    }
  };
  const sponsor = async (path, request) => {
    if (path === 'handoff/status') return {accepted: true, case_id: 'case'};
    assert.equal(path, 'handoff/milestone');
    if (callback) assert.deepEqual(request, callback);
    callback = request;
    return {case_id: 'case', event_id: request.eventId, evidence: request.evidence};
  };
  const open = () => openVerifier({rpc, sponsor, database: join(dir, 'state.sqlite'), settings: {
    outboundAmount: '10', inboundAmount: '10', maxFee: '0', issue: 'Test', invoiceSeconds: 600,
  }});
  let verifier;
  try {
    verifier = await open();
    const {requestKey} = await verifier.start(customerNode);
    await assert.rejects(verifier.verify(requestKey, 'fibt-inbound'), {code: 'outbound_payment_pending'});
    outboundSettled = true;
    await assert.rejects(verifier.verify(requestKey, 'fibt-other'), {code: 'unrelated_invoice'});
    const attempts = await Promise.allSettled([
      verifier.verify(requestKey, 'fibt-inbound'), verifier.verify(requestKey, 'fibt-inbound'),
    ]);
    assert.ok(attempts.every(attempt => attempt.reason?.code === 'payment_pending'));
    assert.equal(sent, 1);
    assert.equal(callback, undefined);
    verifier.close();
    verifier = await open();
    inboundSettled = true;
    const receipt = await verifier.verify(requestKey);
    assert.deepEqual(await verifier.verify(requestKey), receipt);
    assert.equal(sent, 1);
    assert.equal(JSON.parse(callback.evidence).inboundHash, inboundHash);
  } finally {
    verifier?.close();
    await rm(dir, {recursive: true, force: true});
  }
});

test('a case opened for help before any invoice becomes the check case, with the same identity and text', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'receive-ready-'));
  const verifierNode = '02' + '1'.repeat(64), customerNode = '03' + '2'.repeat(64), sessions = [];
  let challenge, invoices = 0;
  const rpc = async (method, [request] = []) => {
    if (method === 'node_info') return {pubkey: verifierNode, chain_hash: '0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606'};
    if (method === 'new_invoice') { invoices++; challenge = request.description; return {invoice_address: 'fibt-outbound'}; }
    if (method === 'parse_invoice') return {invoice: {amount: '0xa', currency: 'Fibt', signature: 'fixture', data: {timestamp: Date.now(), payment_hash: '0x' + 'a'.repeat(64),
      attrs: [{description: challenge}, {payee_public_key: verifierNode}, {expiry_time: '0x258'}]}}};
    assert.fail(method);
  };
  const sponsor = async (path, request) => { assert.equal(path, 'session'); sessions.push(request); return {caseId: 'case', url: 'https://example.test/#handoff=x'}; };
  const verifier = await openVerifier({rpc, sponsor, database: join(dir, 'state.sqlite'), settings: {outboundAmount: '10', inboundAmount: '10', maxFee: '0', issue: 'Test', invoiceSeconds: 600}});
  try {
    const help = await verifier.assist('visitor', {details: 'stuck at funding'});
    assert.equal(invoices, 0, 'help creates no invoice');
    await verifier.assist('visitor', {requestKey: help.requestKey, details: 'something else'});
    const {requestKey} = await verifier.start(customerNode, {requestKey: help.requestKey});
    assert.equal(requestKey, help.requestKey);
    await verifier.handoff(requestKey, {details: 'a later summary'});
    assert.equal(new Set(sessions.map(x => x.subject + x.issue + x.requestKey)).size, 1);
    await assert.rejects(verifier.start(customerNode, {requestKey}), {code: 'unknown_case'});
    await assert.rejects(verifier.assist('visitor', {requestKey: 'unknown'}), {code: 'unknown_case'});
  } finally {
    verifier.close();
    await rm(dir, {recursive: true, force: true});
  }
});
