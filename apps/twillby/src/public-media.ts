/** Public preview supports the selected LiveKit Cloud boundary only. Operator
 * configuration supplies the URL; a browser cannot choose a credential target. */
export async function publicMediaReady(url:string,checkCredentials:()=>Promise<unknown>):Promise<boolean>{
 try{const u=new URL(url);if(u.protocol!=='wss:'||!/^[a-z0-9-]+\.livekit\.cloud$/i.test(u.hostname)||u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash)return false;await checkCredentials();return true;}catch{return false;}
}
