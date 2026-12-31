"use strict";
globalThis.BreatheCoach=(()=>{
  const norm=s=>String(s||"").normalize("NFD").replace(/\p{M}/gu,"").replace(/đ/gi,"d").toLowerCase().replace(/[^\da-z]+/g," ").trim();
  const shift=(s,n)=>new Date(Date.parse(s+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
  const stamp=(s,t)=>Date.parse(s+"T"+t+":00+07:00");
  const dayOf=s=>new Date(s+"T00:00:00Z").getUTCDay();
  const min=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
  const clock=m=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
  function numbers(input){
    const dict={"một":1,"hai":2,"ba":3,"bốn":4,"năm":5,"sáu":6,"bảy":7,"tám":8,"chín":9,"mười":10,"mười hai":12};
    return input.normalize("NFC").replace(/(^|\s)(mười hai|một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười)(?=\s+(?:tháng|tuần|ngày|giờ|km|ki[ -]?lô[ -]?mét|cuốn|buổi|phút)(?:\s|[.,!]|$))/giu,(_,space,n)=>space+dict[n.toLowerCase()]).replace(/ki[ -]?lô[ -]?mét/giu,"km");
  }
  function typeOf(input){
    const t=norm(numbers(input));
    if(/^(lap ke hoach|chia lich|len ke hoach|chia ke hoach|xep lich theo tuan)\b/.test(t)||(/\b(trong|sau) \d+ (tuan|thang)\b/.test(t)&&!/^nhac/.test(t)))return globalThis.BreathePlanner?.splitInput?.(input).length>1?"draft":"plan";
    if(/\b(da xong|da lam|lam xong|xong roi|da hoan thanh|chua xong|chua lam|chua hoan thanh|bo lo|hoi tham|tinh hinh|hoi met|qua tai|hom nay thay|hom nay minh|hom nay toi thay|da gui|da nop|da tap|da chay|da doc|lo buoi|chua gui|chua tap|chua nop|chua chay|tong ket hom nay|da hoan tat)\b/.test(t)||/^xong\b|\bxong$/.test(t))return "check";
    if(/^(?:hom nay )?(?:minh |toi |anh |em )?(?:con )?(?:viec )?(?:chua|chua kip) (?:xong|hoan thanh)/.test(t))return "check";
    if(/^(?:nhac |tao |them |mai |ngay mai )/.test(t))return "draft";
    return fatigue(input)?"check":"draft";
  }
  // Only offer a pause for a direct self-report. Never infer from audio.
  function fatigue(input){
    const t=norm(input);
    if(!/\b(met|qua tai|qua suc|kiet suc|cang thang|buon ngu|duoi suc|thieu ngu)\b/.test(t))return "";
    const first=norm(input.split(/[,;.!?\n]|\s+(?:nhưng|và(?=\s+(?:chưa|đã)))\s+/iu)[0]);
    const subject=/^(?:hom nay |luc nay |bay gio )?(?:(?:minh|toi|anh|em|to|tui) )?(?:hom nay )?(?:dang |cam thay |thay )*/;
    const phrase=first.replace(subject,"");
    if(input.includes("?")||/\b(co le|hinh nhu|khong biet|chac la|nghe noi|bao rang|noi rang)\b/.test(t))return "unclear";
    if(/^(?:khong|chua|het|chang)(?: con| thay| he| bi| cam thay)* (?:met|qua tai|kiet suc|cang thang)\b/.test(phrase))return "negative";
    if(/^(?:dang |bi |hoi |rat |qua |kha )*(?:met|qua tai|qua suc|kiet suc|cang thang|buon ngu|duoi suc|thieu ngu)(?: qua| lam| roi| that| mot chut| hom nay| nhe| va chua xong)*$/.test(phrase))return "self";
    return "unclear";
  }
  function quickWindow(today,busy,now){
    const midnight=stamp(shift(today,1),"00:00");
    const next=busy.reduce((end,[a,b])=>b>now?Math.min(end,a):end,midnight);
    const available=Math.max(0,Math.floor((next-now)/60000));
    return {available,minutes:available<2?0:Math.min(5,available),next:next<midnight?next:null};
  }
  function suggestion(tasks,result,today,busy,now){
    if(result.uncertain||(!result.missed.length&&!["Hơi mệt","Quá tải"].includes(result.mood)))return {message:""};
    const task=tasks.find(t=>!t.done&&!result.done.includes(t.id)&&
      (result.missed.length?result.missed.includes(t.id):t.date===today));
    if(!task)return {message:"Bạn có thể nghỉ và quay lại khi sẵn sàng."};
    const {available,minutes,next}=quickWindow(today,busy,now);
    if(!minutes)return {message:"Lịch hiện tại không đủ chỗ cho một phiên ngắn. Bạn có thể bỏ qua lần này."};
    const why=result.missed.length?"Bạn vừa nói việc này còn dang dở.":"Đây là việc đầu tiên còn mở trong lịch hôm nay.";
    const gap=next?" Còn "+available+" phút trước giờ bận lúc "+clock(Math.floor((next+7*3600000)/60000)%1440)+".":"";
    return {id:task.id,minutes,message:why+gap+" Bạn có muốn dành "+minutes+" phút để ghi ra bước tiếp theo cho “"+task.title+"” không?"};
  }
  function smallStep(...args){return suggestion(...args).message}
  function mood(input){
    const tone=fatigue(input);
    if(tone&&tone!=="self")return "";
    const t=norm(input);
    if(/\b(khong|chua|het|chang) (con |thay )?(met|vui|qua tai|cang thang|on)\b/.test(t))return "";
    if(/\b(qua tai|qua suc|kiet suc|cang thang)\b/.test(t))return "Quá tải";
    if(/\b(met|buon ngu|duoi suc|thieu ngu)\b/.test(t))return "Hơi mệt";
    if(/\b(nhieu nang luong|hao hung|sung suc|tran day nang luong|rat khoe)\b/.test(t))return "Nhiều năng lượng";
    if(/\b(binh yen|thu thai|thoai mai)\b/.test(t))return "Bình yên";
    if(/\bbinh thuong\b/.test(t))return "Bình thường";
    return "";
  }
  function pending(state,today){
    return state.tasks.filter(t=>!t.done&&(!t.date||t.date<=today)).sort((a,b)=>{
      const rank=t=>t.date===today?0:t.date?1:2;
      return rank(a)-rank(b)||(b.date||"").localeCompare(a.date||"")||(a.reminderTime||"").localeCompare(b.reminderTime||"");
    });
  }
  function assess(input,tasks,focus){
    const done=new Set(),missed=new Set();let uncertain=false;
    const rejected=new Set();
    const tone=fatigue(input);
    if(tone==="unclear"||input.includes("?")||/\b(co le|hinh nhu|khong ro|khong biet|chac la|nghe noi)\b/.test(norm(input)))
      return {done:[],missed:[],mood:"",uncertain:true};
    for(const raw of input.split(/[,;.!?\n]+|\s+(?:nhưng|còn|tuy nhiên|và rồi|và(?=\s+(?:chưa|đã)))\s+/iu)){
      const part=norm(raw);if(!part)continue;
      const feeling=fatigue(raw);
      if(feeling==="negative"||feeling==="self"&&!part.includes("chua xong"))continue;
      // An unknown subject before a completion verb may refer to someone else.
      const lead=part.match(/^(.*?)\b(?:da|chua|xong|hoan thanh|hoan tat)\b/);
      if(lead&&lead[1]&&!/^(?:lam |tap |viec nay |buoi nay )$/.test(lead[1])&&!/^(?:hom nay |minh |toi |anh |em |tui |to )+$/.test(lead[1])&&
         !tasks.some(t=>norm(t.title)===lead[1].trim())){uncertain=true;continue}
      const neg=/\b(chua|khong|dung|chua kip|dang lam|that bai|khong kip|bo lo|chua xong|mai moi|tam hoan|de mai|do dang|quen|lo buoi)\b/.test(part);
      const pos=/\b(xong|da|hoan thanh|hoan tat|roi|lam duoc)\b/.test(part)&&!/\b(se|sap|muon|can|chac|gan|co le|du kien|phai|da dinh|chuan bi|da bat dau|da co gang|neu|da dat lich|da hen)\b/.test(part);
      if(!neg&&!pos)continue;
      const words=new Set(part.split(" "));
      const candidates=tasks.map(t=>{
        const name=norm(t.title);
        const keys=[...new Set(name.split(" ").filter(w=>w&&!/^(va|voi|cho|cua|tuan|buoi|phut|lan|hom|nay|viec|ngay|lam|mot|minh|tui|toi|da|anh|roi|xong|duoc|trong|\d+)$/.test(w)))];
        const matches=keys.filter(w=>words.has(w)).length;
        const exact=name&&(" "+part+" ").includes(" "+name+" ");
        return {id:t.id,name,exact,score:exact?10+keys.length:matches>=2||matches===keys.length&&matches>0?matches+matches/keys.length:0};
      }).filter(x=>x.score).sort((a,b)=>b.score-a.score);
      const simple=/^(?:minh |toi |anh |em |viec nay |buoi nay )?(?:da |lam |da lam )?(?:xong|tap xong|chua|chua xong|chua lam|chua lam xong|hoan thanh|bo lo|lo buoi|chua hoan thanh)( roi)?$/.test(part);
      if(pos&&!neg&&candidates.length===1){
        const {name,exact}=candidates[0];
        const prefix=part.slice(0,part.indexOf(name)).trim();
        // “Đã nhờ Lan gửi báo cáo” does not confirm “Gửi báo cáo”.
        if(!exact||!/^(?:(?:hom nay|toi|minh|anh|em|tui|to|da|lam|xong|hoan thanh|hoan tat|viec|roi)(?: |$))*$/.test(prefix)){
          uncertain=true;
          continue;
        }
      }
      const id=candidates.length===1?candidates[0].id:simple&&focus&&tasks.some(t=>t.id===focus)?focus:null;
      if(!id||part.includes(" hay ")||/\b(xong chua|xong khong|chua den|khong biet|chua ro)\b/.test(part)||input.includes("?")){uncertain=true;continue}
      if(neg){done.delete(id);rejected.add(id);missed.add(id)}
      else if(!rejected.has(id))done.add(id);
    }
    if(uncertain)return {done:[],missed:[],mood:"",uncertain:true};
    return {done:[...done],missed:[...missed],mood:mood(input),uncertain};
  }
  function busyOf(state,agenda,appointments){
    return [
      ...(agenda?.busy||[]).map(x=>[Date.parse(x.start),Date.parse(x.end)]),
      ...(appointments||[]).map(a=>[+a.at,+a.at+3600000]),
      ...state.tasks.filter(t=>t.date&&!t.done).map(t=>{
        const start=stamp(t.date,t.reminderTime||"09:00");
        return [start,start+(t.duration||30)*60000];
      })
    ].filter(([a,b])=>Number.isFinite(a)&&b>a);
  }
  function findSlot(start,end,prefs,busy,now,blocked=new Set()){
    for(let day=start;day<=end;day=shift(day,1)){
      if(!prefs.days.includes(dayOf(day))||blocked.has(day))continue;
      for(let t=min(prefs.from);t+prefs.duration<=min(prefs.to);t+=15){
        const at=stamp(day,clock(t)),until=at+prefs.duration*60000;
        if(at>now&&!busy.some(([a,b])=>at<b&&until>a))return {date:day,reminderTime:clock(t),duration:prefs.duration};
      }
    }
    return null;
  }
  function theme(title,i,total){
    const s=norm(title),phase=i===total-1?3:Math.min(2,Math.floor(i*3/Math.max(1,total-1)));
    if(/\b(chay|marathon|jogging)\b/.test(s))return ["Làm quen với lịch chạy","Giữ nhịp chạy đều","Ghi lại quãng đường thực tế","Đối chiếu quãng đường với mục tiêu"][phase];
    if(/\b(doc|sach)\b/.test(s))return ["Chọn sách và đọc phần đầu","Đọc tiếp và ghi ý chính","Tóm tắt phần đã đọc","Tổng kết những cuốn đã đọc"][phase];
    if(/\b(hoc|luyen|ielts|ngoai ngu)\b/.test(s))return ["Kiểm tra trình độ ban đầu","Học và ghi chú","Luyện tập theo đề","Tự kiểm tra kết quả"][phase];
    if(/\b(tiet kiem|tai chinh|tra no)\b/.test(s))return ["Ghi số dư ban đầu","Rà soát thu chi","Đối chiếu số tiền đã dành","Tổng kết khoản thực có"][phase];
    return ["Chọn đầu việc và kết quả cần đạt","Thực hiện phần chính","Kiểm tra và hoàn thiện","Đối chiếu kết quả với mục tiêu"][phase];
  }
  function weekly(title,today,due,prefs,busy,now){
    if(!Number.isInteger(prefs.duration)||prefs.duration<1||!Number.isInteger(prefs.count)||prefs.count<1||prefs.count>7||!title.trim()||!due||due<today||due>shift(today,365)||!prefs.days.length||!prefs.from||!prefs.to||min(prefs.to)-min(prefs.from)<prefs.duration||!Number.isFinite(stamp(due,"12:00")))throw Error("Chọn mục tiêu, hạn trong 365 ngày tới, ngày rảnh và khoảng giờ đủ dài cho một buổi.");
    const weeks=[],used=new Set(),total=Math.ceil((stamp(due,"12:00")-stamp(today,"12:00")+86400000)/604800000);
    for(let i=0;i<total;i++){
      const start=shift(today,i*7),end=shift(start,6)<due?shift(start,6):due;
      const slots=[],label=theme(title,i,total);
      for(let j=0;j<prefs.count;j++){
        const preferred=shift(start,Math.floor(j*7/prefs.count));
        const slot=findSlot(preferred,end,prefs,busy,now,used)||findSlot(start,end,prefs,busy,now,used);
        if(!slot)break;
        slots.push(slot);used.add(slot.date);
      }
      slots.sort((a,b)=>a.date.localeCompare(b.date));
      weeks.push({index:i+1,start,end,label,slots});
    }
    return weeks;
  }
  function addPlan(next,goal,weeks,prefs,id){
    const g=next.goals.find(x=>x.id===goal.id)||goal;
    if(g.coachPlan)throw Error("Mục tiêu đã có lịch tuần.");
    if(g===goal&&!next.goals.includes(g))next.goals.push(g);
    g.due=goal.due;g.coachPlan={prefs,created:weeks[0].start};g.steps??=[];
    for(const w of weeks){
      if(!w.slots.length)continue;
      const step={id:id(),title:"Tuần "+w.index+" · "+w.label,done:false,coachCount:w.slots.length};
      g.steps.push(step);
      w.slots.forEach((slot,i)=>next.tasks.push({...slot,id:id(),done:false,goalId:g.id,coachStep:step.id,title:(g.title.slice(0,72)+" · "+w.label+" · "+w.index+"."+(i+1)).slice(0,140)}));
    }
    next.coach={...next.coach,prefs};
  }
  function sync(next,task){
    if(!task?.coachStep)return;
    const step=next.goals.find(g=>g.id===task.goalId)?.steps.find(s=>s.id===task.coachStep);
    if(!step)return;
    const linked=next.tasks.filter(t=>t.coachStep===step.id&&t.goalId===task.goalId);
    step.done=linked.length===step.coachCount&&linked.every(t=>t.done);
  }
  function move(task,state,today,busy,now,choices=[]){
    const g=state.goals.find(x=>x.id===task.goalId),prefs=g?.coachPlan?.prefs||state.coach?.prefs||{days:[1,2,3,4,5,6,0],from:"08:00",to:"18:00",duration:30};
    const blocked=new Set(state.tasks.filter(t=>t.id!==task.id&&t.goalId&&t.goalId===task.goalId).map(t=>t.date));
    const end=g?.due&&g.due<shift(today,21)?g.due:shift(today,21);
    if(task.coachStep&&g?.coachPlan?.created&&prefs.count){
      // Weekly windows start on the plan creation date, as in weekly().
      const week=d=>Math.floor((stamp(d,"12:00")-stamp(g.coachPlan.created,"12:00"))/604800000);
      const loads=new Map();
      function reserve(date){
        const w=week(date);
        loads.set(w,(loads.get(w)||0)+1);
      }
      for(const t of state.tasks){
        if(t.id!==task.id&&t.goalId===g.id&&t.coachStep&&(t.done||t.date>=today))reserve(t.date);
      }
      for(const c of choices){
        if(c.slot&&c.task.goalId===g.id){
          blocked.add(c.slot.date);
          reserve(c.slot.date);
        }
      }
      for(let d=today;d<=end;d=shift(d,1)){
        if(loads.get(week(d))>=prefs.count)blocked.add(d);
      }
    }
    return findSlot(task.date===today?shift(today,1):today,end,{...prefs,duration:task.duration||prefs.duration},busy,now,blocked);
  }
  function calendarConflicts(state,agenda,now){
    if(!agenda?.checked||!Array.isArray(agenda.busy))return [];
    return state.tasks.filter(t=>{
      if(!t.coachStep||!t.reminderTime||t.done||t.deleted||t.cancelled||t.canceled||
        ["deleted","cancelled","canceled"].includes(t.status)||!(t.date>=agenda.from&&t.date<agenda.to))return false;
      const start=stamp(t.date,t.reminderTime),end=start+(t.duration||30)*60000;
      return end>now&&agenda.busy.some(b=>start<Date.parse(b.end)&&Date.parse(b.start)<end);
    });
  }
  function calendarAlternative(state,agenda,appointments,id,today,now){
    const task=calendarConflicts(state,agenda,now).find(t=>t.id===id);
    if(!task||!state.goals.some(g=>g.id===task.goalId&&g.coachPlan))return null;
    const slot=move(task,state,today,busyOf(state,agenda,appointments),now);
    return slot&&slot.date>=agenda.from&&slot.date<agenda.to?slot:null;
  }
  function dailySummary(state,flow,day){
    const seen=new Set();
    let seconds=0;
    for(const entry of flow.log||[]){
      if(entry?.day!==day||!Number.isFinite(entry.seconds)||entry.seconds<=0)continue;
      if(entry.id&&seen.has(entry.id))continue;
      if(entry.id)seen.add(entry.id);
      seconds+=entry.seconds;
    }
    const tasks=state.tasks,open=tasks.filter(t=>!t.done);
    const goals=state.goals.map(g=>{
      const linked=tasks.filter(t=>t.goalId===g.id);
      const rows=linked.length?linked:g.steps||[];
      return {title:g.title,total:rows.length,done:rows.filter(t=>t.done).length,unit:linked.length?"việc":"bước"};
    });
    return {seconds:Math.floor(seconds),goals,check:state.coach?.days?.[day],
      done:tasks.filter(t=>t.done&&t.completedAt===day).length,
      unknown:tasks.filter(t=>t.done&&!t.completedAt).length,
      remaining:open.filter(t=>t.date===day).length,
      overdue:open.filter(t=>t.date&&t.date<day).length,
      undated:open.filter(t=>!t.date).length};
  }
  function tomorrowStep(state,day,busy,now){
    const prefs=state.coach?.prefs;
    if(!prefs?.days?.length)return null;
    const date=shift(day,1);
    const slot=findSlot(date,date,{...prefs,duration:5},busy,now);
    if(!slot)return null;
    const task=pending(state,day)[0];
    if(!task)return null;
    return {date,time:slot.reminderTime,title:task.title};
  }
  function dayRecord(next,day){
    const days=(next.coach??={}).days??={};
    const record=days[day]??={finished:0,moved:0,checkIns:0};
    Object.keys(days).sort().reverse().slice(14).forEach(k=>delete days[k]);
    return record;
  }
  function morningHelp(state,date,now){
    if(now<stamp(date,"05:00")||now>=stamp(date,"12:00"))return null;
    const record=state.coach?.days?.[shift(date,-1)];
    if(record?.reflection!=="Cần giúp")return null;
    const open=pending(state,date);
    const task=record.helpTaskId?open.find(t=>t.id===record.helpTaskId):null;
    if(record.helpTaskId&&!task)return null;
    return {task,open};
  }
  function confirmedCheckIn(next,day){
    const log=dayRecord(next,day);
    if(!Number.isSafeInteger(log.checkIns)||log.checkIns<0){
      log.partialChecks=true;
      log.checkIns=0;
    }
    log.checkIns++;
    return log;
  }
  function weeklyReview(state,flow,today){
    const visible=x=>x&&!x.hidden&&!x.deleted&&!x.cancelled&&!x.canceled&&!["cancelled","canceled","deleted","hidden"].includes(x.status);
    const rows=Array.from({length:7},(_,i)=>{
      const date=shift(today,-i),raw=state.coach?.days?.[date];
      const record=visible(raw)?raw:null;
      const checks=Number.isSafeInteger(record?.checkIns)&&record.checkIns>=0?record.checkIns:null;
      return {date,seconds:null,done:0,checks,partial:!!record?.partialChecks,record:!!record,goals:new Map()};
    });
    const byDate=new Map(rows.map(row=>[row.date,row]));
    const tasks=state.tasks.filter(visible),seen=new Set(),activity=new Map();
    function mark(id,date){
      if(!id)return;
      if(!activity.has(id))activity.set(id,new Set());
      activity.get(id).add(date);
    }
    for(const row of rows){
      const record=state.coach?.days?.[row.date];
      if(row.record&&record?.reflection==="Cần giúp")mark(record.helpTaskId,row.date);
    }
    for(const l of flow.log||[]){
      const row=byDate.get(l?.day);
      if(!row||!visible(l)||!Number.isFinite(l.seconds)||l.seconds<0)continue;
      if(l.id&&seen.has(l.id))continue;
      if(l.id)seen.add(l.id);
      row.seconds=(row.seconds??0)+l.seconds;
      if(l.seconds>0&&tasks.some(t=>t.id===l.task&&l.goalId===(t.goalId||"")))mark(l.task,row.date);
    }
    const goals=state.goals.filter(visible).map(g=>{
      const linked=tasks.filter(t=>t.goalId===g.id);
      const items=linked.length?linked:(g.steps||[]).filter(visible);
      return {id:g.id,title:g.title,total:items.length,done:items.filter(t=>t.done).length,unit:linked.length?"việc":"bước"};
    });
    const goalIds=new Set(goals.map(g=>g.id));
    let undated=0;
    for(const t of tasks){
      if(!t.done)continue;
      if(!t.completedAt)undated++;
      const row=byDate.get(t.completedAt);
      if(!row)continue;
      row.done++;
      if(goalIds.has(t.goalId))row.goals.set(t.goalId,(row.goals.get(t.goalId)||0)+1);
    }
    const open=tasks.filter(t=>!t.done&&activity.get(t.id)?.size>=2)
      .map(t=>({id:t.id,title:t.title,dates:[...activity.get(t.id)].sort()}))
      .sort((a,b)=>b.dates.length-a.dates.length).slice(0,2);
    return {rows,open,goals,undated};
  }
  return {calendarConflicts,calendarAlternative,confirmedCheckIn,weeklyReview,morningHelp,dailySummary,tomorrowStep,dayRecord,norm,numbers,typeOf,quickWindow,suggestion,smallStep,fatigue,pending,assess,busyOf,weekly,addPlan,sync,move,shift,stamp};
})();
