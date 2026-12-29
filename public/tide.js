"use strict";
const hosted=document.documentElement.dataset?.server==="yes";
let currentUser=null,dirty=false,saving=false,locked=false,baseSnapshot=null;
const syncChannel=typeof BroadcastChannel==="function"?new BroadcastChannel("breathe-sync"):null;
function cloneSnap(v){return v?structuredClone(v):null}
function blankState(){return {tasks:[],goals:[],vision:[],habits:[],moods:{},intro:false}}
function blankFlow(){return {minutes:25,left:1500,until:0,task:"",log:[]}}
function sameJson(a,b){return JSON.stringify(a)===JSON.stringify(b)}
function mergeKeyedMap(baseObj,remoteObj,localObj){
 const b=baseObj&&typeof baseObj==="object"?baseObj:{};
 const r=remoteObj&&typeof remoteObj==="object"?remoteObj:{};
 const l=localObj&&typeof localObj==="object"?localObj:{};
 const keys=new Set([...Object.keys(b),...Object.keys(r),...Object.keys(l)]);
 const out={};
 for(const k of keys){
  const inB=Object.hasOwn(b,k),inR=Object.hasOwn(r,k),inL=Object.hasOwn(l,k);
  const vb=b[k],vr=r[k],vl=l[k];
  const localChanged=inL!==inB||!sameJson(vl,vb);
  const remoteChanged=inR!==inB||!sameJson(vr,vb);
  if(localChanged&&!remoteChanged){if(inL)out[k]=cloneSnap(vl)}
  else if(remoteChanged&&!localChanged){if(inR)out[k]=cloneSnap(vr)}
  else if(localChanged&&remoteChanged){if(inL)out[k]=cloneSnap(vl);else if(inR)out[k]=cloneSnap(vr)}
  else if(inR){out[k]=cloneSnap(vr)}
 }
 return out;
}
function mergeIdArray(baseArr,remoteArr,localArr,mergeItem){
 const toMap=arr=>{const m=new Map();if(Array.isArray(arr))for(const it of arr)if(it&&it.id!=null)m.set(it.id,it);return m};
 const bm=toMap(baseArr),rm=toMap(remoteArr),lm=toMap(localArr);
 const order=[];const seen=new Set();
 for(const src of [remoteArr,localArr,baseArr]){
  if(!Array.isArray(src))continue;
  for(const it of src){if(it&&it.id!=null&&!seen.has(it.id)){seen.add(it.id);order.push(it.id)}}
 }
 const out=[];
 for(const id of order){
  const inB=bm.has(id),inR=rm.has(id),inL=lm.has(id);
  const vb=bm.get(id),vr=rm.get(id),vl=lm.get(id);
  if(!inB){
   if(inL&&inR)out.push(mergeItem?mergeItem(null,vr,vl):cloneSnap(vl));
   else if(inL)out.push(cloneSnap(vl));
   else if(inR)out.push(cloneSnap(vr));
   continue;
  }
  if(!inL&&!inR)continue;
  if(!inL&&inR){
   if(!sameJson(vr,vb))out.push(cloneSnap(vr));
   continue;
  }
  if(inL&&!inR){
   if(!sameJson(vl,vb))out.push(cloneSnap(vl));
   continue;
  }
  const localChanged=!sameJson(vl,vb),remoteChanged=!sameJson(vr,vb);
  if(mergeItem&&localChanged&&remoteChanged)out.push(mergeItem(vb,vr,vl));
  else if(localChanged)out.push(cloneSnap(vl));
  else out.push(cloneSnap(vr));
 }
 return out;
}
function mergeScalar(b,r,l){
 const localChanged=!sameJson(l,b),remoteChanged=!sameJson(r,b);
 if(localChanged)return cloneSnap(l);
 if(remoteChanged)return cloneSnap(r);
 return cloneSnap(r!==undefined?r:l);
}
function mergeLog(remoteLog,localLog){
 const out=[],seen=new Set();
 for(const arr of [remoteLog,localLog]){
  if(!Array.isArray(arr))continue;
  for(const entry of arr){
   if(!entry)continue;
   const key=entry.id?"id:"+entry.id:`k:${entry.day}|${entry.seconds}|${entry.task||""}`;
   if(seen.has(key))continue;
   seen.add(key);
   out.push(cloneSnap(entry));
  }
 }
 return out;
}
function mergeAlerted(remoteArr,localArr){
 const out=[],seen=new Set();
 for(const arr of [remoteArr,localArr]){
  if(!Array.isArray(arr))continue;
  for(const v of arr){if(!seen.has(v)){seen.add(v);out.push(v)}}
 }
 return out.slice(-150);
}
function mergeWorkspace(base,remote,local){
 const bp=base?.planner||blankState(),rp=remote?.planner||blankState(),lp=local?.planner||blankState();
 const bf=base?.flow||blankFlow(),rf=remote?.flow||blankFlow(),lf=local?.flow||blankFlow();
 const planner={...cloneSnap(rp)};
 for(const k of ["displayName","theme","motto","letter","intro","showExamples","year"]){
  if(k in bp||k in rp||k in lp)planner[k]=mergeScalar(bp[k],rp[k],lp[k]);
 }
 planner.tasks=mergeIdArray(bp.tasks,rp.tasks,lp.tasks);
 planner.vision=mergeIdArray(bp.vision,rp.vision,lp.vision);
 planner.goals=mergeIdArray(bp.goals,rp.goals,lp.goals,(bg,rg,lg)=>({
  ...(mergeScalar(bg,rg,lg)||{}),
  steps:mergeIdArray(bg?.steps,rg?.steps,lg?.steps)
 }));
 planner.habits=mergeIdArray(bp.habits,rp.habits,lp.habits,(bh,rh,lh)=>({
  ...(mergeScalar(bh,rh,lh)||{}),
  dates:mergeKeyedMap(bh?.dates,rh?.dates,lh?.dates)
 }));
 planner.moods=mergeKeyedMap(bp.moods,rp.moods,lp.moods);
 if(bp.profile||rp.profile||lp.profile)planner.profile=mergeKeyedMap(bp.profile,rp.profile,lp.profile);
 const flow={...cloneSnap(rf)};
 for(const k of ["minutes","left","until","task"]){
  if(k in bf||k in rf||k in lf)flow[k]=mergeScalar(bf[k],rf[k],lf[k]);
 }
 flow.log=mergeLog(rf.log,lf.log);
 flow.appointments=mergeIdArray(bf.appointments,rf.appointments,lf.appointments);
 flow.assistantJobs=mergeIdArray(bf.assistantJobs,rf.assistantJobs,lf.assistantJobs,(_b,r,l)=>{
  const rt=Number(r?.updatedAt)||0,lt=Number(l?.updatedAt)||0;
  return cloneSnap(lt===rt?(l?.dismissed?l:r?.dismissed?r:l):lt>rt?l:r)
 });
 if(Array.isArray(rf.alerted)||Array.isArray(lf.alerted))flow.alerted=mergeAlerted(rf.alerted,lf.alerted);
 return {planner,flow};
}
function broadcastSync(revision,snapshot){
 if(!syncChannel||!currentUser)return;
 try{syncChannel.postMessage({type:"sync",userId:currentUser.id,revision,data:snapshot})}catch{}
}
if(syncChannel){
 syncChannel.onmessage=e=>{
  const msg=e.data;
  if(!msg||msg.type!=="sync"||!currentUser||msg.userId!==currentUser.id)return;
  if(!Number.isSafeInteger(msg.revision)||msg.revision<=currentUser.revision||!msg.data)return;
  if(!dirty&&!saving){
   currentUser.revision=msg.revision;
   baseSnapshot=cloneSnap(msg.data);
   state=cloneSnap(msg.data.planner)||blankState();
   flow=cloneSnap(msg.data.flow)||blankFlow();
   render();paintTide();
  }
 };
}
async function api(path,body){
 const resp=await fetch("/api/"+path,{method:body?(path==="data"?"PUT":"POST"):"GET",cache:"no-store",headers:{"Content-Type":"application/json","X-Breathe-User":currentUser?.id||""},body:body?JSON.stringify(body):undefined});
 const result=await resp.json();
 if(!resp.ok){
  const err=Object.assign(Error(result.error||"Không lưu được dữ liệu."),{status:resp.status});
  if(result.revision!==undefined)err.revision=result.revision;
  if(result.data!==undefined)err.data=result.data;
  throw err;
 }
 return result
}
function queueSync(){if(!currentUser||locked)return;dirty=true;if(!saving)void flushUser()}
async function flushUser(){
 saving=true;
 const label=document.getElementById("user-id");
 let retries=0,mergedNotice=false;
 try{while(dirty&&!locked){
  dirty=false;label.textContent="Đang lưu…";
  try{
   const snapshot={planner:cloneSnap(state),flow:cloneSnap(flow)};
   const data=await api("data",{revision:currentUser.revision,data:snapshot});
   currentUser.revision=data.revision;
   baseSnapshot=snapshot;
   retries=0;
   broadcastSync(data.revision,snapshot);
  }catch(e){
   if(e.status===409&&e.revision!==undefined&&retries<3){
    retries++;
    const merged=mergeWorkspace(baseSnapshot,e.data||{planner:blankState(),flow:blankFlow()},{planner:state,flow});
    currentUser.revision=e.revision;
    baseSnapshot=cloneSnap(e.data||{planner:blankState(),flow:blankFlow()});
    state=merged.planner;
    flow=merged.flow;
    dirty=true;
    mergedNotice=true;
    render();paintTide();
    continue;
   }
   throw e;
  }
 }
 label.textContent="@"+currentUser.username+" · Đăng xuất";
 if(mergedNotice)alertToast("Đã tự động gộp thay đổi từ tab/thiết bị khác.");
 }catch(e){dirty=true;locked=[401,403,409].includes(e.status);label.textContent=locked?"Chưa lưu · Tải lại":"Chưa lưu · Thử lại";alertToast(locked?"Phiên hoặc dữ liệu đã thay đổi. Giữ lại nội dung trước khi tải lại.":e.message)}
 finally{saving=false}
}
function bootGate(){
 let area=document.getElementById("gate");area.hidden=false;
 function login(mode="login",message=""){
  const isRegister=mode==="register",isReset=mode==="reset";
  const heading=isRegister?"Tạo tài khoản":isReset?"Đặt lại mật khẩu":"Đăng nhập";
  const submitLabel=isRegister?"Tạo ID":isReset?"Cập nhật mật khẩu":"Đăng nhập";
  area.innerHTML=`<form class="login"><h1>Breathe</h1><h2>${heading}</h2><label>ID cá nhân<input name="username" required minlength="3" maxlength="32" autocomplete="username"></label>${isReset?'<label>Mã đặt lại<input name="token" required autocomplete="off"></label><label>Mật khẩu mới<input name="newPassword" type="password" minlength="12" maxlength="128" required autocomplete="new-password"></label>':`<label>Mật khẩu<input name="password" type="password" minlength="12" maxlength="128" required autocomplete="${isRegister?"new-password":"current-password"}"></label>`}${isRegister?'<label>Mã mời<input name="invite" required autocomplete="off"></label>':""}<p role="alert"></p><button class="btn primary">${submitLabel}</button>${isRegister?'<button type="button" class="btn" data-mode="login">Đã có ID</button>':isReset?'<button type="button" class="btn" data-mode="login">Quay lại đăng nhập</button>':'<button type="button" class="btn" data-mode="register">Dùng mã mời</button><button type="button" class="btn" data-mode="reset">Quên mật khẩu</button>'}</form>`;
  const f=area.querySelector("form"),err=f.querySelector("p");err.textContent=message;
  f.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>login(b.dataset.mode));
  f.onsubmit=async e=>{e.preventDefault();const fields=Object.fromEntries(new FormData(f));for(const b of f.querySelectorAll("button"))b.disabled=true;
  const endpoint=isRegister?"register":isReset?"reset-password":"login";
  try{accept(await api(endpoint,fields))}catch(ex){err.textContent=ex.message;for(const b of f.querySelectorAll("button"))b.disabled=false}}
 }
 function accept(user){
 currentUser=user;
 state=user.data?.planner||{...blankState(),displayName:user.username};
 flow=user.data?.flow||blankFlow();
 baseSnapshot=cloneSnap({planner:state,flow});
 area.innerHTML="";area.hidden=true;document.documentElement.dataset.ready="yes";
 const label=document.getElementById("user-id");label.hidden=false;label.textContent="@"+user.username+" · Đăng xuất";
 window.addEventListener("beforeunload",e=>{if(dirty||saving){e.preventDefault();e.returnValue=""}});
 label.onclick=async()=>{if(saving)return;if(locked){location.reload();return}if(dirty){queueSync();return}
 if(!confirm("Đăng xuất khỏi Breathe?"))return;
 try{await api("logout",{});location.replace(location.pathname)}catch(ex){alertToast(ex.message)}};
 document.addEventListener("visibilitychange",async()=>{if(document.hidden)return;try{let info=await api("me");if(info.id!==currentUser.id){dirty=false;saving=false;location.reload()}else if(info.revision>currentUser.revision&&!dirty&&!saving){currentUser.revision=info.revision;baseSnapshot=cloneSnap(info.data||{planner:blankState(),flow:blankFlow()});state=cloneSnap(baseSnapshot.planner);flow=cloneSnap(baseSnapshot.flow);render();paintTide()}}catch(e){if(e.status===401){dirty=false;saving=false;location.reload()}}});
 bootWorkspace()
 }
 api("me").then(accept).catch(e=>login("login",e.status===401?"":"Chưa thể mở không gian. Hãy kiểm tra máy chủ."))
}
function bootWorkspace(){
 selectedDate=localDay();week=monday(selectedDate);moodDate=selectedDate;
 initGreen();initStudio();
 let shownDay=selectedDate;
 function nextDay(){
   if(document.hidden||document.querySelector("dialog[open]")||hosted&&(!currentUser||locked))return;
   const day=localDay();
   if(day===shownDay)return;
   if(selectedDate===shownDay){
     selectedDate=day;week=monday(day);
     if(moodDate===shownDay)moodDate=day;
     if(route()==="today")render();
   }
   shownDay=day;
 }
 document.addEventListener("visibilitychange",nextDay);
 window.setInterval(nextDay,30000);
 if(typeof window.setInterval!=="function")return;
 setupTide()
}
let audioTide,trackInput,deepBox,nextSpotify=0,nextGoogle=0,readingS=false,readingG=false,localOn=false,trackName="",trackUrl="";
function startOne(t){
 return t.done?"":`<button class="btn task-start" data-link="one" data-id="${text(t.id)}" aria-label="Tập trung vào ${text(t.title)}">▶</button>`
}
function nextHint(){
 const x=tideEvents().find(v=>v.at>Date.now());
 return x?x.title+" · "+(localDay(x.at)===localDay()?"":short(localDay(x.at))+" · ")+clockVN(x.at):"Thêm lịch hẹn"
}
function dayDock(){
 const sec=flow.log.filter(l=>l.day===localDay()).reduce((a,b)=>a+b.seconds,0);
 return `${state.profile?.version?`<button type="button" class="ps-rhythm" data-link="personal">${text(state.profile.priority==="study"?"Học tập":state.profile.priority==="create"?"Sáng tạo":state.profile.priority==="balance"?"Cân bằng":"Công việc")} · ${text(state.profile.focusTime)} · ${text(state.profile.focusMinutes)} phút ↗</button>`:""}<section class="day-dock" aria-label="Không gian cá nhân">
 <button data-link="reminders"><span>${plannerIcon("tasks")} Lịch sắp tới</span><b data-next>${text(nextHint())}</b></button>
 <button data-link="listen"><span>Âm nhạc</span><b data-tune>${text(trackName||player.title||"Chọn tệp nhạc")}</b></button>
 <a href="#summary"><span>${plannerIcon("summary")} Hôm nay</span><b>${Math.floor(sec/60)} phút tập trung</b></a>
 <button data-link="setup" class="dock-settings" aria-label="Kết nối Spotify và Google Calendar">Kết nối</button></section>`
}
function tideLink(k,btn){
 if(k==="personal")return window.dispatchEvent(new Event("breathe-profile"));
 if(k==="focus"||k==="one"){
  if(flow.until||flow.left<flow.minutes*60){
   enterTide();if(k==="one"&&flow.task!==btn.dataset.id)tideMessage("Kết thúc phiên hiện tại trước khi đổi việc.");return
  }
  if(k==="one")flow.task=btn.dataset.id;
  return flowAction("start")
 }
 if(k==="listen")return tideLink(trackUrl&&(!player.playing||localOn)?"local":sToken&&player.active?"toggle":"track");

 if(k==="reminders")return reminders();
 if(k==="track")return trackInput.click();
 if(k==="local"){if(!trackUrl)return trackInput.click();if(!audioTide.paused)return audioTide.pause();return audioTide.play().catch(()=>tideMessage("Không phát được tệp."))}
 if(k==="toggle"&&audioTide)audioTide.pause();
 return accountAction(k)
}
function setupTide(){
 deepBox=document.getElementById("deep");
 deepBox.innerHTML=`<div class="bt-sea" aria-hidden="true"><canvas></canvas></div>
 <div class="deep-ui"><div class="deep-top"><em>Breathe</em><button data-at="small">↙　Thu nhỏ</button></div>
 <div class="deep-center"><span id="deep-name"></span><div role="timer" id="deep-clock"></div>
 <div class="deep-buttons"><button data-at="reset" aria-label="Đặt lại">↺</button><button data-at="start" aria-label="Tạm dừng">Ⅱ</button><button aria-label="Kết thúc và lưu" data-at="save">■</button></div></div>
 <div class="deep-foot"><div class="deep-track">${disc()}<button data-at="listen"></button><button data-at="pick" aria-label="Chọn tệp nhạc">＋</button></div><button data-at="schedule"></button></div><div id="deep-notice" role="status" hidden></div></div>`;
 audioTide=new Audio();trackInput=document.createElement("input");trackInput.type="file";trackInput.accept="audio/*";trackInput.hidden=true;document.body.append(trackInput);
 for(const ev of ["playing","waiting","pause","ended","error","emptied"])audioTide.addEventListener(ev,()=>{localOn=ev==="playing";paintTide()});
 trackInput.onchange=()=>{let f=trackInput.files[0];if(!f)return;audioTide.pause();if(trackUrl)URL.revokeObjectURL(trackUrl);trackName=f.name;trackUrl=URL.createObjectURL(f);audioTide.src=trackUrl;tideLink("local");trackInput.value=""};
 deepBox.onclick=e=>{const a=e.target.closest("button")?.dataset.at;if(!a)return;
 if(a==="small")return deepBox.close();
 if(a==="pick")return tideLink("track");
 if(a==="listen")return tideLink("listen");
 if(a==="schedule")return reminders();
 flowAction(a);if(a==="reset"&&flow.left===flow.minutes*60&&!flow.until)deepBox.close();paintTide()
 };
 document.getElementById("session-pin").onclick=e=>{e.preventDefault();enterTide()};
 installSea(deepBox);tideTick();
 const fit=()=>document.documentElement.style.setProperty("--visible",window.visualViewport.height+"px");
 if(window.visualViewport){fit();window.visualViewport.addEventListener("resize",fit)}
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)tideTick()});
}
function enterTide(){
 if(!deepBox)return;
 if(!deepBox.open)deepBox.showModal();
 paintTide()
}
let deepTimeout;
function tideMessage(m){
 if(!deepBox?.open)return alertToast(m);
 const node=document.getElementById("deep-notice");node.hidden=false;node.textContent=m;
 clearTimeout(deepTimeout);deepTimeout=setTimeout(()=>node.hidden=true,9000)
}
function tideEvents(){
 return [...(flow.appointments||[]),...agenda.busy.map(x=>({at:Date.parse(x.start),title:"Lịch bận · Google"}))].sort((a,b)=>a.at-b.at)
}
function paintTide(){
 if(!deepBox)return;
 const on=!!(localOn||player.playing);
 document.body.classList.toggle("record-on",on);
 const hint=nextHint();
 for(const node of main.querySelectorAll("[data-next]"))if(node.textContent!==hint)node.textContent=hint;
 const tune=main.querySelector("[data-tune]"),name=trackUrl&&(!player.playing||localOn)?(localOn?"Ⅱ  ":"▶  ")+trackName:player.active?(player.playing?"Ⅱ  ":"▶  ")+player.title:"Chọn tệp nhạc";
 if(tune&&tune.textContent!==name)tune.textContent=name;
 const local=main.querySelector('[data-link="local"]');
 if(local){local.hidden=!trackUrl;local.textContent=(localOn?"Tạm dừng · ":"Phát · ")+trackName}
 if(!deepBox.open)return;
 const get=q=>deepBox.querySelector(q);
 get("#deep-name").textContent=state.tasks.find(t=>t.id===flow.task)?.title||"Tập trung tự do";
 get("#deep-clock").textContent=lengthText(leftAt());
 const run=get('[data-at="start"]');run.textContent=flow.until?"Ⅱ":"▶";run.setAttribute("aria-label",flow.until?"Tạm dừng":"Tiếp tục");
 get('[data-at="listen"]').textContent=name;
 const a=tideEvents().find(x=>x.at>=Date.now());
 get('[data-at="schedule"]').textContent=a?a.title+" · "+short(localDay(a.at))+" · "+clockVN(a.at):"＋  Lịch hẹn";
}
function tideTick(){
 if(!deepBox)return;
 const now=Date.now();
 if(deepBox.open&&!flow.until&&flow.left===flow.minutes*60)deepBox.close();
 paintTide();
 if(document.hidden)return;
 if(sToken&&!readingS&&now>=nextSpotify){readingS=true;nextSpotify=now+(flow.until?5500:15000);
 spotifyRequest("",true).catch(()=>{player={};nextSpotify=Math.max(nextSpotify,Date.now()+30000)}).finally(()=>{readingS=false;paintTide();const box=main.querySelector(".sound");if(box){box.querySelector('h3').textContent=player.title||"Nhạc tập trung";box.querySelector("p").textContent=player.note||"Chưa nhận được trạng thái.";const b=box.querySelector('[data-link="toggle"]');if(b)b.textContent=player.playing?"Tạm dừng":"Phát tiếp"}})}
 if(gToken&&!readingG&&now>=nextGoogle){readingG=true;nextGoogle=now+120000;syncGoogle().catch(()=>{agenda=snapshot;tideMessage("Chưa cập nhật được lịch Google.")}).finally(()=>readingG=false)}
 const seen=flow.alerted||[],due=tideEvents().filter(x=>(!x.id||!window.BreatheAssistantReady)&&x.at>=now-30000&&x.at-now<=600000&&!seen.includes((x.id||"google")+":"+x.at));
 if(due.length){flow.alerted=[...seen,...due.map(x=>(x.id||"google")+":"+x.at)].slice(-150);storeFlow();tideMessage(due.map(x=>x.title+" · "+clockVN(x.at)).join(" / "))}
}
function reminders(){
 const d=document.getElementById("remind"),list=flow.appointments||[],stamp=new Date(Date.now()+7*3600000+300000).toISOString().slice(0,16);
 d.innerHTML=`<div class="row"><h2>Lịch riêng</h2><button type="button" class="btn cross" aria-label="Đóng">×</button></div><form class="form"><div class="sheet-fields"><label>Tên cuộc hẹn<input name="title" maxlength="90" required></label><label>Bắt đầu · giờ Việt Nam<input type="datetime-local" value="${stamp}" name="at" required></label><small>Nhắc trước 10 phút khi đang mở Breathe.</small>${list.map((x,i)=>`<div class="row"><span>${text(x.title)} · ${short(localDay(x.at))} ${clockVN(x.at)}</span><button type="button" class="btn" data-del="${i}">Xóa</button></div>`).join("")}</div><div class="tools"><span role="alert"></span><button class="btn primary">Thêm lịch</button></div></form>`;
 d.querySelector(".cross").onclick=()=>d.close();
 d.querySelectorAll("[data-del]").forEach(b=>b.onclick=()=>{list.splice(+b.dataset.del,1);storeFlow();reminders();paintTide()});
 d.querySelector("form").onsubmit=e=>{e.preventDefault();let f=new FormData(e.target),at=Date.parse(f.get("at")+":00+07:00"),title=f.get("title").trim();
 if(!(at>Date.now())||!title){d.querySelector("[role=alert]").textContent="Nhập tên và chọn giờ sắp tới.";return}
 flow.appointments=[...list,{id:uid(),title,at}].sort((a,b)=>a.at-b.at);storeFlow();d.close();tideTick()};
 if(!d.open)d.showModal()
}

