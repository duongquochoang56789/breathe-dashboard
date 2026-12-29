/* Breathe Journey — local, account-scoped planning using the native workspace. */
"use strict";
globalThis.BreatheJourney=(()=>{
  const DAY=86400000;
  const norm=s=>String(s||"").normalize("NFD").replace(/\p{M}/gu,"").replace(/đ/gi,"d").toLowerCase().replace(/\s+/g," ").trim();
  const stamp=d=>Date.parse(d+"T00:00:00Z");
  const day=(d,n)=>new Date(stamp(d)+n*DAY).toISOString().slice(0,10);
  const weekday=d=>(new Date(stamp(d)).getUTCDay()+6)%7;
  const validDay=d=>typeof d==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(stamp(d))&&day(d,0)===d;
  const validTime=t=>/^([01]\d|2[0-3]):[0-5]\d$/.test(t||"");
  const at=(d,t)=>Date.parse(d+"T"+t+":00+07:00");
  const words={một:1,hai:2,ba:3,bốn:4,năm:5,sáu:6,bảy:7,tám:8,chín:9,mười:10};
  function interpret(input,today){
    const phrase=String(input||"").trim().replace(/\b(trong|sau)\s+(một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười)\s+(tuần|tháng|ngày)/giu,(_,a,n,u)=>a+" "+words[n.toLowerCase()]+" "+u);
    if(!/(trong|sau)\s+(\d+)\s+(tháng|tuần)|\b(?:mục tiêu|kế hoạch)\b/iu.test(phrase))return null;
    const timing=BreathePlanner.timing(phrase,today);
    if(timing.invalid||!timing.date||stamp(timing.date)-stamp(today)<14*DAY)return null;
    let title=timing.title.replace(/^(?:(?:hãy |giúp (?:anh|em|tôi|mình) |(?:anh|em|tôi|mình) (?:muốn|cần) |lập |tạo |kế hoạch |mục tiêu |để )+)/iu,"").trim();
    if(!title)return null;
    return {title:title[0].toUpperCase()+title.slice(1,140),due:timing.date};
  }
  function prefs(p={}){
    const days=[...new Set((Array.isArray(p.days)?p.days:[]).map(Number))].filter(x=>Number.isInteger(x)&&x>=0&&x<7).sort((a,b)=>a-b);
    if(!days.length||!validTime(p.time))throw Error("Chọn ngày rảnh và giờ bắt đầu.");
    return {days,time:p.time,sessions:Math.min(days.length,Math.max(1,Number(p.sessions)||2)),minutes:[15,25,30,45,60].includes(Number(p.minutes))?Number(p.minutes):25};
  }
  function slots({start,due,availability,tasks=[],busy=[],avoid=[],goalId=""}){
    const p=prefs(availability);
    if(!validDay(start)||!validDay(due)||due<start||stamp(due)-stamp(start)>366*DAY)throw Error("Chọn thời hạn trong 12 tháng tới.");
    const clash=(x,y,xLen,yLen)=>x<y+yLen*60000&&y<x+xLen*60000;
    const reserved=new Set(avoid);
    const out=[];
    for(let d=start;d<=due;d=day(d,1)){
      if(!p.days.includes(weekday(d))||reserved.has(d))continue;
      const when=at(d,p.time);
      if(tasks.some(t=>t.date===d&&(t.goalId===goalId&&goalId||t.reminderTime&&validTime(t.reminderTime)&&clash(when,at(d,t.reminderTime),p.minutes,Number(t.journeyMinutes)||30))))continue;
      if(busy.some(b=>Number.isFinite(b.start)&&Number.isFinite(b.end)&&when<b.end&&b.start<when+p.minutes*60000))continue;
      out.push({date:d,time:p.time,minutes:p.minutes});
    }
    return out;
  }
  function session(title,week,total,idx){
    const running=/\bchay\b|\b5\s*km\b|\b10\s*km\b/.test(norm(title));
    const fraction=week/Math.max(total,1);
    if(running){
      if(week===1&&idx===0)return "Kiểm tra mức chạy/đi bộ hiện tại";
      if(week===total)return "Thử mục tiêu nếu đã sẵn sàng, ghi kết quả";
      return fraction<=.25?"Đi bộ hoặc chạy nhẹ theo khả năng, ghi thời lượng":fraction<=.75?"Tập đều theo sức, ghi lại tiến độ":"Ôn lại tiến độ, điều chỉnh theo khả năng";
    }
    if(week===1&&idx===0)return "Xác định điểm bắt đầu và thước đo tiến độ";
    if(week===total)return "Đối chiếu kết quả với mục tiêu, ghi bước tiếp theo";
    return fraction<=.25?"Thực hiện bước nền tảng và ghi kết quả":fraction<=.75?"Làm phần tiếp theo và ghi tiến độ":"Rà soát, hoàn thiện phần còn thiếu";
  }
  function create({title,start,due,availability,tasks,busy,uid,area}){
    title=String(title||"").trim().slice(0,140);
    if(!title)throw Error("Nhập mục tiêu trước.");
    const p=prefs(availability),countsByWeek={};
    const all=slots({start,due,availability:p,tasks,busy}).filter(s=>{const w=Math.floor((stamp(s.date)-stamp(start))/(7*DAY));countsByWeek[w]=(countsByWeek[w]||0)+1;return countsByWeek[w]<=p.sessions});
    if(!all.length)throw Error("Chưa có khung giờ phù hợp. Chọn thêm ngày hoặc đổi giờ.");
    const id=uid(),weeks=Math.ceil((stamp(due)-stamp(start)+DAY)/(7*DAY)),counts={};
    const items=all.map(s=>{
      const week=Math.floor((stamp(s.date)-stamp(start))/(7*DAY))+1,idx=counts[week]||0;counts[week]=idx+1;
      return {id:uid(),goalId:id,title:("Tuần "+week+" · "+session(title,week,weeks,idx)+" ("+p.minutes+" phút)").slice(0,140),done:false,date:s.date,reminderTime:s.time,journeyWeek:week,journeyMinutes:p.minutes};
    });
    return {goal:{id,title,due,area,category:area,note:"Kế hoạch theo tuần; cập nhật dựa trên việc đã hoàn thành.",steps:[],journey:{version:1,start,availability:p}},tasks:items,weeks};
  }
  function progress(state,goal,today){
    const rows=state.tasks.filter(t=>t.goalId===goal.id&&Number.isInteger(t.journeyWeek));
    return {rows,done:rows.filter(t=>t.done),missed:rows.filter(t=>!t.done&&validDay(t.date)&&t.date<today),future:rows.filter(t=>!t.done&&t.date>=today)};
  }
  function repair({state,goal,today,busy}){
    const p=progress(state,goal,today),j=goal.journey;
    // A missed session is never completed by inference, and no two sessions are placed on the same day.
    const occupied=p.rows.filter(t=>t.done||t.date>=today).map(t=>t.date);
    if(!p.missed.length)return {moves:[],remaining:0};
    if(goal.due<=today)return {moves:[],remaining:p.missed.length};
    const candidates=slots({start:day(today,1),due:goal.due,availability:j.availability,tasks:state.tasks.filter(t=>!p.missed.some(m=>m.id===t.id)),busy,avoid:occupied,goalId:goal.id});
    const missed=[...p.missed].sort((a,b)=>a.date.localeCompare(b.date));
    return {moves:missed.slice(0,candidates.length).map((t,i)=>({id:t.id,from:t.date,date:candidates[i].date,reminderTime:candidates[i].time,title:t.title})),remaining:Math.max(0,missed.length-candidates.length)};
  }
  return {interpret,slots,create,progress,repair,day,validDay,norm};
})();
