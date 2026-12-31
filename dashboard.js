"use strict";
globalThis.BreatheDashboard=(()=>{
  const names=Object.freeze({focus:"Focus",goals:"Mục tiêu",tasks:"Việc",habits:"Thói quen",week:"Tuần này",rhythm:"Nhịp thói quen"});
  const widgets=["goals","tasks","habits","week","rhythm"];
  const norm=s=>String(s||"").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/đ/g,"d").replace(/[^a-z0-9]+/g," ").trim();
  const available=r=>r&&typeof r.id==="string"&&r.id&&!r.hidden&&!r.deleted&&!r.cancelled&&!r.canceled&&!["cancelled","canceled","deleted","hidden"].includes(r.status);
  function records(s){
    return ["goals","tasks","habits"].flatMap(kind=>(s[kind]||[]).filter(available)
      .filter(r=>kind!=="tasks"||!r.done).map(r=>({kind,id:r.id,title:r.title})));
  }
  function resolve(s,layout){
    if(layout?.version!==1||typeof layout.id!=="string"||
      (layout.label!==undefined&&(layout.id||typeof layout.label!=="string"||layout.label.length>140))||
      !widgets.includes(layout.first)||!widgets.includes(layout.pin)||layout.first===layout.pin)return null;
    const ref=layout.id?records(s).find(r=>r.kind===layout.first&&r.id===layout.id):null;
    if(layout.id&&!ref)return null;
    const order=[layout.first,"focus",layout.pin,...widgets.filter(k=>k!==layout.first&&k!==layout.pin)];
    return {ref,order};
  }
  // Keep widget placement when the linked item is no longer visible.
  function placement(s,layout){
    return resolve(s,layout)||(layout?.id&&!layout.label?resolve(s,{...layout,id:""}):null);
  }
  function request(input){
    const value=input.trim(),key=norm(value);
    if(/^(?:ca nhan hoa|sap xep lai|tuy chinh|xem lai|doi) (?:bo cuc|dashboard|trang hom nay|hom nay)\b/.test(key)||key==="bo cuc hom nay")return {explicit:true,priority:""};
    if(/^(giu (viec|muc tieu) (do|nay)|doi (sang|thanh)|den khi (xong|hoan thanh))\b/.test(key)){
      const mode=followTerm(value);
      if(mode&&mode!=="blocked")return {explicit:true,switching:true,unclear:true,mode};
    }
    if(!/\buu tien\b/.test(key)&&!/^(hom nay|tuan nay) tap trung /.test(key))return null;
    if(/đừng/iu.test(value)||/\b(khong|dung co|chua muon|thoi dung|khoi|huy uu tien)\b/.test(key)||/^dung /.test(key))
      return {blocked:true};
    const match=value.match(/^(?:(?:anh|em|mình|tôi) (?:muốn )?)?(?:(hôm nay|tuần này)\s+)?(?:ưu tiên(?: mới)?(?: của (?:tôi|anh|mình))?|tập trung(?: vào)?)(?:\s+là\s+|\s*:\s*|\s+|$)(.*)$/iu);
    const raw=match?.[2]?.trim()||"";
    const suffix=raw.match(/(?:^|\s)(hôm nay|tuần này|đến khi (?:hoàn thành|xong))[.!]?$/iu);
    const times=[match?.[1],suffix?.[1]].filter(Boolean).map(norm);
    const mode=new Set(times).size===1?({"hom nay":"today","tuan nay":"week"}[times[0]]||"finish"):"";
    const priority=raw.slice(0,suffix?.index??raw.length).trim().replace(/[.!]$/,"");
    const unclear=!match||!priority||priority.length>140||new Set(times).size>1||
      /[,;?\n]/.test(value)||/\b(va|roi|hoac|nhung|nhac|giup ban|ngay mai|tuan sau|du an nay|viec nay|muc tieu nay|cua ban)\b/.test(norm(priority));
    return {explicit:false,priority:priority.slice(0,140),mode,unclear};
  }
  function conversation(s,req){
    const all=records(s).filter(r=>r.kind!=="habits");
    const wanted=norm(req.priority);
    const matches=all.filter(r=>wanted&&((" "+norm(r.title)+" ").includes(" "+wanted+" ")||
      wanted==="doc sach"&&/^doc [0-9]+ (?:cuon |quyen )?sach$/.test(norm(r.title))));
    const ref=!req.unclear&&matches.length===1?matches[0]:null;
    return {ref,choices:matches.length&&!req.unclear?matches:all};
  }
  function layoutReview(s,day){
    const layout=s.dashboard?.layout,t=term(layout?.term?.mode,layout?.term?.start);
    if(!t||!placement(s,layout)||!["tasks","goals"].includes(layout.first))return null;
    const item=s[layout.first].find(r=>available(r)&&r.id===layout.id);
    if(!item)return null;
    const reason=item.done||item.steps?.length&&item.steps.every(x=>x.done)?"Đã hoàn thành":
      t.end&&day>t.end?"Đã hết thời hạn":"";
    const key=JSON.stringify([layout.first,layout.id,t]);
    return {reason,key,term:t,invite:!!reason&&s.dashboard.layoutDismissed!==key};
  }
  function propose(s,priority=""){
    const all=records(s),profile=s.profile||{};
    const wanted=norm(priority||profile.goal);
    const current=placement(s,s.dashboard?.layout);
    const matches=all.filter(r=>norm(r.title)&&wanted===norm(r.title));
    const related=all.filter(r=>wanted&&norm(r.title)&&(norm(r.title).includes(wanted)||wanted.includes(norm(r.title))));
    const reading=all.filter(r=>r.kind==="goals"&&/\bdoc\b.*\bsach\b/.test(norm(r.title)));
    let ref=matches.length===1?matches[0]:related.length===1?related[0]:null;
    if(!ref&&reading.length===1&&/\bdoc\b.*\bsach\b/.test(wanted))ref=reading[0];
    if(!priority&&current?.ref)ref=current.ref;
    if(!wanted&&!current&&!ref&&s.goals.length===1)ref=all.find(r=>r.kind==="goals");
    if(!priority&&current&&!current.ref)ref=null;
    const first=ref?.kind||(!priority&&current?.order[0])||(priority?"tasks":profile.priority==="study"?"goals":profile.priority==="work"?"tasks":"");
    const pin=current?.order[2]||"";
    return {first,id:ref?.id||"",pin:pin!==first?pin:"",priority:priority||s.dashboard?.layout?.label||"",key:wanted};
  }
  function rhythm(value){
    const days=[3,5,7].includes(value)?value:5;
    const focus=Math.ceil(days/2),done=days-focus;
    return {days,focus,done,text:`Trong 7 ngày gần nhất, cần ít nhất ${days} ngày có ghi nhận cho cùng mục tiêu, gồm ít nhất ${focus} ngày Focus và ${done} ngày hoàn thành việc.`};
  }
  function rhythmRequest(input){
    if(/[?;]/.test(input))return null;
    const m=norm(input).match(/^(?:(?:anh|em|minh|toi) (?:muon )?)?(?:dat |chon |doi )?(?:nhip lam viec|lam viec)(?: cua (?:anh|em|minh|toi))?(?: la| thanh)? (3|5|7|ba|nam|bay) ngay (?:moi |mot |tren )?tuan$/);
    return m?({ba:3,nam:5,bay:7}[m[1]]||Number(m[1])):null;
  }
  function followTerm(input){
    const key=norm(input);
    if(/\b(khong|dung|chua|huy|khoi)\b/.test(key))return "blocked";
    if(/[?;]/.test(input)||/\b(hay|hoac|va)\b/.test(key))return null;
    const m=key.match(/^(?:giu (?:viec|muc tieu) (?:do|nay) (?:nhung )?)?(?:doi (?:sang|thanh) )?(hom nay|tuan sau|tuan nay|den khi xong|den khi hoan thanh)$/);
    return m?({"hom nay":"today","tuan nay":"week","tuan sau":"next"}[m[1]]||"finish"):null;
  }
  function term(mode,day){
    if(!["today","week","next","finish"].includes(mode))return null;
    const date=new Date(day+"T00:00:00Z");
    if(!Number.isFinite(+date)||date.toISOString().slice(0,10)!==day)return null;
    if(mode==="next"){
      date.setUTCDate(date.getUTCDate()+(7-date.getUTCDay())%7+1);
      const from=date.toISOString().slice(0,10);
      date.setUTCDate(date.getUTCDate()+6);
      return {mode,start:day,from,end:date.toISOString().slice(0,10)};
    }
    if(mode==="week")date.setUTCDate(date.getUTCDate()+(7-date.getUTCDay())%7);
    return {mode,start:day,end:mode==="finish"?"":date.toISOString().slice(0,10)};
  }
  function termText(t){
    if(!t)return "Chưa đặt thời hạn";
    if(t.mode==="next"&&t.from)return "Thứ Hai – Chủ nhật · "+t.from.split("-").reverse().join("/")+" – "+t.end.split("-").reverse().join("/")+" · giờ Việt Nam";
    return t.end?"Đến hết "+t.end.split("-").reverse().join("/")+" · giờ Việt Nam":"Đến khi hoàn thành mục tiêu";
  }
  function review(s,day){
    const board=s.dashboard,target=cardTarget(s,board?.card,true);
    if(!target)return null;
    const t=term(board.term?.mode,board.term?.start);
    const reason=target.finished?"Mục tiêu đã hoàn thành":target.task.done?"Việc đã hoàn thành":
      t?.end&&day>t.end?"Đã hết thời hạn":"";
    const key=JSON.stringify([board.card.goalId,board.card.taskId,t]);
    return {reason,key,invite:!!reason&&board.dismissed!==key,term:t};
  }
  function cardTarget(s,card,includeDone=false){
    if(!card||Object.keys(card).sort().join()!=="goalId,kind,taskId"||
      card.kind!=="next-step"||typeof card.goalId!=="string"||typeof card.taskId!=="string")return null;
    const goal=s.goals.find(g=>available(g)&&g.id===card.goalId);
    const task=s.tasks.find(t=>available(t)&&t.id===card.taskId);
    if(!goal||!task||task.goalId!==goal.id)return null;
    const finished=!!(goal.done||goal.steps?.length&&goal.steps.every(x=>x.done));
    return !includeDone&&(finished||task.done)?null:{goal,task,finished};
  }
  // Legacy keys and new keys both encode [goalId, focusDates, completionDates].
  function exclusions(board){
    const keys=Array.isArray(board?.ignoredSteps)?board.ignoredSteps:[];
    const result=[];
    for(const key of new Set([...keys,board?.ignored])){
      if(typeof key!=="string")continue;
      try{
        const [id,f,d]=JSON.parse(key);
        if(typeof id==="string"&&Array.isArray(f)&&Array.isArray(d))result.push({id,f,d,key});
      }catch{} // Ignore invalid entries from older notebooks.
    }
    return result;
  }
  function rememberStep(board,idea,day){
    const cutoff=idea.rows.at(-1).date;
    board.ignoredSteps=exclusions(board).filter(x=>x.key!==idea.key&&
      [...x.f,...x.d].some(date=>date>=cutoff)).map(x=>x.key);
    board.ignoredSteps.push(idea.key);
    board.ignored=idea.key;
    board.ignoredDay=day;
  }
  function history(s){
    const list=s.dashboard?.stepHistory;
    if(!Array.isArray(list))return [];
    return list.filter(x=>x&&typeof x.key==="string"&&typeof x.day==="string"&&
      s.goals.some(g=>available(g)&&g.id===x.goalId));
  }
  function dismiss(board,idea,day,taskId=idea.card.taskId){
    rememberStep(board,idea,day);
    const old=Array.isArray(board.stepHistory)?board.stepHistory:[];
    board.stepHistory=[{key:idea.key,day,goalId:idea.card.goalId,taskId},
      ...old.filter(x=>x&&x.key!==idea.key)].slice(0,14);
  }
  function clearHistory(board){
    if(!board)return;
    for(const k of ["stepHistory","ignoredSteps","ignored","ignoredDay"])delete board[k];
  }
  function recovery(s,flow,day,entry){
    const board=s.dashboard;
    if(!history(s).some(x=>x.key===entry.key&&x.taskId===entry.taskId&&x.goalId===entry.goalId))
      return {reason:"Gợi ý không còn trong sổ."};
    if(!cardTarget(s,{kind:"next-step",goalId:entry.goalId,taskId:entry.taskId}))
      return {reason:"Việc hoặc mục tiêu không còn mở."};
    if(board.adaptiveOptOut)return {reason:"Bạn đang tắt gợi ý từ 7 ngày."};
    if(flow.until||flow.quick)return {reason:"Hãy xem lại sau phiên Focus."};
    const next={...board};
    const keys=exclusions(board).map(x=>x.key).filter(key=>key!==entry.key);
    clearHistory(next);
    next.ignoredSteps=keys;
    next.stepHistory=history(s).filter(x=>x.key!==entry.key);
    const idea=suggest({...s,dashboard:next},flow,day);
    if(!idea||idea.key!==entry.key||!idea.open.some(t=>t.id===entry.taskId))
      return {reason:"Ưu tiên hoặc bằng chứng 7 ngày không còn phù hợp."};
    return {next};
  }
  function suggest(s,flow,day){
    const board=s.dashboard,layout=board?.layout;
    if(flow.until||flow.quick||board?.card||board?.adaptiveOptOut===true)return null;
    const ignored=exclusions(board);
    if(!ignored.length&&board?.ignoredDay===day)return null;
    // A widget pin is positional. A linked record or free-text priority is explicit.
    if(layout?.label||layout?.id&&!resolve(s,layout))return null;
    const linked=layout?.id?layout:null;
    if(linked&&!["goals","tasks"].includes(linked.first))return null;
    const end=Date.parse(day+"T00:00:00Z");
    if(!Number.isFinite(end))return null;
    const days=new Set(Array.from({length:7},(_,i)=>new Date(end-i*86400000).toISOString().slice(0,10)));
    const tasks=new Map(s.tasks.filter(available).map(t=>[t.id,t]));
    const seen=new Set(),focus=new Map(),done=new Map();
    function add(map,id,date){
      if(!map.has(id))map.set(id,new Set());
      map.get(id).add(date);
    }
    for(const l of flow.log||[]){
      if(typeof l?.id!=="string"||!l.id||seen.has(l.id))continue;
      seen.add(l.id);
      if(l.task&&l.goalId&&days.has(l.day)&&Number.isFinite(l.seconds)&&l.seconds>0)
        add(focus,l.goalId,l.day);
    }
    for(const t of tasks.values())if(t.done&&days.has(t.completedAt))add(done,t.goalId,t.completedAt);
    const rule=rhythm(s.coach?.rhythm);
    const candidates=[];
    for(const [goalId,f] of focus){
      const d=done.get(goalId);
      if(f.size<rule.focus||!d||d.size<rule.done||new Set([...f,...d]).size<rule.days)continue;
      if(linked?.first==="goals"&&linked.id!==goalId)continue;
      if(ignored.some(x=>x.id===goalId&&[...f].every(date=>x.f.includes(date))&&
        [...d].every(date=>x.d.includes(date))))continue;
      const open=[...tasks.values()].filter(t=>t.goalId===goalId&&!t.done&&
        (linked?.first!=="tasks"||linked.id===t.id));
      if(!open.length)continue;
      const card={kind:"next-step",goalId,taskId:open[0].id};
      const target=cardTarget(s,card);
      if(!target)continue;
      if(s.profile?.goal&&norm(s.profile.goal)!==norm(target.goal.title))continue;

      const key=JSON.stringify([goalId,[...f].sort(),[...d].sort()]);
      const rows=[...days].map(date=>({date,focus:f.has(date),done:d.has(date)}));
      candidates.push({rows,key,card,open,target,focus:f.size,done:d.size});
    }
    return candidates.length===1?candidates[0]:null;
  }
  function renderStep(root,s){
    const card=s.dashboard?.card,target=cardTarget(s,card,true);
    const row=root.querySelector(":scope > .trio");
    if(!target||!row)return;
    const box=document.createElement("section");
    box.className="card bd-step";
    const heading=document.createElement("h3");
    heading.textContent="Bước tiếp theo · Bạn đã chọn";
    box.append(heading);
    for(const kind of ["goal","task"]){
      const b=document.createElement("button");
      b.type="button";
      b.textContent=(kind==="goal"?"Mục tiêu · ":"Việc · ")+target[kind].title+" ›";
      b.onclick=()=>{
        if(s===state&&cardTarget(state,card,true))showEditor(kind,target[kind].id,"");
      };
      box.append(b);
    }
    const edit=document.createElement("button");
    edit.type="button";edit.className="bd-term";
    edit.onclick=()=>{if(s===state)document.dispatchEvent(new Event("breathe-term"))};
    box.append(edit);
    row.after(box);
    refreshTerm(root,s,localDay(),flow);
  }
  function refreshTerm(root,s,day,timer){
    const entry=root.querySelector(".bd-layout-term");
    const status=entry&&layoutReview(s,day);
    if(status){
      const label=status.invite&&!timer.until&&!timer.quick?status.reason+" · Xem lại ưu tiên":(status.term.mode==="finish"?"Đến khi hoàn thành":termText(status.term))+" · Sửa";
      if(entry.textContent!==label)entry.textContent=label;
    }
    const edit=root.querySelector(".bd-term");
    if(!edit)return;
    const info=review(s,day);
    if(!info)return;
    const label=info.invite&&!timer.until&&!timer.quick?info.reason+" · Xem lại":termText(info.term)+" · Sửa";
    if(edit.textContent!==label)edit.textContent=label;
  }
  function orderHome(root,s){
    renderStep(root,s);
    const active=placement(s,s.dashboard?.layout);
    if(!active)return;
    const rows=root.querySelectorAll(":scope > .trio");
    if(rows.length!==2)return;
    const cards=[...rows[0].children,...rows[1].children];
    const byName={goals:cards[0],tasks:cards[1],habits:cards[2],week:cards[3],rhythm:cards[4],focus:cards[5]};
    if(!byName.focus?.classList.contains("session"))return;
    active.order.forEach((k,i)=>{
      const card=byName[k];
      card.dataset.widget=k;
      rows[Math.floor(i/3)].append(card);
    });
    if(layoutReview(s,localDay())){
      const edit=document.createElement("button");
      edit.type="button";edit.className="btn bd-layout-term";
      edit.onclick=()=>{if(s===state)document.dispatchEvent(new CustomEvent("breathe-term",{detail:"layout"}))};
      rows[0].after(edit);
      refreshTerm(root,s,localDay(),flow);
    }
    const r=active.ref;
    if(!r&&!s.dashboard.layout.label)return;
    const card=byName[active.order[0]],title=document.createElement("strong");
    title.className="bd-priority";
    title.textContent="Ưu tiên · "+(r?.title||s.dashboard.layout.label);
    card.querySelector("h3").after(title);
  }
  function apply(s,layout,title,uid){
    const proposal=resolve(s,layout);
    if(!proposal)throw Error("Thẻ hoặc bản ghi không còn trong sổ. Hãy xem lại.");
    const clean=title?.trim().slice(0,140);
    if(title&&!norm(clean))throw Error("Hãy nhập tên việc.");
    const old=s.dashboard?.layout||null;
    if(JSON.stringify(layout)!==JSON.stringify(old)){
      s.dashboard={...s.dashboard,layout,previous:old};
      delete s.dashboard.declined;
    }else if(s.dashboard)delete s.dashboard.declined;
    if(title){
      if(!s.tasks.some(t=>norm(t.title)===norm(clean))){
        s.tasks.push({id:uid(),title:clean,date:"",done:false,goalId:proposal.ref?.kind==="goals"?proposal.ref.id:""});
      }
    }
  }
  return {rhythm,rhythmRequest,followTerm,history,dismiss,clearHistory,recovery,rememberStep,conversation,layoutReview,term,termText,review,refreshTerm,suggest,cardTarget,names,widgets,records,resolve,placement,request,propose,orderHome,apply,norm};
})();