function installSea(root){
const reduce=matchMedia("(prefers-reduced-motion: reduce)"),sea=root.querySelector('.bt-sea'),canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d'),bg=new Image();let visible=true,prevFrame=-1e4,frame=0,ripple=null;
function seaFrame(ts){frame=0;if(!root.open||!visible||document.hidden||!bg.naturalWidth||!ctx)return;
if(ts-prevFrame<48&&!reduce.matches){frame=requestAnimationFrame(seaFrame);return}
prevFrame=ts;const w=Math.min(1240,Math.ceil(root.clientWidth*1.45)),h=Math.min(1400,Math.ceil(root.clientHeight*1.45));if(!w||!h)return;
if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
const zoom=Math.max(w/bg.width,h/bg.height)*1.06,ox=(w-bg.width*zoom)*.62,oy=(h-bg.height*zoom)*.5,t=ts/1000;
ctx.drawImage(bg,ox,oy,bg.width*zoom,bg.height*zoom);
if(reduce.matches)return;
let stride=16;for(let y=0;y<h;y+=stride){let v=y/h;for(let x=0;x<w;x+=stride){
const u=x/w,sx=(x-ox)/zoom,sy=(y-oy)/zoom,d=sx/793+.45*sy/496-.98;if(d>.08)break;
const surf=Math.exp(-d*d*100),drift=surf*(Math.sin(t*1.1+v*4)*4+Math.cos(u*17+v*8+t*.9)*1.45);
let a=drift+Math.sin(17*v+t)*.95+Math.cos(29*u+12*v-t*.7)*.65,b=drift*.6+Math.sin(18*u+11*v+t*.86)*1.15;
if(ripple){let dx=x-ripple.x*w,dy=y-ripple.y*h,dist=Math.hypot(dx,dy)+1,age=(ts-ripple.t)/1000;if(age>1.5)ripple=null;else{let front=dist-240*age,f=Math.cos(front*.11)*Math.exp(-front*front/2400)*(1.5-age)*4;a+=dx/dist*f;b+=dy/dist*f}}
ctx.drawImage(bg,sx+a,sy+b,(stride+.5)/zoom,(stride+.5)/zoom,x,y,stride+.5,stride+.5)
}}
frame=requestAnimationFrame(seaFrame)}
function wake(){if(!frame)frame=requestAnimationFrame(seaFrame)}
root.addEventListener('pointerdown',e=>{let r=root.getBoundingClientRect();ripple={x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height,t:performance.now()}})
if('IntersectionObserver' in window)new IntersectionObserver(a=>{visible=a[0].isIntersecting;wake()}).observe(root);
if('ResizeObserver' in window)new ResizeObserver(wake).observe(root);
document.addEventListener('visibilitychange',wake);reduce.addEventListener?.('change',wake);bg.onload=()=>{sea.style.backgroundImage='url('+bg.src+')';wake()};bg.src=getComputedStyle(sea).backgroundImage.slice(5,-2);
}

