import type {Db} from 'pg-boss';
import type {Pool,PoolClient,QueryResult} from 'pg';

export function queueDatabase(connection:Pick<Pool|PoolClient,'query'>):Db{
 return {executeSql:async(text,values=[])=>{
  const result=await connection.query(text,values) as QueryResult|QueryResult[];
  // pg-boss maintenance inspects rows from each statement, including the advisory-lock SELECT.
  return {rows:Array.isArray(result)?result.flatMap(statement=>statement.rows):result.rows};
 }};
}
