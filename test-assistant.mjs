import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createApp} from './server.mjs';
import {createAssistantProvider} from './assistant-provider.mjs';

const requests=[];
const provider=createAssistantProvider({
 apiKey:'test-only-key',model:'test-model',
 fetchImpl:async(url,opts)=>{
  requests.push({url,body:JSON.parse(opts.body)});
  return {ok:true,json:async()=>({choices:[{message:{content:'Gợi ý thử nghiệm'}}]})};
 }
});
const origin='https://breathe.example';
const app=createApp({origin,assistantProvider:provider});
const send=(path,method='GET',body,cookie='',id='',source=origin)=>app.handle(new Request(origin+path,{method,body:body===undefined?undefined:JSON.stringify(body),headers:{cookie,'X-Breathe-User':id,origin:source,'Content-Type':'application/json'}}));
const chat=(u,question='Hôm nay?')=>send('/api/assistant/chat','POST',{question},u.cookie,u.id);
async function register(username,title){
 const reply=await send('/api/register','POST',{username,password:randomUUID(),invite:app.invite()});
 assert.ok(reply.ok);const u={...await reply.json(),cookie:reply.headers.get('set-cookie').split(';')[0]};
 const data={planner:{tasks:[{id:'task',title,date:'2027-01-01',note:'PRIVATE_NOTE_DO_NOT_SEND',done:false}],goals:[]},flow:{appointments:[],log:[]}};
 const saved=await send('/api/data','PUT',{revision:u.revision,data},u.cookie,u.id);
 assert.ok(saved.ok);return u;
}
try{
 const x=await register('alpha','Alpha task'),y=await register('beta','Beta task');
 assert.equal((await send('/api/assistant/chat','POST',{question:'x'})).status,401);
 assert.equal((await send('/api/assistant/chat','POST',{question:'x'},x.cookie,y.id)).status,403);
 assert.equal((await send('/api/assistant/chat','POST',{question:'x'},x.cookie,x.id,'https://evil.example')).status,403);
 assert.equal((await chat(x,'x'.repeat(1001))).status,400);
 const result=await (await chat(x)).json();
 assert.equal(result.mode,'ai');assert.equal(result.answer,'Gợi ý thử nghiệm');
 const sent=JSON.stringify(requests[0].body);
 assert.match(sent,/Alpha task/);assert.doesNotMatch(sent,/Beta task|PRIVATE_NOTE_DO_NOT_SEND|test-only-key/);
 assert.equal(requests[0].url,'https://opencode.ai/inference/openai/v1/chat/completions');
 for(let i=0;i<4;i++)assert.equal((await (await chat(x)).json()).mode,'ai');
 assert.equal((await (await chat(x)).json()).reason,'rate_limit');
 assert.equal((await (await chat(y)).json()).mode,'ai');
 assert.match(JSON.stringify(requests.at(-1).body),/Beta task/);
 assert.equal((await createAssistantProvider({apiKey:'',model:''}).ask('x',{})).reason,'not_configured');
 const unavailable=createAssistantProvider({apiKey:'test',model:'test',fetchImpl:async()=>{throw new Error('secret error')}});
 assert.deepEqual(await unavailable.ask('x',{}),{mode:'local',reason:'unavailable',answer:null});
 console.log('PASS · session, CSRF, scope, no secret fields, rate limit, provider fallback');
}finally{app.close();}
