"use strict";
(()=>{
 const J=BreatheJourney;
 const labelDays=["T2","T3","T4","T5","T6","T7","CN"];
 const bar=document.querySelector("#bp-ask");
 if(!bar)return;
 const button=document.createElement("button");
 button.type="button";button.className="btn bj-open";button.textContent="✧ Kế hoạch";button.title="Kế hoạch dài hạn và tiến độ";bar.append(button);
 const dialog=document.createElement("dialog");dialog.id="bj-dialog";dialog.setAttribute("aria-labelledby","bj-heading");document.body.append(dialog);
 let owner=null,draft=null,currentGoal="",mode="overview";
 const ready=()=>!hosted||(!locked&&!!currentUser&&document.documentElement.dataset.ready==="yes");
 const who=()=>hosted?String(currentUser?.id||currentUser?.username||""):storageKey;
 const guard=()=>ready()&&owner===who();
 const active=()=>state.goals.filter(g=>g.journey?.version===1);
 const busy=()=>[
   ...(flow.appointments||[]).filter(x=>Number.isFinite(Number(x.at))).map(x=>({start:Number(x.at),end:Number(x.at)+30*60000})),
   ...(agenda?.busy||[]).map(x=>({start:Date.parse(x.start),end:Date.parse(x.end)}))
 ];
 function close(){if(dialog.open)dialog.close();draft=null;}
 function layout(title,body){
   dialog.innerHTML='<header><div><small>BREATHE · HÀNH TRÌNH</small><h2 id="bj-heading">'+text(title)+'</h2></div><button class="btn bj-close" type="button" aria-label="Đóng">×</button></header>'+body;
   dialog.querySelector(".bj-close").onclick=close;
   if(!dialog.open)dialog.showModal();
 }
 function start(p={}){
   if(!ready())return;
   owner=who();mode="create";draft=null;currentGoal="";
   const previous=p.journey?.availability||active().at(-1)?.journey?.availability;
   const days=previous?.days||[0,2,4],time=previous?.time||state.profile?.focusTime||"09:00",minutes=previous?.minutes||25,sessions=previous?.sessions||2;
   layout("Một mục tiêu, từng bước nhỏ",
    '<form id="bj-form"><label>Mục tiêu<input name="title" maxlength="140" required value="'+text(p.title||"")+'" placeholder="Ví dụ: Chạy được 5 km"></label>'+
    '<label>Hạn hoàn thành<input type="date" name="due" required min="'+J.day(localDay(),1)+'" max="'+J.day(localDay(),366)+'" value="'+text(p.due||J.day(localDay(),84))+'"></label>'+
    '<label>Những ngày mình thực sự rảnh</label><div class="bj-days">'+labelDays.map((l,i)=>'<label><input type="checkbox" name="days" value="'+i+'" '+(days.includes(i)?"checked":"")+'><span>'+l+'</span></label>').join("")+'</div>'+
    '<div class="bj-two"><label>Giờ bắt đầu · VN<input type="time" required name="time" value="'+text(time)+'"></label><label>Thời lượng<select name="minutes">'+[15,25,30,45,60].map(n=>'<option '+(n===minutes?"selected":"")+' value="'+n+'">'+n+' phút</option>').join("")+'</select></label></div><label>Số buổi mỗi tuần (giữ ngày dư để dời lịch)<select name="sessions">'+[1,2,3,4,5,6,7].map(n=>'<option '+(n===sessions?"selected":"")+' value="'+n+'">'+n+' buổi</option>').join("")+'</select></label>'+
    '<p class="bj-note">Breathe dùng ngày rảnh bạn xác nhận, việc đã có và lịch bận đã đọc nếu có. Chưa thể biết toàn bộ lịch tương lai. Mọi dữ liệu lưu theo sổ hiện tại.</p>'+
    '<p class="bj-note">Nếu là mục tiêu chạy bộ, các buổi chỉ là mốc tự theo dõi và cần phù hợp khả năng của bạn.</p>'+
    '<p role="alert"></p><footer><button type="button" class="btn" data-bj="overview">Hành trình của tôi</button><button class="btn primary">Xem kế hoạch</button></footer></form>');
   const form=dialog.querySelector("form");
   form.querySelector("[data-bj=overview]").onclick=overview;
   form.onsubmit=e=>{
     e.preventDefault();if(!guard())return close();
     const f=new FormData(form),title=f.get("title").trim();
     if(state.goals.some(g=>J.norm(g.title)===J.norm(title))){
       form.querySelector("[role=alert]").textContent="Mục tiêu này đã có. Mở hành trình hoặc dùng mục tiêu mới khác tên.";return;
     }
     try{
       const area=/\bchay\b|the duc|\bgym\b|suc khoe/.test(J.norm(title))?lifeAreas[2]:lifeAreas[4];
       draft=J.create({title,start:J.day(localDay(),1),due:f.get("due"),availability:{days:f.getAll("days"),time:f.get("time"),minutes:f.get("minutes"),sessions:f.get("sessions")},tasks:state.tasks,busy:busy(),uid,area});
       preview();
     }catch(e){form.querySelector("[role=alert]").textContent=e.message}
   };
 }
 function preview(){
   if(!draft||!guard())return close();mode="preview";
   const p=draft.goal.journey.availability,groups=new Map();
   for(const t of draft.tasks){if(!groups.has(t.journeyWeek))groups.set(t.journeyWeek,[]);groups.get(t.journeyWeek).push(t)}
   layout(draft.goal.title,'<p class="bj-note">'+draft.tasks.length+' buổi · '+draft.weeks+' tuần · '+text(p.time)+' · '+p.minutes+' phút/buổi</p><div class="bj-scroll">'+[...groups].map(([week,rows])=>'<details '+(week===1?"open":"")+'><summary>Tuần '+week+' · '+rows.length+' buổi</summary>'+rows.map(t=>'<div class="bj-row"><time>'+text(t.date)+'</time><span>'+text(t.title.replace(/^Tuần \d+ · /,""))+'</span></div>').join("")+'</details>').join("")+'</div><p role="alert"></p><footer><button type="button" class="btn" data-bj="back">Chỉnh mục tiêu</button><button type="button" class="btn primary" data-bj="save">Lưu vào sổ</button></footer>');
   dialog.querySelector("[data-bj=back]").onclick=()=>start(draft?.goal);
   dialog.querySelector("[data-bj=save]").onclick=()=>{
     if(!draft||!guard())return close();
     const d=draft;const start=d.goal.journey.start;
     try{
       if(state.goals.some(g=>J.norm(g.title)===J.norm(d.goal.title)))throw Error("Mục tiêu đã tồn tại. Mở hành trình để kiểm tra.");
       const fresh=J.create({title:d.goal.title,start,due:d.goal.due,availability:d.goal.journey.availability,tasks:state.tasks,busy:busy(),uid,area:d.goal.area});
       if(fresh.tasks.map(t=>t.date).join()!==d.tasks.map(t=>t.date).join())throw Error("Lịch vừa thay đổi. Chỉnh mục tiêu để xem lại kế hoạch.");
       if(!update(next=>{next.goals.push(d.goal);next.tasks.push(...d.tasks)}))throw Error("Chưa lưu được.");
       draft=null;alertToast("Đã lưu hành trình vào mục tiêu và công việc.");overview(d.goal.id);
     }catch(e){dialog.querySelector("[role=alert]").textContent=e.message}
   };
 }
 function overview(id){
   if(!ready())return close();
   owner=who();mode="overview";draft=null;
   const goals=active(),g=goals.find(x=>x.id===id)||goals.find(x=>x.id===currentGoal)||goals[0];
   currentGoal=g?.id||"";
   const p=g?J.progress(state,g,localDay()):null;
   const proposal=g?J.repair({state,goal:g,today:localDay(),busy:busy()}):null;
   const selector=g?'<label>Hành trình<select id="bj-select">'+goals.map(x=>'<option value="'+text(x.id)+'" '+(x.id===g.id?"selected":"")+'>'+text(x.title)+'</option>').join("")+'</select></label>':"";
   layout("Hôm nay mình đi đến đâu rồi?",selector+(g?
    '<div class="bj-summary"><strong>'+p.done.length+'/'+p.rows.length+'</strong><span>đã hoàn thành</span><progress max="'+(p.rows.length||1)+'" value="'+p.done.length+'"></progress><span>'+p.missed.length+' buổi chưa làm · '+p.future.length+' chưa hoàn thành sắp tới</span></div>'+
    '<p class="bj-note">Hạn mục tiêu: '+text(g.due)+' · Ngày rảnh: '+g.journey.availability.days.map(i=>labelDays[i]).join(", ")+' · '+text(g.journey.availability.time)+'</p>'+
    (p.missed.length?'<div class="bj-repair"><p>Không sao nếu mình bỏ lỡ một buổi. Breathe chỉ đề xuất chuyển buổi cũ sang ngày rảnh còn lại, tối đa số buổi mỗi tuần đã chọn. Không tự đánh dấu hoàn thành.</p>'+
    (proposal.moves.length?'<p class="bj-note">'+proposal.loads.map(l=>'Tuần '+l.week+': '+l.before+' → '+l.after+'/'+l.limit+' buổi').join(' · ')+'</p><div class="bj-scroll">'+proposal.moves.map(m=>'<div class="bj-row"><time>'+text(m.from)+' → '+text(m.date)+'</time><span>'+text(m.title)+'</span></div>').join("")+'</div><button type="button" class="btn primary" data-bj="repair">Áp dụng '+proposal.moves.length+' lịch mới</button>':"")+
    (proposal.remaining?'<p class="bj-note">'+proposal.remaining+' buổi chưa có chỗ phù hợp; giữ nguyên để bạn đổi ngày hoặc hạn.</p>':"")+'</div>':'<p class="bj-note">'+(p.rows.length===p.done.length?"Xong các buổi đã lên kế hoạch. Bạn hãy tự đối chiếu với kết quả mục tiêu.":"Hãy tiếp tục từng bước. Breathe nhớ tiến độ qua các việc bạn đánh dấu.")+'</p>'):
    '<p>Chia một mục tiêu dài hạn thành những buổi nhỏ để bắt đầu, rồi Breathe theo dõi tiến độ cùng bạn.</p>')+
    '<p role="alert"></p><footer><button type="button" class="btn primary" data-bj="new">Tạo hành trình mới</button></footer>');
   const select=dialog.querySelector("#bj-select");if(select)select.onchange=()=>overview(select.value);
   dialog.querySelector("[data-bj=new]").onclick=()=>start();
   const apply=dialog.querySelector("[data-bj=repair]");
   if(apply)apply.onclick=()=>{
     if(!guard())return close();
     const live=state.goals.find(x=>x.id===g.id);
     if(!live)return overview();
     const fresh=J.repair({state,goal:live,today:localDay(),busy:busy()});
     if(JSON.stringify(fresh)!==JSON.stringify(proposal)){overview(g.id);return}
     const moves=new Map(fresh.moves.map(m=>[m.id,m]));
     if(update(next=>{for(const t of next.tasks){const m=moves.get(t.id);if(m&&!t.done&&t.date===m.from){t.journeyPreviousDate=t.date;t.date=m.date;t.reminderTime=m.reminderTime}}})){
       alertToast("Đã cập nhật lịch, giữ nguyên việc hoàn thành.");overview(g.id);
     }else dialog.querySelector("[role=alert]").textContent="Chưa lưu được lịch mới.";
   };
 }
 function refreshBadge(){if(!ready()){button.hidden=true;return}button.hidden=false;const missed=active().reduce((n,g)=>n+J.progress(state,g,localDay()).missed.length,0);button.textContent=missed?"◎ "+missed+" cần xem lại":"✧ Kế hoạch";button.setAttribute("aria-label",missed?"Mở hành trình: "+missed+" buổi bị lỡ cần xem lại":"Mở kế hoạch dài hạn và tiến độ");}
 button.onclick=()=>active().length?overview():start();
 function intercept(e){
   if(!ready())return;
   const form=e.target;
   const input=form.id==="bp-ask"?form.querySelector("input"):form.id==="ba-chat"?form.querySelector("#ba-question"):null;
   if(!input)return;
   let parsed=null;
   try{parsed=J.interpret(input.value,localDay())}catch{}
   if(!parsed)return;
   e.preventDefault();e.stopImmediatePropagation();
   start(parsed);
 }
 window.addEventListener("submit",intercept,true);
 new MutationObserver(()=>{if(!ready()||owner&&owner!==who())close();refreshBadge()}).observe(document.documentElement,{attributes:true,attributeFilter:["data-ready"]});
 new MutationObserver(()=>{if(dialog.open&&(!ready()||owner!==who()))close();refreshBadge()}).observe(main,{childList:true});refreshBadge();
})();

