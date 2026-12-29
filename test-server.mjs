import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createApp} from './server.mjs';
const origin='https://breathe.example',app=createApp({origin});
const send=(path,method='GET',body,cookie='',user='',source=origin)=>app.handle(new Request(origin+path,{method,body:JSON.stringify(body),headers:{cookie,'X-Breathe-User':user,origin:source,'Content-Type':'application/json'}}));
const password=randomUUID();
try{
assert.equal((await send('/api/me')).status,401);
assert.equal((await send('/api/register','POST',{},'','','https://other.example')).status,403);
assert.equal((await send('/data/workspace.sqlite')).status,404);
assert.equal((await send('/auth.mjs')).status,404);
assert.ok((await (await send('/')).text()).includes('data-server="yes"'));
const js=await (await send('/app.js')).text();assert(!js.includes('const demoTasks ='));new Function(js);
const a=app.invite(),b=app.invite();
async function register(invite,username){
 const r=await send('/api/register','POST',{invite,username,password});
 assert(r.ok,'registration '+r.status);
 const header=r.headers.get('set-cookie');
 assert.match(header,/HttpOnly/);assert.match(header,/Secure/);
 const u=await r.json();assert.equal(u.data,null);
 return {...u,cookie:header.split(';')[0]}
}
const x=await register(a,'uyen'),y=await register(b,'minh');
assert.notEqual(x.id,y.id);
assert(!(await send('/api/register','POST',{invite:a,username:'other',password})).ok);
const data={planner:{tasks:[{title:'việc riêng'}],moods:{},goals:[],vision:[],habits:[]},flow:{log:[],minutes:25,left:1500,until:0,task:''}};
const save=(cookie,id)=>send('/api/data','PUT',{revision:0,data},cookie,id);
assert.equal((await save(y.cookie,x.id)).status,403);
assert.equal((await save(x.cookie,x.id)).status,200);
assert.equal((await save(x.cookie,x.id)).status,409);
assert.equal((await (await send('/api/me','GET',undefined,y.cookie)).json()).data,null);
assert((await send('/api/logout','POST',{},x.cookie)).ok);
assert.equal((await send('/api/me','GET',undefined,x.cookie)).status,401);
assert(!(await send('/api/login','POST',{username:'uyen',password:randomUUID()})).ok);
const result=await send('/api/login','POST',{username:'uyen',password});
assert.deepEqual((await result.json()).data,data);
console.log('PASS · 2 users, isolated data, invitation, session, login, logout, cross-origin, stale tab, protected files')
}finally{app.close()}
