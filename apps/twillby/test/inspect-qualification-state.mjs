import pg from 'pg';
const env=process.env;
if(env.TWILLBY_TEST_DATABASE!=='1'||env.NODE_ENV==='production'||env.PGHOST!=='127.0.0.1'||env.PGPORT!=='55433'||env.PGDATABASE!=='twillby_test'||env.PGUSER!=='twillby_app'){
 console.error('Refusing qualification-state inspection outside the isolated loopback product database.');process.exit(2);
}
const product=new pg.Pool({max:1});
const provider=new pg.Pool({host:env.PGHOST,port:Number(env.PGPORT),user:env.PGUSER,password:env.PGPASSWORD,database:'twillby_provider_test',max:1});
try{
 const identity=(await product.query("SELECT current_database() AS database,current_user AS role,inet_server_addr()::text AS address,inet_server_port() AS port,(SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AS superuser")).rows[0];
 if(identity.database!=='twillby_test'||identity.superuser)throw Error('Unexpected qualification database identity');
 const orders=(await product.query("SELECT state,count(*)::text AS count FROM orders GROUP BY state ORDER BY state")).rows;
 const accounting=(await product.query("SELECT COALESCE(sum(allocation),0)::text AS allocation,COALESCE(sum(reserved),0)::text AS reserved,COALESCE(sum(spent),0)::text AS spent,COALESCE(sum(task_reserved),0)::text AS taskReserved FROM programmes")).rows[0];
 const attempts=(await product.query('SELECT count(*)::text AS count FROM payment_attempts')).rows[0].count;
  const records=(await product.query("SELECT (SELECT count(*) FROM users)::text AS users,(SELECT count(*) FROM communities)::text AS communities,(SELECT count(*) FROM memberships)::text AS memberships,(SELECT count(*) FROM programmes)::text AS programmes,(SELECT count(*) FROM passes)::text AS passes,(SELECT count(*) FROM orders)::text AS orders,(SELECT count(*) FROM payment_attempts)::text AS paymentAttempts")).rows[0];
 const providerIdentity=(await provider.query('SELECT current_database() AS database')).rows[0];
 if(providerIdentity.database!=='twillby_provider_test')throw Error('Unexpected provider test database identity');
 const providerOrders=(await provider.query('SELECT state,count(*)::text AS count FROM provider_orders GROUP BY state ORDER BY state')).rows;
  console.log(JSON.stringify({product:{database:identity.database,role:identity.role,roleIsSuperuser:identity.superuser,serverAddress:identity.address,serverPort:identity.port,recordCounts:records,ordersByState:orders,paymentAttempts:attempts,programmeAccounting:accounting},provider:{database:providerIdentity.database,ordersByState:providerOrders}}));
}catch{console.error('Qualification-state inspection failed; database details are suppressed.');process.exitCode=1;}
finally{await Promise.all([product.end(),provider.end()]);}
