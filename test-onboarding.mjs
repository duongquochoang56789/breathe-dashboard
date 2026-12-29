import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync('./public/tide.js','utf8');
const section=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)+a.length));
const exports=section("const core=(function buildAssistantCore","(function mountBreatheAssistant")+
 section("function starterPlan(","  function installPlannerGuide")+
 section("function installPersonalSpace(){","  installPersonalSpace();");
const E=()=>({listeners:{},dataset:{},addEventListener(k,f){this.listeners[k]=f},classList:{remove(){}},focus(){},querySelector(){return E()}});
for(const hosted of [false,true]){
 let fields=[],getters={},counter=0,saves=0;
 const host=E(),dialog=E(),launch=E(),form={id:"ba-profile-form"};
 host.querySelectorAll=()=>fields;
 const env={get:k=>getters[k]??=E(),document:E(),window:{...E(),setInterval:()=>0},host,launch,dialog,ready:()=>true,guest:()=>hosted?'person-A':'local',hosted,currentUser:{username:"Test"},location:{},flow:{minutes:25,left:1500,until:0},state:{goals:[],tasks:[]},lifeAreas:['Sự nghiệp','','','','Học tập','','Khác'],btn:()=>'',esc:v=>String(v).replaceAll('<','&lt;'),pretty:x=>x,uid:()=>String(++counter),update:fn=>{saves++;fn(env.state);return true},storeFlow(){},monday:()=>'',route:()=> 'today',render(){},safeRefresh(){},alertToast(){},home(){},dirty:false,saving:false,linkedGoal:null,lastData:null};
 dialog.close=()=>dialog.listeners.close();vm.createContext(env);vm.runInContext(exports+'\n installPersonalSpace();',env);
 const action=ps=>dialog.listeners.click({target:{closest:()=>({dataset:{ps}})}});
 const submit=values=>{fields=Object.entries(values).map(([name,value])=>typeof value==="boolean"?{name,type:"checkbox",checked:value}:{name,value});host.listeners.submit({target:form,stopImmediatePropagation(){},preventDefault(){}})};
 action("profile");submit({name:"An",address:"Chị"});submit({role:"Sinh viên",interest:"Tiếng Anh"});action('previous');submit({role:"Sinh viên",interest:"Tiếng Anh"});submit({goal:"<Tiếng Anh>",priority:"study"});submit({focusTime:"08:15",focusMinutes:"15"});
 assert.equal(saves,0);assert.ok(host.innerHTML.includes("&lt;Tiếng Anh>"));submit({addPlan:true});assert.equal(saves,1);assert.equal(env.state.profile.address,"Chị");assert.equal(env.state.goals.length,1);assert.equal(env.state.tasks.length,3);assert.ok(env.state.tasks.every(t=>t.goalId===env.state.goals[0].id));assert.equal(env.flow.left,900);
 const r=vm.runInContext('core.reconcile(state,flow,Date.now())',env);
 assert.equal(r.length,3);assert.match(new Date(r[0].dueAt).toISOString(),/T01:15:00/);
 env.flow.until=Date.now()+100000;action('profile');submit({name:"An"});submit({});submit({});submit({focusMinutes:'45'});submit({addPlan:true});assert.equal(env.flow.left,900);assert.equal(env.state.tasks.length,3);assert.equal(env.state.goals.length,1);assert.equal(env.state.profile.focusMinutes,45);
 action("profile");action("skip");assert.equal(saves,2);
 console.log('PASS · '+(hosted?'account':'local')+' profile, preview, 3 linked tasks, reminder hour, back, skip, no duplicates, preserve active timer');
}
