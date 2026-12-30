"use strict";
function morningPicks(planner, flow, events, now = Date.now()) {
  const TZ = 7 * 3600000, DAY = 86400000;
  const key = (ms) => new Date(ms + TZ).toISOString().slice(0, 10);
  const today = key(now), yesterday = key(now - DAY);
  const toDay = (v) => {
    if (typeof v === "number") return key(v);
    if (typeof v !== "string") return "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
    const t = Date.parse(v);
    return Number.isFinite(t) ? key(t) : (v.match(/^\d{4}-\d{2}-\d{2}/) || [""])[0];
  };
  const dayNo = (d) => {
    const [y, m, x] = d.split("-").map(Number);
    return Math.floor(Date.UTC(y, m - 1, x) / DAY);
  };
  const todayNo = dayNo(today);
  const tasks = Array.isArray(planner?.tasks) ? planner.tasks : [];
  const goals = Array.isArray(planner?.goals) ? planner.goals : [];
  const logs = Array.isArray(flow?.log) ? flow.log : [];
  const evs = (Array.isArray(events) ? events : []).filter(e => e && Number.isFinite(e.at) && e.at > now && key(e.at)===today);
  const nextAt = evs.length ? Math.min(...evs.map(e => e.at)) : null;
  const goalMap = new Map(goals.map(g => [g.id, g]));
  const flowSecs = new Map();
  for (const l of logs) if (l && toDay(l.day) === yesterday && l.task != null && Number(l.seconds) > 0) flowSecs.set(l.task, (flowSecs.get(l.task) || 0) + Number(l.seconds));
  const dueAt = (t) => {
    const d = toDay(t.date);
    if (!d || dayNo(d) > todayNo) return Infinity;
    const m = typeof t.reminderTime === "string" && t.reminderTime.match(/^(\d{1,2}):(\d{2})/);
    const hh = m ? Number(m[1]) : 23, mm = m ? Number(m[2]) : 59;
    const [y, mo, da] = d.split("-").map(Number);
    return Date.UTC(y, mo - 1, da, hh, mm, 59) - TZ;
  };
  const ranked = [];
  tasks.forEach((t, i) => {
    if (!t || t.done || !t.title || t.id == null) return;
    const d = toDay(t.date);
    const diff = d?todayNo - dayNo(d):0;
    if (diff < 0) return;
    let score, reason;
    if (!d){score=30;reason="Chưa xếp ngày"}
    else if (diff > 0) { score = 130 + Math.min(diff, 10); reason = `Quá hạn ${diff} ngày`; }
    else { score = 110; reason = "Dự kiến hôm nay"; }
    const g = t.goalId != null ? goalMap.get(t.goalId) : null;
    const gd = g ? toDay(g.due) : "";
    const gdiff = gd ? dayNo(gd) - todayNo : NaN;
    if (Number.isFinite(gdiff) && gdiff >= 0 && gdiff <= 3) { score += 55; reason = "Mục tiêu sắp đến hạn"; }
    if (flowSecs.has(t.id)) { score += 48; reason = "Tiếp tục từ hôm qua"; }
    if(g)score+=8;
    const due = dueAt(t);
    if (nextAt != null && due > now && due <= nextAt) { score += 60; reason = "Trước lịch hẹn "+clockVN(nextAt); }
    // A flexible generated session is distinct from ordinary overdue client work.
    // Keep its date/reminder untouched; only cap its representation in the morning list.
    const catchup = diff > 0 && g?.journey?.version === 1 && Number.isInteger(t.journeyWeek);
    if (catchup) reason = "Buổi đã lỡ · có thể dời trong Hành trình";
    ranked.push({ id: t.id, title: t.title, reason, score, i, catchup, goalId: t.goalId });
  });
  ranked.sort((a, b) => Number(a.catchup)-Number(b.catchup) || b.score-a.score || a.i-b.i);
  const seen = new Set();
  const visible = ranked.filter(p => {
    if (!p.catchup) return true;
    if (seen.has(p.goalId)) return false;
    seen.add(p.goalId);
    return true;
  });
  return { picks: visible.slice(0, 3).map(({ id, title, reason }) => ({ id, title, reason })), nextAt };
}

