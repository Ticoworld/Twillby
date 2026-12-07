import type {Request,Response,NextFunction} from 'express';
import {timingSafeEqual} from 'node:crypto';
/** A product-origin request cannot use broad owner authority, even with a token. */
export function ownerRootBoundary(approvalOrigin:string,master:string){
 return (req:Request,res:Response,next:NextFunction)=>{
  if(req.get('origin')!==approvalOrigin)return res.status(403).json({error:'Use independent owner approval'});
  const provided=Buffer.from(req.get('authorization')?.replace(/^Bearer /,'')??''),expected=Buffer.from(master);
  if(provided.length!==expected.length||!timingSafeEqual(provided,expected))return res.status(403).json({error:'Owner permission required'});
  next();
 };
}
