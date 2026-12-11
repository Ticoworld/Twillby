// Serves this checkout's built UI (dist) on one port and forwards /api to a running backend, so a frontend build can be
// reviewed against the isolated review stack without restarting it.  node test/frontend-proxy.mjs [port] [backend]
import http from 'node:http';
import https from 'node:https';
import {readFile} from 'node:fs/promises';
import {extname, join} from 'node:path';
const port=Number(process.argv[2]??18967),backend=new URL(process.argv[3]??'http://127.0.0.1:18963'),root=join(process.cwd(),'dist');
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.json':'application/json','.webmanifest':'application/manifest+json','.wasm':'application/wasm'};
http.createServer(async(req,res)=>{
 if(req.url.startsWith('/api/')){
  const headers={...req.headers,host:backend.host};if(headers.origin)headers.origin=backend.origin;
  const up=(backend.protocol==='https:'?https:http).request({host:backend.hostname,port:backend.port||(backend.protocol==='https:'?443:80),servername:backend.hostname,path:req.url,method:req.method,headers},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res);});
  up.on('error',()=>{res.writeHead(502);res.end('{"error":"backend unavailable"}');});req.pipe(up);return;
 }
 const path=new URL(req.url,'http://x').pathname;
 try{const file=join(root,path==='/'||path.startsWith('/app')?'index.html':path);const body=await readFile(file);res.writeHead(200,{'Content-Type':types[extname(file)]??'application/octet-stream'});res.end(body);}
 catch{res.writeHead(404);res.end('not found');}
}).listen(port,'127.0.0.1',()=>console.log('frontend on http://127.0.0.1:'+port+' -> '+backend.origin));
