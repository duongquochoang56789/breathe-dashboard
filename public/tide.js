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
 const flow={...cloneSnap(rf)};
 for(const k of ["minutes","left","until","task"]){
  if(k in bf||k in rf||k in lf)flow[k]=mergeScalar(bf[k],rf[k],lf[k]);
 }
 flow.log=mergeLog(rf.log,lf.log);
 flow.appointments=mergeIdArray(bf.appointments,rf.appointments,lf.appointments);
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
 initGreen();initStudio();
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
 return `<section class="day-dock" aria-label="Không gian cá nhân">
 <button data-link="reminders"><span>${plannerIcon("tasks")} Lịch sắp tới</span><b data-next>${text(nextHint())}</b></button>
 <button data-link="listen"><span>Âm nhạc</span><b data-tune>${text(trackName||player.title||"Chọn tệp nhạc")}</b></button>
 <a href="#summary"><span>${plannerIcon("summary")} Hôm nay</span><b>${Math.floor(sec/60)} phút tập trung</b></a>
 <button data-link="setup" class="dock-settings" aria-label="Kết nối Spotify và Google Calendar">Kết nối</button></section>`
}
function tideLink(k,btn){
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
 const seen=flow.alerted||[],due=tideEvents().filter(x=>x.at>=now-30000&&x.at-now<=600000&&!seen.includes((x.id||"google")+":"+x.at));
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
