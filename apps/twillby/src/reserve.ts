import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

/** Serializes reservations on programme and pass rows; never calls a payment network inside the transaction. */
export async function reserve(pool: Pool, memberId: string, passId: string, offeringId: string, key: string, maxFee: string, capacity: {available: string; reserved: string; observedAt: string}) {
  if (!key || key.length > 128) throw new Error('Invalid idempotency key');
  if (!/^[0-9]+$/.test(maxFee) || BigInt(maxFee) > 9223372036854775807n) throw new Error('Invalid fee budget');
  const observed=Date.parse(capacity.observedAt); if (!Number.isFinite(observed)||observed>Date.now()+2000||Date.now()-observed>15000||!/^[0-9]+$/.test(capacity.available)||!/^[0-9]+$/.test(capacity.reserved)) throw new Error('Treasury capacity is stale or invalid');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query('SELECT * FROM orders WHERE member_id=$1 AND idempotency_key=$2', [memberId,key]);
    if (existing.rowCount) {
      const order = existing.rows[0];
      if (order.pass_id !== passId || order.offering_id !== offeringId || order.max_fee !== BigInt(maxFee).toString()) throw new Error('Idempotency key already used for a different request');
      await client.query('COMMIT'); return order;
    }
    const result = await client.query(`SELECT p.id AS pass_id,p.programme_id,p.member_id,p.offering_id,p.destination AS pass_destination,p.asset AS pass_asset,p.max_price,p.spending_limit,p.reserved AS pass_reserved,p.spent AS pass_spent,p.expires_at,p.revoked_at,pr.community_id,pr.treasury_id,pr.status,pr.allocation,pr.reserved AS programme_reserved,pr.spent AS programme_spent,pr.task_reserved AS programme_task_reserved,o.destination,o.asset,o.price,o.active FROM passes p JOIN programmes pr ON pr.id=p.programme_id JOIN treasury_accounts t ON t.id=pr.treasury_id JOIN offerings o ON o.id=p.offering_id JOIN programme_offerings po ON po.programme_id=pr.id AND po.offering_id=o.id JOIN memberships m ON m.community_id=pr.community_id AND m.user_id=p.member_id WHERE p.id=$1 AND p.member_id=$2 AND o.id=$3 FOR UPDATE OF pr,p,t,o,m,po`,[passId,memberId,offeringId]);
    if (!result.rowCount) throw new Error('Pass or approved offering not found');
    // Recheck under locks before testing limits: an earlier identical request may have consumed the last allowance.
    const duplicate=await client.query('SELECT * FROM orders WHERE member_id=$1 AND idempotency_key=$2',[memberId,key]);
    if (duplicate.rowCount) { const o=duplicate.rows[0]; if(o.pass_id!==passId || o.offering_id!==offeringId || o.max_fee!==BigInt(maxFee).toString()) throw new Error('Idempotency key already used for a different request'); await client.query('COMMIT'); return o; }
    const x=result.rows[0], amount=BigInt(x.price);
    // Legacy orders retain their original accounting, but a new legacy order
    // cannot bypass the approved offer list for a shared allowance.
    if ((await client.query('SELECT 1 FROM customer_allowances WHERE programme_id=$1 AND member_id=$2',
      [x.programme_id,memberId])).rowCount) throw new Error('Pass is not valid for this service');
    if (x.status !== 'published' || !x.active || x.revoked_at || new Date(x.expires_at).getTime() <= Date.now() || x.destination !== x.pass_destination || x.asset !== x.pass_asset || amount > BigInt(x.max_price)) throw new Error('Pass is not valid for this service');
    if (amount + BigInt(x.pass_reserved) + BigInt(x.pass_spent) > BigInt(x.spending_limit) || amount + BigInt(maxFee) + BigInt(x.programme_reserved) + BigInt(x.programme_spent) + BigInt(x.programme_task_reserved) > BigInt(x.allocation)) throw new Error('Sponsored limit exceeded');
    const held=await client.query('SELECT COALESCE(SUM(reserved+task_reserved),0)::text AS total FROM programmes WHERE treasury_id=$1',[x.treasury_id]);
    if (BigInt(held.rows[0].total)+amount+BigInt(maxFee)>BigInt(capacity.available)+BigInt(capacity.reserved)) throw new Error('Treasury capacity exceeded');
    await client.query('UPDATE programmes SET reserved=reserved+$1 WHERE id=$2',[(amount+BigInt(maxFee)).toString(),x.programme_id]);
    await client.query('UPDATE passes SET reserved=reserved+$1 WHERE id=$2',[x.price,passId]);
    const order=await client.query(`INSERT INTO orders(id,programme_id,pass_id,member_id,offering_id,idempotency_key,amount,state,max_fee) VALUES($1,$2,$3,$4,$5,$6,$7,'reserved',$8) RETURNING *`,[randomUUID(),x.programme_id,passId,memberId,offeringId,key,x.price,maxFee]);
    await client.query('COMMIT'); return order.rows[0];
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}
