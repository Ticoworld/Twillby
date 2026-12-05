import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

/** Serializes reservations on programme and pass rows; never calls a payment network inside the transaction. */
export async function reserve(pool: Pool, memberId: string, passId: string, offeringId: string, key: string) {
  if (!key || key.length > 128) throw new Error('Invalid idempotency key');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query('SELECT * FROM orders WHERE member_id=$1 AND idempotency_key=$2', [memberId,key]);
    if (existing.rowCount) {
      const order = existing.rows[0];
      if (order.pass_id !== passId || order.offering_id !== offeringId) throw new Error('Idempotency key already used for a different request');
      await client.query('COMMIT'); return order;
    }
    const result = await client.query(`SELECT p.id AS pass_id,p.programme_id,p.member_id,p.offering_id,p.destination AS pass_destination,p.asset AS pass_asset,p.max_price,p.spending_limit,p.reserved AS pass_reserved,p.spent AS pass_spent,p.expires_at,p.revoked_at,pr.community_id,pr.status,pr.allocation,pr.reserved AS programme_reserved,pr.spent AS programme_spent,o.destination,o.asset,o.price,o.active FROM passes p JOIN programmes pr ON pr.id=p.programme_id JOIN offerings o ON o.id=p.offering_id JOIN programme_offerings po ON po.programme_id=pr.id AND po.offering_id=o.id JOIN memberships m ON m.community_id=pr.community_id AND m.user_id=p.member_id WHERE p.id=$1 AND p.member_id=$2 AND o.id=$3 FOR UPDATE OF pr,p`,[passId,memberId,offeringId]);
    if (!result.rowCount) throw new Error('Pass or approved offering not found');
    const x=result.rows[0], amount=BigInt(x.price);
    if (x.status !== 'published' || !x.active || x.revoked_at || new Date(x.expires_at).getTime() <= Date.now() || x.destination !== x.pass_destination || x.asset !== x.pass_asset || amount > BigInt(x.max_price)) throw new Error('Pass is not valid for this service');
    if (amount + BigInt(x.pass_reserved) + BigInt(x.pass_spent) > BigInt(x.spending_limit) || amount + BigInt(x.programme_reserved) + BigInt(x.programme_spent) > BigInt(x.allocation)) throw new Error('Sponsored limit exceeded');
    // Recheck after row locks: a simultaneous request may have inserted the same key.
    const duplicate=await client.query('SELECT * FROM orders WHERE member_id=$1 AND idempotency_key=$2',[memberId,key]);
    if (duplicate.rowCount) { const o=duplicate.rows[0]; if(o.pass_id!==passId || o.offering_id!==offeringId) throw new Error('Idempotency key already used for a different request'); await client.query('COMMIT'); return o; }
    await client.query('UPDATE programmes SET reserved=reserved+$1 WHERE id=$2',[x.price,x.programme_id]);
    await client.query('UPDATE passes SET reserved=reserved+$1 WHERE id=$2',[x.price,passId]);
    const order=await client.query(`INSERT INTO orders(id,programme_id,pass_id,member_id,offering_id,idempotency_key,amount,state) VALUES($1,$2,$3,$4,$5,$6,$7,'reserved') RETURNING *`,[randomUUID(),x.programme_id,passId,memberId,offeringId,key,x.price]);
    await client.query('COMMIT'); return order.rows[0];
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}
