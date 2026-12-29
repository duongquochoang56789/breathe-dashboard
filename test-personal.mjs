import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from './server.mjs';

const origin='https://breathe.example';
const dir=await mkdtemp(join(tmpdir(),'tide-personal-'));
const dbPath=join(dir,'workspace.sqlite');
const password=randomUUID();
const suffix=randomUUID().slice(0,8);
const names=[`alice_${suffix}`,`bob_${suffix}`];

const client=app=>(path,method='GET',body,cookie='',user='')=>app.handle(new Request(origin+path,{
 method,
 body:JSON.stringify(body),
 headers:{cookie,'X-Breathe-User':user,origin,'Content-Type':'application/json'}
}));

async function register(send,app,username){
 const r=await send('/api/register','POST',{invite:app.invite(),username,password});
 assert.equal(r.status,200);
 const header=r.headers.get('set-cookie');
 assert.match(header,/HttpOnly/);
 return {...await r.json(),cookie:header.split(';')[0]};
}

async function login(send,username){
 const r=await send('/api/login','POST',{username,password});
 assert.equal(r.status,200);
 return r.headers.get('set-cookie').split(';')[0];
}

const aData={
 planner:{
  profile:{address:'Anh',role:'designer',interest:'music',priority:'balance',focusTime:'08:00',focusMinutes:45},
  displayName:'Alice Test',
  goals:[{id:'g1',title:'read more'}],
  tasks:[{id:'t1',title:'alice task',done:false}],
  moods:{},vision:[],habits:[]
 },
 flow:{assistantJobs:[{id:'j1',title:'draft notes',status:'done'}],log:[],minutes:25,left:1500,until:0,task:'alice task'}
};
const bData={
 planner:{
  profile:{address:'Chị',role:'engineer',interest:'art',priority:'work',focusTime:'17:00',focusMinutes:25},
  displayName:'Bob Test',
  goals:[{id:'g2',title:'ship project'}],
  tasks:[{id:'t2',title:'bob task',done:false}],
  moods:{},vision:[],habits:[]
 },
 flow:{assistantJobs:[{id:'j2',title:'review',status:'queued'}],log:[],minutes:15,left:900,until:0,task:'bob task'}
};

let first=createApp({origin,dbPath});
let second;
try{
 const send=client(first);
 const a=await register(send,first,names[0]);
 const b=await register(send,first,names[1]);
 assert.notEqual(a.id,b.id);

 assert.equal((await send('/api/data','PUT',{revision:0,data:aData},a.cookie,a.id)).status,200);
 assert.equal((await send('/api/data','PUT',{revision:0,data:bData},b.cookie,b.id)).status,200);

 assert.equal((await send('/api/data','PUT',{revision:0,data:bData},a.cookie,a.id)).status,409);
 assert.equal((await send('/api/data','PUT',{revision:1,data:bData},a.cookie,b.id)).status,403);
 assert.equal((await send('/api/data','PUT',{revision:1,data:bData},a.cookie,randomUUID())).status,403);
 assert.equal((await send('/api/data','PUT',{revision:1,data:aData},b.cookie,a.id)).status,403);

 const aMe=await (await send('/api/me','GET',undefined,a.cookie)).json();
 const bMe=await (await send('/api/me','GET',undefined,b.cookie)).json();
 assert.equal(aMe.revision,1);
 assert.equal(bMe.revision,1);
 assert.deepEqual(aMe.data,aData);
 assert.deepEqual(bMe.data,bData);
 assert.equal(aMe.data.planner.displayName,'Alice Test');
 assert.equal(aMe.data.planner.profile.focusMinutes,45);
 assert.equal(bMe.data.planner.displayName,'Bob Test');
 assert.equal(bMe.data.flow.assistantJobs[0].id,'j2');
 assert.notDeepEqual(aMe.data.planner.tasks,bMe.data.planner.tasks);
 first.close();
 first=null;

 second=createApp({origin,dbPath});
 const send2=client(second);
 const aCookie=await login(send2,names[0]);
 const bCookie=await login(send2,names[1]);
 const aAfter=await (await send2('/api/me','GET',undefined,aCookie)).json();
 const bAfter=await (await send2('/api/me','GET',undefined,bCookie)).json();
 assert.equal(aAfter.revision,1);
 assert.deepEqual(aAfter.data,aData);
 assert.deepEqual(bAfter.data,bData);
 assert.equal((await send2('/api/data','PUT',{revision:1,data:aData},aCookie,b.id)).status,403);
 assert.equal((await send2('/api/data','PUT',{revision:1,data:aData},bCookie,a.id)).status,403);

 const revoked=second.revokeUser(names[0]);
 assert.ok(revoked.sessionsRevoked>=1);
 assert.equal((await send2('/api/me','GET',undefined,aCookie)).status,401);
 assert.equal((await send2('/api/data','PUT',{revision:1,data:aData},aCookie,a.id)).status,401);
 assert.equal((await send2('/api/login','POST',{username:names[0],password})).status,200); // revoke invalidates existing sessions, not the account
 assert.equal((await send2('/api/me','GET',undefined,bCookie)).status,200);

 console.log('PASS · personal profile/goals/tasks/jobs, two-user isolation, stale user header, restart reload, revoke');
}finally{
 first?.close();
 second?.close();
 await rm(dir,{recursive:true,force:true});
}
