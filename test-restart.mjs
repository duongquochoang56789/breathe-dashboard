import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from './server.mjs';

const origin='https://breathe.example';
const dir=await mkdtemp(join(tmpdir(),'tide-restart-'));
const dbPath=join(dir,'workspace.sqlite');
const password=randomUUID();

function client(app){
 return (path,method='GET',body,cookie='',user='')=>app.handle(new Request(origin+path,{
  method,
  body:JSON.stringify(body),
  headers:{cookie,'X-Breathe-User':user,origin,'Content-Type':'application/json'}
 }));
}

async function register(send,app,username){
 const r=await send('/api/register','POST',{invite:app.invite(),username,password});
 assert.equal(r.status,200);
 const header=r.headers.get('set-cookie');
 assert.match(header,/HttpOnly/);
 const account=await r.json();
 return {...account,cookie:header.split(';')[0]};
}

async function login(send,username){
 const r=await send('/api/login','POST',{username,password});
 assert.equal(r.status,200);
 return r.headers.get('set-cookie').split(';')[0];
}

const taskData=title=>({
 planner:{tasks:[{title}],moods:{},goals:[],vision:[],habits:[]},
 flow:{log:[],minutes:25,left:1500,until:0,task:title}
});

let first=createApp({origin,dbPath});
let second;
try{
 const send=client(first);
 const a=await register(send,first,'restartalice');
 const b=await register(send,first,'restartbob');
 assert.notEqual(a.id,b.id);

 const aData=taskData('alice task');
 const bData=taskData('bob task');
 assert.equal((await send('/api/data','PUT',{revision:0,data:aData},a.cookie,a.id)).status,200);
 assert.equal((await send('/api/data','PUT',{revision:0,data:bData},b.cookie,b.id)).status,200);
 assert.equal((await send('/api/data','PUT',{revision:0,data:aData},a.cookie,a.id)).status,409);
 assert.equal((await send('/api/data','PUT',{revision:1,data:bData},a.cookie,b.id)).status,403);

 assert.deepEqual((await (await send('/api/me','GET',undefined,a.cookie)).json()).data,aData);
 assert.deepEqual((await (await send('/api/me','GET',undefined,b.cookie)).json()).data,bData);

 assert.equal((await send('/api/logout','POST',{},a.cookie)).status,200);
 assert.equal((await send('/api/me','GET',undefined,a.cookie)).status,401);
 first.close();
 first=null;

 second=createApp({origin,dbPath});
 const send2=client(second);
 assert.equal((await send2('/api/me','GET',undefined,a.cookie)).status,401);

 const aCookie=await login(send2,'restartalice');
 const bCookie=await login(send2,'restartbob');
 const aAfter=await (await send2('/api/me','GET',undefined,aCookie)).json();
 const bAfter=await (await send2('/api/me','GET',undefined,bCookie)).json();
 assert.equal(aAfter.revision,1);
 assert.equal(bAfter.revision,1);
 assert.deepEqual(aAfter.data,aData);
 assert.deepEqual(bAfter.data,bData);

 assert.equal((await send2('/api/data','PUT',{revision:0,data:bData},aCookie,a.id)).status,409);
 assert.equal((await send2('/api/data','PUT',{revision:1,data:{...aData,flow:{...aData.flow,left:777}}},aCookie,a.id)).status,200);
 const bUnchanged=await (await send2('/api/me','GET',undefined,bCookie)).json();
 assert.deepEqual(bUnchanged.data,bData);
 assert.equal(bUnchanged.data.flow.left,1500);

 assert.equal((await send2('/api/logout','POST',{},aCookie)).status,200);
 assert.equal((await send2('/api/me','GET',undefined,aCookie)).status,401);
 assert.equal((await send2('/api/me','GET',undefined,bCookie)).status,200);

 console.log('PASS · restart persistence, two-user task/timer isolation, login, stale revision, logout');
}finally{
 first?.close();
 second?.close();
 await rm(dir,{recursive:true,force:true});
}