// Assistant runs after the existing planner scripts have initialized.
document.addEventListener?.('DOMContentLoaded',()=>{
/* Breathe Assistant — local rule-based reminder and planner, no external AI call. */
(function(){
'use strict';
const core=(function buildAssistantCore(){
  "use strict";
  const zone="Asia/Ho_Chi_Minh",dayMs=86400000,minute=60000;
  const localDay=ms=>new Intl.DateTimeFormat("sv-SE",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(ms);
  const localStamp=ms=>new Intl.DateTimeFormat("sv-SE",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(ms).replace(" ","T");
  const label=ms=>new Intl.DateTimeFormat("vi-VN",{timeZone:zone,dateStyle:"short",timeStyle:"short"}).format(ms);
  const clean=value=>String(value??"").trim().slice(0,160);
  const parseStamp=value=>{
    if(typeof value!=="string"||!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value))return NaN;
    const at=Date.parse(value+":00+07:00");
    return Number.isFinite(at)&&localStamp(at)===value?at:NaN;
  };
  const validTime=at=>typeof at==="number"&&Number.isFinite(at)&&at>=946684800000&&at<4102444800000;
  const validId=id=>typeof id==="string"&&id.length>0&&id.length<=300;
  const idFor=(kind,id,at)=>JSON.stringify([kind,String(id),at]);
  const make=(kind,id,title,at,now,sourceAt=at)=>({id:idFor(kind,id,at),kind,title:clean(title),dueAt:at,sourceAt,snoozeAt:0,announcedFor:0,dismissed:false,updatedAt:now});
  const sanitize=r=>{
    if(!r||!validId(r.id)||!["task","appointment","manual"].includes(r.kind)||!validTime(r.dueAt)||!clean(r.title))return null;
    return {id:r.id,kind:r.kind,title:clean(r.title),dueAt:r.dueAt,sourceAt:validTime(r.sourceAt)?r.sourceAt:r.dueAt,
      snoozeAt:validTime(r.snoozeAt)?r.snoozeAt:0,announcedFor:validTime(r.announcedFor)?r.announcedFor:0,dismissed:r.dismissed===true,updatedAt:validTime(r.updatedAt)?r.updatedAt:r.dueAt};
  };
  const effective=r=>r.snoozeAt||r.dueAt;
  function reconcile(planner,flow,now){
    const old=Array.isArray(flow?.assistantJobs)?flow.assistantJobs.map(sanitize).filter(Boolean):[];
    const existing=new Map(old.map(r=>[r.id,r]));
    const result=new Map();
    for(const r of old)if(r.kind==="manual"&&(!r.dismissed||r.updatedAt>=now-30*dayMs))result.set(r.id,r);
    function add(r){
      if(!r.title||!validTime(r.dueAt)||r.dueAt<now-30*dayMs||r.dueAt>now+366*dayMs)return;
      const p=existing.get(r.id);
      result.set(r.id,p&&p.kind===r.kind?{...p,title:r.title,sourceAt:r.sourceAt}:r);
    }
    for(const t of (Array.isArray(planner?.tasks)?planner.tasks:[])){
      if(!t||t.done||!validId(t.id)||!clean(t.title))continue;
      const when=/^([01]\d|2[0-3]):[0-5]\d$/.test(t.reminderTime)?t.reminderTime:"09:00";
      const at=parseStamp(String(t.date??"")+"T"+when);
      if(validTime(at))add(make("task",t.id,t.title,at,now));
    }
    for(const a of (Array.isArray(flow?.appointments)?flow.appointments:[])){
      if(!a||!validId(a.id)||!validTime(a.at)||!clean(a.title))continue;
      add(make("appointment",a.id,a.title,a.at-10*minute,now,a.at));
    }
    return [...result.values()].sort((a,b)=>effective(a)-effective(b)||a.id.localeCompare(b.id));
  }
  function summarize(planner,flow,jobs,now){
    const today=localDay(now);
    const tasks=(Array.isArray(planner?.tasks)?planner.tasks:[]).filter(t=>t&&!t.done&&clean(t.title));
    const dated=tasks.filter(t=>typeof t.date==="string"&&validTime(parseStamp(t.date+"T09:00")));
    const late=dated.filter(t=>t.date<today).sort((a,b)=>a.date.localeCompare(b.date));
    const daily=dated.filter(t=>t.date===today);
    const upcoming=dated.filter(t=>t.date>today).sort((a,b)=>a.date.localeCompare(b.date));
    const appointments=(Array.isArray(flow?.appointments)?flow.appointments:[]).filter(a=>a&&validTime(a.at)&&a.at>=now&&clean(a.title)).sort((a,b)=>a.at-b.at);
    const active=jobs.filter(r=>!r.dismissed).sort((a,b)=>effective(a)-effective(b));
    return {late,daily,upcoming,undated:tasks.filter(t=>!dated.includes(t)),appointments,due:active.filter(r=>effective(r)<=now),future:active.filter(r=>effective(r)>now)};
  }
  function mark(jobs,id,action,now,minutes){
    return jobs.map(r=>{
      if(r.id!==id||r.dismissed)return r;
      if(action==="dismiss")return {...r,dismissed:true,updatedAt:now};
      if(action==="snooze"&&[5,15,30].includes(minutes)&&effective(r)<=now)return {...r,snoozeAt:now+minutes*minute,announcedFor:0,updatedAt:now};
      if(action==="announce"&&effective(r)<=now&&r.announcedFor!==effective(r))return {...r,announcedFor:effective(r),updatedAt:now};
      return r;
    });
  }
  function addManual(jobs,title,at,now,uid){
    title=clean(title);
    if(!title||!validTime(at)||at<=now||at>now+366*dayMs)return {error:"Nhập nội dung và thời điểm trong 366 ngày tới."};
    if(jobs.filter(r=>r.kind==="manual"&&!r.dismissed).length>=120)return {error:"Tối đa 120 lời nhắc cá nhân đang hoạt động."};
    if(!validId(uid))return {error:"Chưa tạo được mã lời nhắc."};
    const row=make("manual",uid,title,at,now);
    return {jobs:[...jobs,row].sort((a,b)=>effective(a)-effective(b)||a.id.localeCompare(b.id)),row};
  }
  function answer(question,data){
    const q=clean(question).toLocaleLowerCase("vi");
    const normalize=q.normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d");
    if(/nhac|bao thuc/.test(normalize))return "Để tạo lời nhắc chính xác, nhập nội dung và giờ Việt Nam trong mục “Lời nhắc mới” bên dưới. Mình sẽ giữ lời nhắc trên thiết bị hoặc trong tài khoản hiện tại.";
    if(/lich|hen|hop/.test(normalize))return data.appointments.length?"Lịch sắp tới:\n"+data.appointments.slice(0,5).map(a=>"• "+label(a.at)+" — "+clean(a.title)).join("\n"):"Chưa có cuộc hẹn cá nhân sắp tới. Bạn có thể thêm lịch ở dashboard.";
    if(/qua han|sap den han|deadline/.test(normalize)){
      const list=[...data.late,...data.daily,...data.upcoming];
      return list.length?"Việc theo thời hạn:\n"+list.slice(0,6).map(t=>"• "+clean(t.title)+" · "+t.date).join("\n"):"Chưa có công việc chưa hoàn thành nào có hạn. Hãy đặt ngày cho việc quan trọng.";
    }
    const plan=[...data.late,...data.daily,...data.upcoming,...data.undated].slice(0,3);
    if(!plan.length)return "Chưa có công việc đang mở. Bạn có thể thêm việc đầu tiên, đặt ngày hoàn thành rồi quay lại đây.";
    return "Gợi ý thứ tự ưu tiên từ dữ liệu hiện có:\n"+plan.map((t,i)=>(i+1)+". "+clean(t.title)+(t.date?" · "+t.date:"")).join("\n")+"\nBắt đầu bằng một phiên tập trung 25 phút cho việc đầu tiên. Đây là gợi ý theo quy tắc, chưa sử dụng mô hình AI.";
  }
  return {localDay,localStamp,label,parseStamp,reconcile,summarize,mark,addManual,effective,answer,clean};
})();
(function mountBreatheAssistant(core){
  "use strict";
  if(document.getElementById("breathe-assistant"))return;
  const style=document.createElement("style");
  style.textContent=`
#ba-launch{position:fixed;right:clamp(14px,3vw,34px);bottom:max(18px,env(safe-area-inset-bottom));z-index:8;display:flex;align-items:center;gap:10px;min-height:54px;padding:7px 17px 7px 8px;border:1px solid #ffffffc9;border-radius:999px;color:#143f34;background:linear-gradient(135deg,#f9fffbec,#cfe9dec7 70%,#fff6e1d1);backdrop-filter:blur(22px) saturate(150%);-webkit-backdrop-filter:blur(22px) saturate(150%);box-shadow:inset 0 1px 1px white,0 10px 28px #153e3733;font:inherit;font-size:13px;font-weight:600;line-height:1.3;cursor:pointer;transition:transform .24s cubic-bezier(.19,1,.22,1),box-shadow .24s;overflow:visible}
#ba-launch[hidden]{display:none!important}
#ba-launch:hover{transform:translateY(-3px);box-shadow:inset 0 1px 1px white,0 15px 35px #153e3741}
#ba-launch:active{transform:scale(.97)}
.ba-orb{position:relative;display:grid;place-items:center;flex:none;width:37px;height:37px;border:1px solid #b7f5d9;border-radius:50%;color:white;font-size:23px;line-height:1;background:radial-gradient(ellipse at 25% 10%,#f0fff0 0%,#bcecd8 17%,#43a891 42%,#075745 82%);box-shadow:inset 0 -2px 5px #083f3a66,0 4px 9px #176b5329;text-shadow:0 1px 2px #06432a4d}
.ba-count{font-size:11px;min-width:23px;height:23px;padding:0 5px;border-radius:20px;display:grid;place-items:center;background:#0e5d49;color:white;font-weight:600}
.ba-count[hidden]{display:none}
#breathe-assistant{position:fixed;margin:0;inset:auto max(14px,3vw) max(14px,env(safe-area-inset-bottom)) auto;width:min(470px,calc(100% - 28px));max-width:none;max-height:calc(100dvh - 28px);padding:0;box-sizing:border-box;border:1px solid #fffffff0;border-radius:30px;color:#153f35;background:radial-gradient(ellipse at 100% 0,#fffef5cf,transparent 45%),linear-gradient(155deg,#f0fff2e8,#f9fbf4d9 66%,#edf8eddc);backdrop-filter:blur(28px) saturate(144%);-webkit-backdrop-filter:blur(28px) saturate(144%);box-shadow:inset 0 1px 0 white,inset 0 -1px 0 #ffffff85,0 22px 75px #052f3b47;overflow:hidden}
#breathe-assistant:not([open]){display:none}
#breathe-assistant[open]{display:flex;flex-direction:column;animation:ba-in .36s cubic-bezier(.19,1,.22,1) both}
#breathe-assistant::backdrop{background:#0e362e26;backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px)}
@keyframes ba-in{from{opacity:0;transform:translateY(20px) scale(.96)}to{opacity:1;transform:none}}
#breathe-assistant *{box-sizing:border-box}
#breathe-assistant .ba-head{display:flex;align-items:center;gap:12px;padding:20px 20px 15px;border-bottom:1px solid #28644816;flex:none}
#breathe-assistant .ba-head .ba-orb{width:43px;height:43px}
#breathe-assistant .ba-head h2{margin:0;font:italic 600 29px/1.04 "Cormorant Garamond",Georgia,serif;letter-spacing:-.03em}
#breathe-assistant .ba-head p{margin:4px 0 0;font-size:11px;color:#386858}
#breathe-assistant .ba-close{margin-left:auto;width:38px;height:38px;flex:none;padding:0;font-size:20px}
#breathe-assistant .ba-scroll{padding:16px 20px 20px;overflow:auto;overscroll-behavior:contain;min-height:0;scrollbar-width:thin;scrollbar-color:#326c5744 transparent}
#breathe-assistant .ba-hero{border-radius:23px;padding:18px;color:#fafff9;background:linear-gradient(150deg,#0c574ad9,#0d7568ba),url("assets/shore.jpg") center 25%/cover;box-shadow:inset 0 1px 0 #ffffff7a,0 7px 20px #0a554333;border:1px solid #ffffffad}
#breathe-assistant .ba-hero h3{font:italic 500 26px/1.1 "Cormorant Garamond",Georgia,serif;margin:0 0 12px}
#breathe-assistant .ba-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
#breathe-assistant .ba-metric{border-top:1px solid #ffffff45;padding-top:8px;overflow-wrap:anywhere}
#breathe-assistant .ba-metric b{display:block;font-size:24px;font-weight:500;line-height:1.15;font-variant-numeric:tabular-nums}
#breathe-assistant .ba-metric span{display:block;font-size:11px;color:#e8fff4;margin-top:4px}
#breathe-assistant .ba-section{margin-top:17px}
#breathe-assistant .ba-section h3{font-weight:600;font-size:14px;margin:0 0 9px;letter-spacing:-.02em}
#breathe-assistant .ba-note{font-size:11px;line-height:1.5;color:#426d60;margin:8px 0 0}
#breathe-assistant .ba-list{display:grid;gap:6px}
#breathe-assistant .ba-job{padding:11px 12px;border:1px solid #ffffffdc;border-radius:15px;background:#ffffff88;box-shadow:inset 0 1px 0 #fff,0 3px 10px #153e350c;overflow-wrap:anywhere}
#breathe-assistant .ba-job p{font-size:13px;font-weight:600;line-height:1.4;margin:0}
#breathe-assistant .ba-job small{display:block;color:#497568;font-size:11px;margin-top:3px}
#breathe-assistant .ba-actions,#breathe-assistant .ba-chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:9px}
#breathe-assistant button{font:inherit;cursor:pointer;color:#174c3d;border:1px solid #196a501e;border-radius:999px;background:#ffffffad;padding:8px 12px;transition:transform .16s,background .16s;line-height:1.2}
#breathe-assistant button:hover{background:#ffffffed;transform:translateY(-1px)}
#breathe-assistant button:active{transform:scale(.97)}
#breathe-assistant button:focus-visible,#ba-launch:focus-visible,#breathe-assistant input:focus-visible{outline:2px solid #1b8a6b;outline-offset:2px}
#breathe-assistant .ba-actions button,#breathe-assistant .ba-chips button{font-size:11px}
#breathe-assistant .ba-primary{background:#0b5b47;color:white;border-color:#0b5b47;white-space:nowrap}
#breathe-assistant .ba-primary:hover{background:#126c56}
#breathe-assistant .ba-reply{white-space:pre-line;overflow-wrap:anywhere;padding:13px 14px;margin:10px 0 0;background:#ffffff9c;border:1px solid #fff;border-radius:17px;font-size:13px;line-height:1.6;min-height:55px}
#breathe-assistant form{margin:10px 0 0;display:grid;gap:9px}
#breathe-assistant label{display:grid;gap:5px;font:inherit;font-size:12px;font-weight:500;line-height:1.4}
#breathe-assistant input{width:100%;min-width:0;color:#1d4d40;font:inherit;font-size:13px;padding:11px 13px;background:#ffffffb5;border:1px solid #245f442a;border-radius:12px;height:auto;box-shadow:inset 0 1px 1px #fff}
#breathe-assistant .ba-input{display:flex;align-items:stretch;gap:7px}
#breathe-assistant .ba-input input{flex:1}
#breathe-assistant .ba-form-actions{display:flex;gap:10px;align-items:center;justify-content:space-between}
#breathe-assistant .ba-error{font-size:12px;color:#963e37;margin:0}
#breathe-assistant .ba-empty{color:#527565;font-size:12px;padding:8px 0;margin:0}
#breathe-assistant .ba-footer{flex:none;padding:11px 20px 14px;border-top:1px solid #2d6a4a1b;background:#fff9;color:#4e7164;font-size:11px;line-height:1.45}
@media(max-width:540px){#ba-launch{bottom:max(12px,env(safe-area-inset-bottom));right:12px;font-size:12px}#breathe-assistant{inset:auto 6px 6px;width:calc(100% - 12px);max-height:calc(100dvh - 12px);border-radius:24px}#breathe-assistant .ba-scroll{padding:14px}#breathe-assistant .ba-head{padding:14px}#breathe-assistant .ba-footer{padding:10px 14px}}
@media(prefers-reduced-motion:reduce){#ba-launch,#breathe-assistant,#breathe-assistant *{animation:none!important;transition:none!important}}
`;
  style.textContent+="\n#breathe-assistant.guiding .ba-scroll>:not(#ba-guide),#breathe-assistant.guiding .ba-footer{display:none}\n#breathe-assistant #ba-guide{font-size:14px;color:#153e34;line-height:1.5;overflow-wrap:anywhere}\n#ba-guide .bg-intro{margin-bottom:16px}\n#ba-guide h3{font:italic 600 26px/1.2 \"Cormorant Garamond\",Georgia,serif;letter-spacing:-.02em;margin:12px 0;outline:none}\n#ba-guide .bg-intro h3{margin-top:0}\n#ba-guide p{font-size:12px;line-height:1.55;color:#416459;margin:9px 0 0}\n#ba-guide .bg-choices,#ba-guide .bg-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}\n#breathe-assistant #ba-guide button{font-size:13px;font-weight:500;min-height:40px}\n#breathe-assistant #ba-guide .bg-choices button,#breathe-assistant #ba-guide .bg-list button{border-radius:17px;display:flex;align-items:center;text-align:left;gap:9px;padding:13px 11px;background:linear-gradient(145deg,#ffffffdd,#f4fff5a8);box-shadow:inset 0 1px 0 white,0 4px 12px #0f493a0a;border:1px solid #fff}\n#breathe-assistant #ba-guide .bg-choices button:hover,#breathe-assistant #ba-guide .bg-list button:hover{background:#e3f7ed;border-color:#92c9b3}\n#ba-guide .bg-choices span{display:grid;place-items:center;flex:none;width:27px;height:27px;border-radius:50%;font-size:18px;background:#d4f1e4;color:#126149}\n#ba-guide .bg-list{display:grid;gap:9px}\n#ba-guide .bg-list button{justify-content:space-between}\n#ba-guide .bg-list b{font-size:14px;line-height:1.5}\n#ba-guide .bg-list small,#ba-guide .bg-review small{display:block;color:#4e7369;font-size:12px;margin-top:3px}\n#ba-guide .bg-list button span+span{font-size:22px}\n#ba-guide .bg-line,#ba-guide .bg-nav{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}\n#ba-guide .bg-line{color:#466d61;font-size:12px}\n#ba-guide .bg-progress{height:4px;background:#1d67501a;border-radius:6px;overflow:hidden;margin:9px 0 18px}\n#ba-guide .bg-progress i{display:block;height:100%;border-radius:inherit;background:linear-gradient(90deg,#1d745a,#70bba1)}\n#breathe-assistant #ba-guide label{font-size:13px;min-width:0;gap:5px}\n#breathe-assistant #ba-guide :is(input,textarea,select){border-radius:13px;width:100%;min-width:0;min-height:43px;padding:10px 12px;color:#143f33;border:1px solid #28635330;background:#ffffffb8;font:inherit;box-shadow:inset 0 1px 1px #fff}\n#breathe-assistant #ba-guide :is(input,textarea,select):focus-visible{outline:2px solid #147c62;outline-offset:1px}\n#ba-guide .bg-days{display:flex;flex-wrap:wrap;gap:5px}\n#breathe-assistant #ba-guide .bg-days button{font-size:12px;min-height:35px;padding:7px 10px}\n#ba-guide .bg-review{border:1px solid #ffffffec;border-radius:20px;background:#ffffff83;padding:17px;display:grid;gap:12px}\n#ba-guide .bg-review strong{font-size:18px}\n#ba-guide .bg-review div{border-top:1px solid #205f401c;padding-top:7px}\n#ba-guide .bg-review p{margin:4px 0;color:#183c33;white-space:pre-line;font-size:14px}\n#ba-guide .bg-nav{position:sticky;bottom:-1px;padding:10px 0 2px;background:linear-gradient(transparent,#edf7ef 30%);z-index:1}\n#ba-guide .bg-link{margin:10px 0}\n@media(max-width:450px){#ba-guide .bg-pair{grid-template-columns:minmax(0,1fr)}#breathe-assistant #ba-guide :is(input,textarea,select){font-size:16px}#breathe-assistant #ba-guide .bg-choices button{flex-direction:column;align-items:flex-start;font-size:12px}}\n@media(prefers-reduced-motion:no-preference){#ba-guide form,#ba-guide .bg-intro{animation:ba-in .26s cubic-bezier(.19,1,.22,1) both}}\n";
  style.textContent+="\n#breathe-assistant {width:min(444px,calc(100% - 28px));border-radius:29px;background:linear-gradient(150deg,rgba(255,255,250,.94),rgba(242,249,244,.89));box-shadow:0 24px 80px #042e3430,0 2px 10px #083b3010,inset 0 1px white;font:400 14px/1.5 \"Be Vietnam Pro\",sans-serif}\n#breathe-assistant .ba-head{padding:17px 20px 0;gap:6px;border:0}\n#breathe-assistant .ba-head h2{font-size:25px;margin-right:auto;letter-spacing:-.04em;font-weight:550}\n#breathe-assistant .ba-head button{width:38px;height:38px;padding:8px;margin:0;display:grid;place-items:center;background:transparent;border-color:transparent;position:relative}\n#breathe-assistant .ba-head button:hover{background:#fff;border-color:#15594715}\n#breathe-assistant .ba-head svg,#breathe-assistant .ba-input svg{display:block;width:19px;height:19px}\n#breathe-assistant .ba-head [hidden],#breathe-assistant .ba-reply:empty,#breathe-assistant .ba-error:empty,#breathe-assistant .ba-chips:empty{display:none!important}\n#breathe-assistant .ba-scroll{padding:10px 24px 20px;scrollbar-width:thin}\n#breathe-assistant .ba-footer{padding:0 24px 19px;background:transparent;border:0;color:#526c63;font-size:11px}\n#breathe-assistant #ba-guide h3{margin:12px 0 18px;color:#103e31;font-size:31px;line-height:1.14}\n#breathe-assistant #ba-guide .ps-welcome h3{font-size:35px;margin:5px 0 7px}\n#breathe-assistant #ba-guide .ps-welcome p{font-size:14px;margin:0;color:#49665c}\n#breathe-assistant #ba-guide .ps-options{display:flex;flex-wrap:wrap;gap:6px;margin:22px 0 0}\n#breathe-assistant #ba-guide .ps-options button{font-size:13px;padding:10px 13px;min-height:41px;background:#ffffffa6;border:1px solid #24594220}\n#breathe-assistant #ba-guide .ps-options button:hover{background:#def0e7;border-color:#81bba5}\n#breathe-assistant #ba-guide .ps-setup{border:none;background:none;color:#19664e;font-size:12px;padding:0 2px}\n#breathe-assistant #ba-guide .ps-next{width:100%;display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:9px;text-align:left;border-radius:14px;overflow-wrap:anywhere;padding:12px 14px}\n#breathe-assistant #ba-guide .ps-next span:first-child{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}\n#breathe-assistant #ba-guide .ps-next span:last-child{font-size:18px}\n#breathe-assistant .ba-input{padding:5px;gap:3px;border-radius:23px;border:1px solid #154c3824;background:#fff;align-items:center}\n#breathe-assistant .ba-input:focus-within{border-color:#26735f;box-shadow:0 0 0 3px #32785d13}\n#breathe-assistant .ba-input #ba-question{padding:10px 9px;font-size:14px;border:0;outline:none;background:transparent;box-shadow:none}\n#breathe-assistant .ba-input .ba-primary{padding:10px;display:grid;place-items:center;flex:none}\n#breathe-assistant .ba-section{margin:12px 0 0}\n#breathe-assistant .ba-reply{background:#ffffff83;border-radius:16px;font-size:13px;line-height:1.65}\n#breathe-assistant #ba-daily-plan{white-space:pre-line;overflow-wrap:anywhere;line-height:1.65}\n#breathe-assistant #ba-guide fieldset{padding:0;margin:0;border:0;min-width:0}\n#breathe-assistant #ba-guide legend{padding:0 0 7px;font-size:13px}\n#breathe-assistant #ba-guide .ps-choices{display:flex;flex-wrap:wrap;gap:7px}\n#breathe-assistant #ba-guide .ps-choices label{position:relative;display:flex;cursor:pointer}\n#breathe-assistant #ba-guide .ps-choices input{position:absolute;inset:0;opacity:0;width:100%;height:100%;margin:0;cursor:pointer}\n#breathe-assistant #ba-guide .ps-choices span{border-radius:24px;border:1px solid #154c3825;background:#ffffff91;padding:10px 14px;font-size:13px}\n#breathe-assistant #ba-guide .ps-choices input:checked+span{background:#105a46;color:white;border-color:#105a46}\n#breathe-assistant #ba-guide .ps-choices input:focus-visible+span{outline:2px solid #137958;outline-offset:3px}\n#breathe-assistant #ba-guide #ba-profile-form{gap:17px}\n#breathe-assistant #ba-guide .ps-plan{display:grid;gap:10px;overflow-wrap:anywhere}\n#breathe-assistant #ba-guide .ps-plan div{display:flex;align-items:baseline;gap:14px;font-size:13px;padding-top:10px;border-top:1px solid #0c4d3620}\n#breathe-assistant #ba-guide .ps-plan time{flex:none;font-size:12px;font-variant-numeric:tabular-nums;color:#40685c}\n#breathe-assistant #ba-guide .ps-check{display:flex;align-items:center;gap:10px;cursor:pointer}\n#breathe-assistant #ba-guide .ps-check input{min-height:0;flex:none;width:19px;height:19px;margin:0;accent-color:#165943}\n#breathe-assistant #ba-guide .bg-progress{height:3px;margin:7px 0 18px}\n#breathe-assistant #ba-guide .bg-nav{background:linear-gradient(transparent,#f4f9f5 25%);padding:14px 0 3px}\n#breathe-assistant #ba-guide .bg-nav .ba-primary{margin-left:auto;min-height:44px;padding:12px 19px}\n#breathe-assistant #ba-guide .bg-line button,#breathe-assistant #ba-guide .bg-nav button:not(.ba-primary){background:none;border-color:transparent;color:#426759;padding-inline:5px}\n#breathe-assistant:not([data-view=\"home\"]) .ba-scroll>[data-screen=home],\n#breathe-assistant:not([data-view=\"today\"]) .ba-scroll>[data-screen=today],\n#breathe-assistant:not([data-view=\"reminders\"]) .ba-scroll>[data-screen=reminders],\n#breathe-assistant:is([data-view=\"today\"],[data-view=\"reminders\"]) #ba-guide,\n#breathe-assistant[data-view=\"profile\"] .ba-footer{display:none}\n#breathe-assistant #ba-bell.has-due::after{content:\"\";position:absolute;right:7px;top:6px;width:8px;height:8px;border-radius:50%;background:#bf663d;box-shadow:0 0 0 2px #f7fbf6}\n#ba-launch{min-height:46px;border-radius:30px;gap:8px;padding:5px 14px 5px 5px}\n#ba-launch .ba-orb{width:34px;height:34px;font-size:19px}\nbody .ps-rhythm{display:flex;gap:8px;align-items:center;background:transparent;border:0;color:#154d3c;font:inherit;font-size:12px;padding:4px 0;text-align:left;cursor:pointer}\nbody .ps-rhythm:hover{text-decoration:underline;text-underline-offset:4px}\n@media(max-width:540px){#breathe-assistant{width:calc(100% - 16px);inset:auto 8px max(8px,env(safe-area-inset-bottom));max-height:calc(100dvh - 28px);border-radius:25px}#breathe-assistant .ba-scroll{padding:10px 17px 18px}#breathe-assistant .ba-head{padding:14px 15px 0}#breathe-assistant .ba-footer{padding:0 17px 16px}#breathe-assistant .ba-input #ba-question{font-size:16px}#breathe-assistant #ba-guide .ps-options button{font-size:12px;padding-inline:10px}}\n";
  document.head.append(style);
  const launch=document.createElement("button");
  launch.id="ba-launch";launch.type="button";launch.hidden=true;launch.setAttribute("aria-haspopup","dialog");launch.setAttribute("aria-controls","breathe-assistant");
  launch.innerHTML='<span class="ba-orb" aria-hidden="true">✧</span><span>Trợ lý</span><span class="ba-count" hidden></span>';
  const dialog=document.createElement("dialog");
  dialog.id="breathe-assistant";dialog.setAttribute("aria-labelledby","ba-title");
  dialog.innerHTML=`
<header class="ba-head">
    <button type="button" id="ba-back" aria-label="Về trợ lý" data-ps="home" hidden><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button>
    <h2 id="ba-title">Breathe</h2>
    <button type="button" data-ps="reminders" id="ba-bell" title="Lời nhắc" aria-label="Lời nhắc"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M18 9a6 6 0 1 0-12 0c0 5-2 5-2 8h16c0-3-2-3-2-8M10 20q2 2 4 0"/></svg></button>
    <button type="button" data-ps="profile" id="ba-person" title="Hồ sơ cá nhân" aria-label="Hồ sơ cá nhân"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 7 0 0 1 16 0"/></svg></button>
    <button type="button" class="ba-close" aria-label="Đóng trợ lý"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M6 18L18 6"/></svg></button>
  </header>
  <div class="ba-scroll">
    <section class="ba-section" data-screen="home">
      <div class="ba-reply" id="ba-reply" role="status"></div>
      <form id="ba-chat"><div class="ba-input"><input id="ba-question" aria-label="Câu hỏi" maxlength="160" required placeholder="Tạo việc gửi báo cáo ngày mai"><button aria-label="Gửi" class="ba-primary"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20V4m-7 7 7-7 7 7"/></svg></button></div><button id="ba-ai" type="button" hidden>Hỏi AI qua OpenCode</button><small>Hỏi AI sẽ gửi câu hỏi, tên việc và lịch hẹn tới OpenCode.</small></form>
    </section>
    <section data-screen="today">
      <div class="ba-hero"><div class="ba-metrics"><div class="ba-metric"><b id="ba-today">0</b><span>Việc hôm nay</span></div><div class="ba-metric"><b id="ba-late">0</b><span>Quá hạn</span></div><div class="ba-metric"><b id="ba-due">0</b><span>Đang nhắc</span></div></div></div>
      <p id="ba-daily-plan"></p>
      <button type="button" data-ps="reminders">Xem lời nhắc</button>
    </section>
    <section data-screen="reminders" class="ba-section"><h3>Đến giờ</h3><div class="ba-list" id="ba-inbox"></div></section>
    <section data-screen="reminders" class="ba-section"><h3>Sắp tới</h3><div class="ba-list" id="ba-next"></div></section>
    <section data-screen="reminders" class="ba-section"><h3>Lời nhắc mới</h3><form id="ba-manual"><label>Nội dung<input name="title" maxlength="160" required placeholder="Gửi báo cáo"></label><label>Thời điểm · giờ Việt Nam<input name="at" type="datetime-local" required></label><div class="ba-form-actions"><p class="ba-error" id="ba-error" role="alert"></p><button class="ba-primary">Thêm lời nhắc</button></div></form>
    <p class="ba-note">Breathe nhắc khi tab đang mở và kiểm tra lại lúc bạn quay lại. Lịch riêng được nhắc trước 10 phút.</p></section>
  </div>
  <footer class="ba-footer" id="ba-mode"></footer>`;
  style.textContent+="\n#breathe-assistant[data-view=profile] .ba-head h2{font:550 13px/1.35 \"Be Vietnam Pro\",sans-serif;color:#45675c;letter-spacing:.01em}\n#breathe-assistant[data-view=profile] .ba-head{padding:12px 17px 0 24px}\n#breathe-assistant[data-view=profile] .ba-scroll{padding-top:0}\n#breathe-assistant #ba-guide .ps-plan header{display:flex;align-items:center;justify-content:space-between;gap:10px;position:static;background:none;padding:0;border:0}\n#breathe-assistant #ba-guide .ps-plan header button{font-size:12px;padding:6px 11px;min-height:34px;flex:none;background:#dfeee7;border-color:transparent;color:#125642}\n#breathe-assistant #ba-guide .ps-plan div{align-items:center;min-width:0}\n#breathe-assistant #ba-guide .ps-plan input{min-width:0;flex:1;padding:10px 12px;min-height:43px}\n#breathe-assistant #ba-guide .ps-plan time{font-size:12px;font-weight:500}\n#breathe-assistant #ba-guide .bg-nav{background:transparent;position:static;padding-top:5px}\n#breathe-assistant #ba-guide .ps-plan{gap:8px}\n#breathe-assistant #ba-guide .ps-plan header strong{font-size:15px;min-width:0}\n#breathe-assistant #ba-guide #ba-profile-form{gap:13px}\n#breathe-assistant #ba-guide #ba-profile-form p{margin:0;line-height:1.6}\n#breathe-assistant #ba-guide .ps-choices span{transition:color .15s,background .15s}\n@media(prefers-reduced-motion:no-preference){\n@keyframes breatheReveal{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}\n#breathe-assistant #ba-guide :is(form,.ps-welcome){animation:breatheReveal .23s cubic-bezier(.22,.7,.3,1) both}\n}\n@media(max-width:600px){#breathe-assistant #ba-guide input:not([type=radio],[type=checkbox]){font-size:16px}#breathe-assistant #ba-guide .ps-choices{gap:5px}#breathe-assistant #ba-guide .ps-choices span{padding:10px 11px}}\n";
  document.body.append(launch,dialog);
  const get=s=>dialog.querySelector(s);
  const manual=get("#ba-manual");
  const aiButton=get("#ba-ai");aiButton.hidden=!hosted;
  const esc=v=>String(v??"").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[x]));
  const ready=()=>!hosted||(!locked&&!!currentUser&&document.documentElement.dataset.ready==="yes");
  let lastView="",lastUser=null,lastData=null;
  function setJobs(jobs){
    if(!ready())return false;
    if(JSON.stringify(flow.assistantJobs||[])===JSON.stringify(jobs))return true;
    flow.assistantJobs=jobs;
    storeFlow();
    return true;
  }
  function jobMarkup(r,due){
    const when=core.label(core.effective(r));
    const kind=r.kind==="task"?"Công việc":r.kind==="appointment"?"Lịch cá nhân":"Lời nhắc riêng";
    const action=due?'<button type="button" data-job="'+esc(r.id)+'" data-action="snooze">Hoãn 5 phút</button><button type="button" data-job="'+esc(r.id)+'" data-action="snooze15">15 phút</button>':'';
    return '<article class="ba-job"><p>'+esc(r.title)+'</p><small>'+esc(kind+" · "+when+(r.snoozeAt?" · Đã hoãn":""))+'</small><div class="ba-actions">'+action+'<button type="button" data-job="'+esc(r.id)+'" data-action="dismiss">'+(due?"Đã xem":"Bỏ lời nhắc")+'</button></div></article>';
  }
  function refresh(notify=true){
    launch.hidden=!ready();
    if(launch.hidden){if(dialog.open)dialog.close();lastData=null;lastView="";return}
    const account=hosted?currentUser.id:"local";
    if(lastUser!==account){
      lastUser=account;lastView="";get("#ba-reply").textContent="Thử nhập “Tạo việc gửi báo cáo ngày mai” hoặc chọn một câu hỏi.";get("#ba-question").value="";manual.reset();
    }
    const now=Date.now();
    let jobs=core.reconcile(state,flow,now);
    const due=core.summarize(state,flow,jobs,now).due;
    if(notify&&!document.hidden){
      const newly=due.filter(r=>r.announcedFor!==core.effective(r));
      if(newly.length){
        // A calendar alert might have been displayed before this script initialized.
        const unseen=newly.filter(r=>!(r.kind==="appointment"&&!r.snoozeAt&&Array.isArray(flow.alerted)&&flow.alerted.includes(JSON.parse(r.id)[1]+":"+r.sourceAt)));
        for(const r of newly)jobs=core.mark(jobs,r.id,"announce",now);
        setJobs(jobs);
        if(unseen.length)tideMessage(unseen.length===1?"Đến giờ · "+unseen[0].title:"Có "+unseen.length+" lời nhắc đến giờ. Mở Trợ lý để xem.");
      }
    }
    setJobs(jobs);
    lastData=core.summarize(state,flow,jobs,now);
    const badge=launch.querySelector(".ba-count");badge.hidden=!lastData.due.length;badge.textContent=String(Math.min(99,lastData.due.length));
    launch.setAttribute("aria-label","Mở trợ lý"+(lastData.due.length?", "+lastData.due.length+" lời nhắc đến giờ":""));
    get("#ba-bell").classList.toggle("has-due",!!lastData.due.length);
    if(!dialog.open)return;
    const signature=JSON.stringify([lastData.daily.length,lastData.late.length,lastData.due,lastData.future.slice(0,8),account]);
    if(signature===lastView)return;
    lastView=signature;
    get("#ba-today").textContent=String(lastData.daily.length);get("#ba-late").textContent=String(lastData.late.length);get("#ba-due").textContent=String(lastData.due.length);
    // Preserve keyboard focus only when the specific action remains present.
    const active=document.activeElement;
    const prev=active&&active.dataset?.job?{id:active.dataset.job,action:active.dataset.action}:null;
    get("#ba-inbox").innerHTML=lastData.due.slice(0,20).map(r=>jobMarkup(r,true)).join("")+(lastData.due.length>20?'<p class="ba-empty">Còn '+(lastData.due.length-20)+' lời nhắc. Xử lý các lời nhắc đầu tiên để xem tiếp.</p>':lastData.due.length?"":'<p class="ba-empty">Không có lời nhắc đến hạn.</p>');
    get("#ba-next").innerHTML=lastData.future.slice(0,8).map(r=>jobMarkup(r,false)).join("")||'<p class="ba-empty">Chưa có lời nhắc sắp tới.</p>';
    if(prev){const found=[...dialog.querySelectorAll("[data-job]")].find(b=>b.dataset.job===prev.id&&b.dataset.action===prev.action);(found||get(".ba-close")).focus({preventScroll:true});}
    get("#ba-mode").textContent=hosted?"@"+currentUser.username+" · "+(dirty||saving?"Đang đồng bộ":"Tài khoản riêng"):"Lưu trên trình duyệt này";
  }
  function safeRefresh(notify){
    try{refresh(notify);window.BreatheAssistantReady=ready();}
    catch{window.BreatheAssistantReady=false;}
  }
  launch.onclick=()=>{
    if(!ready()||dialog.open)return;
    const input=manual.elements.at; if(!input.value)input.value=core.localStamp(Date.now()+15*60000);
    lastView="";dialog.showModal();safeRefresh(true);get(".ba-close").focus();
  };
  get(".ba-close").onclick=()=>dialog.close();
  dialog.addEventListener("close",()=>{if(!launch.hidden&&!editor.open)launch.focus({preventScroll:true});});
  dialog.addEventListener("click",e=>{
    if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();return}
    const b=e.target.closest("button");
    if(!b||!ready())return;
    if(b.dataset.question){safeRefresh(false);if(lastData)get("#ba-reply").textContent=core.answer(b.dataset.question,lastData);return}
    if(!b.dataset.job)return;
    const now=Date.now(),jobs=core.reconcile(state,flow,now),action=b.dataset.action;
    setJobs(core.mark(jobs,b.dataset.job,action==="dismiss"?"dismiss":"snooze",now,action==="snooze15"?15:5));
    safeRefresh(false);
  });
  get("#ba-chat").onsubmit=e=>{e.preventDefault();if(!ready())return;safeRefresh(false);const input=get("#ba-question");if(lastData&&input.value.trim())get("#ba-reply").textContent=core.answer(input.value,lastData);input.value="";};
  aiButton.onclick=async()=>{
    if(!hosted||!ready()||aiButton.disabled)return;
    const question=get("#ba-question").value.trim();
    if(!question){get("#ba-question").focus();return}
    const account=currentUser.id;
    aiButton.disabled=true;get("#ba-reply").textContent="Đang nhận gợi ý từ máy chủ…";
    try{
      const result=await api("assistant/chat",{question});
      if(!ready()||currentUser.id!==account||!dialog.open)return;
      safeRefresh(false);
      get("#ba-reply").textContent=result.mode==="ai"&&typeof result.answer==="string"?"OpenCode · "+result.answer:"AI chưa sẵn sàng. Gợi ý tại chỗ:\n"+(lastData?core.answer(question,lastData):"Hãy mở lại trợ lý.");
    }catch{
      if(ready()&&currentUser.id===account&&dialog.open){safeRefresh(false);get("#ba-reply").textContent="Chưa kết nối được AI. "+(lastData?core.answer(question,lastData):"Hãy mở lại trợ lý.")}
    }finally{aiButton.disabled=false}
  };
  manual.onsubmit=e=>{
    e.preventDefault();if(!ready())return;
    const now=Date.now(),f=new FormData(manual),result=core.addManual(core.reconcile(state,flow,now),f.get("title"),core.parseStamp(f.get("at")),now,uid());
    const error=get("#ba-error");
    if(result.error){error.textContent=result.error;return}
    if(setJobs(result.jobs)){error.textContent="Đã thêm lời nhắc.";manual.reset();manual.elements.at.value=core.localStamp(now+15*60000);safeRefresh(false)}
  };
function starterPlan(profile,now=Date.now()){
  const p=profile&&typeof profile==="object"?profile:{};
  const norm=value=>String(value||"").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d").replace(/\s+/g," ").trim();
  const goal=String(p.goal||"").trim().slice(0,140);
  const text=norm(goal);
  const focusTime=/^([01]\d|2[0-3]):[0-5]\d$/.test(p.focusTime)?p.focusTime:"09:00";
  const minutes=[15,25,45].includes(p.focusMinutes)?p.focusMinutes:25;
  const plans=[
    [/\bdoc\b.*\bsach\b|cuon sach|quyen sach|\breading\b|\bbooks?\b/,6,"Đọc một cuốn sách mỗi tháng",["Chọn cuốn sách để bắt đầu","Đọc "+minutes+" phút và đánh dấu trang","Ghi lại ba ý hay"]],
    [/chay bo|chay \d|chay hang|marathon|running|\brun\b|5\s*km|10\s*km/,2,"Chạy bộ đều đặn mỗi tuần",["Chọn lịch chạy ba buổi mỗi tuần","Thử một buổi đi bộ xen kẽ chạy nhẹ","Ghi lại quãng đường vừa hoàn thành"]],
    [/tiet kiem|saving|save money|quy du phong|ngan sach|budget|tra no|giam no|dau tu|tai chinh/,1,"Xây quỹ tiết kiệm hằng tháng",["Ghi lại thu chi tháng này","Chốt mức tiết kiệm cố định","Mở quỹ riêng cho mục tiêu"]],
    [/\bthi\b|on thi|luyen thi|ky thi|thi cu|thi dai hoc|exam|\btest\b|chung chi/,4,"Ôn thi vững vàng và tự tin",["Lập đề cương ôn tập theo tuần","Làm "+minutes+" phút đề luyện mỗi ngày","Chữa lỗi sai và ghi điểm cần nhớ"]],
    [/tieng anh|tieng nhat|tieng han|tieng trung|tieng phap|ngoai ngu|language|english|ielts|toeic|jlpt|hsk|topik|giao tiep/,4,"Tự tin giao tiếp bằng ngoại ngữ",["Chọn một chủ đề để luyện nói","Luyện nói "+minutes+" phút mỗi ngày","Ghi âm để so sánh tiến bộ"]],
    [/portfolio|ho so nang luc|ho so nghe nghiep|ho so ca nhan|showcase|behance|website ca nhan|trang ca nhan|du an ca nhan/,0,"Hoàn thiện hồ sơ năng lực cá nhân",["Chọn ba dự án tiêu biểu","Viết mô tả ngắn cho từng dự án","Xem thử hồ sơ trên máy tính và điện thoại"]],
    [/noi dung|content|youtube|tiktok|podcast|newsletter|blog|ban tin|kenh|viet bai|viet lach|sang tac/,6,"Xây kênh nội dung đều đặn",["Chọn chủ đề cho ba bài đầu","Viết dàn ý bài đầu tiên","Viết "+minutes+" phút mỗi ngày"]],
    [/thiet ke|design|\bui\b|\bux\b|\bapp\b|ung dung|ra mat|launch|website|phan mem|san pham so|startup|khoi nghiep/,0,"Hoàn thiện thiết kế và ra mắt sản phẩm",["Phác thảo luồng trải nghiệm chính","Dựng bản mẫu trong "+minutes+" phút","Ghi lại phản hồi từ lần thử đầu tiên"]]
  ];
  const interest=String(p.interest||"").trim().slice(0,55);
  const topic=interest||String(p.role||"").trim().slice(0,55);
  const fallback={
    work:{area:0,title:"Hoàn thành một dự án",tasks:["Xác định kết quả cần bàn giao","Làm bản nháp đầu tiên","Xin phản hồi và chốt điểm cần sửa"]},
    study:{area:4,title:interest?"Học "+interest:"Học một kỹ năng mới",tasks:[topic?"Chọn một bài học về "+topic:"Chọn một kỹ năng để bắt đầu","Học "+minutes+" phút mỗi ngày","Ghi lại ba điều đã học"]},
    balance:{area:5,title:"Dành thời gian cho bản thân",tasks:["Chọn một khoảng nghỉ trong ngày","Dành "+minutes+" phút cho "+(interest||"điều mình thích"),"Ghi lại điều giúp mình dễ chịu hơn"]},
    create:{area:6,title:"Hoàn thành một sản phẩm sáng tạo",tasks:[topic?"Tìm ba ý tưởng về "+topic:"Tìm ba ý tưởng mới","Phác thảo "+minutes+" phút mỗi ngày","Chọn một chi tiết để hoàn thiện"]}
  };
  const match=plans.find(([re])=>re.test(text||(["study","create"].includes(p.priority)?norm(interest):"")));
  const chosen=match?{area:match[1],title:match[2],tasks:match[3]}:(Object.hasOwn(fallback,p.priority)?fallback[p.priority]:fallback.work);
  const title=(goal||chosen.title).slice(0,140);
  const today=new Date(now+25200000).toISOString().slice(0,10);
  const first=Date.parse(today+"T"+focusTime+":00+07:00")>now?0:1;
  const day=i=>new Date(now+25200000+(i+first)*86400000).toISOString().slice(0,10);
  return {title,area:chosen.area,tasks:chosen.tasks.map((title,i)=>{
    const task={title:title.slice(0,140),date:day(i)};
    if(title.includes(minutes+" phút"))task.focusMinutes=minutes;
    return task;
  })};
}

function parseTaskTiming(input,now=Date.now()){
  let title=input.trim(),date="",reminderTime="";
  const day=n=>new Date(now+25200000+n*86400000).toISOString().slice(0,10);
  for(let i=0;i<2;i++){
    const d=title.match(/\s+(?:vào\s+)?(hôm nay|ngày mai|mai|tuần sau|\d{1,2}\/\d{1,2}\/\d{4})[.!?]?$/iu);
    if(!date&&d){
      const s=d[1].toLowerCase();
      const iso=s.includes("/")?s.split("/").reverse().map(x=>x.padStart(2,"0")).join("-"):day(s==="hôm nay"?0:s==="tuần sau"?7:1);
      if(!Number.isFinite(core.parseStamp(iso+"T09:00")))break;
      date=iso;title=title.slice(0,d.index).trim();continue;
    }
    const t=title.match(/\s+(?:(?:vào\s+)?lúc\s+|vào\s+)?([01]?\d|2[0-3])(?::([0-5]\d)|\s*(?:h|giờ)(?:\s*([0-5]?\d)(?:\s*phút)?)?)(?:\s*(sáng|chiều|tối|trưa))?[.!?]?$/iu);
    if(reminderTime||!t)break;
    let h=Number(t[1]);const part=t[4]?.toLowerCase();
    if(part&&h>12)break;
    if(part&&part!=="sáng"&&h<12)h+=12;
    if(part==="sáng"&&h===12)h=0;
    reminderTime=String(h).padStart(2,"0")+":"+String(t[2]||t[3]||0).padStart(2,"0");
    title=title.slice(0,t.index).trim();
  }
  if(reminderTime&&!date)date=day(core.parseStamp(day(0)+"T"+reminderTime)>now?0:1);
  return {title,date,...(reminderTime?{reminderTime}:{})};
}
  function installPlannerGuide(){
  const host=document.createElement("section");
  host.id="ba-guide";
  const scroll=get(".ba-scroll");
  scroll.prepend(host);
  const labels={task:"công việc",goal:"mục tiêu"};
  const suggestions={
    task:[
      {title:"Gửi báo cáo tuần",days:1,hint:"Tổng hợp số liệu và gửi cho nhóm"},
      {title:"Chuẩn bị cuộc họp",days:0,hint:"Chốt nội dung cần trao đổi"},
      {title:"Ôn 10 từ tiếng Anh",days:0,hint:"Một việc nhỏ để bắt đầu hôm nay"}
    ],
    goal:[
      {title:"Đọc 12 cuốn sách",days:365,category:"Cá nhân",area:6,steps:["Chọn cuốn sách đầu tiên","Đọc 15 phút mỗi ngày","Ghi lại ba ý sau mỗi cuốn"]},
      {title:"Chạy 5 km đầu tiên",days:84,category:"Cá nhân",area:2,steps:["Chọn lịch tập phù hợp","Theo dõi quãng đường mỗi tuần","Hoàn thành 5 km khi sẵn sàng"]},
      {title:"Ra mắt dự án đầu tiên",days:60,category:"Công việc",area:0,steps:["Xác định người dùng đầu tiên","Thử bản mẫu với 3 người","Điều chỉnh và ra mắt"]},
      {title:"Tự tin giao tiếp tiếng Anh",days:90,category:"Học tập",area:4,steps:["Chọn chủ đề luyện nói","Luyện hội thoại mỗi tuần","Ghi âm để so sánh tiến bộ"]}
    ]
  };
  let draft=null,step=0,linkedGoal=null,returnControl;
  const dateIn=days=>core.localDay(Date.now()+days*86400000);
  const pretty=value=>value?value.split("-").reverse().join("/"):"Chưa xếp ngày";
  const btn=(action,label,extra="")=>`<button type="button" data-guide="${action}" ${extra}>${label}</button>`;
  const chosen=(a,b)=>a===b?' selected':"";
  const guest=()=>hosted?currentUser?.id:"local";
  function home(){step=0;draft=null;dialog.classList.remove("guiding");}
  function start(kind,seed="",link=""){
    if(!ready()||!Object.hasOwn(labels,kind))return;
    draft={kind,user:guest(),title:seed.trim().slice(0,140),date:"",reminderTime:state.profile?.focusTime||"09:00",due:"",goalId:link,category:"",area:lifeAreas[0],note:""};
    if(seed.trim()){
      if(kind==="task")Object.assign(draft,parseTaskTiming(draft.title));
      const match=draft.title.match(/\s+(?:vào\s+)?(hôm nay|ngày mai|mai|tuần sau|\d{1,2}\/\d{1,2}\/\d{4})[.!?]?$/iu);
      if(match){
        const token=match[1].toLocaleLowerCase("vi");
        let day=token.includes("/")?token.split("/").reverse().map(s=>s.padStart(2,"0")).join("-"):dateIn(token==="hôm nay"?0:token==="tuần sau"?7:1);
        if(Number.isFinite(core.parseStamp(day+"T09:00"))){draft[kind==="goal"?"due":"date"]=day;draft.title=draft.title.slice(0,match.index).trim()}
      }
      const norm=s=>s.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/đ/g,"d");
      const title=norm(draft.title);
      const ix=kind==="goal"?[/doc.*sach/,/chay.*5\s*km/,/ra mat.*du an/,/tieng anh/].findIndex(re=>re.test(title)):-1;
      if(ix>=0)choose(ix,true);
      else renderStep(2);
    }else renderStep(1);
  }
  function choose(index,keepTitle=false){
    const template=suggestions[draft.kind][index];
    const goal=draft.kind==="goal";
    if(!keepTitle)draft.title=template?.title||"";
    if(goal){
      draft.category=template?.category||"Cá nhân";
      draft.area=lifeAreas[template?.area??4];
      draft.note=template?template.steps.map((s,i)=>(i+1)+". "+s).join("\n"):"";
      if(!keepTitle||!draft.due)draft.due=template?dateIn(template.days):"";
    }else draft.date=template?dateIn(template.days):"";
    renderStep(2);
  }
  function capture(){
    if(step!==2)return;
    for(const field of host.querySelectorAll("[name]")){
      if(Object.hasOwn(draft,field.name)&&!["user","kind"].includes(field.name))draft[field.name]=field.value;
    }
    draft.title=draft.title.trim();
  }
  function renderStep(n){
    step=n;dialog.dataset.view="guide";dialog.classList.add("guiding");get("#ba-person").hidden=true;get("#ba-bell").hidden=true;get("#ba-back").hidden=true;get("#ba-title").textContent="Breathe";
    const goal=draft.kind==="goal",kind=labels[draft.kind],when=goal?"due":"date";
    const title=n===1?"Chọn một mẫu để bắt đầu":n===2?(goal?"Bạn muốn đạt điều gì?":"Bạn cần làm việc gì?"):"Kiểm tra bản nháp";
    const options=state.goals.map(g=>`<option value="${esc(g.id)}"${chosen(g.id,draft.goalId)}>${esc(g.title)}</option>`).join("");
    let body="";
    if(n===1){
      body=`<div class="bg-list">${suggestions[draft.kind].map((s,i)=>btn("pick",`<span><b>${esc(s.title)}</b><small>${esc(s.hint||s.steps[0])}</small></span><span aria-hidden="true">›</span>`,`data-template="${i}"`)).join("")}
      ${btn("custom","＋ Viết "+kind+" của tôi")}</div>`;
    }else if(n===2){
      const days=goal?[[7,"1 tuần"],[30,"30 ngày"],[90,"90 ngày"]]:[[0,"Hôm nay"],[1,"Ngày mai"],[7,"Sau 1 tuần"]];
      body=`<label>Tên ${kind}<input name="title" required maxlength="140" value="${esc(draft.title)}" placeholder="${goal?"Ví dụ: Đọc 12 cuốn sách":"Ví dụ: Gửi báo cáo"}"></label>
      <label>${goal?"Hạn hoàn thành":"Ngày dự kiến"}<input type="date" name="${when}" value="${esc(draft[when])}"></label>
      <div class="bg-days">${days.map(([d,l])=>btn("date",l,`data-days="${d}"`)).join("")}${btn("clear","Để sau")}</div>
      ${goal?`<div class="bg-pair"><label>Nhóm<input name="category" maxlength="140" value="${esc(draft.category)}"></label>
      <label>Lĩnh vực<select name="area">${lifeAreas.map(a=>`<option${chosen(draft.area,a)}>${esc(a)}</option>`).join("")}</select></label></div>
      <label>Ghi chú và các bước gợi ý<textarea name="note" rows="4" maxlength="500" placeholder="Bước đầu tiên bạn có thể thực hiện là gì?">${esc(draft.note)}</textarea></label>`:
      `<label>Giờ nhắc khi có ngày · Việt Nam<input type="time" name="reminderTime" required value="${esc(draft.reminderTime)}"></label><label>Mục tiêu liên quan<select name="goalId"><option value="">Không gắn mục tiêu</option>${options}</select></label>`}`;
    }else{
      const related=state.goals.find(g=>g.id===draft.goalId);
      const rows=goal?[["Nhóm",draft.category||"Chưa chọn"],["Lĩnh vực",draft.area],["Hạn hoàn thành",pretty(draft.due)],["Ghi chú",draft.note||"Chưa có"]]:[["Ngày dự kiến",pretty(draft.date)+(draft.date?" · "+draft.reminderTime:"")],["Mục tiêu",related?.title||"Không gắn mục tiêu"]];
      body=`<div class="bg-review"><strong>${esc(draft.title)}</strong>${rows.map(([k,v])=>`<div><small>${k}</small><p>${esc(v)}</p></div>`).join("")}</div><p>Bạn vẫn có thể chỉnh sửa trong biểu mẫu. Chỉ khi bấm Lưu, ${kind} mới được tạo.</p>`;
    }
    host.innerHTML=`<div class="bg-line"><span>Bước ${n}/3 · ${goal?"Mục tiêu":"Công việc"}</span>${btn("cancel","Hủy")}</div>
    <div class="bg-progress" aria-hidden="true"><i style="width:${n*100/3}%"></i></div>
    <h3 tabindex="-1">${title}</h3><form>${body}<div role="alert" class="ba-error"></div>
    <div class="bg-nav">${btn("back",n===1?"Về trợ lý":"Quay lại")}${n===1?"":`<button class="ba-primary" type="submit">${n===2?"Xem bản nháp":"Điền vào biểu mẫu"}</button>`}</div></form>`;
    scroll.scrollTop=0;
    host.querySelector("h3").focus({preventScroll:true});
  }
  function fill(){
    if(!ready()||!draft||guest()!==draft.user||editor.open)return;
    if(draft.kind==="task"&&draft.goalId&&!state.goals.some(g=>g.id===draft.goalId)){
      draft.goalId="";renderStep(2);host.querySelector("[role=alert]").textContent="Mục tiêu cũ đã bị xóa. Bạn chọn lại nhé.";return;
    }
    const proposal={...draft},prior=new Set(state.goals.map(g=>g.id));
    dialog.close();
    showEditor(proposal.kind);
    previousFocus=launch;
    const form=editor.querySelector("form");
    for(const name of proposal.kind==="goal"?["title","category","area","due","note"]:["title","date","reminderTime","goalId"]){
      const control=form.elements.namedItem(name);
      if(control)control.value=proposal[name];
    }
    const title=form.elements.namedItem("title");
    title.focus();
    if(proposal.kind==="goal"){
      editor.addEventListener("close",()=>{
        if(!ready()||proposal.user!==guest())return;
        const saved=state.goals.find(g=>!prior.has(g.id)&&g.title===title.value.trim());
        if(saved)linkedGoal=saved.id;
      },{once:true});
    }
  }
  host.addEventListener("click",e=>{
    const b=e.target.closest("button[data-guide]");
    if(!b||!ready())return;
    const a=b.dataset.guide;
    if(a==="task"||a==="goal")return start(a);
    if(a==="linked")return start("task","",linkedGoal);
    if(!draft||draft.user!==guest())return returnControl();
    if(a==="cancel"||a==="back"&&step===1){returnControl();host.querySelector("button")?.focus();return}
    if(a==="back"){capture();return renderStep(step-1)}
    if(a==="pick"||a==="custom")return choose(a==="pick"?Number(b.dataset.template):-1);
    if(a==="date"||a==="clear")host.querySelector('input[type="date"]').value=a==="clear"?"":dateIn(Number(b.dataset.days));
  });
  host.addEventListener("submit",e=>{
    e.preventDefault();
    if(!draft||!ready()||guest()!==draft.user)return;
    if(step===2){
      capture();
      if(!draft.title){host.querySelector("[role=alert]").textContent="Bạn nhập tên trước khi tiếp tục nhé.";host.querySelector("input").focus();return}
      renderStep(3);
    }else if(step===3)fill();
  });
  get("#ba-chat").addEventListener("submit",e=>{
    const input=get("#ba-question");
    const match=input.value.trim().match(/^(?:(?:hãy |giúp (?:tôi|mình|anh) )?(?:thêm|tạo|lập|đặt)\s+(?:(?:cho|giúp) (?:tôi|mình|anh) )?(?:một )?)(mục tiêu|công việc|việc|task)(?:\s*[:\-]\s*|\s+|$)(.*)$/iu);
    if(!match||!ready())return;
    e.preventDefault();e.stopImmediatePropagation();
    input.value="";start(match[1].toLocaleLowerCase("vi")==="mục tiêu"?"goal":"task",match[2]);
  },true);
function installPersonalSpace(){
  const addressOptions=["Bạn","Anh","Chị","Chỉ dùng tên"];
  const priorities={work:"Công việc",study:"Học tập",balance:"Cân bằng",create:"Sáng tạo"};
  let person=null,phase=0,review=null,editingPlan=false;
  returnControl=landing;
  const panel=get(".ba-scroll");
  
  
  const view=(name)=>{
    dialog.dataset.view=name;
    dialog.classList.remove("guiding");
    panel.scrollTop=0;
    get("#ba-title").textContent=({home:"Breathe",profile:"Không gian riêng",reminders:"Lời nhắc",today:"Hôm nay",guide:"Breathe"})[name]||"Breathe";
    get("#ba-back").hidden=name==="home"||name==="guide"||name==="profile";
    get("#ba-person").hidden=name!=="home";
    get("#ba-bell").hidden=name!=="home";
  };
  const headline=()=>{const p=state.profile||{},name=String(state.displayName||currentUser?.username||"").trim().slice(0,40);
    const prefix=["Anh","Chị"].includes(p.address)?p.address.toLowerCase()+" ":"";
    return name?"Chào "+prefix+name:"Chào bạn";
  };
  function landing(){
    view("home");home();
    const goal=state.goals.find(g=>g.id===linkedGoal);
    const data=lastData||core.summarize(state,flow,[],Date.now());
    const task=[...data.late,...data.daily,...data.upcoming,...data.undated][0];
    const subtitle=task?(data.late.length?"Có "+data.late.length+" việc quá hạn.":"Việc tiếp theo"):"Bạn muốn bắt đầu từ đâu?";
    const action=goal?btn("linked","Tạo việc cho mục tiêu vừa lưu","class='ps-next'"):
      task?`<button type="button" data-ps="focus" class="ps-next"><span>${esc(task.title)}</span><span aria-hidden="true">▷</span></button>`:"";
    host.innerHTML=`<div class="ps-welcome"><h3>${esc(headline())}</h3><p>${esc(goal?goal.title:subtitle)}</p>${action}</div>
      <div class="ps-options">${btn("task","＋ Công việc","aria-label='Tạo công việc'")}${btn("goal","◎ Mục tiêu","aria-label='Tạo mục tiêu'")}<button type="button" data-ps="today">Hôm nay</button></div>
      ${!state.profile?'<button type="button" class="ps-setup" data-ps="profile">Thiết lập không gian riêng →</button>':""}`;
    const focus=host.querySelector('[data-ps="focus"]');
    if(focus)focus.onclick=()=>{if(!ready())return;dialog.close();tideLink("one",{dataset:{id:task.id}})};
    get("#ba-reply").textContent="";
    get("#ba-question").value="";
    get("#ba-mode").textContent=hosted?"@"+currentUser.username+" · "+(dirty||saving?"Đang đồng bộ":"Tài khoản riêng"):"Lưu trên trình duyệt này";
    panel.scrollTop=0;
  }
  function begin(){
    const p=state.profile||{};
    person={user:guest(),name:String(state.displayName||"").slice(0,40),address:addressOptions.includes(p.address)?p.address:"Bạn",
      role:String(p.role||"").slice(0,55),interest:String(p.interest||"").slice(0,55),
      priority:Object.hasOwn(priorities,p.priority)?p.priority:"work",goal:String(p.goal||"").slice(0,115),
      focusTime:/^([01]\d|2[0-3]):[0-5]\d$/.test(p.focusTime)?p.focusTime:"09:00",
      focusMinutes:[15,25,45].includes(p.focusMinutes)?p.focusMinutes:25,
      addPlan:!p.version&&!state.goals.length&&!state.tasks.length};
    review=null;editingPlan=false;draw(1);
  }
  function collect(){
    for(const el of host.querySelectorAll("[name]")){
      if(phase===5&&review&&/^item[012]$/.test(el.name)){
        const task=review.tasks[Number(el.name.at(-1))];
        if(el.value.trim()!==task.title){task.title=el.value.trim().slice(0,140);task.edited=true}
        continue;
      }
      if(!Object.hasOwn(person,el.name)||el.name==="user"||el.type==="radio"&&!el.checked)continue;
      person[el.name]=el.type==="checkbox"?el.checked:el.name==="focusMinutes"?Number(el.value):el.value.trim();
    }
  }
  function draw(n){
    view("profile");phase=n;
    const input=(key,label,ph,max,required="")=>`<label>${label}<input autocomplete="off" name="${key}" placeholder="${ph}" maxlength="${max}" value="${esc(person[key])}" ${required}></label>`;
    const choices=(key,label,items)=>`<fieldset><legend>${label}</legend><div class="ps-choices">${items.map(([k,l])=>`<label><input type="radio" name="${key}" value="${esc(k)}" ${String(person[key])===String(k)?"checked":""}><span>${esc(l)}</span></label>`).join("")}</div></fieldset>`;
    const headings=["Mình nên gọi bạn là gì?","Một chút về bạn","Điều gì quan trọng nhất?","Khi nào bạn dễ tập trung?","Kế hoạch của bạn"];
    let body="";
    if(n===1)body=input("name","Tên hiển thị","Tên hoặc biệt danh",40,"required")+choices("address","Cách xưng hô",addressOptions.map(x=>[x,x]));
    if(n===2)body=input("role","Bạn đang làm gì?","Ví dụ: Thiết kế sản phẩm",55)+input("interest","Bạn thích điều gì?","Ví dụ: Nhiếp ảnh",55)+'<p>Có thể để trống cả hai mục.</p>';
    if(n===3)body=choices("priority","Ưu tiên hiện tại",Object.entries(priorities))+input("goal","Mục tiêu của bạn","Để trống để nhận gợi ý",115);
    if(n===4)body=`<label>Giờ tập trung · Việt Nam<input type="time" name="focusTime" required value="${esc(person.focusTime)}"></label>`+choices("focusMinutes","Độ dài một phiên",[15,25,45].map(n=>[n,n+" phút"]))+'<p>Giờ này dùng để nhắc các việc trong kế hoạch mới khi trang đang mở.</p>';
    if(n===5){
      const proposal=starterPlan(person);
      if(review?.title===proposal.title&&review.priority===person.priority){
        review.tasks.forEach((t,i)=>{if(t.edited)Object.assign(proposal.tasks[i],{title:t.title,edited:true})});
      }
      review={...proposal,priority:person.priority};
      const existing=state.goals.some(g=>g.title.trim().toLocaleLowerCase("vi")===review.title.trim().toLocaleLowerCase("vi"));
      if(existing)person.addPlan=false;
      body=`<p>${esc(person.name)} · ${esc(priorities[person.priority])} · ${esc(person.focusTime)} · ${person.focusMinutes} phút</p>
        <div class="ps-plan"><header><strong>${esc(review.title)}</strong>${existing?"":'<button data-ps="edit-plan" type="button">'+(editingPlan?"Xong":"Sửa việc")+'</button>'}</header>
        ${existing?"":review.tasks.map((t,i)=>`<div><time datetime="${t.date}">${pretty(t.date).slice(0,5)}</time>${editingPlan?`<input name="item${i}" aria-label="Việc ngày ${pretty(t.date)}" maxlength="140" value="${esc(t.title)}">`:`<span>${esc(t.title)}</span>`}</div>`).join("")}</div>
        ${existing?'<p>Mục tiêu này đã có trong sổ. Breathe chỉ cập nhật hồ sơ.</p>':'<label class="ps-check"><input name="addPlan" type="checkbox" '+(person.addPlan?'checked':'')+'>Thêm mục tiêu và 3 việc vào sổ</label>'}
        <p>${hosted?"Lưu cho tài khoản @"+esc(currentUser.username)+".":"Lưu trên trình duyệt này. Người dùng cùng hồ sơ trình duyệt có thể xem dữ liệu."}</p>`;
    }
    host.innerHTML=`<div class="bg-line"><span>${n} / 5</span><button type="button" data-ps="skip">Để sau</button></div>
    <div class="bg-progress" aria-hidden="true"><i style="width:${20*n}%"></i></div><h3 tabindex="-1">${headings[n-1]}</h3>
    <form id="ba-profile-form">${body}<div role="alert" class="ba-error"></div><div class="bg-nav">${n>1?'<button type="button" data-ps="previous">Quay lại</button>':""}<button type="submit" class="ba-primary">${n===5?"Lưu và mở sổ":n===4?"Xem kế hoạch":"Tiếp tục"}</button></div></form>`;
    host.querySelector("h3").focus({preventScroll:true});
    panel.scrollTop=0;
  }
  function saveProfile(){
    const p=person;
    if(!ready()||p.user!==guest()||!review)return;
    const profile={version:1,address:p.address,role:p.role,interest:p.interest,priority:p.priority,goal:p.goal,focusTime:p.focusTime,focusMinutes:p.focusMinutes};
    const add=p.addPlan&&!state.goals.some(g=>g.title.trim().toLocaleLowerCase("vi")===review.title.trim().toLocaleLowerCase("vi"));
    if(add&&review.tasks.some(t=>!t.title)){
      host.querySelector("[role=alert]").textContent="Hãy đặt tên cho từng việc trước khi lưu.";return;
    }
    const id=uid(),previous=flow;
    const idle=!flow.until&&flow.left===flow.minutes*60;
    const tasks=add?review.tasks.map(t=>({title:t.title,date:t.date,id:uid(),done:false,goalId:id,reminderTime:p.focusTime})):[];
    if(idle)flow={...flow,minutes:p.focusMinutes,left:p.focusMinutes*60,task:tasks[0]?.id||flow.task};
    const saved=update(next=>{
      next.displayName=p.name;next.profile=profile;
      if(add){
        next.goals.push({id,title:review.title,category:priorities[p.priority],area:lifeAreas[review.area],due:"",note:"",steps:[]});
        next.tasks.push(...tasks);
      }
    });
    if(!saved){flow=previous;host.querySelector("[role=alert]").textContent="Chưa lưu được. Hãy kiểm tra dung lượng trình duyệt.";return}
    if(!hosted&&idle)storeFlow();
    if(add){selectedDate=tasks[0].date;week=monday(selectedDate);moodDate=selectedDate}
    dialog.close();if(route()!=="today")location.hash="today";else render();
    safeRefresh(false);
    alertToast(hosted?"Đang đồng bộ hồ sơ…":add?"Đã thêm kế hoạch ba ngày.":"Đã lưu hồ sơ trên trình duyệt.");
  }
  function action(e){
    const b=e.target.closest("[data-ps]");
    if(!b||!ready())return;
    const a=b.dataset.ps;
    if(a==="profile")begin();
    else if(a==="skip"||a==="home"){person=null;landing()}
    else if(a==="previous"&&person){collect();editingPlan=false;draw(phase-1)}
    else if(a==="edit-plan"&&phase===5&&person){
      collect();
      if(editingPlan&&review.tasks.some(t=>!t.title)){
        host.querySelector("[role=alert]").textContent="Hãy đặt tên cho từng việc.";return
      }
      editingPlan=!editingPlan;draw(5);
      host.querySelector(editingPlan?'[name="item0"]':'[data-ps="edit-plan"]')?.focus();
    }
    else if(a==="reminders"||a==="today"){
      safeRefresh(false);view(a);
      if(a==="today")get("#ba-daily-plan").textContent=core.answer("Hôm nay",lastData).replace("25 phút",(state.profile?.focusMinutes||25)+" phút").replace(" Đây là gợi ý theo quy tắc, chưa sử dụng mô hình AI.","");
    }
  }
  dialog.addEventListener("click",action);
  host.addEventListener("submit",e=>{
    if(e.target.id!=="ba-profile-form")return;
    e.stopImmediatePropagation();e.preventDefault();
    if(!ready()||!person||person.user!==guest())return;
    collect();
    if(phase===1&&!person.name){host.querySelector("[role=alert]").textContent="Hãy nhập tên bạn muốn dùng.";return}
    if(phase===4&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(person.focusTime))return;
    if(phase===5)saveProfile();else draw(phase+1);
  },true);
  let firstVisit=true;
  function welcome(){
    if(!ready()||!firstVisit||document.hidden)return;
    if(state.profile?.version||state.tasks.length||state.goals.length||state.habits.length||state.vision.length||location.search.includes("state=")||route()!=="today"||flow.until){firstVisit=false;return}
    if(document.querySelector("dialog[open]"))return;
    const key="breathe.welcome.v3."+(hosted?currentUser.id:"guest");
    firstVisit=false;
    try{if(localStorage.getItem(key))return;localStorage.setItem(key,"1")}catch{}
    launch.hidden=false;launch.click();if(dialog.open)begin();
  }
  launch.addEventListener("click",()=>{if(ready()&&dialog.open){firstVisit=false;landing()}});
  dialog.addEventListener("close",()=>{person=null;review=null;phase=0;dialog.dataset.view="home"});
  window.addEventListener("breathe-profile",()=>{if(!ready())return;if(!dialog.open)launch.click();if(dialog.open)begin()});
  document.addEventListener("visibilitychange",welcome);
  const welcomeTimer=window.setInterval(()=>{if(!firstVisit)window.clearInterval(welcomeTimer);else welcome()},700);
}
  installPersonalSpace();
  dialog.addEventListener("close",()=>{draft=null;step=0;host.replaceChildren();dialog.classList.remove("guiding")});
}
  installPlannerGuide();
  window.setInterval(()=>safeRefresh(true),5000);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)safeRefresh(true)});
  window.addEventListener("storage",()=>safeRefresh(false));
  safeRefresh(true);
})(core);
})();
});
