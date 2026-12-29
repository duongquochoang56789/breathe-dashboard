import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {createApp} from "./server.mjs";
const source=readFileSync(new URL("./public/soundscape.js",import.meta.url),"utf8");
const elements={},storage=new Map(),handlers={};
const el=()=>({dataset:{},setAttribute(){},querySelectorAll:()=>[],querySelector:()=>null,addEventListener(){},append(){},replaceChildren(){},close(){this.open=false},showModal(){this.open=true}});
const by=id=>elements[id]??=el();
class Audio{
 constructor(){this.paused=true}
 play(){this.paused=false;return Promise.resolve()}
 pause(){this.paused=true}
 load(){}removeAttribute(){}addEventListener(){}
}
const env={window:{},document:{hidden:false,body:el(),querySelectorAll:()=>[],createElement:el,getElementById:by,addEventListener:(k,f)=>handlers[k]=f},
 currentUser:{id:"a"},state:{goals:[{id:"g",title:"Đọc sách"}],tasks:[{id:"t",goalId:"g",done:false}]},flow:{minutes:25,left:1500,until:0,task:""},deepBox:el(),audioTide:new Audio(),Audio,
 localOn:false,player:{},trackUrl:"",trackName:"",uid:()=>"p1",text:String,FormData:class {constructor(x){this.get=k=>x[k]}},
 localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},tideMessage(){},FlowMusic:{prefs:()=>({})},flowAction:k=>{assert.equal(k,"start");env.flow.until=1}};
const ctx=vm.createContext(env);vm.runInContext(source,ctx);
const space=env.window.Soundscape;
space.init();space.open("mix");
const form=by("mix-form");
form.onsubmit({preventDefault(){},target:{label:"Bình minh",minutes:"45",goal:"g",song:"",scene:"lake"}});
assert.ok(storage.has("breathe.space.2.a"));
assert.equal(storage.has("breathe.space.2.b"),false);
assert.match(space.quick(),/Bình minh/);
const ev={target:{closest:()=>({dataset:{run:"p1"},closest:()=>true})}};
await handlers.click(ev);
assert.equal(env.flow.task,"t");assert.equal(env.flow.left,2700);assert.equal(env.deepBox.dataset.scene,"lake");
env.flow.task="different";await handlers.click(ev);assert.equal(env.flow.task,"different");
assert.equal(space.session(false,false),true);
const app=createApp({origin:"http://127.0.0.1:4173"});
try{const resp=await app.handle(new Request("http://127.0.0.1:4173/assets/waves.mp3"));assert.equal(resp.status,200);assert.equal(resp.headers.get("content-type"),"audio/mpeg");assert.ok((await resp.arrayBuffer()).byteLength>300000)}finally{app.close()}
console.log("PASS · local scope, one-tap goal, landscape and timer, active session guard, sound resource");
