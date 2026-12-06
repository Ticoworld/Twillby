import pg from 'pg';
if(process.env.TWILLBY_TEST_DATABASE!=='1'||process.env.PGDATABASE!=='twillby_economy_test')throw Error('Dedicated economy database required');
const product=new pg.Pool(),wallet=new pg.Pool({database:'twillby_economy_member_test'});
try{
 const productCounts=(await product.query(`SELECT (SELECT count(*) FROM users)::int AS users,(SELECT count(*) FROM orders)::int AS sponsored_orders,(SELECT count(*) FROM member_rewards)::int AS rewards,(SELECT count(*) FROM member_service_orders)::int AS personal_orders`)).rows[0];
 const walletCounts=(await wallet.query(`SELECT (SELECT count(*) FROM external_wallet_payments)::int AS payment_claims,(SELECT count(*) FROM external_wallet_closures)::int AS closure_claims`)).rows[0];
 console.log(JSON.stringify({productCounts,walletCounts}));
}finally{await product.end();await wallet.end();}