const FlowMusic=(()=>{
 const recent="https://www.nhaccuatui.com/me/recently-played";
 const defaultUrl="https://open.spotify.com/playlist/37i9dQZF1DWZZbwlv3Vmtr";
 const storage=()=>"breathe.music.1."+(currentUser?.id||"guest");
 function source(raw){
   try{
     const u=new URL(raw);
     if(u.protocol!=="https:"||u.username||u.password||u.port)return null;
     const match=u.pathname.match(/^\/(?:intl-[a-z-]+\/)?playlist\/([a-zA-Z0-9]{22})\/?$/);
     if(u.hostname==="open.spotify.com"&&match)return {url:"https://open.spotify.com/playlist/"+match[1],name:match[1]===defaultUrl.split("/").pop()?"Focus Flow":"Playlist Spotify",uri:"spotify:playlist:"+match[1]};
     if(["nhaccuatui.com","www.nhaccuatui.com"].includes(u.hostname)&&u.pathname.length>1&&u.pathname.length<500)return {url:u.origin+u.pathname,name:u.pathname==="/me/recently-played"?"NhacCuaTui · Nghe gần đây":"NhacCuaTui"};
   }catch{}
   return null;
 }
 function prefs(){
   let saved={};
   try{saved=JSON.parse(localStorage.getItem(storage()))||{}}catch{}
   const link=source(saved.url)||source(recent);
   return {...link,auto:link.uri?saved.auto===true:false};
 }
 const external=link=>`<a class="fm-link" href="${text(link.url)}" target="_blank" rel="noopener noreferrer">${text(link.name)} ↗</a>`;
 function panel(){
   const {picks,nextAt}=morningPicks(state,flow,tideEvents()),pref=prefs();
   const busy=flow.until||flow.left<flow.minutes*60;
   const hint=nextAt?(nextAt-Date.now()<flow.minutes*60*1000?"Phiên này có thể trùng lịch lúc ":"Lịch tiếp theo lúc ")+clockVN(nextAt):"";
   return `<section id="fm-today" aria-label="Ưu tiên hôm nay">
    <div id="mix-strip">${window.Soundscape?.quick()||""}</div>
    ${picks.length?`<div class="fm-plan"><div class="fm-line"><strong>Ưu tiên hôm nay</strong><small>${hint||flow.minutes+" phút mỗi phiên"}</small></div>
    ${picks.map((t,i)=>`<button class="fm-task" data-link="one" data-id="${text(t.id)}" ${busy&&flow.task!==t.id?'disabled':''} aria-label="${busy?"Mở phiên":"Tập trung"} · ${text(t.title)}"><small>0${i+1}</small><span>${text(t.title)}<small>${text(t.reason)}</small></span><b aria-hidden="true">${busy&&flow.task===t.id?"↗":"▶"}</b></button>`).join("")}</div>`:
    `<div class="fm-line fm-empty"><span>${hint||"Bạn muốn bắt đầu với việc gì?"}</span><button type="button" class="fm-edit" data-link="plan">Lên kế hoạch</button></div>`}
   </section>`;
 }
 function show(){window.Soundscape?.open("nct")}
 let owner=null,queue=Promise.resolve(),serial=0;
 async function command(action,uri,device){
   const options={method:action?"PUT":"GET",headers:{Authorization:"Bearer "+sToken}};
   if(uri){options.headers["Content-Type"]="application/json";options.body=JSON.stringify({context_uri:uri})}
   const r=await fetch("https://api.spotify.com/v1/me/player"+(action?"/"+action:"")+(device?"?device_id="+encodeURIComponent(device):""),options);
   if(!r.ok)throw Error(r.status===401?"Kết nối lại Spotify để phát nhạc.":r.status===403?"Kiểm tra quyền điều khiển và gói Spotify Premium.":"Mở Spotify trên thiết bị rồi thử lại.");
   return action||r.status===204?null:r.json();
 }
 function sync(start,fresh=false){
   if(window.Soundscape?.session(start,fresh)||start&&!prefs().uri)return Promise.resolve();
   const ticket=++serial,gen=authGeneration;
   queue=queue.then(async()=>{
     if(!sToken||gen!==authGeneration){
       owner=null;
       if(start&&prefs().auto&&!localOn)tideMessage("Chạm Nhạc Flow để kết nối Spotify hoặc mở playlist.");
       return;
     }
     const p=prefs();
     if(start&&(!p.auto||localOn||ticket!==serial))return;
     if(!start&&!owner)return;
     const current=await command("");
     if(gen!==authGeneration||!sToken||ticket!==serial)return;
     const device=current?.device?.id;
     if(start){
       if(current?.is_playing||localOn||!flow.until)return;
       if(!device||current.device.is_restricted){tideMessage("Mở Spotify trên thiết bị hoặc chọn Nhạc Flow.");return}
       await command("play",current.context?.uri===p.uri?null:p.uri,device);
       if(gen===authGeneration)owner={uri:p.uri,device};
     }else{
       const mine=owner;owner=null;
       if(mine&&device===mine.device&&current?.is_playing&&current.context?.uri===mine.uri)await command("pause",null,device);
     }
     nextSpotify=Date.now()+1000;
   }).catch(e=>{if(ticket===serial)tideMessage(e.message||"Chưa thể phát Spotify. Đồng hồ vẫn hoạt động.")});
   return queue;
 }
 function init(){
   const openLink=()=>{
     if(!/^#flow(?:=|$)/.test(location.hash))return;
     const url=new URLSearchParams(location.hash.slice(1)).get("flow");
     history.replaceState(null,"",location.pathname+location.search+"#today");
     if(route()==="today")render();
     if(!document.getElementById("mix-box")?.open)window.Soundscape?.open(url==="space"?"mix":url==="files"?"library":"nct");
   };
   openLink();window.addEventListener("hashchange",openLink);
   let prev="";
   setInterval(()=>{
     const el=document.getElementById("fm-today");
     if(!el||document.hidden||el.contains(document.activeElement))return;
     const key=JSON.stringify([Math.floor(Date.now()/60000),agenda.busy,flow.appointments]);
     if(key!==prev){prev=key;el.outerHTML=panel()}
   },10000);
 }
 return {source,show,panel,sync,prefs,init,recent};
})();
window.FlowMusic=FlowMusic;
const fmStyle=document.createElement("style");fmStyle.textContent="#fm-today,#fm-panel{font:400 14px/1.5 var(--sans,sans-serif);color:#134337;background:linear-gradient(130deg,#ffffffd9,#edf9f4b8);border:1px solid #fff;border-radius:24px;box-shadow:0 7px 30px #12483e0c,inset 0 1px 1px white;backdrop-filter:blur(24px) saturate(140%)}\n#fm-today{margin:10px 0 22px;padding:12px 21px}\n.fm-line,.fm-brand,.fm-auto{display:flex;align-items:center;gap:10px;justify-content:space-between}\n.fm-brand{min-width:0}\n.fm-wave{display:inline-flex;align-items:center;justify-content:center;gap:2px;background:#165844;width:36px;height:36px;flex:none;border-radius:50%}\n.fm-wave i{display:block;width:2px;height:7px;border-radius:3px;background:#dcfff4}\n.fm-wave i:nth-child(2n){height:12px;animation-delay:-.3s}.fm-wave i:nth-child(3){height:18px;animation-delay:-.6s}\n@keyframes fm-wave{50%{transform:scaleY(.42)}}\n@media(prefers-reduced-motion:no-preference){.record-on .fm-wave i{animation-name:fm-wave;animation-duration:.85s;animation-iteration-count:infinite}#fm-panel[open]{animation:fm-open .24s ease-out}}\n@keyframes fm-open{from{opacity:0;transform:translateY(10px) scale(.98)}}\n.fm-link{overflow-wrap:anywhere;font-weight:600;color:#115944;text-decoration:none;border-bottom:1px solid #2b715f4d}\n.fm-edit,#fm-panel button{font:500 13px var(--sans);color:#174d3d;background:#ffffffa8;border:1px solid #16584420;padding:10px 14px;border-radius:24px;cursor:pointer;min-height:41px}\n.fm-edit:hover,#fm-panel button:hover,.fm-task:hover{background:#fff}\n.fm-edit span{padding-left:6px}\n.fm-task{font:500 14px/1.5 var(--sans);color:inherit;display:grid;grid-template-columns:25px 1fr 34px;text-align:left;align-items:center;width:100%;gap:10px;padding:9px 6px;border:0;border-radius:14px;cursor:pointer;background:none;transition:background .22s}\n.fm-task span{min-width:0;overflow-wrap:anywhere}\n.fm-task b{font-size:12px;border-radius:50%;display:grid;place-items:center;background:#135b47;color:white;width:33px;height:33px}\n.fm-task:disabled{opacity:.6;cursor:default}\n.fm-plan small,.fm-empty{display:block;font:400 12px/1.5 var(--sans);color:#49685f}\n.fm-empty,.fm-plan{margin-top:10px;padding-top:10px;border-top:1px solid #174d3d16}\n.fm-empty{display:flex}.fm-empty button{flex:none}\n.fm-plan>.fm-line{margin-bottom:7px;flex-wrap:wrap}\n#fm-panel{width:min(430px,calc(100% - 24px));padding:22px;max-height:calc(100dvh - 28px);overflow:auto;background:linear-gradient(145deg,#fffffffa,#eef7f2f2)}\n#fm-panel h2{margin:0;font-size:29px}\n#fm-panel .fm-track{margin:5px 0 12px;padding:6px 0 10px;border-bottom:1px solid #174d3d16}#fm-panel .fm-track button{flex:none}#deep .fm-recent{font:500 14px var(--sans);padding:9px 14px;color:white;background:#083b3859;border-radius:24px;border:1px solid #fff8;white-space:nowrap}#deep .deep-top{flex-wrap:wrap} @media(max-width:550px){#deep .deep-top em{display:none}#deep .deep-top{gap:5px}#deep .deep-top .fm-recent,#deep .deep-top button{font-size:12px;padding:10px 12px}.fm-edit{flex:none}#fm-panel .fm-track a{font-size:13px}}\n#fm-panel input[type=url]{margin:7px 0 14px;width:100%;box-sizing:border-box;font-size:16px}\n#fm-panel .fm-auto{display:flex;justify-content:flex-start;align-items:center;font-size:13px}\n#fm-panel input[type=checkbox]{accent-color:#145744;width:18px;height:18px;margin:0}\n#fm-panel .fm-save{background:#135b47;color:white;padding-inline:21px}\n#fm-panel p{font-size:12px;line-height:1.6;color:#446358}\n#fm-panel .fm-tools{margin:15px 0 8px;flex-wrap:wrap}\n#fm-panel button[data-do=close]{font-size:22px;padding:0;width:41px}\n@media(max-width:540px){#fm-today,#fm-panel{padding:14px}.fm-edit,#fm-panel button{padding-inline:10px;font-size:12px}.fm-line{gap:6px}.fm-brand{gap:7px}.fm-edit span{padding-left:1px}}";document.head.append(fmStyle);
