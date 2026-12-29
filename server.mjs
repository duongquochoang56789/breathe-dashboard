import {createServer} from 'node:http';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {readFile,mkdir} from 'node:fs/promises';
import {createStore} from './auth.mjs';
const cap=12*1024*1024;
const types={js:'text/javascript; charset=utf-8',html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',ttf:'font/ttf',jpg:'image/jpeg',png:'image/png',txt:'text/plain'};
const error=(status,message)=>Response.json({error:message},{status});
export function createApp({dbPath=':memory:',origin='http://127.0.0.1:4173'}={}){
 const store=createStore(dbPath);
 async function handle(req){
 const url=new URL(req.url),path=url.pathname;
 if(url.origin!==origin)return error(403,'Địa chỉ không hợp lệ.');
 if(path.startsWith('/api/')){
 if(req.method!=='GET'){
 if(req.headers.get('origin')!==origin)return error(403,'Sai nguồn gửi.');
 if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return error(415,'Cần dữ liệu JSON.');
 if(+req.headers.get('content-length')>cap)return error(413,'Dữ liệu quá lớn.')
 }
 return store.handle(req);
 }
 if(req.method!=='GET')return error(405,'Chỉ hỗ trợ GET.');
 const file=path==='/'?'index.html':path.slice(1),type=types[file.split('.').pop()];
 if(!type||!/^(assets\/)?[a-zA-Z0-9_-]+\.[a-z]+$/.test(file))return error(404,'Không tìm thấy.');
 try{
 let data=await readFile(new URL('./public/'+file,import.meta.url));
 if(file==='app.js')data=data.toString().replace(/function seed\(\) \{[\s\S]*?function loadState\(\)/,'function seed(){return blankState()}\nfunction loadState()');
 if(file==='studio.js')data=data.toString().replace(/<a class="nct-fav".*?<\/a>/g,'');
 return new Response(data,{headers:{'Content-Type':type,'Cache-Control':'no-cache'}})
 }catch{return error(404,'Không tìm thấy.')}
 }
 return {handle,invite:store.invite,close:store.close}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 process.umask(0o077);
 const port=Number(process.env.PORT||4173),origin=new URL(process.env.PUBLIC_ORIGIN||'http://127.0.0.1:'+port).origin;
 const dir=new URL('./data/',import.meta.url);
 await mkdir(dir,{recursive:true,mode:0o700});
 const app=createApp({origin,dbPath:fileURLToPath(new URL('workspace.sqlite',dir))});
 if(process.argv[2]==='invite'){console.log(app.invite());app.close()}
 else{
 const server=createServer(async(req,res)=>{
 try{
 if(req.headers.host!==new URL(origin).host){res.writeHead(403);res.end();return}
 let size=0,chunks=[];
 for await(const chunk of req){size+=chunk.length;if(size>cap){res.writeHead(413,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'Tối đa 12 MB.'}));return}chunks.push(chunk)}
 const r=await app.handle(new Request(origin+req.url,{method:req.method,headers:req.headers,body:size?Buffer.concat(chunks):undefined}));
 res.writeHead(r.status,{'X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Cache-Control':'no-store',...Object.fromEntries(r.headers)});
 res.end(Buffer.from(await r.arrayBuffer()))
 }catch{res.writeHead(400);res.end()}
 });
  server.on('error',e=>{console.error(e.message);process.exitCode=1});
 server.listen(port,'127.0.0.1',()=>console.log('Breathe · '+origin));
 server.on('close',app.close)
 }
}
