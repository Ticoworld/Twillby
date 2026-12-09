import type {Db} from 'pg-boss';
import type {Pool,PoolClient,QueryResult} from 'pg';

export function queueDatabase(connection:Pick<Pool|PoolClient,'query'>):Db{
 return {executeSql:async(text,values=[])=>{
  const result=await connection.query(text,values) as QueryResult|QueryResult[];
  // pg-boss maintenance can wrap RETURNING in BEGIN and COMMIT.
  const data=Array.isArray(result)?result.filter(statement=>statement.fields.length>0).pop():result;
  return {rows:data?.rows??[]};
 }};
}
