"use strict";
(()=>{
  const C=BreatheCoach,bar=document.getElementById("bp-ask");
  if(!bar)return;
  const get=q=>dialog.querySelector(q),icon='<svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M9 22h6"/></svg>';
  const button=(label,act,cls="")=>`<button type="button" class="${cls}" data-bc="${act}">${label}</button>`;
  const dialog=document.createElement("dialog");dialog.id="bc";dialog.setAttribute("aria-labelledby","bc-title");
  const mic=document.createElement("button");mic.type="button";mic.id="bc-mic";mic.innerHTML=icon;mic.title="Nói với Breathe";mic.setAttribute("aria-label",mic.title);bar.querySelector(".bp-send").before(mic);
  const nudge=document.createElement("button");nudge.type="button";nudge.id="bc-day";bar.after(nudge);document.body.append(dialog);
  const ready=()=>!hosted||(!locked&&currentUser&&document.documentElement.dataset.ready==="yes");
  const account=()=>hosted?currentUser?.username:storageKey;
  const today=()=>localDay();
  const fmt=s=>s?s.slice(8,10)+"/"+s.slice(5,7):"Chưa xếp lịch";
  const busy=()=>C.busyOf(state,agenda,flow.appointments);
  const pending=()=>C.pending(state,today());
  const attr=v=>text(String(v??""));
  const options=(pairs,value)=>pairs.map(([k,v])=>`<option value="${attr(k)}" ${String(k)===String(value)?"selected":""}>${attr(v)}</option>`).join("");
  const energy=["","Nhiều năng lượng","Bình yên","Bình thường","Hơi mệt","Quá tải"];
  let owner,day,session,active,focused,original,seed="",source,planData,review,seen,mode;
  function valid(){return ready()&&account()===owner&&today()===day&&dialog.open}
  function close(){
    cleanup();if(dialog.open)dialog.close();
    dialog.replaceChildren();planData=review=original=source=null;seed="";focused=null;
  }
  function cleanup(){
    session=(session||0)+1;const a=active;active=null;
    a?.cancel?.();if(a?.speech)window.speechSynthesis?.cancel();
    const player=get("audio");if(player){player.pause();player.removeAttribute("src");player.load()}
    if(a?.url)URL.revokeObjectURL(a.url);
  }
  dialog.oncancel=e=>{e.preventDefault();close()};
  dialog.addEventListener("close",()=>{if(!dialog.open)cleanup()});
  window.addEventListener("pagehide",close);
  window.addEventListener("hashchange",close);
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&active?.listening)active.stop();if(!document.hidden)refresh()});
  function refresh(){
    if(dialog.open&&!valid())close();
    const ok=ready()&&!bar.hidden;
    nudge.hidden=!ok||route()!=="today";if(!ok)return;
    const tasks=pending(),late=tasks.filter(t=>t.date&&t.date<today()),last=state.coach?.days?.[today()];
    const prompt=late.length?late.length+" việc quá hạn · Xem giờ bù":last?"Xem lại hôm nay":tasks.length?"Bạn đã hoàn thành việc nào rồi?":"Hôm nay bạn thấy thế nào?";
    nudge.textContent="✧  "+prompt+"  ›";
    for(const el of main.querySelectorAll('.plan-row [data-kind="step"][data-parent][data-id=""]')){
      const g=state.goals.find(x=>x.id===el.dataset.parent);
      if(!g||el.parentElement.querySelector(".bc-goal"))continue;
      const b=document.createElement("button");b.type="button";b.className="btn bc-goal";
      b.textContent=g.coachPlan?"Xem tiến độ tuần":"Chia lịch tuần";
      b.onclick=()=>{if(g.coachPlan)launch("check","",null,g);else launch("plan","",null,g)};
      el.parentElement.append(b);
    }
  }
  new MutationObserver(refresh).observe(main,{childList:true});
  new MutationObserver(refresh).observe(bar,{attributes:true,attributeFilter:["hidden"]});
  new MutationObserver(refresh).observe(document.documentElement,{attributes:true,attributeFilter:["data-ready"]});
  setInterval(refresh,60000);refresh();
  mic.onclick=()=>launch("check",bar.querySelector("input").value,bar.querySelector("input"));
  nudge.onclick=()=>{
    const late=pending().find(t=>t.date&&t.date<today());
    launch("check");
    if(late){focused=late.id;chat()}
  };
  function launch(which="check",s="",input=null,g=null){
    if(!ready())return;
    owner=account();day=today();seed=s;source=input;original=g;focused=null;seen=new Set();
    if(which==="plan")plan(s,g);else chat();
  }
  globalThis.BreatheTalk={handle(input){
    const value=input.value.trim(),kind=C.typeOf(value);
    if(kind==="draft")return false;
    launch(kind,value,input);
    if(kind==="check")analyze(value);
    return true;
  }};
  function screen(name,body,foot=""){
    cleanup();active={};mode=name;
    dialog.innerHTML=`<header><div><small>Breathe  /  ${fmt(day)}</small><h2 id="bc-title">${name}</h2></div>${button("×","close","bc-close")}</header><div class="bc-body">${body}</div><p class="bc-error" role="alert"></p><footer>${foot}</footer>`;
    get(".bc-close").setAttribute("aria-label","Đóng trợ lý giọng nói");
    if(!dialog.open)dialog.showModal();
    get(".bc-body").scrollTop=0;
  }
  function warn(s){get(".bc-error").textContent=s}
  function revision(){return JSON.stringify([state.tasks,state.goals,state.coach,state.moods[day],agenda.busy,flow.appointments])}
  function saveChange(fn,message,after){
    if(!valid()){close();return}
    if(update(fn)){if(source)source.value="";if(after)after();else close();refresh();alertToast(message)}
    else warn("Chưa lưu được. Hãy kiểm tra dung lượng trình duyệt.");
  }
  function intro(){
    const todayTasks=state.tasks.filter(t=>t.date===day),done=todayTasks.filter(t=>t.done).length;
    const records=Object.keys(state.coach?.days||{}).sort().reverse();
    const prev=records.find(d=>d<day),feeling=prev&&state.moods[prev];
    const greet=state.displayName?"Chào "+state.displayName+". ":"";
    return greet+(feeling?"Ngày "+fmt(prev)+" bạn ghi “"+feeling+"”. Hôm nay thế nào? ":"Hôm nay bạn thấy thế nào? ")+(todayTasks.length?"Bạn đã xong "+done+"/"+todayTasks.length+" việc trong lịch hôm nay.":"Hôm nay chưa có việc nào trong lịch.");
  }
  function chat(){
    const tasks=pending(),scope=original?tasks.filter(t=>t.goalId===original.id):tasks;
    const target=scope.find(t=>t.id===focused)||scope.find(t=>!seen.has(t.id));
    focused=target?.id;
    const question=target?"“"+target.title+"” "+(target.date&&target.date<day?"đã qua hạn. Bạn làm xong hay muốn dời lịch?":"đã xong chưa?"):"Bạn muốn kể thêm điều gì hoặc đặt mục tiêu nào mới?";
    const summary=original?state.tasks.filter(t=>t.goalId===original.id):[];
    const memory=Object.entries(state.coach?.days||{}).sort(([a],[b])=>b.localeCompare(a)).slice(0,7);
    const Rec=window.SpeechRecognition||window.webkitSpeechRecognition;
    screen("Trò chuyện",`
      <div class="bc-note"><p>${text(intro())}</p>
      ${original?`<p>${text(original.title)} · ${summary.filter(t=>t.done).length}/${summary.length} buổi đã xong</p>`:""}
      <strong>${text(question)}</strong>
      <div class="bc-chips">${target?button("Đã xong","done")+button("Chưa xong","later")+button("Dời lịch","move")+button("Bỏ qua","skip"):""}${window.speechSynthesis?button("Đọc câu hỏi","read"):""}</div></div>
      ${scope.length>1?`<label>Việc đang hỏi<select id="bc-focus">${options([["","Chọn việc"],...scope.map(t=>[t.id,fmt(t.date)+" · "+t.title])],focused||"")}</select></label>`:""}
      <label>Lời của bạn<textarea id="bc-words" rows="3" maxlength="950" placeholder="Hôm nay hơi mệt, đã gửi báo cáo. Hoặc thử “Anh muốn chạy được 5 km trong ba tháng”.">${text(seed)}</textarea></label>
      <div class="bc-chips">${Rec?button(icon+" Nói tiếng Việt","talk","bc-strong"):""}${navigator.mediaDevices?.getUserMedia&&window.MediaRecorder?button("Ghi âm để nghe lại","record"):""}</div>
      <audio hidden controls></audio><p role="status" id="bc-status"></p>
      <small>${Rec?"Khi chọn Nói, trình duyệt có thể gửi âm thanh tới dịch vụ nhận giọng nói. Kiểm tra lời đã nhận trước khi gửi.":"Trình duyệt này chưa nhận giọng nói trực tiếp. Bạn có thể gõ hoặc dùng mic trên bàn phím."} Bản ghi nghe lại chỉ ở tạm trên máy, tối đa 60 giây. Breathe không lưu âm thanh hay lời kể.</small>
      ${memory.length?`<details><summary>Những lần hỏi thăm gần đây</summary>${memory.map(([d,r])=>`<p>${fmt(d)} · ${text(state.moods[d]||"Đã chia sẻ")} · ${r.finished} việc xong · ${r.moved} việc dời</p>`).join("")}</details>`:""}
      ${summary.length?`<details><summary>Xem lịch từng buổi</summary>${summary.slice().sort((a,b)=>a.date.localeCompare(b.date)).map(t=>`<p>${fmt(t.date)} · ${text(t.reminderTime)} · ${t.done?"✓ ":""}${text(t.title)}</p>`).join("")}</details>`:""}
    `,button("Lập lịch tuần","plan")+button("Gửi cho Breathe","send","bc-strong"));
    const field=get("#bc-words"),select=get("#bc-focus");
    if(select)select.onchange=()=>{focused=select.value;seed=field.value;chat()};
    field.oninput=()=>{seed=field.value};
    active.question=intro()+" "+question;
    active.Rec=Rec;
  }
  function audioMode(key){
    if(active.listening){active.stop();return}
    const a=active,token=session,field=get("#bc-words"),status=get("#bc-status"),old=field.value.trim();
    const ctrl=get('[data-bc="'+key+'"]'),label=ctrl.innerHTML;
    if(a.speech)window.speechSynthesis.cancel();
    get("audio").pause();
    const alive=()=>session===token&&valid();
    const set=s=>{if(alive())status.textContent=s};
    const end=()=>{
      if(!alive())return;
      a.listening=false;field.readOnly=false;ctrl.innerHTML=label;
      dialog.querySelectorAll("button,select").forEach(b=>b.disabled=false);
      if(status.textContent.startsWith("Đang"))set("Đã dừng. Kiểm tra nội dung rồi nhấn Gửi.");
    };
    a.listening=true;field.readOnly=true;ctrl.textContent="Dừng";
    dialog.querySelectorAll("button,select").forEach(b=>b.disabled=b!==ctrl&&!b.classList.contains("bc-close"));
    if(key==="talk"){
      set("Đang nghe…");
      const voice=BreatheVoice.create(a.Rec,{onText:s=>{if(alive())seed=field.value=(old+" "+s).trim().slice(0,950)},onStatus:set,onEnd:end});
      a.stop=voice.stop;a.cancel=voice.cancel;
      voice.start();return;
    }
    set("Đang xin quyền mic…");
    let recorder,stream,timer,ended=false;
    const release=()=>{clearTimeout(timer);stream?.getTracks().forEach(t=>t.stop())};
    a.stop=()=>{if(ended)return;ended=true;if(recorder?.state==="recording")recorder.stop();else end();release()};
    a.cancel=a.stop;
    navigator.mediaDevices.getUserMedia({audio:true}).then(s=>{
      stream=s;if(!alive()||ended){release();return}
      recorder=new MediaRecorder(stream);const parts=[];
      recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
      recorder.onstop=()=>{
        release();if(!alive())return;
        if(parts.length){
          if(a.url)URL.revokeObjectURL(a.url);
          a.url=URL.createObjectURL(new Blob(parts,{type:recorder.mimeType}));
          const player=get("audio");player.src=a.url;player.hidden=false;
          set("Nghe lại tại đây. Dùng nút Nói để chuyển lời thành chữ, hoặc nhập ở trên.");
        }else set("Chưa có âm thanh. Vui lòng thử lại.");
        end();
      };
      recorder.onerror=()=>{release();set("Ghi âm bị gián đoạn.");end()};
      recorder.start();timer=setTimeout(a.stop,60000);set("Đang ghi để nghe lại…");
    }).catch(()=>{release();if(ended)return;set("Không mở được mic. Bạn vẫn có thể nhập bằng chữ.");end()});
  }
  function analyze(s,manual){
    const tasks=pending(),result=C.assess(s,tasks,focused);
    if(manual){result.done=manual==="done"?[focused]:[];result.missed=manual==="done"?[]:[focused]}
    const all=new Set([...result.done,...result.missed]);
    const list=tasks.filter(t=>all.has(t.id));
    if(!list.length&&focused&&tasks.some(t=>t.id===focused))list.push(tasks.find(t=>t.id===focused));
    const choices=[],occupied=busy();
    for(const t of list){
      const slot=C.move(t,state,day,occupied,Date.now());
      if(slot){const start=C.stamp(slot.date,slot.reminderTime);occupied.push([start,start+slot.duration*60000])}
      choices.push({task:t,slot,action:result.done.includes(t.id)?"done":slot&&(manual==="move"||result.missed.includes(t.id)&&t.date&&t.date<day)?"move":"keep"});
    }
    const m=result.mood||state.moods[day]||"";
    const feedback=result.uncertain?"Có chỗ mình chưa chắc. Bạn chọn trạng thái từng việc bên dưới nhé.":result.mood==="Hơi mệt"||result.mood==="Quá tải"?"Bạn có muốn để bớt việc sang một buổi khác không?":result.done.length?"Mình đã nhận ra "+result.done.length+" việc bạn nói đã làm xong.":"Bạn xem lại những gì mình vừa ghi nhận nhé.";
    review={choices,key:revision()};
    screen("Nhìn lại hôm nay",`<div class="bc-note"><strong>${text(feedback)}</strong><p>Chỉ những thay đổi bạn xác nhận mới được lưu.</p></div>
      <label>Cảm nhận hôm nay<select id="bc-feeling">${options(energy.map(e=>[e,e||"Không ghi cảm xúc"]),m)}</select></label>
      ${choices.map(({task,slot,action},i)=>`<label>${text(task.title)} · ${fmt(task.date)}<select data-choice="${i}">${options([["keep","Giữ nguyên"],["done","Đã xong"],...(slot?[["move","Dời đến "+fmt(slot.date)+" lúc "+slot.reminderTime]]:[])],action)}</select>${slot?"":"<small>Không tìm được giờ bù trong 21 ngày tới trước hạn. Có thể đổi lịch thủ công trong Việc.</small>"}</label>`).join("")}
      ${!all.size&&tasks.length?`<small>Chưa ghép được lời vừa kể với một việc cụ thể. Có thể quay lại chọn đúng việc rồi trả lời.</small>`:""}
      <small>Breathe nhớ số việc xong, số việc dời trong 14 lần hỏi thăm và cập nhật lịch cảm xúc nếu bạn chọn. Không lưu bản chép lời.</small>`,
      button("Quay lại","back")+(tasks.some(t=>!seen.has(t.id)&&!list.some(l=>l.id===t.id))?button("Lưu và hỏi tiếp","next"):"")+button("Xác nhận","confirm","bc-strong"));
  }
  function confirm(again=false){
    if(review.key!==revision()){warn("Dữ liệu đã đổi. Hãy quay lại kiểm tra lần nữa.");return}
    const changes=review.choices.map((x,i)=>({...x,action:get('[data-choice="'+i+'"]').value}));
    if(changes.some(c=>c.action==="move"&&(!c.slot||C.stamp(c.slot.date,c.slot.reminderTime)<=Date.now()))){warn("Giờ bù đã qua. Hãy quay lại để tính giờ mới.");return}
    const feeling=get("#bc-feeling").value;
    saveChange(next=>{
      if(feeling)next.moods[day]=feeling;
      const mem=next.coach??={},days=mem.days??={};
      const log=days[day]??={finished:0,moved:0};
      for(const {task,action,slot} of changes){
        const t=next.tasks.find(t=>t.id===task.id);
        if(!t||t.done)continue;
        if(action==="done"){t.done=true;t.completedAt=day;log.finished++;C.sync(next,t)}
        if(action==="move"){Object.assign(t,slot);log.moved++}
      }
      Object.keys(days).sort().reverse().slice(14).forEach(k=>delete days[k]);
    },"Đã cập nhật hôm nay.",again?()=>{for(const c of changes)seen.add(c.task.id);focused=null;seed="";chat()}:null);
  }
  function plan(raw,g){
    const s=C.numbers(raw).replace(/^(?:lập kế hoạch|chia lịch|lên kế hoạch|chia kế hoạch|xếp lịch theo tuần)\s*(?:cho\s+)?/iu,"");
    let d;try{d=BreathePlanner.plan(s,{kind:"goal",today:day,goals:state.goals,areas:lifeAreas,uid})[0]}catch{chat();warn("Hãy gửi từng mục tiêu riêng để lập lịch.");return}
    const found=g||state.goals.find(x=>d?.title&&C.norm(x.title)===C.norm(d.title));
    original=found||null;
    const title=found?.title||d?.title||"",due=d?.invalid?"":d?.due||found?.due||C.shift(day,27);
    const prefs=found?.coachPlan?.prefs||state.coach?.prefs;
    const time=state.profile?.focusTime||"07:00";
    const hr=Math.min(21,+time.slice(0,2)||7);
    const p=prefs||{days:[1,3,5,6],from:String(hr).padStart(2,"0")+":00",to:String(hr+2).padStart(2,"0")+":00",count:2,duration:25};
    planData={d,existing:found?.id};
    screen("Kế hoạch tuần",`
      <label>Mục tiêu<input id="bc-goal" maxlength="140" placeholder="Chạy được 5 km" value="${attr(title)}" ${found?"readonly":""}></label>
      <div class="bc-pair"><label>Hạn hoàn thành<input id="bc-due" type="date" min="${day}" max="${C.shift(day,365)}" value="${attr(due)}"></label>
      <label>Số buổi mỗi tuần<select id="bc-count">${options([1,2,3,4,5,6,7].map(n=>[n,n+" buổi"]),p.count)}</select></label></div>
      <fieldset><legend>Ngày thường rảnh</legend><div class="bc-week">${[1,2,3,4,5,6,0].map(k=>`<label><input type="checkbox" value="${k}" ${p.days.includes(k)?"checked":""}><span>${k?"T"+(k+1):"CN"}</span></label>`).join("")}</div></fieldset>
      <div class="bc-pair"><label>Rảnh từ<input type="time" id="bc-from" value="${attr(p.from)}"></label><label>Đến<input type="time" id="bc-to" value="${attr(p.to)}"></label></div>
      <label>Thời lượng<select id="bc-duration">${options([15,25,30,45,60,90].map(n=>[n,n+" phút"]),p.duration)}</select></label>
      <small>Giờ Việt Nam. Breathe tránh giờ bận Google đã tải, cuộc hẹn trong ứng dụng (tạm tính 60 phút) và việc đã có lịch (mặc định 30 phút). ${agenda?.to&&agenda!==snapshot?"Lịch Google hiện có đến hết "+fmt(C.shift(agenda.to,-1))+".":"Chưa có lịch Google trực tiếp."} Các ngày còn lại dựa vào giờ rảnh bạn chọn. Lịch được lưu trong Breathe.</small>
      <div id="bc-weeks"></div>`,button("Trò chuyện","back")+button("Xem lịch","preview","bc-strong"));
    get(".bc-body").oninput=()=>{planData.weeks=null;get("#bc-weeks").replaceChildren();get('[data-bc="preview"]').textContent="Xem lịch";warn("")};
    if(title&&due&&!found?.coachPlan){preview(false);if(planData.weeks)get('[data-bc="preview"]').textContent="Xem "+planData.weeks.length+" tuần";planData.showFirst=true}
    if(found?.coachPlan){warn("Mục tiêu này đã có kế hoạch. Mở Trò chuyện để xem tiến độ và đổi lịch.");get('[data-bc="preview"]').disabled=true}
  }
  function preview(scroll=true){
    const val=id=>get("#bc-"+id).value;
    const title=val("goal").trim(),due=val("due"),out=get("#bc-weeks");
    const prefs={days:[...dialog.querySelectorAll(".bc-week input:checked")].map(e=>+e.value),from:val("from"),to:val("to"),count:+val("count"),duration:+val("duration")};
    if(!original&&state.goals.some(g=>C.norm(g.title)===C.norm(title))){warn("Đã có mục tiêu cùng tên. Vào Mục tiêu và chọn Chia lịch tuần.");return}
    if(prefs.count>prefs.days.length){warn("Chọn ít nhất một ngày rảnh cho mỗi buổi.");return}
    try{
      const weeks=C.weekly(title,day,due,prefs,busy(),Date.now());
      const count=weeks.reduce((v,w)=>v+w.slots.length,0);
      if(!count)throw Error("Không tìm thấy giờ phù hợp. Thử mở rộng khung giờ hoặc thay đổi ngày rảnh.");
      const target={id:original?.id||uid(),title,due,area:planData.d?.area||lifeAreas[4],category:planData.d?.category||"Cá nhân",note:planData.d?.note||"",steps:[]};
      Object.assign(planData,{weeks,prefs,target,key:revision()});
      warn("");
      out.innerHTML=`<div class="bc-note"><strong>${weeks.length} tuần · ${count} buổi</strong><p>${count<weeks.length*prefs.count?"Có tuần chưa đủ chỗ trống. Chỉ các buổi có giờ mới được lưu.":"Lịch đã tránh các khoảng bận hiện có."}</p></div>`+weeks.map(w=>`<div class="bc-slot"><b>Tuần ${w.index} · ${text(w.label)}</b><p>${w.slots.map(t=>fmt(t.date)+" lúc "+t.reminderTime).join("　·　")||"Chưa có giờ trống"}</p></div>`).join("");
      get('[data-bc="preview"]').textContent="Lưu "+count+" buổi";
      if(scroll)get(".bc-body").scrollTop=out.offsetTop;
    }catch(error){warn(error.message)}
  }
  function commitPlan(){
    if(!planData.weeks){planData.showFirst=false;preview();return}
    if(planData.showFirst){planData.showFirst=false;preview();return}
    const {weeks,target,prefs,key}=planData;
    if(revision()!==key||weeks.some(w=>w.slots.some(s=>C.stamp(s.date,s.reminderTime)<=Date.now()))){
      if(original&&!state.goals.some(g=>g.id===original.id&&!g.coachPlan)){warn("Mục tiêu đã thay đổi. Mở lại để kiểm tra.");return}
      planData.weeks=null;preview();warn("Lịch vừa thay đổi. Hãy xem lại các buổi mới.");return;
    }
    saveChange(next=>C.addPlan(next,target,weeks,prefs,uid),"Đã lưu lịch tuần vào Mục tiêu và Việc.");
  }
  dialog.addEventListener("click",e=>{
    const action=e.target.closest("[data-bc]")?.dataset.bc;
    if(!action)return;
    if(action==="close"||!valid()){close();return}
    if(action==="back"){chat();return}
    if(action==="read"){
      window.speechSynthesis.cancel();active.speech=true;
      const speech=new SpeechSynthesisUtterance(active.question);speech.lang="vi-VN";
      speech.onerror=()=>{if(valid()&&get("#bc-status"))get("#bc-status").textContent="Chưa đọc được câu hỏi trên thiết bị này."};
      window.speechSynthesis.speak(speech);return;
    }
    if(action==="record"||action==="talk"){audioMode(action);return}
    if(action==="skip"){seen.add(focused);focused=null;chat();return}
    if(action==="plan"){plan(seed,original);return}
    if(action==="preview"){commitPlan();return}
    if(action==="confirm"||action==="next"){confirm(action==="next");return}
    if(["done","later","move"].includes(action)){analyze(seed,action);return}
    if(action==="send"){
      seed=get("#bc-words").value.trim();if(!seed){warn("Kể một chút hoặc chọn trạng thái của việc đang hỏi.");return}
      const kind=C.typeOf(seed);
      if(kind==="plan"){plan(seed);return}
      if(kind==="draft"&&!C.assess(seed,[],null).mood&&/^(?:tạo |thêm |nhắc |việc |mục tiêu |thói quen |tầm nhìn |mai |ngày mai |hôm nay lúc |(?:anh|mình|tôi) muốn )/iu.test(seed)){
        const input=bar.querySelector("input");input.value=C.numbers(seed);close();bar.requestSubmit();return;
      }
      analyze(seed);
    }
  });
})();
