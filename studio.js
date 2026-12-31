"use strict";
const flowKey="breathe.flow.v1";
const localDay=(ms=Date.now())=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Ho_Chi_Minh",year:"numeric",month:"2-digit",day:"2-digit"}).format(ms);
const clockVN=ms=>new Intl.DateTimeFormat("vi-VN",{timeZone:"Asia/Ho_Chi_Minh",hourCycle:"h23",hour:"2-digit",minute:"2-digit"}).format(ms);
const two=n=>String(n).padStart(2,"0");
const lengthText=seconds=>two(Math.floor(seconds/60))+":"+two(seconds%60);
function getFlow(){
  try{
    const f=!hosted&&JSON.parse(localStorage.getItem(flowKey));
    if(f&&[15,25,45].includes(f.minutes)&&Array.isArray(f.log)&&Number.isFinite(f.left)&&f.left>=0&&Number.isFinite(f.until))return f;
  }catch{}
  return {minutes:25,left:1500,until:0,task:"",log:[]};
}
let flow=getFlow();
function storeFlow(){
 if(hosted)return queueSync();
 try{localStorage.setItem(flowKey,JSON.stringify(flow))}
 catch{alertToast("Phiên này chỉ được giữ đến khi đóng trang.")}
}
function leftAt(now=Date.now()){return flow.until?Math.max(0,Math.ceil((flow.until-now)/1000)):flow.left}
function flowTotal(){return flow.quick?.seconds||flow.minutes*60}
function canStartQuick(){return !flow.until&&!flow.quick&&flow.left===flow.minutes*60}
function startQuick(task,minutes){
 if(!canStartQuick()||!Number.isInteger(minutes)||minutes<2||minutes>5||!task||task.done)return false;
 flow.quick={id:uid(),seconds:minutes*60,previous:flow.task,goalId:task.goalId||""};
 flow.task=task.id;
 flow.left=flow.quick.seconds;
 flowAction("start");
 return true;
}
function resetTimer(){
 delete flow.sessionId;delete flow.sessionGoalId;
 if(flow.quick){flow.task=flow.quick.previous;delete flow.quick}
 flow.left=flow.minutes*60;flow.until=0;
}
function logFlow(now=Date.now()){
 window.FlowMusic?.sync(false);
 const seconds=flowTotal()-leftAt(now);
 if(seconds>0)flow.log.push({id:flow.quick?.id||flow.sessionId||(flow.until?"legacy-"+flow.until+"-"+flow.minutes:uid()),goalId:flow.quick?.goalId??flow.sessionGoalId??"",day:localDay(flow.until&&flow.until<=now?flow.until:now),seconds,task:flow.task});
 resetTimer();
 storeFlow();
}
function settle(now=Date.now()){
 if(flow.until && now>=flow.until){
  if(flow.quick)flow.quickEnd={task:flow.task,seconds:flow.quick.seconds};
  logFlow(now);alertToast("Đã ghi nhận phiên tập trung.");return true;
 }return false;
}
function sessionCard(compact=false){
 const total=flowTotal(),left=leftAt(),idle=canStartQuick();
 const existing=state.tasks.find(t=>t.id===flow.task);
 return `<section class="card session ${compact?"compact-flow":""}">
  <div class="row"><small>TẬP TRUNG</small><span class="status-text">${flow.until?"Đang chạy":idle?"Sẵn sàng":"Đã tạm dừng"}</span></div>
  <div class="timer-face" style="--pct:${100*(1-left/total)}%"><span id="focus-clock" role="timer">${lengthText(left)}</span></div>
  <div class="row choices">${[15,25,45].map(n=>`<button class="btn" data-flow="${n}" aria-pressed="${flow.minutes===n}" ${idle?"":"disabled"}>${n}′</button>`).join("")}</div>
  <select aria-label="Việc cần tập trung" id="flow-task" ${idle?"":"disabled"}><option value="">Tập trung tự do</option>${state.tasks.filter(t=>!t.done||t===existing).map(t=>`<option value="${text(t.id)}" ${t===existing?"selected":""}>${text(t.title)}</option>`).join("")}</select>
  <div class="flow-actions"><button class="btn primary" data-flow="start">${flow.until?"Tạm dừng":idle?"Bắt đầu":"Tiếp tục"}</button>
   ${idle?'<a class="btn" href="#summary">Thống kê</a>':'<button class="btn" data-flow="save">Kết thúc và lưu</button><button class="btn" data-flow="reset">Đặt lại</button>'}</div></section>`;
}
function weekLog(){
 const today=localDay(),start=offsetDate(today,-6);
 const series=days.map((_,i)=>{let date=offsetDate(start,i);
 const list=flow.log.filter(l=>l.day===date);
 return {date,count:list.length,time:list.reduce((a,l)=>a+l.seconds,0)}});
 const peak=Math.max(60,...series.map(d=>d.time));
 const sum=series.reduce((n,d)=>n+d.time,0);
 return `<section class="card flow-log"><small>7 NGÀY GẦN NHẤT</small><h2>${Math.floor(sum/60)} phút ${sum%60?sum%60+" giây":""}</h2>
 <p class="quiet">${series.reduce((n,d)=>n+d.count,0)} phiên đã lưu · theo giờ Việt Nam</p>
 <div class="bars">${series.map((d,i)=>`<div aria-label="${d.date}, ${d.time} giây"><small>${d.time&&d.time<60?"‹1":Math.floor(d.time/60)}</small><i style="height:${Math.max(3,d.time*74/peak)}px;--delay:${i*55}ms"></i><small>${d.date.slice(-2)}</small></div>`).join("")}</div>
 <p class="quiet">${sum?"Ngày kết thúc phiên quyết định cột ghi nhận.":"Hoàn tất hoặc lưu phiên đầu tiên để xem số liệu."}</p></section>`;
}
function flowAction(key){
 if(settle()){render();tideTick();return}
 const now=Date.now();
 const fresh=!flow.until&&flow.left===flow.minutes*60;
 if(key==="start"){
  delete flow.quickEnd;
  if(flow.until){flow.left=leftAt(now);flow.until=0}
  else {
    if(fresh&&!flow.sessionId){
      const task=flow.task&&state.tasks.find(t=>t.id===flow.task);
      flow.sessionGoalId=task?.goalId||"";
    }
    flow.sessionId ||= flow.quick?.id||uid();flow.until=now+flow.left*1000
  }
 }else if(key==="reset"){
  if(!window.confirm("Bỏ thời gian chưa lưu của phiên này?"))return;
  resetTimer();
 }else if(key==="save")logFlow(now);
 else if([15,25,45].includes(+key)&&!flow.until&&flow.left===flow.minutes*60){flow.minutes=+key;flow.left=+key*60}
 storeFlow();render();tickStudio();
 if(key==="start"||key==="reset")window.FlowMusic?.sync(!!flow.until,fresh);
 if(key==="start"&&flow.until){enterTide();return}
 main.querySelector('[data-flow="'+key+'"]')?.focus({preventScroll:true});
}
function tickStudio(){
 if(settle())render();
 tideTick();
 const timer=main.querySelector("#focus-clock"),face=main.querySelector(".timer-face"),pin=document.querySelector("#session-pin");
 const left=leftAt();
 if(flow.quickEnd&&canStartQuick()&&!document.hidden)window.BreatheTalk?.finished?.();
 if(timer)timer.textContent=lengthText(left);
 face?.style.setProperty("--pct",100*(1-left/flowTotal())+"%");
 if(pin){pin.hidden=!flow.until&&flow.left===flow.minutes*60;pin.textContent="◷ "+lengthText(left)}
 const now=main.querySelector("#vn-time");
 if(now)now.textContent=clockVN(Date.now());
 const day=localDay();
 if(day!==studioDay){studioDay=day;if(route()==="summary")render()}
}
let studioDay=localDay();
const snapshot=hosted?{from:"",to:"",busy:[],source:"Chưa kết nối"}:{from:"2026-12-29",to:"2027-01-05",busy:[],source:"Bản chụp ngày 29/12/2026"};
let agenda=snapshot;
function calendarCard(){
 const day=localDay(),ready=day>=agenda.from&&day<agenda.to;
 const start=Date.parse(day+"T00:00:00+07:00");
 const list=agenda.busy.filter(v=>Date.parse(v.end)>start&&Date.parse(v.start)<start+86400000);
 return `<section class="card agenda"><div class="row"><small>GIỜ VIỆT NAM</small><span>${short(day)}</span></div>
 <div id="vn-time">${clockVN(Date.now())}</div>
 <h3>Lịch hôm nay</h3><p>${ready?list.map(v=>clockVN(Math.max(start,Date.parse(v.start)))+" – "+(Date.parse(v.end)>=start+86400000?"24:00":clockVN(Date.parse(v.end)))+" · Bận").join("<br>")||"Không có khung giờ bận trong lần đọc này.":"Chưa có dữ liệu cho ngày này."}</p>
 ${(globalThis.BreatheCoach?.calendarConflicts(state,agenda,Date.now())||[]).map(t=>`<button type="button" class="btn" style="white-space:normal;overflow-wrap:anywhere" data-conflict="${text(t.id)}">Trùng lịch · ${text(t.title)} · ${short(t.date)} ${text(t.reminderTime)} · Xem giờ khác</button>`).join("")}
 <button type="button" class="btn appointment-pill" data-link="reminders" data-next>${text(nextHint())}</button><p class="quiet">Google Calendar · ${text(agenda.source)}</p>
 <div class="flow-actions"><a class="btn" href="https://calendar.google.com/calendar/u/0/r/day" target="_blank" rel="noopener noreferrer">Mở lịch</a>
 <button class="btn" data-link="reminders">Lịch riêng</button><button class="btn" data-link="google">${gToken?"Cập nhật":"Kết nối"}</button></div></section>`;
}
function spotifyCard(){
 return `<section class="card sound ${player.playing?"on":""}"><small>SPOTIFY</small>${disc()}
 <h3>${text(player.title||"Nhạc tập trung")}</h3>
 <p>${text(player.note||"Chọn nguồn nhạc cho phiên này.")}</p>
 <button class="btn" data-link="track">Chọn tệp nhạc</button><button class="btn" data-link="local" hidden>Phát</button>${hosted?"":''}
 <div class="flow-actions"><a class="btn" rel="noopener noreferrer" href="https://open.spotify.com/" target="_blank">Mở Spotify ↗</a>
 <button class="btn" data-link="spotify">${sToken?"Cập nhật":"Kết nối"}</button>
 ${sToken&&player.active?`<button class="btn" data-link="toggle">${player.playing?"Tạm dừng":"Phát tiếp"}</button>`:""}</div></section>`;
}
function studio(){
 return `<div class="studio-grid">${calendarCard()}${sessionCard()}${spotifyCard()}</div>
 <div class="grid studio-bottom">${weekLog()}<section class="card"><small>VIỆC KẾ TIẾP</small><h2>${text(state.tasks.find(t=>t.id===flow.task)?.title||"Chọn một việc")}</h2>
 <p class="quiet">Chọn việc ở đồng hồ rồi bấm Bắt đầu. Thời gian tạm dừng được loại khỏi thống kê.</p><div class="flow-actions"><a class="btn" href="#tasks">Xem công việc</a><button class="btn" data-link="setup">Tài khoản</button></div></section></div>`;
}
function initStudio(){
 if(typeof window.setInterval!=="function")return;
 main.addEventListener("click",e=>{
 const btn=e.target.closest("[data-flow],[data-link]");
 if(btn?.dataset.flow)flowAction(btn.dataset.flow);
 if(btn?.dataset.link)tideLink(btn.dataset.link,btn);
 });
 main.addEventListener("change",e=>{
  if(e.target.id==="flow-task"){flow.task=e.target.value;storeFlow();render();main.querySelector("#flow-task")?.focus({preventScroll:true})}
 });
 window.addEventListener("storage",e=>{if(!hosted&&e.key===flowKey){flow=getFlow();render();tickStudio()}});
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)tickStudio()});
 window.setInterval(tickStudio,500);tickStudio();resumeSpotify();
}

