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
    if(/^(lap ke hoach|chia lich|len ke hoach|chia ke hoach|xep lich theo tuan)\b/.test(t)||(/\b(trong|sau) \d+ (tuan|thang)\b/.test(t)&&!/^nhac/.test(t)))return "plan";
    if(/\b(da xong|da lam|lam xong|xong roi|da hoan thanh|chua xong|chua lam|chua hoan thanh|bo lo|hoi tham|tinh hinh|hoi met|qua tai|hom nay thay|hom nay minh|hom nay toi thay|da gui|da nop|da tap|da chay|da doc|lo buoi|chua gui|chua tap|chua nop|chua chay|tong ket hom nay|da hoan tat)\b/.test(t)||/^xong\b|\bxong$/.test(t))return "check";
    return "draft";
  }
  function mood(input){
    const t=norm(input);
    if(/\b(khong|chua|het|chang) (con |thay )?(met|vui|qua tai|cang thang|on)\b/.test(t))return "";
    if(/\b(qua tai|qua suc|kiet suc|rat met|met qua|cang thang)\b/.test(t))return "Quá tải";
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
    for(const raw of input.split(/[,;.!?\n]+|\s+(?:nhưng|còn|tuy nhiên|và rồi)\s+/iu)){
      const part=norm(raw);if(!part)continue;
      const neg=/\b(chua|khong|dung|chua kip|dang lam|that bai|khong kip|bo lo|chua xong|mai moi|tam hoan|de mai|do dang|quen|lo buoi)\b/.test(part);
      const pos=/\b(xong|da|hoan thanh|hoan tat|roi|lam duoc)\b/.test(part)&&!/\b(se|sap|muon|can|chac|gan|co le|du kien|phai|da dinh|chuan bi|da bat dau|da co gang|neu|da dat lich|da hen)\b/.test(part);
      if(!neg&&!pos)continue;
      const words=new Set(part.split(" "));
      const candidates=tasks.map(t=>{
        const name=norm(t.title);
        const keys=[...new Set(name.split(" ").filter(w=>w&&!/^(va|voi|cho|cua|tuan|buoi|phut|lan|hom|nay|viec|ngay|lam|mot|minh|tui|toi|da|anh|roi|xong|duoc|trong|\d+)$/.test(w)))];
        const matches=keys.filter(w=>words.has(w)).length;
        const exact=name&&(" "+part+" ").includes(" "+name+" ");
        return {id:t.id,score:exact?10+keys.length:matches>=2||matches===keys.length&&matches>0?matches+matches/keys.length:0};
      }).filter(x=>x.score).sort((a,b)=>b.score-a.score);
      const simple=/^(?:minh |toi |anh |em |viec nay |buoi nay )?(?:da |lam |da lam )?(?:xong|tap xong|chua|chua xong|chua lam|hoan thanh|bo lo|lo buoi|chua hoan thanh)( roi)?$/.test(part);
      const id=candidates.length===1?candidates[0].id:simple&&focus&&tasks.some(t=>t.id===focus)?focus:null;
      if(!id||part.includes(" hay ")||/\b(xong chua|xong khong|chua den|khong biet|chua ro)\b/.test(part)||input.includes("?")){uncertain=true;continue}
      if(neg){done.delete(id);rejected.add(id);missed.add(id)}
      else if(!rejected.has(id))done.add(id);
    }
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
  function move(task,state,today,busy,now){
    const g=state.goals.find(x=>x.id===task.goalId),prefs=g?.coachPlan?.prefs||state.coach?.prefs||{days:[1,2,3,4,5,6,0],from:"08:00",to:"18:00",duration:30};
    const blocked=new Set(state.tasks.filter(t=>t.id!==task.id&&t.goalId&&t.goalId===task.goalId).map(t=>t.date));
    const end=g?.due&&g.due<shift(today,21)?g.due:shift(today,21);
    return findSlot(task.date===today?shift(today,1):today,end,{...prefs,duration:task.duration||prefs.duration},busy,now,blocked);
  }
  return {norm,numbers,typeOf,pending,assess,busyOf,weekly,addPlan,sync,move,shift,stamp};
})();
