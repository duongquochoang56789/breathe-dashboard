"use strict";
const lifeAreas = ["Sự nghiệp","Tài chính","Sức khỏe thể chất","Mối quan hệ","Phát triển bản thân","Sức khỏe tinh thần","Giải trí & Học tập","Môi trường sống","Đóng góp cộng đồng","Tâm linh & Giá trị"];
const areaColors = ["#88b89c","#dec090","#f1a6a2","#92c9c7","#829bd3","#c0aedc","#e5bc9b","#9abb88","#e3ce8c","#88b1bf"];
const areaPhotos = [4,9,6,7,8,5,0,3,10,11];
let goalMode="goals", actionMode="all", taskQuery="", taskQuarter="", taskGroup="";
let introTimer;
const completedGoal = goal=>goal.steps.length>0 && goal.steps.every(step=>step.done);
const percent = (count,total)=>total ? Math.round(100*count/total) : 0;
const short = key=>shortDate.format(calendarDate(key));
const dateRange = keys=>short(keys[0])+" – "+short(keys[6]);
const openTasks = list=>list.filter(task=>!task.done);
function imageTile(number,extra="") {
  return `<i class="tile ${extra}" aria-hidden="true" style="--x:${(number%4)*100/3}%;--y:${Math.floor(number/4)*50}%"></i>`;
}
function disc() {
  return '<div class="vinyl" aria-hidden="true"><i></i></div>';
}
function ring(count,total,label="") {
  const value=percent(count,total);
  return `<div class="dial" style="--amount:${value}%" aria-label="${text(label)} ${value}%"><div>${value}%<small>${text(label)}</small></div></div>`;
}
function miniBars(values,labels) {
  const max=Math.max(1,...values);
  return `<div class="bars">${values.map((value,index)=>`<div><small>${value}</small><i style="height:${Math.max(3,60*value/max)}px;--delay:${index*45}ms"></i><small>${labels[index]}</small></div>`).join("")}</div>`;
}
function playIntro() {
  const dialog=document.getElementById("opening");
  if(dialog.open)return;
  clearTimeout(introTimer);
  const cover=main.querySelector(".cover");
  const preference=matchMedia("(prefers-reduced-motion: reduce)");
  const reduced=preference.matches;
  if(cover) window.scrollTo({top:0,behavior:"instant"});
  main.classList.remove("arriving","title-landed");
  main.classList.toggle("under-paper",!!cover&&!reduced);
  const live=!reduced && typeof window.requestAnimationFrame==="function" && typeof getComputedStyle==="function";
  const controls=`<div class="movie-actions"><button type="button" class="btn skip" data-command="skip">Bỏ qua</button></div>`;
  const still=`<div class="haze"></div><div class="aura"><i class="glint"></i><h1>Vision<br><i>Board</i></h1><b>— 2027 —</b></div>`;
  dialog.innerHTML=live?`<div class="scene-film" aria-hidden="true"></div>
    <div class="movie-actions"><button type="button" class="btn pause-film" aria-label="Tạm dừng" title="Tạm dừng">Ⅱ</button>
    <button type="button" class="btn skip" data-command="skip">Bỏ qua</button></div>
    <label class="film-time"><input type="range" min="0" max="8130" value="0" step="10" aria-label="Tua đoạn mở đầu"></label>`:still+controls;
  dialog.classList.toggle("cinematic",live);
  dialog.showModal();
  let elapsed=0,raf=0,previous=null,paused=false,disposed=false,started=false;
  const stage=dialog.querySelector(".scene-film");
  const pause=dialog.querySelector(".pause-film"),slider=dialog.querySelector(".film-time input");
  let scene,assets,box,markers,heading,frameWidth=0,frameHeight=0;
  let hideControls;
  function showControls(){
    dialog.classList.remove("quiet-film");
    clearTimeout(hideControls);
    if(!paused&&!disposed)hideControls=setTimeout(()=>dialog.classList.add("quiet-film"),1650);
  }
  function titlePosition(){
    const h1=cover?.querySelector?.(".cover-title h1");
    if(!h1?.isConnected||!document.createRange)return null;
    const range=document.createRange();
    range.selectNodeContents(h1);
    const rect=range.getBoundingClientRect();
    const base=document.createElement("span");
    base.style.cssText="display:inline-block;width:0;height:0;vertical-align:baseline";
    h1.append(base);
    const y=base.getBoundingClientRect().top;
    base.remove();
    const size=parseFloat(getComputedStyle(h1).fontSize);
    return size>0&&rect.width>0?{x:rect.left+rect.width/2,y,size}:null;
  }
  function arrive(){
    if(!cover?.isConnected||started||reduced)return;
    started=true;
    main.classList.toggle("title-landed",!!heading && elapsed>=7860);
    main.classList.remove("under-paper");
    main.classList.add("arriving");
    motionAfterRender(main,true,"today");
    runDetails(main);
  }
  function closeMovie(){
    if(disposed)return;
    disposed=true;
    clearTimeout(hideControls);
    for(const type of ["pointermove","pointerdown","focusin"])dialog.removeEventListener?.(type,showControls);
    clearTimeout(introTimer);
    if(raf)window.cancelAnimationFrame(raf);
    window.removeEventListener?.("resize",resize);
    document.removeEventListener?.("visibilitychange",visibility);
    preference.removeEventListener?.("change",finish);
    dialog.removeEventListener?.("keydown",keys);
    main.classList.remove("under-paper");
    arrive();
    if(stage?.replaceChildren) stage.replaceChildren();
  }
  function finish(){
    closeMovie();
    if(dialog.open)dialog.close();
  }
  dialog.onclose=closeMovie;
  if(!live){
    introTimer=setTimeout(finish,1500);
    return;
  }
  function set(id,values){
    const node=markers.get("br-"+id);
    if(!node)return;
    for(const [key,value] of Object.entries(values)){
      if(node.getAttribute(key)!==String(value)) node.setAttribute(key,value);
    }
  }
  function update(){
    if(!scene || disposed)return;
    scene.paint(elapsed/1000,box,set,heading);
    slider.value=String(Math.round(elapsed));
    if(elapsed>=7860)arrive();
    else if(started && cover?.isConnected){
      main.classList.remove("arriving","title-landed");
      main.classList.add("under-paper");
      started=false;
    }
  }
  function resize(){
    if(disposed || !dialog.open)return;
    const W=dialog.clientWidth||window.innerWidth,H=dialog.clientHeight||window.innerHeight;
    box=cover?.isConnected?cover.getBoundingClientRect():null;
    heading=box?titlePosition():null;
    if(W!==frameWidth||H!==frameHeight){
      frameWidth=W;frameHeight=H;
      scene=breatheScene(W,H,assets);
      stage.innerHTML=scene.svg;
      markers=new Map([...stage.querySelectorAll("[id]")].map(n=>[n.id,n]));
    }
    update();
  }
  function play(now){
    raf=0;
    if(disposed||paused||!dialog.open||document.hidden)return;
    if(previous!==null)elapsed+=Math.max(0,Math.min(85,now-previous));
    previous=now;
    if(elapsed>=8130){finish();return}
    update();
    raf=window.requestAnimationFrame(play);
  }
  function visibility(){
    previous=null;
    if(raf)window.cancelAnimationFrame(raf);
    raf=0;
    if(!disposed&&!document.hidden&&!paused)raf=window.requestAnimationFrame(play);
  }
  function toggle(){
    paused=!paused;
    showControls();
    pause.textContent=paused?"▶":"Ⅱ";
    pause.title=paused?"Tiếp tục":"Tạm dừng";
    pause.setAttribute("aria-label",pause.title);
    dialog.classList.toggle("paused",paused);
    visibility();
  }
  function keys(e){
    showControls();
    if(e.code==="Space"&&e.target!==pause){
      e.preventDefault();
      if(!e.repeat)toggle();
    }
  }
  try{
    const css=getComputedStyle(document.documentElement);
    const imageSrc=name=>{
      const val=css.getPropertyValue(name).trim();
      const url=val.slice(4,-1).trim().replace(/^["']|["']$/g,"");
      if(!url.startsWith("data:image/")&&!url.startsWith("assets/")&&!/^https?:/.test(url))throw Error("Missing image");
      return url.replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;");
    };
    assets={lake:imageSrc("--lake-image"),sheet:imageSrc("--sheet")};
    dialog.classList.remove("paused","quiet-film");
    for(const type of ["pointermove","pointerdown","focusin"])dialog.addEventListener(type,showControls);
    showControls();
    resize();
    window.addEventListener("resize",resize);
    dialog.addEventListener("keydown",keys);
    document.addEventListener("visibilitychange",visibility);
    preference.addEventListener?.("change",finish);
    pause.onclick=toggle;
    slider.oninput=()=>{elapsed=Number(slider.value);previous=null;update()};
    slider.onchange=()=>{if(elapsed>=8130)finish()};
    const ready=()=>{if(!disposed&&dialog.open){resize();visibility()}};
    if(document.fonts)Promise.race([document.fonts.ready,new Promise(resolve=>setTimeout(resolve,650))]).then(ready,ready);
    else ready();
  }catch(error){
    console.warn("Intro",error);
    finish();
  }
}
function plannerIcon(name) {
  const ink={
    vision:'M3 6Q3 4 5 4H19Q21 4 21 6V18Q21 20 19 20H5Q3 20 3 18ZM3 16L8 11L13 16L16 13L21 18 M17 8.5A1.5 1.5 0 1 1 14 8.5A1.5 1.5 0 1 1 17 8.5Z',
    goals:'M20.5 10A9 9 0 1 1 14 3.5M16 11A4.5 4.5 0 1 1 13 8M12 12L18 6M17 7V4L20 1V4H23L20 7Z',
    tasks:'M9 5H5Q3 5 3 7V19Q3 21 5 21H17Q19 21 19 19V12M7 12L11 16L21 4',
    habits:'M12 22Q13 13 6 7M12 17Q12 11 18 7 M11 13C4 14 2 9 2 4C8 4 13 7 11 13ZM13 12C11 6 16 3 22 2C22 9 19 13 13 12Z',
    map:'M4 12H10M10 12L14 6H20M10 12L14 18H20M3 10H5V14H3ZM19 4H21V8H19ZM19 16H21V20H19Z',
    summary:'M3 3V21H22M8 17V12M13 17V5M18 17V9'
  };
  return `<svg class="ink-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path pathLength="1" d="${ink[name]}"/></svg>`;
}
function homeScreen() {
  const todayTasks=state.tasks.filter(task=>task.date===selectedDate);
  const localToday=dateKey(new Date());
  const dateHeading=selectedDate===localToday?"Hôm nay":fullDate.format(calendarDate(selectedDate));
  const dates=days.map((_,i)=>offsetDate(monday(selectedDate),i));
  const weekly=state.tasks.filter(task=>dates.includes(task.date));
  const complete=state.goals.filter(completedGoal).length;
  const counts=dates.map(date=>habitsCount([date]));
  const entries=state.habits.slice(0,3);
  return `<div class="cover lakeside">
      <div class="cover-title"><small>MY VISION BOARD　 /　 VOL. 01</small>
      <h1>My 2027</h1><p>${text(state.motto||"Mỗi ngày một chút, theo cách của mình.")}</p>
      <div class="cover-actions"><button type="button" class="btn jump-in" data-link="focus">Tập trung</button><a href="#vision" class="btn">Tầm nhìn</a></div></div>
      <div class="collage" aria-hidden="true"><div class="sun-dust"><i class="glint"></i><i class="glint"></i><i class="glint"></i></div>${disc()}<div class="orbit"><i></i></div><div class="strip">${[0,1,2].map(n=>imageTile(n)).join("")}<span class="sheen"></span></div></div></div>
    ${dayDock()}<div class="chapter"><h2>${text(dateHeading)}</h2><div class="line"></div><label><input id="selected-date" type="date" aria-label="Ngày xem" value="${text(selectedDate)}"></label></div>
    <div class="trio">
      <a class="card annual" href="#goals"><h3>${plannerIcon("goals")}Mục tiêu năm</h3><div class="row"><span class="big">${complete} / ${state.goals.length}</span>${ring(complete,state.goals.length)}</div></a>
      <section class="card daily"><h3>${plannerIcon("tasks")}<a href="#tasks">${selectedDate===localToday?"Việc hôm nay":"Việc trong ngày"}</a></h3>
        ${todayTasks.length?todayTasks.slice(0,3).map(task=>`<div class="mini-task">${checkButton(task.title,task.done,"toggle-task",task.id)}<span>${text(task.title)}</span>${startOne(task)}</div>`).join(""):addButton("Thêm việc","task")}</section>
      <section class="card mini-habits"><h3>${plannerIcon("habits")}<a href="#habits">Thói quen</a></h3><div class="dot-row"><span></span>${days.map(day=>`<small>${day}</small>`).join("")}</div>
      ${entries.map(h=>`<div class="dot-row"><span>${text(h.title)}</span>${dates.map(d=>checkButton(h.title+" "+short(d),h.dates[d],"toggle-habit",h.id,`data-date="${d}"`)).join("")}</div>`).join("")||addButton("Thói quen","habit")}</section>
    </div>
    <div class="shortcuts">${[["vision","Tầm nhìn"],["goals","Mục tiêu"],["map","Bản đồ"],["tasks","Công việc"],["habits","Thói quen"],["summary","Tổng quan"]].map(([id,label])=>`<a class="card" href="#${id}">${plannerIcon(id)}${label}</a>`).join("")}</div>
    <div class="trio">
      <section class="card"><h3>Tuần này</h3><p class="quiet">${dateRange(dates)}</p><p>${weekly.filter(t=>t.done).length} / ${weekly.length} việc hoàn thành</p>${progress(weekly.filter(t=>t.done).length,weekly.length,"Công việc trong tuần")}</section>
      <section class="card"><h3>Nhịp thói quen</h3><div class="row">${ring(habitsCount(dates),7*state.habits.length)}${miniBars(counts,days)}</div></section>
      ${sessionCard(true)}
    </div>${state.showExamples?`<div class="sample">Dữ liệu mẫu. ${button("Ẩn ghi chú","dismiss")}</div>`:""}`;
}
function areaFor(goal) {
  return goal.area || (lifeAreas.includes(goal.category)?goal.category:"Sự nghiệp");
}
function visionScreen() {
  const sectors=lifeAreas.map((name,index)=>{
    const relevant=state.goals.filter(g=>areaFor(g)===name);
    return {name,index,relevant,done:relevant.filter(completedGoal).length};
  });
  const colorStops=areaColors.map((c,i)=>c+" "+i*36+"deg "+((i+1)*36-1)+"deg, #fff "+((i+1)*36-1)+"deg "+(i+1)*36+"deg").join(",");
  const photoStrip=state.vision.map((v,i)=>`<button class="memory" data-command="edit" data-kind="vision" data-id="${text(v.id)}" aria-label="Sửa thẻ ${text(v.title)}">
      ${v.photo==="assets/hero.jpg"?'<i class="book-photo"></i>':safePhoto(v.photo)?`<img alt="" src="${text(v.photo)}">`:imageTile((i+4)%12)}<span>${text(v.title)}</span></button>`).join("");
  return `<div class="grid vision-top"><div class="stack">
    <section class="card theme"><small>MY YEAR　 /　 2027</small><h1>${text(state.theme||"Bình yên")}</h1><p>${text(state.motto||"Mỗi ngày một chút, theo cách của mình.")}</p>${button("Chỉnh chủ đề","settings")}</section>
    <section class="card letter"><small>A LETTER TO MYSELF</small><h2>Gửi mình,</h2><p>${text(state.letter||"Điều gì mình muốn nhớ vào cuối năm nay?")}</p>${button("Viết cho mình","settings")}</section></div>
    <section class="card"><div class="section-head"><h2>Vision Board</h2>${addButton("Thêm ảnh","vision")}</div><div class="memory-grid">${photoStrip}</div></section></div>
    <div class="chapter"><h2>Areas of life</h2><div class="line"></div><span>10 lĩnh vực</span></div>
    <section class="card wheel-card"><div><h2>Bánh xe mục tiêu</h2><div class="sectors">${sectors.map(s=>`<button data-command="area" data-id="${s.index}"><i style="background:${areaColors[s.index]}"></i>${s.name}<strong>${s.done}/${s.relevant.length}</strong></button>`).join("")}</div></div>
      <div class="wheel" style="background:conic-gradient(${colorStops})"><span>${state.goals.filter(completedGoal).length} / ${state.goals.length}</span></div></section>
    <div class="chapter"><h2>Mười lĩnh vực</h2><div class="line"></div></div>
    <div class="grid areas">${sectors.map(({name,index,relevant})=>`<section class="card" id="area-${index}">
      <div class="section-head"><h2>${name}</h2>${button("+ Mục tiêu","area-goal",index)}</div>
      <div class="mosaic">${[0,2,4,7].map(n=>imageTile((areaPhotos[index]+n)%12)).join("")}</div>
      ${relevant.map(g=>`<div class="row area-goal"><span>${text(g.title)}</span>${editButton("goal",g.id,completedGoal(g)?"Đã đạt":"Sửa",g.title)}</div>`).join("")||'<p class="quiet">Chưa đặt mục tiêu.</p>'}</section>`).join("")}</div>`;
}
function planScreen() {
  const complete=state.goals.filter(completedGoal).length;
  const allSteps=state.goals.flatMap(g=>g.steps);
  const goalCards=state.goals.map((goal,index)=>{
    const done=goal.steps.filter(s=>s.done).length;
    return `<article class="card plan-row"><div class="goal-image">${imageTile(areaPhotos[lifeAreas.indexOf(areaFor(goal))]??index%12)}<span class="tag">${text(goal.category||areaFor(goal))}</span></div>
    <div><div class="row"><small>${completedGoal(goal)?"ĐÃ ĐẠT":"ĐANG LÀM"}</small>${editButton("goal",goal.id,"Sửa",goal.title)}</div>
      <h2>${text(goal.title)}</h2><p class="quiet">${text(goal.note)}</p>
      ${progress(done,goal.steps.length,"Tiến độ các mốc")}${goal.due?`<small>Hạn ${short(goal.due)}</small>`:""}</div>
    <div><small>ACTION STEPS</small><ul class="items">${goal.steps.map(step=>`<li class="${step.done?"done":""}">${checkButton(step.title,step.done,"toggle-step",step.id,`data-parent="${text(goal.id)}"`)}<div class="item-content item-title">${text(step.title)}</div>${editButton("step",step.id,"Sửa",step.title,`data-parent="${text(goal.id)}"`)}</li>`).join("")}</ul>
    ${button("+ Thêm bước","edit","",`data-kind="step" data-parent="${text(goal.id)}"`)}</div></article>`;
  }).join("");
  return `<div class="grid"><section class="card plan-cover"><div><small>MY YEAR　/　2027</small><h1>My Goals</h1>${addButton("Thêm mục tiêu","goal")}</div>${imageTile(8)}</section>
    <section class="card"><h2>Hành trình năm nay</h2><div class="trio compact">${stat(state.goals.length,"Mục tiêu")}${stat(complete,"Đã đạt")}${stat(allSteps.filter(s=>s.done).length+"/"+allSteps.length,"Bước đã xong")}</div></section></div>
    <div class="chapter"><small>ACTION PLAN</small><h2>Từng bước một</h2><div class="line"></div></div>
    <div class="filters card">${[["goals","Mục tiêu"],["tasks","Tất cả việc"],["quarter","Theo quý"]].map(([id,label])=>button(label,"goal-mode",id,`aria-pressed="${goalMode===id}"`)).join("")}</div>
    <div class="stack">${goalMode==="goals"?goalCards||'<p>Thêm mục tiêu đầu tiên.</p>':goalMode==="tasks"?`<section class="card">${taskList(state.tasks)}</section>`:[1,2,3,4].map(n=>`<section class="card"><h2>Quý ${n}</h2>${taskList(state.tasks.filter(task=>quarter(task.date)===n))}</section>`).join("")}</div>`;
}
function quarter(date) {
  return date?Math.ceil(Number(date.slice(5,7))/3):0;
}
function taskScreen() {
  const modes=[["all","Tất cả việc","All Tasks"],["day","Ngày","Daily Plan"],["week","Tuần","Weekly Plan"],["month","Tháng","Monthly Plan"]];
  const focus=taskDate||selectedDate;
  const start=monday(focus);
  const search=taskQuery.toLocaleLowerCase("vi");
  const tasks=state.tasks.filter(t=>{
    if(actionMode==="day"&&t.date!==focus) return false;
    if(actionMode==="week"&&(!t.date||t.date<start||t.date>offsetDate(start,6))) return false;
    if(actionMode==="month"&&(!t.date||!t.date.startsWith(focus.slice(0,7)))) return false;
    if(taskStatus==="late"&&(t.done||!t.date||t.date>=localDay())) return false;
    if(taskStatus==="unscheduled"&&(t.done||t.date)) return false;
    if(taskStatus==="open"&&t.done) return false;
    if(taskStatus==="done"&&!t.done) return false;
    if(taskGroup&&t.goalId!==taskGroup) return false;
    if(taskQuarter&&quarter(t.date)!==Number(taskQuarter)) return false;
    if(search&&!t.title.toLocaleLowerCase("vi").includes(search)) return false;
    return true;
  });
  const before=openTasks(state.tasks).filter(t=>t.date && t.date<localDay());
  const now=openTasks(state.tasks).filter(t=>t.date===localDay());
  const later=openTasks(state.tasks).filter(t=>!t.date);
  const heading=actionMode==="all"?"Task Library":actionMode==="week"?dateRange(days.map((_,index)=>offsetDate(start,index))):actionMode==="month"?monthLabel.format(calendarDate(focus)):fullDate.format(calendarDate(focus));
  return `<div class="action-top"><section class="card player">${disc()}<div><small>KẾ HOẠCH</small><h1>${modes.find(m=>m[0]===actionMode)[2]}</h1><span>${tasks.length} công việc</span></div></section>
    <section class="card"><h2>Việc tiếp theo</h2>${openTasks(tasks).slice(0,3).map(t=>`<p class="mini-task">${checkButton(t.title,t.done,"toggle-task",t.id)}${text(t.title)}</p>`).join("")||'<p class="quiet">Không còn việc cần làm.</p>'}</section>
    <section class="card center"><small>TIẾN ĐỘ</small>${ring(tasks.filter(t=>t.done).length,tasks.length)}</section></div>
    <div class="trio task-filters">${[["late","Quá hạn",before],["today","Cần làm hôm nay",now],["unscheduled","Chưa xếp lịch",later]].map(([id,name,entries])=>button(name+"　"+entries.length,"task-filter",id)).join("")}</div>
    <div class="card filters">${modes.map(([id,label])=>button(label,"task-mode",id,`aria-pressed="${actionMode===id}"`)).join("")}${button("Xóa bộ lọc","task-clear")}${addButton("Thêm việc","task")}</div>
    <section class="card"><div class="section-head"><h2>${text(heading)}</h2>
    <input id="task-date" aria-label="Chọn ngày" type="date" value="${text(focus)}"></div>
    <div class="filters"><input id="search-task" placeholder="Tìm việc…" aria-label="Tìm việc" value="${text(taskQuery)}">
    ${selectFilter("status","Trạng thái",[["all","Mọi trạng thái"],["open","Chưa làm"],["done","Đã làm"],["late","Quá hạn"],["unscheduled","Chưa xếp lịch"]],taskStatus)}
    ${selectFilter("group","Mục tiêu",[["","Mọi mục tiêu"],...state.goals.map(g=>[g.id,g.title])],taskGroup)}
    ${selectFilter("quarter","Quý",[["","Cả năm"],...[1,2,3,4].map(n=>[String(n),"Quý "+n])],taskQuarter)}</div>
    <div id="filtered-tasks">${taskList(tasks)}</div></section>`;
}
function selectFilter(id,label,options,selected) {
  return `<select id="${id}" aria-label="${label}">${options.map(([value,name])=>`<option value="${text(value)}" ${selected===value?"selected":""}>${text(name)}</option>`).join("")}</select>`;
}
function habitsHeader() {
  const dates=weekKeys();
  const count=habitsCount(dates);
  const elapsed=dates.filter(d=>d<=plannerDate() && d.startsWith("2027-"));
  const tracked=elapsed.length?elapsed:dates;
  const total=state.habits.length*tracked.length;
  const done=habitsCount(tracked);
  return `<div class="ritual-head"><div class="card forest">${imageTile(5)}<div><small>LITTLE BY LITTLE</small><h1>Daily Rituals</h1><p>${dateRange(dates)}</p></div>${ring(done,total,done+" / "+total+" lượt")}</div>
  <section class="card"><small>${count} LƯỢT TRONG TUẦN</small>${miniBars(dates.map(date=>habitsCount([date])),days)}</section></div>`;
}
function dashboardScreen() {
  return `<section class="card dash-title">${imageTile(10)}<div><small>BREATHE　/　MY YEAR</small><h1>Tổng quan</h1><p>Mỗi ngày một chút, theo cách của mình.</p></div><strong>2027</strong></section>${studio()}${summaryView()}${annualReport(2027)}`;
}
function settings() {
  const settingsDialog=document.getElementById("preferences");
  const accountSection=hosted?`<hr style="border:none;border-top:1px solid #d8e3d9;margin:14px 0">
  <h3>Tài khoản &amp; Sao lưu</h3>
  <details style="margin:8px 0">
    <summary style="cursor:pointer;font-weight:500">Đổi mật khẩu</summary>
    <div id="pw-change-box" class="sheet-fields" style="margin-top:8px">
      <label>Mật khẩu hiện tại<input type="password" id="pw-current" autocomplete="current-password"></label>
      <label>Mật khẩu mới (12–128 ký tự)<input type="password" id="pw-new" minlength="12" maxlength="128" autocomplete="new-password"></label>
      <p class="form-error" id="pw-msg" role="alert"></p>
      <button type="button" class="btn" id="pw-submit">Cập nhật mật khẩu</button>
    </div>
  </details>
  <div class="flow-actions">
    <button type="button" class="btn" id="export-backup">Tải bản sao lưu (.json)</button>
    <button type="button" class="btn danger" id="logout-all-btn">Đăng xuất mọi thiết bị</button>
  </div>`:"";
  settingsDialog.innerHTML=`<div class="row"><h2 id="settings-title">Thiết lập</h2>${button("Đóng","close-settings")}</div>
  <form class="form"><div class="sheet-fields">${field("Tên hiển thị","displayName",state.displayName||"")}${field("Chủ đề năm","theme",state.theme||"Bình yên")}${field("Lời nhắc mỗi ngày","motto",state.motto||"Mỗi ngày một chút, theo cách của mình.")}
  <label>Thư gửi mình<textarea rows="4" maxlength="2000" name="letter">${text(state.letter)}</textarea></label>
  <label><span><input type="checkbox" name="intro" ${state.intro===false?"":"checked"}> Phát intro khi mở trang chủ</span></label>
  <small>${hosted?"Lưu riêng theo ID trên máy chủ.":"Dữ liệu lưu trong trình duyệt này."}</small>${accountSection}</div><div class="tools"><button class="btn primary">Lưu thiết lập</button></div></form>`;
  settingsDialog.querySelector("form").onsubmit=event=>{
    event.preventDefault();
    const data=new FormData(event.target);
    if(update(next=>{
      for(const name of ["displayName","motto","letter","theme"]) next[name]=data.get(name).trim();
      next.intro=data.has("intro");
    })) settingsDialog.close();
  };
  if(hosted){
    settingsDialog.querySelector("#pw-submit")?.addEventListener("click",async()=>{
      const cur=settingsDialog.querySelector("#pw-current").value;
      const nextPw=settingsDialog.querySelector("#pw-new").value;
      const msg=settingsDialog.querySelector("#pw-msg");
      const btn=settingsDialog.querySelector("#pw-submit");
      msg.textContent="";
      if(!cur||nextPw.length<12){msg.textContent="Nhập mật khẩu hiện tại và mật khẩu mới ít nhất 12 ký tự.";return}
      btn.disabled=true;
      try{
        await api("change-password",{currentPassword:cur,newPassword:nextPw});
        settingsDialog.querySelector("#pw-current").value="";
        settingsDialog.querySelector("#pw-new").value="";
        alertToast("Đã đổi mật khẩu và đăng xuất các thiết bị khác.");
      }catch(ex){msg.textContent=ex.message}
      finally{btn.disabled=false}
    });
    settingsDialog.querySelector("#export-backup")?.addEventListener("click",async()=>{
      try{
        const resp=await fetch("/api/export",{cache:"no-store"});
        if(!resp.ok)throw Error("Không tải được bản sao lưu.");
        const blob=await resp.blob();
        const url=URL.createObjectURL(blob);
        const a=document.createElement("a");
        a.href=url;a.download=`breathe-backup-${currentUser?.username||"user"}.json`;
        a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
        alertToast("Đã tải bản sao lưu JSON.");
      }catch(ex){alertToast(ex.message)}
    });
    settingsDialog.querySelector("#logout-all-btn")?.addEventListener("click",async()=>{
      if(!window.confirm("Đăng xuất khỏi tất cả thiết bị và tab đang mở?"))return;
      try{await api("logout-all",{});location.replace(location.pathname)}catch(ex){alertToast(ex.message)}
    });
  }
  settingsDialog.showModal();
}
function initGreen() {
  Object.assign(commands,{
    settings, "close-settings":()=>document.getElementById("preferences").close(),
    replay:playIntro, skip:()=>document.getElementById("opening").close(),

    area:target=>document.getElementById("area-"+target.dataset.id)?.scrollIntoView({block:"center"}),
    "area-goal":target=>{showEditor("goal");editor.querySelector('[name="area"]').value=lifeAreas[Number(target.dataset.id)]},
    "goal-mode":target=>{goalMode=target.dataset.id;render()},
    "task-mode":target=>{actionMode=target.dataset.id;taskStatus="all";render()},
    "task-filter":target=>{
      const filter=target.dataset.id;
      taskDate=localDay();
      taskGroup=taskQuarter=taskQuery="";
      taskStatus=filter==="today"?"open":filter;
      actionMode=filter==="today"?"day":"all";
      render();
    },
    "task-clear":()=>{
      actionMode="all";
      taskStatus="all";
      taskDate="";
      taskGroup="";
      taskQuarter="";
      taskQuery="";
      render();
    }
  });
  main.addEventListener("input",event=>{
    if(event.target.id!=="search-task") return;
    const pos=event.target.selectionStart;
    taskQuery=event.target.value;
    render();
    const search=document.getElementById("search-task");
    search.focus({preventScroll:true});
    search.setSelectionRange(pos,pos);
  });
  render();
  if(route()==="today" && state.intro!==false && !location.search?.includes("state=")) playIntro();
}

