"use strict";
(()=>{
  const D=BreatheDashboard;
  const C=BreatheCoach,bar=document.getElementById("bp-ask");
  if(!bar)return;
  const get=q=>dialog.querySelector(q),icon='<svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M9 22h6"/></svg>';
  const button=(label,act,cls="")=>`<button type="button" class="${cls}" data-bc="${act}">${label}</button>`;
  const dialog=document.createElement("dialog");dialog.id="bc";dialog.setAttribute("aria-labelledby","bc-title");
  const mic=document.createElement("button");mic.type="button";mic.id="bc-mic";mic.innerHTML=icon;mic.title="Nói với Breathe";mic.setAttribute("aria-label",mic.title);bar.querySelector(".bp-send").before(mic);
  const nudge=document.createElement("button");nudge.type="button";nudge.id="bc-day";bar.after(nudge);document.body.append(dialog);
  const daily=document.createElement("button");
  daily.type="button";daily.id="bc-daily";daily.textContent="Nhìn lại hôm nay";
  nudge.after(daily);daily.onclick=()=>launch("recap");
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
  const morning=document.createElement("section");
  morning.id="bc-morning";
  morning.hidden=true;
  daily.before(morning);
  let skipped="";
  function followUp(show){
    const date=today(),key=JSON.stringify([account(),date]);
    const request=show&&C.morningHelp(state,date,Date.now());
    let dismissed=skipped===key;
    try{dismissed ||= sessionStorage.getItem("bc-skip:"+key)==="1"}catch{}
    morning.hidden=!request||dismissed;
    if(morning.hidden){morning.replaceChildren();return}
    const selected=morning.querySelector("select")?.value;
    const task=request.task;
    const question=task?"Hôm qua bạn chọn “Cần giúp” cho “"+task.title+"”. Mình cùng xem bước tiếp theo nhé?"
      :"Hôm qua bạn chọn “Cần giúp”. Bạn muốn cùng xem việc nào?";
    morning.innerHTML=`<p>${text(question)}</p>
      ${!task&&request.open.length?`<select aria-label="Việc cần giúp">${options([["","Chọn việc"],...request.open.map(t=>[t.id,t.title])],"")}</select>`:""}
      ${task||request.open.length?button("Cùng xem","help"):""}
      ${button("Bỏ qua","dismiss-help")}`;
    const select=morning.querySelector("select"),open=morning.querySelector('[data-bc="help"]');
    if(select){
      if(selected&&request.open.some(t=>t.id===selected))select.value=selected;
      open.disabled=!select.value;
      select.onchange=()=>{open.disabled=!select.value};
    }
    if(open)open.onclick=()=>{
      if(!ready()||key!==JSON.stringify([account(),today()]))return;
      const latest=C.morningHelp(state,today(),Date.now());
      const id=task?.id||select?.value;
      if(!latest||latest.task?.id!==task?.id||!latest.open.some(t=>t.id===id))return refresh();
      launch("check");focused=id;chat();
    };
    morning.querySelector('[data-bc="dismiss-help"]').onclick=()=>{
      skipped=key;
      try{sessionStorage.setItem("bc-skip:"+key,"1")}catch{}
      morning.hidden=true;morning.replaceChildren();
    };
  }
  function invitation(visible){
    const old=main.querySelector("#bd-invite");
    const row=visible&&main.querySelector(":scope > .trio");
    const idea=row&&D.suggest(state,flow,today());
    if(!idea){old?.remove();return}
    const who=account(),date=today(),book=state;
    const signature=JSON.stringify([who,date,idea.key,idea.card.taskId,idea.target.goal.title]);
    if(old?.signature===signature&&old.book===book)return;
    old?.remove();
    const box=document.createElement("aside");
    box.id="bd-invite";box.signature=signature;box.book=book;
    box.innerHTML=`<span></span><button type="button">Xem gợi ý</button><button type="button">Bỏ qua</button>`;
    box.querySelector("span").textContent="Breathe có một gợi ý cho “"+idea.target.goal.title+"”.";
    box.querySelectorAll("button").forEach((b,i)=>b.onclick=()=>{
      if(!ready()||dialog.open||who!==account()||route()!=="today")return;
      const current=D.suggest(state,flow,today());
      if(date!==today()||current?.key!==idea.key||current.card.taskId!==idea.card.taskId){
        refresh();alertToast("Gợi ý đã thay đổi. Hãy xem lại.");return;
      }
      if(i){
        if(!update(s=>D.dismiss(s.dashboard??={},current,date)))alertToast("Chưa lưu được. Hãy thử lại.");
        return;
      }
      owner=who;day=date;source=null;
      stepPreview();
    });
    row.after(box);
  }
  function historyPage(){
    const entries=D.history(state);
    screen("Gợi ý đã bỏ qua",`<small>14 lần gần nhất trong sổ. Khôi phục chỉ cho hiện lại lời mời.</small>
      ${entries.map((x,i)=>{
        const goal=state.goals.find(g=>g.id===x.goalId);
        const task=state.tasks.find(t=>t.id===x.taskId&&t.goalId===goal.id&&!t.hidden&&!t.deleted);
        const {reason}=D.recovery(state,flow,day,x);
        return `<section class="bc-note"><strong>${text(goal.title)} · ${text(fmt(x.day))}</strong>
          <p>${text(task?.title||"Không còn việc trong sổ")}</p>
          ${reason?text(reason):button("Khôi phục lời mời","step-restore-"+i)}</section>`;
      }).join("")||"<p>Chưa có gợi ý đã bỏ qua.</p>"}`,button("Đóng","step-close"));
    active.entries=entries;
  }
  function refresh(){
    if(dialog.open&&!valid())close();
    const ok=ready()&&!bar.hidden;
    daily.hidden=nudge.hidden=!ok||route()!=="today";
    invitation(!daily.hidden);
    followUp(!daily.hidden);if(!ok)return;
    globalThis.BreatheDashboard.refreshTerm(main,state,today(),flow);
    const tasks=pending(),late=tasks.filter(t=>t.date&&t.date<today()),last=state.coach?.days?.[today()];
    const prompt=late.length?late.length+" việc quá hạn · Xem giờ bù":last?"Hỏi thăm thêm":tasks.length?"Bạn đã hoàn thành việc nào rồi?":"Hôm nay bạn thấy thế nào?";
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
    if(which==="recap")recap();else if(which==="plan")plan(s,g);else chat();
  }
  function quickHint(){
    return agenda?.to&&agenda!==snapshot&&agenda.to>today()?"Theo lịch đã tải.":"Chưa có dữ liệu lịch ngoài cho hôm nay. Chỉ tính lịch trong sổ.";
  }
  function quickButton(offer,label){
    if(!offer.minutes)return "";
    if(!canStartQuick())return "<small>Bạn có một phiên đang chạy hoặc tạm dừng. Phiên đó vẫn được giữ nguyên.</small>";
    return `<small>${quickHint()}</small>${button(label+offer.minutes+" phút"+(label==="Làm "?" thôi":""),"quick","bc-strong")}`;
  }
  function beginQuick(){
    const offer=active.offer;
    const task=state.tasks.find(t=>t.id===offer.id);
    if(!canStartQuick())return warn("Đang có phiên khác. Hãy kết thúc phiên đó trước.");
    if(!task||task.done||offer.key!==revision()||C.quickWindow(day,busy(),Date.now()).minutes<offer.minutes)
      return warn("Việc hoặc khoảng trống đã thay đổi. Hãy xem lại lịch trước khi bắt đầu.");
    if(review&&(get("#bc-feeling")?.value||[...dialog.querySelectorAll("[data-choice]")].some(el=>el.value!=="keep")))
      return warn("Bạn đang có thay đổi chưa lưu. Hãy xác nhận riêng hoặc chọn giữ nguyên trước khi bắt đầu.");
    close();
    startQuick(task,offer.minutes);
  }
  function finished(){
    if(!ready()||!flow.quickEnd||document.querySelector("dialog[open]"))return;
    const {task,seconds}=flow.quickEnd;
    const item=state.tasks.find(t=>t.id===task&&!t.done);
    const offer={id:task,minutes:item?C.quickWindow(today(),busy(),Date.now()).minutes:0};
    owner=account();day=today();
    offer.key=revision();
    screen("Nghỉ hay làm thêm?",`<div class="bc-note"><strong>Đã lưu ${seconds/60} phút tập trung.</strong>
      ${item?`<p>“${text(item.title)}” vẫn chưa đánh dấu xong.</p>`:""}
      ${quickButton(offer,"Làm thêm ")||"<small>Chưa có khoảng trống phù hợp để tiếp tục việc này.</small>"}</div>`,
      button("Nghỉ thôi","rest"));
    active.offer=offer;
    delete flow.quickEnd;storeFlow();
  }

  const boardKey=()=>JSON.stringify([state.dashboard,state.profile,state.coach?.rhythm,D.records(state)]);
  function termPicker(mode,layout=false){
    return `<label>Thời hạn ưu tiên<select id="bd-duration">${options([["","Chưa đặt"],["today","Hôm nay"],["week","Tuần này"],["next","Tuần sau"],["finish",layout?"Đến khi hoàn thành":"Đến khi hoàn thành mục tiêu"]],mode)}</select></label>
      <small>Giờ Việt Nam · Tuần từ thứ Hai đến Chủ nhật. Chỉ mời xem lại khi hết hạn.</small>
      <p id="bd-until" aria-live="polite"></p>
      <form id="bd-follow"><label>Đổi thời hạn bằng lời
        <input maxlength="120" placeholder="Giữ việc đó nhưng đổi sang tuần sau"></label>
        <button type="submit">Xem thời hạn</button></form>`;
  }
  function bindTerm(layout=false,stored=null){
    const select=get("#bd-duration"),context=active,key=boardKey();
    const fixed=stored?.mode==="next"&&stored.end>=day;
    if(fixed)select.add(new Option("Giữ khoảng ngày đã chọn","saved",true,true));
    get("#bd-follow").onsubmit=e=>{
      e.preventDefault();
      if(!valid()||active!==context||key!==boardKey())return close();
      const input=get("#bd-follow input"),mode=D.followTerm(input.value);
      if(mode==="blocked")return warn("Đã giữ nguyên thời hạn.");
      if(!mode)return warn("Bạn muốn giữ ưu tiên đến khi nào?");
      if(!active.review&&!active.idea&&!active.layout?.id)return warn("Bạn muốn đổi thời hạn cho mục nào?");
      select.value=mode;
      select.dispatchEvent(new Event("change"));
      input.value="";warn("");
    };
    select.onchange=()=>{get("#bd-until").textContent=layout&&select.value==="finish"?"Đến khi hoàn thành":D.termText(select.value==="saved"?stored:D.term(select.value,day))};
    select.onchange();
  }
  document.addEventListener("breathe-term",e=>{
    if(!ready()||dialog.open)return;
    const layout=e.detail==="layout";
    const info=(layout?D.layoutReview:D.review)(state,today());
    if(!info)return;
    owner=account();day=today();source=null;
    screen("Xem lại ưu tiên",`<section class="bc-note"><strong>${text(layout&&info.term?.mode==="finish"?"Đến khi hoàn thành":D.termText(info.term))}</strong>
      <p>${info.reason||"Bạn có thể đổi thời hạn."} Giữ nguyên thẻ và nội dung việc.</p>
      ${termPicker(info.term?.mode||"",layout)}</section>
      ${info.invite?button("Đổi ưu tiên","step-switch"):""}`,
      button(info.invite?"Giữ nguyên":"Hủy",info.invite?"step-keep":"close")+button(info.invite?"Gia hạn":"Lưu thời hạn","step-save","bc-strong"));
    active.book=boardKey();active.review=info;active.isLayout=layout;bindTerm(layout,info.term);
  });
  function stepPreview(){
    const idea=D.suggest(state,flow,today());
    if(!idea)return warn("Dữ liệu đã đổi. Hãy mở lại đề xuất.");
    screen("Bước tiếp theo",`
      <section class="bc-note"><strong>Gợi ý từ hoạt động · 7 ngày qua</strong>
      <p>Với “${text(idea.target.goal.title)}”, bạn có ${idea.focus} ngày Focus và ${idea.done} ngày đánh dấu xong việc.</p>
      <small>${D.rhythm(state.coach?.rhythm).text}</small>
      <details id="bd-days"><summary>${idea.rows.filter(r=>r.focus||r.done).length}/7 ngày có ghi nhận · Xem chi tiết</summary>
      <small>Số tín hiệu trong nhật ký của mục tiêu, mỗi loại tối đa 1/ngày. 0 là không có tín hiệu loại đó trong ngày đã ghi nhận.</small>
      ${idea.rows.map(r=>`<p>${fmt(r.date)} · ${r.focus||r.done?"Focus "+Number(r.focus)+" · Xong "+Number(r.done):"Chưa có ghi nhận"}</p>`).join("")}</details>
      <small>${state.profile?.goal?"Bạn đã chọn mục tiêu “"+text(state.profile.goal)+"”.":"Đây là gợi ý, chưa phải ưu tiên bạn đã chọn."}</small></section>
      <section class="bc-note"><strong>Xem trước · Thêm thẻ dưới hàng đầu</strong>
      <p>Mục tiêu · ${text(idea.target.goal.title)}</p>
      <label>Việc còn mở<select id="bd-next">${options(idea.open.map(t=>[t.id,t.title]),idea.card.taskId)}</select></label>
      ${termPicker("")}
      <small>Giữ nguyên thẻ ghim. Chỉ mở bản ghi có sẵn, không đổi lịch hay tiến độ.</small></section>`,
      button("Bỏ qua","step-no")+button("Thêm thẻ","step-yes","bc-strong"));
    bindTerm();active.idea=idea;active.book=boardKey();
  }
  function stepAction(action){
    if(action==="step-close")return close();
    if(action==="step-history")return historyPage();
    if(action.startsWith("step-restore-")){
      const entry=active.entries[Number(action.slice(13))];
      const result=D.recovery(state,flow,day,entry);
      if(result.reason)return warn(result.reason);
      return saveChange(s=>{s.dashboard=result.next},"Đã khôi phục lời mời trên Hôm nay.");
    }
    if(action==="step-preference"){
      if(active.board.key!==boardKey())return warn("Sổ đã thay đổi. Hãy mở lại.");
      const off=!state.dashboard?.adaptiveOptOut;
      return saveChange(s=>{(s.dashboard??={}).adaptiveOptOut=off},
        off?"Đã tắt gợi ý từ 7 ngày.":"Đã bật gợi ý từ 7 ngày.");
    }
    if(action==="step-preview")return stepPreview();
    if(action==="step-switch"){
      if(active.book!==boardKey())return warn("Sổ đã thay đổi. Hãy mở lại.");
      return dashboard({explicit:true,switching:true,unclear:true,fromCard:!active.isLayout});
    }
    if(action==="step-keep"||action==="step-save"){
      const info=(active.isLayout?D.layoutReview:D.review)(state,day);
      if(!info||active.book!==boardKey()||info.key!==active.review.key)return warn("Sổ đã thay đổi. Hãy xem lại.");
      const mode=get("#bd-duration").value;
      if(action==="step-save"&&mode==="saved")return close();
      const next=D.term(mode,day);
      if(action==="step-save"&&info.invite&&!next)return warn("Chọn thời hạn mới để gia hạn.");
      return saveChange(s=>{
        if(active.isLayout){
          if(action==="step-keep")s.dashboard.layoutDismissed=info.key;
          else{
            if(next)s.dashboard.layout.term=next;
            else delete s.dashboard.layout.term;
            delete s.dashboard.layoutDismissed;
          }
          return;
        }
        if(action==="step-keep")s.dashboard.dismissed=info.key;
        else{
          s.dashboard.term=next;
          const updated=D.review(s,day);
          s.dashboard.dismissed=updated.reason?updated.key:null;
        }
      },"Đã giữ nguyên nội dung việc.");
    }
    if(action==="step-remove"){
      if(active.board.key!==boardKey())return warn("Sổ đã thay đổi. Hãy mở lại.");
      return saveChange(s=>{delete s.dashboard.card;delete s.dashboard.term;delete s.dashboard.dismissed},"Đã gỡ thẻ, giữ nguyên việc.");
    }
    const idea=D.suggest(state,flow,today());
    if(!idea||active.book!==boardKey()||active.idea.key!==idea.key)return warn("Sổ hoặc đồng hồ đã thay đổi. Hãy xem lại.");
    const card={...idea.card,taskId:get("#bd-next").value};
    if(!idea.open.some(t=>t.id===card.taskId)||!D.cardTarget(state,card))return warn("Việc không còn trong mục tiêu.");
    saveChange(s=>{
      s.dashboard??={};
      if(action==="step-no")D.dismiss(s.dashboard,idea,day);
      else D.rememberStep(s.dashboard,idea,day);
      if(action==="step-yes"){s.dashboard.card=card;s.dashboard.term=D.term(get("#bd-duration").value,day);delete s.dashboard.dismissed}
    },action==="step-yes"?"Đã thêm thẻ vào Hôm nay.":"Đã bỏ qua gợi ý.");
  }
  function dashboard(request={},input=null){
    if(!ready())return;
    if(request.blocked)return alertToast("Đã giữ nguyên ưu tiên.");
    const chat=!request.explicit||request.switching;
    const match=chat?D.conversation(state,request):null;
    const prior=state.dashboard?.layout;
    const sameRef=match?.ref&&prior?.id===match.ref.id&&prior.first===match.ref.kind;
    const proposal=D.propose(state,request.priority);
    if(chat){
      proposal.first=match.ref?.kind||"";
      proposal.id=match.ref?.id||"";
      proposal.pin=state.dashboard?.layout?.pin||"week";
      proposal.key=D.norm(request.priority)+(request.mode?" "+request.mode:"");
      proposal.priority=match.ref?request.priority:"";
    }
    if(!request.explicit&&proposal.key&&proposal.key===state.dashboard?.declined){
      alertToast("Đã giữ bố cục cũ. Gõ “Cá nhân hóa hôm nay” nếu muốn xem lại.");
      return;
    }
    owner=account();day=today();source=input;
    const key=boardKey(),all=chat?match.choices:D.records(state);
    const follow=chat&&!match.ref&&all.filter(r=>r.kind==="tasks").length>=2;
    const choices=[...all.map((r,i)=>[r.kind,r.id,D.names[r.kind]+" · "+r.title+
        (all.some(x=>x!==r&&D.norm(x.title)===D.norm(r.title))?" · #"+(i+1):"")]),
      ...D.widgets.map(k=>[k,"",D.names[k]])];
    const selected=choices.findIndex(([kind,id])=>kind===proposal.first&&id===proposal.id);
    const changed=!!state.dashboard?.layout;
    const reason=chat&&!match.ref?(all.length?"Bạn muốn ưu tiên mục nào?":"Sổ chưa có việc hay mục tiêu phù hợp. Bạn muốn xem thẻ nào?"):proposal.priority?"Bạn vừa ưu tiên “"+proposal.priority+"”.":changed?"Đây là lựa chọn đã lưu trong sổ này.":state.profile?.goal?"Mục tiêu bạn đã chia sẻ là “"+state.profile.goal+"”.":proposal.id?"Sổ đã có mục tiêu để bạn tiếp tục.":"Bạn có thể chọn một thẻ hoặc bản ghi sẵn có.";
    screen("Cá nhân hóa hôm nay",`
      <div class="bc-note"><strong>${text(reason)}</strong><small>Focus luôn ở hàng đầu. Giữ nguyên đồng hồ, nhạc, ảnh bìa và điều hướng.</small></div>
      ${state.dashboard?.card?button("Hoàn tác thẻ Bước tiếp theo","step-remove"):!chat&&!request.priority&&D.suggest(state,flow,day)?button("Gợi ý từ 7 ngày · Xem trước","step-preview","bc-strong"):""}
      <label>${chat?"Mục trong sổ":proposal.first?"Xem trước":"Bạn muốn thấy gì trước?"}<select id="bd-first">${options([["-1","Chọn nội dung"],...choices.map((c,i)=>[i,c[2]])],selected)}</select></label>
      ${follow?`<form id="bd-clarify"><label>Trả lời theo thứ tự việc trong danh sách
        <input placeholder="Ý anh là việc thứ hai" maxlength="80"></label>
        <button type="submit">Xem lựa chọn</button></form>`:""}
      <label>${chat?"Ghim cùng Focus":proposal.pin?"Thẻ đã ghim":"Bạn muốn ghim thêm thẻ nào?"}<select id="bd-pin"></select></label>
      ${termPicker(request.mode||((!chat||sameRef)&&prior?.term?.mode)||"",true)}
      ${request.fromCard?"<small>Áp dụng sẽ thay thẻ Bước tiếp theo bằng ưu tiên mới. Các việc vẫn được giữ.</small>":""}
      <section class="bc-note" id="bd-plan" aria-live="polite"></section>
      <section id="bd-new"><strong>3 · Tạo mới (tùy chọn)</strong>
        <label><input id="bd-opt" type="checkbox"> Thêm một việc chưa xếp ngày</label>
        <input aria-label="Tên việc mới" id="bd-title" maxlength="140" placeholder="Tên việc" hidden>
        <small id="bd-hint"></small></section>
      <div class="bc-chips">
        ${!chat?button("Gợi ý đã bỏ qua","step-history"):""}
        ${!chat?button(state.dashboard?.adaptiveOptOut?"Bật gợi ý từ 7 ngày":"Tắt gợi ý từ 7 ngày","step-preference"):""}
        ${Object.hasOwn(state.dashboard||{},"previous")?button("Hoàn tác bố cục","bd-undo"):""}
        ${state.dashboard?button("Về mặc định","bd-reset"):""}
      </div>`,button("Giữ như cũ","bd-decline")+button("Áp dụng","bd-apply","bc-strong"));
    const first=get("#bd-first"),pin=get("#bd-pin"),opt=get("#bd-opt"),title=get("#bd-title");
    bindTerm(true);
    const duration=get("#bd-duration"),showTerm=duration.onchange;
    let edited=false;
    duration.onchange=()=>{edited=true;showTerm();preview()};
    function preview(){
      const item=choices[+first.value];
      const layout=item&&{version:1,first:item[0],id:item[1],pin:pin.value};
      if(layout&&!layout.id&&proposal.priority&&item[0]===proposal.first)layout.label=proposal.priority;
      const linked=layout?.id&&["goals","tasks"].includes(layout.first);
      duration.closest("label").hidden=!linked;
      get("#bd-until").hidden=!linked;
      get("#bd-follow").hidden=!linked;
      if(linked&&duration.value){
        const old=state.dashboard?.layout;
        const proposed=D.term(duration.value,day);
        const keep=old?.id===layout.id&&old.first===layout.first&&old.term?.mode===duration.value&&
          (!edited&&!request.mode||proposed?.end===old.term.end);
        layout.term=keep?old.term:proposed;
        get("#bd-until").textContent=layout.term.mode==="finish"?"Đến khi hoàn thành":D.termText(layout.term);
      }
      const plan=D.resolve(state,layout);
      active.layout=layout;
      const related=all.find(r=>r.kind===layout?.first&&r.id===layout?.id);
      get("#bd-plan").innerHTML=`<strong>1 · Bố cục</strong>
        <p>${plan?plan.order.map(k=>D.names[k]).join(" → "):"Chọn nội dung và thẻ ghim để xem thứ tự."}</p>
        <strong>2 · Liên kết trong sổ</strong>
        <p>${related?text(related.title)+" · dùng bản ghi hiện có":layout?.label?"Chỉ hiện nhãn “"+text(layout.label)+"”, chưa có liên kết.":"Không liên kết bản ghi."}</p>`;
      get('[data-bc="bd-apply"]').disabled=!plan;
      title.hidden=!opt.checked;
      const duplicate=state.tasks.some(t=>D.norm(t.title)===D.norm(title.value));
      get("#bd-hint").textContent=!opt.checked?"Không tạo việc hay mục tiêu.":duplicate?"Việc này đã có, không tạo thêm.":related?.kind==="goals"?"Việc mới sẽ gắn với mục tiêu đã chọn.":"Việc mới sẽ ở trong sổ, chưa gắn mục tiêu.";
    }
    function choose(){
      const item=choices[+first.value],kind=item?.[0];
      const previous=pin.value||proposal.pin;
      const fallback=chat?(kind==="week"?"rhythm":"week"):"";
      pin.innerHTML=options([["","Chọn thẻ ghim"],...D.widgets.filter(k=>k!==kind).map(k=>[k,D.names[k]])],previous===kind?fallback:previous);
      opt.checked=false;
      title.value=kind==="goals"&&item[1]?("Bước tiếp theo · "+all.find(r=>r.kind===kind&&r.id===item[1]).title).slice(0,140):proposal.priority||"";
      preview();
    }
    if(follow)get("#bd-clarify").onsubmit=e=>{
      e.preventDefault();
      if(!valid()||key!==boardKey())return warn("Sổ đã thay đổi. Hãy mở lại.");
      const phrase=D.norm(get("#bd-clarify input").value);
      const answer=phrase.match(/^(?:y (?:anh|em|minh|toi) la )?viec thu (nhat|hai|ba|[1-9])$/);
      const n=answer&&({nhat:1,hai:2,ba:3}[answer[1]]||Number(answer[1]));
      const item=all.filter(r=>r.kind==="tasks")[n-1];
      if(!item)return warn("Hãy chọn một việc có trong danh sách.");
      warn("");
      first.value=String(all.indexOf(item));
      choose();
      first.focus();
    };
    active.board={key,proposal,fromCard:request.fromCard};
    first.onchange=choose;pin.onchange=preview;opt.onchange=preview;title.oninput=preview;
    choose();
  }
  function changeDashboard(action){
    const {key,proposal}=active.board;
    if(key!==boardKey())return warn("Sổ đã thay đổi. Mở lại để xem đề xuất mới.");
    const layout=active.layout;
    const title=get("#bd-opt").checked?get("#bd-title").value.trim():"";
    if(action==="bd-apply"&&get("#bd-opt").checked&&!D.norm(title))return warn("Hãy nhập tên việc mới.");
    try{
      const saved=update(next=>{
        if(action==="bd-apply"){
          const board=next.dashboard;
          const changed=JSON.stringify(board?.layout)!==JSON.stringify(layout);
          D.apply(next,layout,title,uid);
          if(changed)delete next.dashboard.restoreStep;
          if(active.board.fromCard){
            next.dashboard.restoreStep={card:board.card,term:board.term,dismissed:board.dismissed};
            next.dashboard.previous=board.layout||null;
            delete next.dashboard.card;delete next.dashboard.term;delete next.dashboard.dismissed;
          }
        }
        if(action==="bd-decline"&&proposal.key)(next.dashboard??={}).declined=proposal.key;
        if(action==="bd-undo"){
          if(next.dashboard.restoreStep){
            Object.assign(next.dashboard,next.dashboard.restoreStep);
            delete next.dashboard.restoreStep;
          }
          const prior=next.dashboard.previous;
          const restored=D.placement(next,prior);
          delete next.dashboard.previous;
          if(restored)next.dashboard.layout={...prior,id:restored.ref?.id||""};
          else delete next.dashboard.layout;
        }
        if(action==="bd-reset"){
          const keep={};
          for(const field of ["adaptiveOptOut","ignoredSteps","ignored","ignoredDay","stepHistory"])
            if(next.dashboard?.[field]!==undefined)keep[field]=next.dashboard[field];
          if(Object.keys(keep).length)next.dashboard=keep;
          else delete next.dashboard;
        }
      });
      if(!saved)return warn("Chưa lưu được. Hãy thử lại.");
      if(source)source.value="";
      close();alertToast(action==="bd-decline"?"Đã giữ bố cục hiện tại.":"Đã cập nhật Hôm nay.");
    }catch(error){warn(error.message)}
  }
  globalThis.BreatheTalk={finished,handle(input){
    const value=input.value.trim(),kind=C.typeOf(value);
    const rhythm=D.rhythmRequest(value);
    if(rhythm){rhythmPage(rhythm,false,input);return true}
    const request=D.request(value);
    if(request){dashboard(request,input);return true}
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
  main.addEventListener("click",e=>{
    const btn=e.target.closest("[data-conflict]");
    if(!btn||!ready()||dialog.open)return;
    const task=C.calendarConflicts(state,agenda,Date.now()).find(t=>t.id===btn.dataset.conflict);
    if(!task)return alertToast("Lịch đã đổi. Hãy kiểm tra lại.");
    owner=account();day=today();source=null;
    const slot=C.calendarAlternative(state,agenda,flow.appointments,task.id,day,Date.now());
    screen("Buổi trùng lịch Google",`<section class="bc-note"><strong>${text(task.title)}</strong>
      <p>Đang lưu · ${fmt(task.date)} lúc ${text(task.reminderTime)}</p>
      <p>${slot?"Đề xuất · "+fmt(slot.date)+" lúc "+slot.reminderTime:"Chưa tìm thấy giờ phù hợp trong khoảng đã kiểm tra."}</p>
      <small>Chỉ đổi buổi này trong Breathe sau khi xác nhận. Không ghi vào Google Calendar.</small></section>`,
      button("Giữ nguyên","rest")+(slot?button("Xác nhận dời","calendar-move","bc-strong"):""));
    active.conflict={id:task.id,key:revision(),slot};
  });
  function revision(){return JSON.stringify([state.dashboard,state.tasks,state.goals,state.coach,state.moods[day],agenda.checked,agenda.from,agenda.to,agenda.busy,flow.appointments])}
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
    const Rec=window.SpeechRecognition||window.webkitSpeechRecognition;
    screen("Trò chuyện",`
      <div class="bc-note"><p>${text(intro())}</p>
      ${original?`<p>${text(original.title)} · ${summary.filter(t=>t.done).length}/${summary.length} buổi đã xong</p>`:""}
      <strong>${text(question)}</strong>
      <div class="bc-chips">${target?button("Đã xong","done")+button("Chưa xong","later")+button("Dời lịch","move")+button("Bỏ qua","skip"):""}${window.speechSynthesis?button("Đọc câu hỏi","read"):""}</div></div>
      ${scope.length>1?`<label>Việc đang hỏi<select id="bc-focus">${options([["","Chọn việc"],...scope.map(t=>[t.id,fmt(t.date)+" · "+t.title])],focused||"")}</select></label>`:""}
      <div class="bc-chips">${button("Nhìn lại hôm nay","recap")}${button("Cá nhân hóa hôm nay","dashboard")}</div>
      ${button("Breathe nhớ gì về mình?","memory","bc-memory-link")}
      <label>Lời của bạn<textarea id="bc-words" rows="3" maxlength="950" placeholder="Hôm nay hơi mệt, đã gửi báo cáo. Hoặc thử “Anh muốn chạy được 5 km trong ba tháng”.">${text(seed)}</textarea></label>
      <div class="bc-chips">${Rec?button(icon+" Nói tiếng Việt","talk","bc-strong"):""}${navigator.mediaDevices?.getUserMedia&&window.MediaRecorder?button("Ghi âm để nghe lại","record"):""}</div>
      <audio hidden controls></audio><p role="status" id="bc-status"></p>
      <small>${Rec?"Khi chọn Nói, trình duyệt có thể gửi âm thanh tới dịch vụ nhận giọng nói. Kiểm tra lời đã nhận trước khi gửi.":"Trình duyệt này chưa nhận giọng nói trực tiếp. Bạn có thể gõ hoặc dùng mic trên bàn phím."} Bản ghi nghe lại chỉ ở tạm trên máy, tối đa 60 giây. Breathe không lưu âm thanh hay lời kể.</small>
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
    if(manual){result.uncertain=false;result.done=manual==="done"?[focused]:[];result.missed=manual==="done"?[]:[focused]}
    const all=new Set([...result.done,...result.missed]);
    const list=tasks.filter(t=>all.has(t.id));
    if(!list.length&&!result.uncertain&&!C.fatigue(s)&&focused&&tasks.some(t=>t.id===focused))list.push(tasks.find(t=>t.id===focused));
    const choices=[],occupied=busy();
    const offer=C.suggestion(tasks,result,day,occupied,Date.now()),step=offer.message;
    for(const t of list){
      const slot=C.move(t,state,day,occupied,Date.now(),choices);
      if(slot){const start=C.stamp(slot.date,slot.reminderTime);occupied.push([start,start+slot.duration*60000])}
      choices.push({task:t,slot,action:result.done.includes(t.id)?"done":slot&&manual==="move"?"move":"keep"});
    }
    const feedback=result.uncertain?"Mình chưa chắc bạn đang nói về ai hoặc việc nào. Bạn có thể nói rõ tên việc và phần bạn đã làm không?"
      :result.mood==="Quá tải"?"Nghe như hôm nay có nhiều việc quá. Mình cùng chậm lại một chút nhé."
      :result.mood==="Hơi mệt"?"Hôm nay mình làm ít đi một chút cũng được."
      :result.missed.length?"Việc còn dang dở cứ để nguyên. Mình có thể bắt đầu lại từ một bước nhỏ."
      :result.done.length?"Bạn vừa kể đã xong "+result.done.length+" việc. Mình cùng kiểm tra lại nhé."
      :C.fatigue(s)==="negative"?"Mình sẽ giữ nguyên cảm xúc hôm nay. Bạn có muốn kể thêm không?"
      :"Bạn muốn cập nhật điều gì hôm nay?";
    review={choices,key:revision()};
    screen("Nhìn lại hôm nay",`<div class="bc-note"><strong>${text(feedback)}</strong>
      ${step?`<p>${text(step)}</p>${quickButton(offer,"Làm ")}`:""}
      ${s&&!manual?`<small>Bạn nói “${text(s.slice(0,140))}${s.length>140?"…":""}”</small>`:""}
      ${button(step?"Nghỉ một chút · Không lưu":"Bỏ qua · Không lưu","rest")}</div>
      <label>Cảm nhận hôm nay<select id="bc-feeling">${options(energy.map(e=>[e,e||"Giữ nguyên cảm xúc"]),"")}</select></label>
      ${choices.map(({task,slot,action},i)=>`<label>${text(task.title)} · ${fmt(task.date)} ${text(task.reminderTime||"")}<select data-choice="${i}">${options([["keep","Giữ nguyên"],["done","Đã xong"],...(slot?[["move","Dời đến "+fmt(slot.date)+" lúc "+slot.reminderTime]]:[])],action)}</select>${slot?"":"<small>Không tìm được giờ bù trong 21 ngày tới trước hạn. Có thể đổi lịch thủ công trong Việc.</small>"}</label>`).join("")}
      ${!all.size&&tasks.length&&!result.uncertain&&!step&&!C.fatigue(s)?`<small>Chưa ghép được lời vừa kể với một việc cụ thể. Có thể quay lại chọn đúng việc rồi trả lời.</small>`:""}
      ${choices.some(c=>c.slot&&!(agenda.checked&&agenda.from&&c.slot.date>=agenda.from&&c.slot.date<agenda.to))?"<small>Google Calendar chưa kiểm tra hết các giờ bù. Hãy kiểm tra trước khi xác nhận.</small>":""}
      <small>Breathe nhớ số việc xong, số việc dời trong 14 ngày hỏi thăm gần nhất và cập nhật lịch cảm xúc nếu bạn chọn. Không lưu bản chép lời.</small>`,
      button("Quay lại","back")+(list.length&&tasks.some(t=>!seen.has(t.id)&&!list.some(l=>l.id===t.id))?button("Lưu và hỏi tiếp","next"):"")+button("Xác nhận","confirm","bc-strong"));
    active.offer={...offer,key:review.key};
  }
  function confirm(again=false){
    if(review.key!==revision()){warn("Dữ liệu đã đổi. Hãy quay lại kiểm tra lần nữa.");return}
    const changes=review.choices.map((x,i)=>({...x,action:get('[data-choice="'+i+'"]').value}));
    if(changes.some(c=>c.action==="move"&&(!c.slot||C.stamp(c.slot.date,c.slot.reminderTime)<=Date.now()))){warn("Giờ bù đã qua. Hãy quay lại để tính giờ mới.");return}
    const feeling=get("#bc-feeling").value;
    if(!feeling&&changes.every(c=>c.action==="keep")){warn("Chưa chọn thay đổi nào. Bạn có thể bỏ qua mà không lưu.");return}
    saveChange(next=>{
      if(feeling)next.moods[day]=feeling;
      const log=C.confirmedCheckIn(next,day);
      for(const {task,action,slot} of changes){
        const t=next.tasks.find(t=>t.id===task.id);
        if(!t||t.done)continue;
        if(action==="done"){t.done=true;t.completedAt=day;log.finished++;C.sync(next,t)}
        if(action==="move"){Object.assign(t,slot);log.moved++}
      }
    },"Đã cập nhật hôm nay.",again?()=>{for(const c of changes)seen.add(c.task.id);focused=null;seed="";chat()}:null);
  }
  const weekday=k=>k?"T"+(k+1):"CN";
  const fullDate=d=>d.split("-").reverse().join("/");
  const describe=p=>p.days.map(weekday).join(", ")+" · "+p.from+"–"+p.to+" (VN) · "+p.count+" buổi/tuần · "+p.duration+" phút/buổi";
  const durationField=p=>`<label>Thời lượng<select id="bc-duration">${options([15,25,30,45,60,90].map(n=>[n,n+" phút"]),p.duration)}</select></label>`;
  function availabilityFields(p,dueField=""){
    return `<div class="bc-pair">${dueField||durationField(p)}
      <label>Số buổi mỗi tuần<select id="bc-count">${options([1,2,3,4,5,6,7].map(n=>[n,n+" buổi"]),p.count)}</select></label></div>
      <fieldset><legend>Ngày thường rảnh</legend><div class="bc-week">${[1,2,3,4,5,6,0].map(k=>`<label><input type="checkbox" value="${k}" ${p.days.includes(k)?"checked":""}><span>${weekday(k)}</span></label>`).join("")}</div></fieldset>
      <div class="bc-pair"><label>Rảnh từ<input type="time" id="bc-from" value="${attr(p.from)}"></label><label>Đến<input type="time" id="bc-to" value="${attr(p.to)}"></label></div>
      ${dueField?durationField(p):""}
`;
  }
  function readAvailability(){
    const val=id=>get("#bc-"+id).value;
    return {days:[...dialog.querySelectorAll(".bc-week input:checked")].map(e=>+e.value),from:val("from"),to:val("to"),count:+val("count"),duration:+val("duration")};
  }
  const reactions=["Đã tiến thêm","Cần giúp","Nghỉ"];
  function weekPage(){
    const {rows,goals,open,undated}=C.weeklyReview(state,flow,day);
    const goalMap=new Map(goals.map(g=>[g.id,g]));
    const link=(kind,id,title)=>`<button type="button" class="bc-week-link" data-bc="open-${kind}" data-id="${attr(id)}">${text(title)} <span aria-hidden="true">›</span></button>`;
    const focus=s=>s===null?"—":s===0?"0":Math.floor(s/60)+(s%60?"′ "+Math.floor(s%60)+"″":"′");
    const body=rows.map(r=>{
      const missing=r.seconds===null&&!r.done&&!r.record;
      const linked=[...r.goals].map(([id,n])=>link("goal",id,goalMap.get(id).title+" · "+n+" việc xong")).join("");
      return `<tr data-date="${r.date}"><th scope="row">${fmt(r.date)}</th>
        ${missing?'<td colspan="3">Chưa có ghi nhận</td>':`<td>${focus(r.seconds)}</td><td>${r.done||"—"}</td><td>${r.partial?"≥ "+r.checks:r.checks??(r.record?"Chưa biết":"—")}</td>`}</tr>
        ${linked?`<tr><td colspan="4">${linked}</td></tr>`:""}`;
    }).join("");
    screen("7 ngày qua",`
      <section class="bc-seven">
        <small>${fullDate(rows[6].date)} – ${fullDate(day)} · Giờ Việt Nam</small>
        <table><thead><tr><th>Ngày</th><th>Tập trung</th><th>Việc xong</th><th>Hỏi thăm</th></tr></thead>
          <tbody>${body}</tbody></table>
        <small>′ phút · ″ giây · — chưa có dữ liệu. Phiên tính vào ngày kết thúc. Việc tính theo ngày đánh dấu xong.</small>
        <small>Hỏi thăm tính theo lần xác nhận trong Coach, không tính phản hồi cuối ngày.${rows.some(r=>r.partial)?" ≥ chỉ số lần mới xác nhận, chưa biết tổng cũ.":""}</small>
        ${undated?`<small>${undated} việc đã xong thiếu ngày, chưa cộng vào bảng.</small>`:""}
      </section>
      ${open.length?`<section class="bc-note"><strong>Bạn muốn tiếp tục việc nào?</strong>
        <small>Việc còn mở có phiên tập trung hoặc yêu cầu giúp đỡ vào nhiều ngày.</small>
        ${open.map(t=>link("task",t.id,t.title+" · "+t.dates.map(fmt).join(", "))).join("")}</section>`:""}
      ${goals.some(g=>g.total)?`<section class="bc-memory"><strong>Tiến độ mục tiêu hiện tại</strong>
        ${goals.filter(g=>g.total).map(g=>link("goal",g.id,g.title+" · "+g.done+"/"+g.total+" "+g.unit)).join("")}</section>`:""}`,
      button("Hôm nay","recap")+button("Đóng","close-week"));
  }
  function openWeekItem(kind,id){
    const report=C.weeklyReview(state,flow,day);
    const list=kind==="goal"?report.goals:report.open;
    if(!list.some(item=>item.id===id)){weekPage();return}
    close();
    showEditor(kind,id,"");
  }
  function recap(){
    const r=C.dailySummary(state,flow,day);
    const saved=r.check?.reflection;
    const minutes=Math.floor(r.seconds/60),seconds=r.seconds%60;
    const focus=r.seconds?(minutes?minutes+" phút ":"")+(seconds?seconds+" giây":""):"Chưa có phiên đã lưu";
    const proposal=C.tomorrowStep(state,day,busy(),Date.now());
    const empty=!r.seconds&&!r.done&&!r.check;
    screen("Nhìn lại hôm nay",`
      ${button("7 ngày qua","week")}
      <div class="bc-note" id="bc-totals">
        <small>${fullDate(day)} · Giờ Việt Nam</small>
        ${empty?"<strong>Hôm nay chưa có ghi nhận.</strong>":""}
        <strong>Tập trung · ${focus}</strong>
        <small>Tính theo ngày kết thúc phiên. Thời gian tập trung không tự đánh dấu việc xong.</small>
        <strong>${r.done} việc đã xong hôm nay · ${r.remaining} việc còn lại trong lịch hôm nay</strong>
        <small>${r.overdue} việc quá hạn · ${r.undated} việc chưa xếp ngày</small>
        ${r.unknown?`<small>${r.unknown} việc đã xong thiếu ngày hoàn thành, chưa tính vào hôm nay.</small>`:""}
      </div>
      <section class="bc-memory"><strong>Tiến độ mục tiêu đến nay</strong>
        ${r.goals.map(g=>`<div>${text(g.title)} · ${g.total?g.done+"/"+g.total+" "+g.unit:"Chưa có việc hoặc bước để tính"}</div>`).join("")||"<small>Chưa có mục tiêu.</small>"}
      </section>
      <div id="bc-record">${r.check?`Hỏi thăm đã xác nhận · ${Number(r.check.finished)} việc xong · ${Number(r.check.moved)} việc dời`:"Chưa có hỏi thăm đã xác nhận."}
        ${saved?`<p>Phản hồi đã lưu · ${text(saved)}</p>`:""}</div>
      <label>Hôm nay bạn muốn ghi lại điều gì?
        <select id="bc-reflection">${options([["","Chọn phản hồi"],...reactions.map(r=>[r,r])],saved||"")}</select>
      </label>
      <label id="bc-help-label" hidden>Việc cần giúp vào sáng mai
        <select id="bc-help-task">${options([["","Hỏi lại mình vào sáng mai"],...pending().map(t=>[t.id,t.title])],r.check?.helpTaskId||"")}</select>
        <small>Chỉ nhắc trong Hôm nay từ 05:00 đến trước 12:00 giờ Việt Nam.</small>
      </label>
      <small>Mỗi ngày có một phản hồi. Xác nhận sẽ lưu vào bộ nhớ Coach trong 14 ngày có hỏi thăm gần nhất. Lịch cảm xúc giữ nguyên.</small>
      <div class="bc-note" id="bc-tomorrow"></div>`,
      button("Đóng","close-recap")+button("Xác nhận lưu","save-recap","bc-strong"));
    active.key=revision();
    const select=get("#bc-reflection"),tip=get("#bc-tomorrow");
    const help=get("#bc-help-task");
    help.onchange=()=>select.onchange();
    select.onchange=()=>{
      const needsHelp=select.value==="Cần giúp";
      get("#bc-help-label").hidden=!needsHelp;
      tip.hidden=select.value==="Nghỉ"||!proposal;
      if(tip.hidden){tip.textContent="";return}
      const action=needsHelp?"ghi một câu hỏi cần hỗ trợ":"viết ra bước đầu tiên";
      const chosen=needsHelp&&pending().find(t=>t.id===help.value);
      const title=chosen?.title||proposal.title;
      tip.textContent="Gợi ý ngày mai "+fullDate(proposal.date)+" lúc "+proposal.time+" (VN) · Dành 5 phút "+action+" cho “"+title+"”. Theo giờ rảnh đã lưu và lịch đã biết. Chưa tạo lịch.";
    };
    select.onchange();
  }
  function saveRecap(){
    const value=get("#bc-reflection").value;
    if(!reactions.includes(value)){warn("Hãy chọn một phản hồi trước khi lưu.");return}
    if(active.key!==revision()){warn("Sổ đã thay đổi. Mở lại tổng kết để kiểm tra.");return}
    const id=get("#bc-help-task").value;
    if(!update(next=>{
      const record=C.dayRecord(next,day);
      record.reflection=value;
      if(value==="Cần giúp"&&id)record.helpTaskId=id;
      else delete record.helpTaskId;
    })){warn("Chưa lưu được phản hồi.");return}
    close();alertToast("Đã lưu phản hồi hôm nay.");
  }
  function rhythmPage(value,fromMemory=false,input=null){
    if(!ready())return;
    if(!fromMemory){owner=account();day=today();source=input}
    screen("Nhịp làm việc",`<label>Số ngày mỗi tuần<select id="bd-rhythm">${options(
      [["","Chưa đặt · mặc định 5"],["3","3 ngày"],["5","5 ngày"],["7","7 ngày"]],value||"")}</select></label>
      <section class="bc-note"><strong>Điều kiện gợi ý trên Hôm nay</strong>
      <p id="bd-rule" aria-live="polite"></p>
      <small>Chỉ điều chỉnh gợi ý. Không đổi lịch, hạn việc hoặc bật lại gợi ý đã tắt.</small></section>`,
      button("Hủy",fromMemory?"memory":"rhythm-cancel")+button("Xác nhận lưu","rhythm-save","bc-strong"));
    active.key=revision();active.fromMemory=fromMemory;
    const select=get("#bd-rhythm");
    select.onchange=()=>{get("#bd-rule").textContent=D.rhythm(Number(select.value)).text};
    select.onchange();
  }
  function saveRhythm(){
    const value=Number(get("#bd-rhythm").value);
    if(active.key!==revision()||![0,3,5,7].includes(value))return warn("Sổ đã đổi. Hãy xem lại.");
    saveChange(s=>{
      if(value)(s.coach??={}).rhythm=value;
      else delete s.coach?.rhythm;
    },value?"Đã lưu nhịp làm việc.":"Đã trở về ngưỡng mặc định.",active.fromMemory?memoryPage:null);
  }
  function memoryPage(){
    const {prefs,days={}}=state.coach||{};
    const dates=Object.keys(days).sort().reverse().slice(0,14);
    const progress=state.goals.filter(g=>g.coachPlan).map(g=>{
      const tasks=state.tasks.filter(t=>t.goalId===g.id&&t.coachStep);
      const done=tasks.filter(t=>t.done).length;
      return `<div><strong>${text(g.title)}</strong> · ${done}/${tasks.length} buổi
        <progress value="${done}" max="${tasks.length||1}"></progress></div>`;
    });
    screen("Breathe nhớ gì về mình?",`
      <div class="bc-note"><small>Coach · Giờ rảnh mặc định</small>
        <strong>${prefs?text(describe(prefs)):"Chưa lưu giờ rảnh"}</strong>
        ${button(prefs?"Chỉnh giờ rảnh":"Đặt giờ rảnh","edit-prefs")}</div>
      <section class="bc-note"><strong>Nhịp làm việc · ${[3,5,7].includes(state.coach?.rhythm)?state.coach.rhythm+" ngày/tuần":"Chưa đặt"}</strong>
        <small>${D.rhythm(state.coach?.rhythm).text}</small>
        ${button("Sửa hoặc bỏ nhịp","rhythm-edit")}</section>
      <section class="bc-memory"><strong>Tiến độ từ Mục tiêu và Việc</strong>
        ${progress.join("")||"<small>Chưa có kế hoạch tuần.</small>"}</section>
      <section class="bc-memory"><strong>Coach · Hỏi thăm (${dates.length}/14 ngày)</strong>
        <small>Coach cộng số việc bạn xác nhận trong ngày và giữ 14 ngày có hỏi thăm gần nhất. Cảm xúc bạn chọn lấy từ lịch cảm xúc. Coach không lưu lời kể hay âm thanh.</small>
        ${dates.map((d,i)=>`<div class="bc-entry"><div><b>${text(fullDate(d))}</b> · ${text(state.moods[d]||"Chưa ghi cảm xúc")}
          <small>${Number(days[d].finished)} việc xong · ${Number(days[d].moved)} việc dời</small>${days[d].reflection?`<small>Phản hồi · ${text(days[d].reflection)}${days[d].helpTaskId?" · "+text(state.tasks.find(t=>t.id===days[d].helpTaskId)?.title||"Việc không còn trong sổ"):""}</small>`:""}</div>
          <button type="button" class="bc-forget" data-bc="forget-day" data-index="${i}" aria-label="Xóa hỏi thăm ${text(fullDate(d))}">Xóa</button></div>`).join("")||"<p>Chưa có ngày hỏi thăm nào.</p>"}
      </section>
      ${button("Gợi ý đã bỏ qua","step-history")}
      ${prefs||dates.length||state.coach?.rhythm||state.dashboard?.ignored||D.history(state).length?button("Xóa bộ nhớ Coach","forget-all","bc-forget"):""}`,
      button("Về trò chuyện","back"));
    active.dates=dates;
    active.key=revision();
  }
  function memoryReview(title,detail,change,destructive=false){
    const key=active.key;
    screen(title,`<div class="bc-note">${text(detail)}</div>
      <p>Lịch đã tạo, tiến độ và lịch cảm xúc vẫn giữ nguyên. Mục tiêu, việc, thói quen, nhạc và tài khoản không thay đổi.</p>`,
      button("Hủy","memory")+button(destructive?"Xác nhận xóa":"Xác nhận lưu","apply-memory",destructive?"bc-forget":"bc-strong"));
    active.apply=()=>{
      if(key!==revision()){warn("Dữ liệu đã đổi. Hãy hủy và xem lại bộ nhớ.");return}
      if(!update(change)){warn("Chưa lưu được. Hãy thử lại.");return}
      memoryPage();refresh();alertToast(destructive?"Đã xóa dữ liệu đã chọn.":"Đã lưu giờ rảnh mặc định.");
    };
  }
  function editPrefs(){
    const p=state.coach?.prefs||defaultPrefs();
    screen("Giờ rảnh mặc định",`<p>Giờ Việt Nam. Dùng để gợi ý lịch mới. Mỗi kế hoạch đã lưu vẫn giữ giờ riêng.</p>
      ${availabilityFields(p)}`,button("Hủy","memory")+button("Xem lại","review-prefs","bc-strong"));
    active.key=revision();
  }
  function reviewPrefs(){
    const p=readAvailability();
    if(p.days.length<p.count){warn("Chọn đủ ngày rảnh cho số buổi mỗi tuần.");return}
    if(!p.from||!p.to||C.stamp(day,p.to)-C.stamp(day,p.from)<p.duration*60000){
      warn("Chọn khoảng giờ đủ dài cho một buổi trong ngày.");return
    }
    memoryReview("Lưu giờ rảnh mới?",describe(p),next=>{(next.coach??={}).prefs=p});
  }
  function defaultPrefs(){
    const time=state.profile?.focusTime||"07:00";
    const hr=Math.min(21,+time.slice(0,2)||7);
    return {days:[1,3,5,6],from:String(hr).padStart(2,"0")+":00",to:String(hr+2).padStart(2,"0")+":00",count:2,duration:25};
  }
  function plan(raw,g){
    const s=C.numbers(raw).replace(/^(?:lập kế hoạch|chia lịch|lên kế hoạch|chia kế hoạch|xếp lịch theo tuần)\s*(?:cho\s+)?/iu,"");
    let d;try{d=BreathePlanner.plan(s,{kind:"goal",today:day,goals:state.goals,areas:lifeAreas,uid})[0]}catch{chat();warn("Hãy gửi từng mục tiêu riêng để lập lịch.");return}
    const found=g||state.goals.find(x=>d?.title&&C.norm(x.title)===C.norm(d.title));
    original=found||null;
    const title=found?.title||d?.title||"",due=d?.invalid?"":d?.due||found?.due||C.shift(day,27);
    const prefs=found?.coachPlan?.prefs||state.coach?.prefs;
    const p=prefs||defaultPrefs();
    planData={d,existing:found?.id};
    screen("Kế hoạch tuần",`
      <label>Mục tiêu<input id="bc-goal" maxlength="140" placeholder="Chạy được 5 km" value="${attr(title)}" ${found?"readonly":""}></label>
      ${availabilityFields(p,`<label>Hạn hoàn thành<input id="bc-due" type="date" min="${day}" max="${C.shift(day,365)}" value="${attr(due)}"></label>`)}
      <small>Giờ Việt Nam. Breathe tránh giờ bận Google đã tải, cuộc hẹn trong ứng dụng (tạm tính 60 phút) và việc đã có lịch (mặc định 30 phút). ${agenda?.to&&agenda!==snapshot?"Lịch Google hiện có đến hết "+fmt(C.shift(agenda.to,-1))+".":"Chưa có lịch Google trực tiếp."} Các ngày còn lại dựa vào giờ rảnh bạn chọn. Lịch được lưu trong Breathe.</small>
      <div id="bc-weeks"></div>`,button("Trò chuyện","back")+button("Xem lịch","preview","bc-strong"));
    get(".bc-body").oninput=()=>{planData.weeks=null;get("#bc-weeks").replaceChildren();get('[data-bc="preview"]').textContent="Xem lịch";warn("")};
    if(title&&due&&!found?.coachPlan){preview(false);if(planData.weeks)get('[data-bc="preview"]').textContent="Xem "+planData.weeks.length+" tuần";planData.showFirst=true}
    if(found?.coachPlan){warn("Mục tiêu này đã có kế hoạch. Mở Trò chuyện để xem tiến độ và đổi lịch.");get('[data-bc="preview"]').disabled=true}
  }
  function preview(scroll=true){
    const val=id=>get("#bc-"+id).value;
    const title=val("goal").trim(),due=val("due"),out=get("#bc-weeks");
    const prefs=readAvailability();
    if(!original&&state.goals.some(g=>C.norm(g.title)===C.norm(title))){warn("Đã có mục tiêu cùng tên. Vào Mục tiêu và chọn Chia lịch tuần.");return}
    if(prefs.count>prefs.days.length){warn("Chọn ít nhất một ngày rảnh cho mỗi buổi.");return}
    try{
      const weeks=C.weekly(title,day,due,prefs,busy(),Date.now());
      const count=weeks.reduce((v,w)=>v+w.slots.length,0);
      if(!count)throw Error("Không tìm thấy giờ phù hợp. Thử mở rộng khung giờ hoặc thay đổi ngày rảnh.");
      const target={id:original?.id||uid(),title,due,area:planData.d?.area||lifeAreas[4],category:planData.d?.category||"Cá nhân",note:planData.d?.note||"",steps:[]};
      Object.assign(planData,{weeks,prefs,target,key:revision()});
      warn("");
      const coverage=agenda.from&&agenda.to
        ?(agenda.checked?"Google Calendar":"Lịch mẫu")+" · Chỉ có dữ liệu từ "+fmt(agenda.from)+" đến trước "+fmt(agenda.to)+". Ngoài khoảng này chưa kiểm tra."
        :"Chưa kiểm tra Google Calendar. Chỉ dùng lịch trong sổ.";
      out.innerHTML=`<div class="bc-note"><small id="bc-coverage">${text(coverage)}</small><strong>${weeks.length} tuần · ${count} buổi</strong><p>${count<weeks.length*prefs.count?"Có tuần chưa đủ chỗ trống. Chỉ các buổi có giờ mới được lưu.":"Lịch đã tránh các khoảng bận hiện có."}</p></div>`+weeks.map(w=>`<div class="bc-slot"><b>Tuần ${w.index} · ${text(w.label)}</b><p>${w.slots.map(t=>fmt(t.date)+" lúc "+t.reminderTime+(agenda.checked&&t.date>=agenda.from&&t.date<agenda.to?"":" (tạm tính)")).join("　·　")||"Chưa có giờ trống"}</p></div>`).join("");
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
    if(action==="close"||action==="rest"||!valid()){close();return}
    if(action.startsWith("step-")){stepAction(action);return}
    if(action==="calendar-move"){
      const {id,key,slot}=active.conflict;
      const fresh=C.calendarAlternative(state,agenda,flow.appointments,id,day,Date.now());
      if(!fresh||revision()!==key||JSON.stringify(fresh)!==JSON.stringify(slot))return warn("Lịch đã đổi. Hãy xem lại giờ bù.");
      return saveChange(s=>{
        const t=s.tasks.find(t=>t.id===id);
        t.date=slot.date;t.reminderTime=slot.reminderTime;
      },"Đã dời một buổi trong Breathe.");
    }
    if(action==="dashboard"){dashboard({explicit:true});return}
    if(action.startsWith("bd-")){changeDashboard(action);return}
    if(action==="week"){weekPage();return}
    if(action==="close-week"){close();return}
    if(action==="open-task"||action==="open-goal"){
      openWeekItem(action.slice(5),e.target.closest("[data-id]").dataset.id);return;
    }
    if(action==="recap"){recap();return}
    if(action==="close-recap"){close();return}
    if(action==="save-recap"){saveRecap();return}
    if(action==="quick"){beginQuick();return}
    if(action==="rhythm-cancel")return close();
    if(action==="rhythm-edit")return rhythmPage(state.coach?.rhythm,true);
    if(action==="rhythm-save")return saveRhythm();
    if(action==="memory"){memoryPage();return}
    if(action==="edit-prefs"){editPrefs();return}
    if(action==="review-prefs"){reviewPrefs();return}
    if(action==="apply-memory"){active.apply();return}
    if(action==="forget-day"){
      const date=active.dates[+e.target.closest("[data-index]").dataset.index];
      memoryReview("Xóa hỏi thăm ngày "+text(fullDate(date))+"?",
        "Xóa tổng số việc xong, việc dời và phản hồi của ngày này. Không thể hoàn tác.",
        next=>{delete next.coach.days[date]},true);
      return;
    }
    if(action==="forget-all"){
      memoryReview("Xóa bộ nhớ Coach?",
        "Xóa giờ rảnh mặc định, nhịp làm việc, lịch sử hỏi thăm và gợi ý đã bỏ qua trong sổ này. Quy tắc lịch riêng của từng mục tiêu vẫn được giữ. Gợi ý phù hợp có thể xuất hiện lại nếu đang bật. Không thể hoàn tác.",
        next=>{delete next.coach?.days;delete next.coach?.prefs;delete next.coach?.rhythm;D.clearHistory(next.dashboard)},true);
      return;
    }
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
      const rhythm=D.rhythmRequest(seed);
      if(rhythm){rhythmPage(rhythm);return}
      const request=D.request(seed);
      if(request){dashboard(request);return}
      const kind=C.typeOf(seed);
      if(kind==="plan"){plan(seed);return}
      if(kind==="draft"&&!C.assess(seed,[],null).mood&&/^(?:tạo |thêm |nhắc |việc |mục tiêu |thói quen |tầm nhìn |mai |ngày mai |hôm nay lúc |(?:anh|mình|tôi) muốn )/iu.test(seed)){
        const input=bar.querySelector("input");input.value=C.numbers(seed);close();bar.requestSubmit();return;
      }
      analyze(seed);
    }
  });
})();
