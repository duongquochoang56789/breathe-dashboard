import assert from "node:assert/strict";
import "./public/intent.js";
import "./public/planner.js";
import "./public/coach-core.js";
const C=BreatheCoach,today="2026-12-30",now=C.stamp(today,"08:05");
const text="Anh muốn chạy được 5 km trong ba tháng";
let n=0;const uid=()=>String(++n);
const g=BreathePlanner.plan(C.numbers(text),{today,kind:"goal",areas:[],goals:[],uid})[0];
assert.equal(C.typeOf(text),"plan");assert.equal(g.due,"2027-03-30");
assert.equal(g.title,"Chạy được 5 km");
const state={tasks:[{id:"report",title:"Gửi báo cáo",date:today,reminderTime:"09:30",done:false},{id:"mail",title:"Trả lời email",date:today,reminderTime:"10:00",done:false}],goals:[],moods:{}};
const busy=C.busyOf(state,{busy:[{start:today+"T08:00:00+07:00",end:today+"T08:30:00+07:00"}]},[{at:C.stamp(today,"08:30")}]);
const prefs={days:[0,1,2,3,4,5,6],from:"08:00",to:"11:00",duration:25,count:2};
const weeks=C.weekly(g.title,today,g.due,prefs,busy,now);
assert.equal(weeks.length,13);assert.equal(weeks.flatMap(w=>w.slots).length,26);
assert.equal(weeks[0].slots[0].reminderTime,"10:30");
const times=new Set();
for(const s of weeks.flatMap(w=>w.slots)){
 const at=C.stamp(s.date,s.reminderTime);
 assert.ok(at>now&&s.date<=g.due&&!times.has(s.date));
 assert.ok(!busy.some(([a,b])=>at<b&&at+s.duration*60000>a));
 times.add(s.date);
}
assert.throws(()=>C.weekly("a",today,g.due,{...prefs,days:[]},busy,now));
assert.throws(()=>C.weekly("a",today,g.due,{...prefs,to:"08:10"},busy,now));
assert.equal(C.weekly("a",today,today,prefs,[[0,Infinity]],now)[0].slots.length,0);
const tasks=C.pending(state,today);
assert.deepEqual(C.assess("Hôm nay hơi mệt, đã gửi báo cáo nhưng chưa trả lời email",tasks,"mail"),{mood:"Hơi mệt",done:["report"],missed:["mail"],uncertain:false});
for(const sentence of ["Tôi chưa gửi báo cáo","Tôi sắp gửi báo cáo xong","Gửi báo cáo xong chưa?","Gần xong rồi","Chưa làm xong","Tôi không gửi báo cáo","Tôi chưa xong"]){
 assert.deepEqual(C.assess(sentence,tasks,"report").done,[],sentence);
}
assert.equal(C.assess("đã gửi báo cáo",tasks.concat({...tasks[0],id:"other"}),"report").uncertain,true);
assert.deepEqual(C.assess("Xong rồi",tasks,"mail").done,["mail"]);
assert.equal(C.assess("Không mệt",tasks).mood,"");
assert.deepEqual(C.assess("Hôm nay đã họp với Vy",tasks,"report").done,[]);
const goal={id:"run",steps:[],title:g.title,due:g.due};
C.addPlan(state,goal,weeks,prefs,uid);
assert.equal(state.tasks.length,28);assert.equal(state.goals[0].steps.length,13);
assert.throws(()=>C.addPlan(state,goal,weeks,prefs,uid));
for(const i of [2,3]){state.tasks[i].done=true;C.sync(state,state.tasks[i]);assert.equal(goal.steps[0].done,i===3)}
state.tasks[2].done=false;C.sync(state,state.tasks[2]);assert.equal(goal.steps[0].done,false);
const next=C.shift(today,1);
const replacement=C.move(state.tasks[2],state,next,C.busyOf(state,{},[]),C.stamp(next,"08:40"));
assert.ok(replacement.date===next&&replacement.reminderTime==="08:45");
assert.equal(state.tasks[2].date,today);
assert.equal(C.move(state.tasks[2],state,C.shift(g.due,1),[],now),null);
console.log("PASS · Vietnamese plan and check-in, 13 weeks, free/busy, milestones, missed sessions, negation and ambiguity");
