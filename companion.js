"use strict";
(()=>{
  const P=BreathePlanner;
  const kinds={goal:"Mục tiêu",vision:"Tầm nhìn",task:"Việc",habit:"Thói quen"};
  const examples={
    goals:"Đọc 12 cuốn sách năm tới, mai 8 giờ mua cuốn đầu tiên",
    map:"Mục tiêu chạy 5 km cuối tháng, mai 6h tập chạy",
    today:"Mai 9h gửi báo giá, 15h gọi khách hàng",
    tasks:"Nhắc anh gửi báo cáo lúc 3 giờ chiều mai",
    habits:"Thiền 10 phút mỗi sáng",
    vision:"Một căn nhà ven biển, có vườn và góc đọc sách",
    summary:"Mục tiêu tiết kiệm 50 triệu năm tới"
  };
  const spark='<svg viewBox="0 0 24 24" aria-hidden="true" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M10 4q0 9 8 9-8 0-8 9 0-9-8-9 8 0 8-9Z"/><path d="M19 1v7M15.5 4.5h7"/></svg>';
  const arrow='<svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 20V4m-7 7 7-7 7 7"/></svg>';
  const bar=document.createElement("form");
  bar.id="bp-ask";
  bar.innerHTML=`<button class="bp-try" type="button" title="Điền câu ví dụ" aria-label="Điền câu ví dụ">${spark}<span>Breathe AI</span></button><input aria-label="Nhắn cho Breathe theo mục đang xem" autocomplete="off" maxlength="950" required><button aria-label="Xem bản nháp" class="bp-send">${arrow}</button>`;
  main.before(bar);
  const ask=bar.querySelector("input"),modal=document.createElement("dialog");
  modal.id="bp-review";modal.setAttribute("aria-labelledby","bp-name");
  document.body.append(modal);
  let drafts=[],owner=null,source=null,parent="",page="",buffer={},active=0;
  const ready=()=>!hosted||(!locked&&!!currentUser&&document.documentElement.dataset.ready==="yes");
  const who=()=>hosted?currentUser?.username||"":storageKey;
  function refresh(){
    bar.hidden=!ready();
    if(owner!==who()||!ready()){
      if(modal.open)modal.close();
      drafts=[];buffer={};ask.value="";owner=who();parent="";
    }
    const next=route();
    if(page!==next){
      if(page)buffer[page]=ask.value;
      page=next;ask.value=buffer[page]||"";parent="";
      if(modal.open)modal.close();
    }
    const target=state.goals.find(g=>g.id===parent);
    if(!target)parent="";
    ask.placeholder=target?"Việc cho "+target.title:"Ví dụ, "+examples[page];
    bar.querySelector(".bp-try span").textContent=target?"Bỏ liên kết":"Breathe AI";
    bar.querySelector(".bp-try").title=target?"Bỏ liên kết mục tiêu":"Điền câu ví dụ";
    bar.querySelector(".bp-try").setAttribute("aria-label",bar.querySelector(".bp-try").title);
    for(const step of main.querySelectorAll('.plan-row [data-kind="step"][data-parent][data-id=""]')){
      if(step.parentElement.querySelector(".bp-link"))continue;
      const link=document.createElement("button");link.type="button";link.className="btn bp-link";
      link.textContent="✧ Nhắn thêm việc";
      link.onclick=()=>{parent=step.dataset.parent;refresh();bar.scrollIntoView({block:"center"});ask.focus({preventScroll:true})};
      step.after(link);
    }
  }
  bar.querySelector(".bp-try").onclick=()=>{
    if(parent){parent="";refresh()}else if(!ask.value)ask.value=examples[page];
    ask.focus();
  };
  const context=()=>({today:localDay(),selected:page==="tasks"?taskDate||selectedDate:page==="today"?selectedDate:"",
    clock:state.profile?.focusTime,uid,goals:state.goals,areas:lifeAreas,parent,
    kind:parent?"task":routes[page]?.[2]||""});
  const options=(arr,v)=>arr.map(([key,label])=>`<option value="${text(key)}"${key===v?" selected":""}>${text(label)}</option>`).join("");
  const field=(d,key,label,type="text",list)=>`<label class="bp-${key}">${label}${list?`<select name="${key}">${options(list,d[key])}</select>`:`<input type="${type}" name="${key}" value="${text(d[key])}" maxlength="${key==="note"?900:140}" ${key==="title"||key==="reminderTime"?"required":""}>`}</label>`;
  function paint(){
    const goals=[...state.goals,...drafts.filter(d=>d.kind==="goal")].map(g=>[g.id,g.title]);
    modal.innerHTML=`<header>${spark}<div><small>Breathe AI · ${text(routes[page][0])}</small><h2 id="bp-name">Xem lại trước khi lưu</h2></div><button type="button" class="bp-x" aria-label="Đóng bản nháp">×</button></header>
      <form id="bp-fields"><div class="bp-scroll">
      ${drafts.map((d,i)=>`<section data-i="${i}"><div class="bp-line"><b>${i+1}</b>${field(d,"kind","Loại","",Object.entries(kinds))}
        ${drafts.length>1?`<button type="button" class="bp-drop" aria-label="Bỏ mục ${i+1}">Bỏ</button>`:""}</div>
        ${field(d,"title","Tên "+kinds[d.kind].toLowerCase())}
        ${d.kind==="task"?field(d,"date","Ngày","date")+field(d,"reminderTime","Giờ nhắc · VN","time")+field(d,"goalId","Gắn với mục tiêu","",[["","Không gắn mục tiêu"],...goals]):""}
        ${d.kind==="goal"?field(d,"area","Lĩnh vực","",lifeAreas.map(a=>[a,a]))+field(d,"due","Hạn hoàn thành","date"):""}
        ${["goal","vision"].includes(d.kind)?field(d,"category","Nhóm")+field(d,"note","Ghi chú"):""}
        ${d.invalid&&["goal","task"].includes(d.kind)?'<span class="bp-warn">Ngày hoặc giờ chưa hợp lệ. Anh kiểm tra lại trước khi lưu nhé.</span>':""}
        </section>`).join("")}</div>
        <div role="alert" id="bp-error"></div>
        <footer><button type="button" class="btn bp-return">Sửa câu</button><button class="btn primary">Lưu ${drafts.length>1?drafts.length+" mục":kinds[drafts[0].kind].toLowerCase()}</button></footer>
      </form>
      <form id="bp-follow"><input maxlength="450" required aria-label="Chỉnh bản nháp bằng tin nhắn" placeholder="Thử “dời sang mai 9h” hoặc “đổi tên thành…”"><button aria-label="Chỉnh bản nháp" class="bp-send">${arrow}</button></form>`;
    const form=modal.querySelector("#bp-fields"),err=modal.querySelector("#bp-error");
    modal.querySelector(".bp-x").onclick=()=>modal.close();
    modal.querySelector(".bp-return").onclick=()=>{modal.close();source.focus()};
    form.oninput=e=>{
      const el=e.target,s=el.closest("section");if(!s)return;
      const d=drafts[+s.dataset.i];d[el.name]=el.value;
      if(["date","reminderTime","due"].includes(el.name)){d.invalid=false;s.querySelector(".bp-warn")?.remove()}
      if(el.name==="title"&&d.kind==="goal")for(const opt of form.querySelectorAll('[name=goalId] option'))if(opt.value===d.id)opt.textContent=d.title;
      err.textContent="";
    };
    form.onchange=e=>{
      if(e.target.name!=="kind")return;
      const i=+e.target.closest("section").dataset.i;
      drafts[i].kind=e.target.value;
      redraw(i);
    };
    form.onclick=e=>{
      if(!e.target.closest(".bp-drop"))return;
      const i=+e.target.closest("section").dataset.i;
      drafts.splice(i,1);redraw(Math.min(i,drafts.length-1));
    };
    form.onfocusin=e=>{const s=e.target.closest("section");if(s)mark(+s.dataset.i)};
    form.onsubmit=e=>{
      e.preventDefault();
      if(!ready()||owner!==who()){modal.close();return}
      const i=drafts.findIndex(d=>!d.title.trim()||d.title.length>140||(d.invalid&&["task","goal"].includes(d.kind))||(d.kind==="task"&&d.goalId&&!state.goals.some(g=>g.id===d.goalId)&&!drafts.some(g=>g.kind==="goal"&&g.id===d.goalId)));
      if(i>=0){mark(i);err.textContent="Kiểm tra tên, lịch và mục tiêu ở mục "+(i+1)+".";form.querySelectorAll("section")[i].scrollIntoView({block:"nearest"});return}
      const ok=update(next=>P.append(next,drafts));
      if(!ok){err.textContent="Chưa lưu được. Bản nháp vẫn còn ở đây.";return}
      source.value="";parent="";refresh();modal.close();
      alertToast("Đã thêm "+drafts.map(d=>kinds[d.kind].toLowerCase()).join(", ")+".");
    };
    modal.querySelector("#bp-follow").onsubmit=e=>{
      e.preventDefault();
      let q=e.target.querySelector("input").value.trim();
      const index=q.match(/^(?:mục|việc|dòng)\s*(\d+)\s*[:,]?\s*/iu);
      const i=index?Number(index[1])-1:active,d=drafts[i];
      if(!d){err.textContent="Không có mục này trong bản nháp.";return}
      if(index)q=q.slice(index[0].length);
      const rename=q.match(/^(?:đổi tên|đặt tên|sửa tên)(?: thành| là)?\s+(.+)/iu);
      const t=P.timing(q,localDay());
      if(rename)d.title=rename[1];
      else if(/^ghi chú\s*:?\s+/iu.test(q)&&["vision","goal"].includes(d.kind))d.note=q.replace(/^ghi chú\s*:?\s+/iu,"");
      else if(/^gắn /iu.test(q)&&d.kind==="task"){
        const id=P.related(q,[...state.goals,...drafts.filter(g=>g.kind==="goal")]);
        if(!id){err.textContent="Chưa rõ mục tiêu nào. Anh chọn trực tiếp trong danh sách nhé.";return}
        d.goalId=id;
      }else if(!t.invalid&&(t.date||t.time)&&["goal","task"].includes(d.kind)&&!(d.kind==="goal"&&t.time)){
        if(t.date)d[d.kind==="goal"?"due":"date"]=t.date;
        if(t.time)d.reminderTime=t.time;
        d.invalid=false;
      }else{err.textContent="Thử “đổi tên thành…” hoặc chọn trực tiếp trường cần sửa.";return}
      redraw(i);
    };
    mark(active);
  }
  function mark(i){
    active=i;
    modal.querySelectorAll("section").forEach((s,j)=>s.classList.toggle("bp-active",i===j));
    modal.querySelector("#bp-follow input").placeholder=drafts.length>1?"Sửa mục "+(i+1)+" hoặc nhắn “mục 2 dời sang mai 9h”":drafts[i].kind==="task"?"Dời sang mai 9h…":"Đổi tên thành…";
  }
  function redraw(i){
    for(const d of drafts)if(d.goalId&&!state.goals.some(g=>g.id===d.goalId)&&!drafts.some(g=>g.kind==="goal"&&g.id===d.goalId))d.goalId="";
    active=i;paint();modal.querySelectorAll("section")[i]?.scrollIntoView({block:"nearest"});
  }
  function open(input){
    if(!ready()||!input.value.trim())return;
    if(globalThis.BreatheTalk?.handle(input))return;
    try{drafts=P.plan(input.value,{...context(),parent:input===ask?parent:""})}
    catch(e){input.setCustomValidity(e.message);input.reportValidity();input.oninput=()=>input.setCustomValidity("");return}
    if(!drafts.length)return;
    source=input;active=0;paint();modal.showModal();modal.querySelector(".bp-scroll").scrollTop=0;
  }
  bar.onsubmit=e=>{e.preventDefault();open(ask)};
  document.addEventListener("submit",e=>{
    if(e.target.id!=="ba-chat")return;
    const input=e.target.querySelector("#ba-question");
    if(input&&ready()&&globalThis.BreatheTalk?.handle(input)){e.preventDefault();e.stopImmediatePropagation();return}
    if(!input||! /^(?:(?:hãy |giúp (?:anh|tôi|mình) )?(?:tạo|thêm|lập|đặt) |nhắc (?:anh|tôi|mình) |(?:mục tiêu|thói quen|tầm nhìn|việc)[: ])/iu.test(input.value.trim()))return;
    e.preventDefault();e.stopImmediatePropagation();open(input);
  },true);
  new MutationObserver(refresh).observe(main,{childList:true});
  new MutationObserver(refresh).observe(document.documentElement,{attributes:true,attributeFilter:["data-ready"]});
  window.addEventListener("hashchange",refresh);refresh();
})();
