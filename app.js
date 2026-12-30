"use strict";

const main = document.querySelector("#main");
const editor = document.querySelector("#editor");
const toast = document.querySelector("#toast");
const storageKey = "nhip-2027-v1";
const fullDate = new Intl.DateTimeFormat("vi-VN", {dateStyle:"full"});
const shortDate = new Intl.DateTimeFormat("vi-VN", {day:"2-digit",month:"2-digit"});
const monthLabel = new Intl.DateTimeFormat("vi-VN", {month:"long",year:"numeric"});
const days = ["T2","T3","T4","T5","T6","T7","CN"];
const moods = ["Nhiều năng lượng","Bình yên","Bình thường","Hơi mệt","Quá tải"];
const stageLabels = {seed:"Hạt giống",sprout:"Mầm non",bud:"Nụ hoa",bloom:"Nở rộ"};
const routes = {
  today:["Hôm nay","Thêm việc","task"], vision:["Bảng tầm nhìn","Thêm thẻ","vision"],
  goals:["Mục tiêu","Thêm mục tiêu","goal"], map:["Bản đồ","Thêm mục tiêu","goal"], tasks:["Công việc","Thêm việc","task"],
  habits:["Thói quen","Thêm thói quen","habit"], summary:["Tổng kết"]
};

function dateKey(date) {
  return [date.getFullYear(),date.getMonth()+1,date.getDate()].map(value=>String(value).padStart(2,"0")).join("-");
}
function calendarDate(key) {
  const [year,month,day] = key.split("-").map(Number);
  return new Date(year,month-1,day,12);
}
function offsetDate(key, offset) {
  const date = calendarDate(key);
  date.setDate(date.getDate()+offset);
  return dateKey(date);
}
function monday(key) {
  return offsetDate(key,-((calendarDate(key).getDay()+6)%7));
}
function plannerDate() {
  return localDay();
}
function text(value="") {
  return String(value ?? "").replace(/[&<>"']/g,character=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[character]));
}
function uid() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
function seed(){return blankState()}
function loadState() {
  if(hosted)return blankState();
  try {
    const stored = localStorage.getItem(storageKey);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (["vision","goals","tasks","habits"].every(key=>Array.isArray(parsed[key])) && parsed.moods) return parsed;
    }
  } catch {
    return seed();
  }
  return seed();
}

let state = loadState();
let selectedDate = plannerDate();
let week = monday(selectedDate);
let moodDate = selectedDate;
let taskStatus = "all";
let taskDate = "";
let toastTimer;
let previousFocus;
let editing;
let flowerPulse = null;
let renderedPage = null;

function alertToast(message) {
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>{toast.hidden=true},3800);
}
function save(next) {
  try {
    if(!hosted)localStorage.setItem(storageKey,JSON.stringify(next));
  } catch {
    alertToast("Trình duyệt không thể lưu. Nếu ảnh quá lớn, hãy thử ảnh nhẹ hơn.");
    return false;
  }
  state = next;
  if(hosted)queueSync();
  render();
  return true;
}
function update(change) {
  const next = structuredClone(state);
  change(next);
  return save(next);
}
function route() {
  const page = location.hash.slice(1);
  return Object.hasOwn(routes,page) ? page : "today";
}
function button(label, command, id="", properties="") {
  return `<button type="button" class="btn" data-command="${command}" data-id="${text(id)}" ${properties}>${text(label)}</button>`;
}
function addButton(label,kind) {
  return `<button type="button" class="btn primary" data-command="edit" data-kind="${kind}">+ ${label}</button>`;
}
function editButton(kind,id,label="Sửa",context="",extra="") {
  const name = {vision:"thẻ tầm nhìn",goal:"mục tiêu",task:"công việc",habit:"thói quen",step:"bước"}[kind] || kind;
  const aria = context ? `${label} ${name}: ${context}` : `${label} ${name}`;
  return button(label,"edit",id,`data-kind="${kind}" aria-label="${text(aria)}"${extra?` ${extra}`:""}`);
}
function checkButton(label,active,command,id,extra="") {
  return `<button type="button" class="check" data-command="${command}" data-id="${text(id)}" ${extra} aria-label="${text(label)}" aria-pressed="${Boolean(active)}">${active?"✓":""}</button>`;
}
function stat(value,label) {
  return `<article class="card stat"><strong class="big">${text(value)}</strong><span class="quiet">${label}</span></article>`;
}
function progress(value, total, label) {
  const summary = total ? `${value}/${total}` : "Chưa có dữ liệu";
  return `<progress class="progress" max="${total||1}" value="${value}" aria-label="${text(label)}"></progress><p class="quiet">${summary}</p>`;
}
function taskList(tasks) {
  if (!tasks.length) return '<p class="empty">Chưa có việc trong danh sách này.</p>';
  return `<ul class="items">${tasks.map(task=>{
    const goal = state.goals.find(item=>item.id===task.goalId);
    const subtitle = [task.date && shortDate.format(calendarDate(task.date)),goal?.title].filter(Boolean).join(" · ");
    return `<li class="${task.done?"done":""}">${checkButton(task.title,task.done,"toggle-task",task.id)}
      <div class="item-content"><div class="item-title">${text(task.title)}</div>${subtitle?`<div class="meta">${text(subtitle)}</div>`:""}</div>${startOne(task)}${editButton("task",task.id,"Sửa",task.title)}</li>`;
  }).join("")}</ul>`;
}
function habitsCount(dates) {
  return state.habits.reduce((sum,habit)=>sum+dates.filter(date=>habit.dates[date]).length,0);
}
function safePhoto(photo) {
  return photo === "assets/hero.jpg" || /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photo??"");
}
function weekKeys() {
  return days.map((_,index)=>offsetDate(week,index));
}
function habitStage(count) {
  if (count === 0) return "seed";
  if (count <= 2) return "sprout";
  if (count <= 4) return "bud";
  return "bloom";
}
function habitStreak(habit, dates) {
  let last = dates.length-1;
  while (last >= 0 && !habit.dates[dates[last]]) last--;
  if (last < 0) return 0;
  let streak = 0;
  let cursor = dates[last];
  while (streak < 3660 && habit.dates[cursor]) {
    streak++;
    cursor = offsetDate(cursor, -1);
  }
  return streak;
}
function gardenView(dates) {
  if (!state.habits.length) return `<section class="card garden" aria-labelledby="garden-title">
    <div class="section-head"><h2 id="garden-title">Vườn thói quen</h2></div>
    <p class="empty">Thêm thói quen đầu tiên để gieo những mầm đầu tiên.</p></section>`;
  const range = `${shortDate.format(calendarDate(dates[0]))} – ${shortDate.format(calendarDate(dates[6]))}`;
  return `<section class="card garden" aria-labelledby="garden-title">
    <div class="section-head"><div><h2 id="garden-title">Vườn thói quen</h2><p class="quiet">${range} · Mỗi lần đánh dấu, hoa sẽ lớn thêm.</p></div><span class="tag">${state.habits.length} thói quen</span></div>
    <div class="garden-grid">${state.habits.map((habit,index)=>{
      const count = dates.filter(date=>habit.dates[date]).length;
      const streak = habitStreak(habit,dates);
      const stage = habitStage(count);
      return `<article class="habit-card">${`<div class="botanical ${flowerPulse===habit.id?"pulse":""}" style="--pos:${index%6*20}%;--grow:${.66+count*.048};--sat:${.5+count*.14}" aria-hidden="true"></div>`}
        <div class="habit-info">
          <div class="habit-head"><h3>${text(habit.title)}</h3>${editButton("habit",habit.id,"Sửa",habit.title)}</div>
          <div class="habit-stats"><strong>${count}/7</strong><span class="quiet">${streak} ngày liên tiếp</span></div>
          <div class="habit-bar" aria-hidden="true"><span style="width:${Math.round(count/7*100)}%"></span></div>
          <p class="quiet habit-stage">${stageLabels[stage]}</p>
        </div>
      </article>`;
    }).join("")}</div>
  </section>`;
}
function moodTone(value) {
  const index = moods.indexOf(value);
  return index >= 0 ? `mood-${index}` : "";
}
function moodLegend() {
  return `<div class="mood-legend" role="group" aria-label="Chú giải màu cảm xúc">${moods.map((mood,index)=>`<span><i class="mood-swatch mood-${index}" aria-hidden="true"></i>${text(mood)}</span>`).join("")}</div>`;
}
function monthCalendar() {
  const focus = calendarDate(moodDate);
  const year = focus.getFullYear();
  const month = focus.getMonth();
  const first = new Date(year,month,1,12);
  const total = new Date(year,month+1,0,12).getDate();
  const lead = (first.getDay()+6)%7;
  const cells = [];
  for (let blank = 0; blank < lead; blank++) cells.push('<span class="calendar-blank" aria-hidden="true"></span>');
  for (let day = 1; day <= total; day++) {
    const date = new Date(year,month,day,12);
    const key = dateKey(date);
    const mood = state.moods[key];
    const tone = moodTone(mood);
    const selected = key === moodDate;
    cells.push(`<button type="button" class="calendar-day${tone?` ${tone}`:""}${selected?" is-selected":""}" data-command="mood-pick" data-date="${key}" aria-pressed="${selected}" aria-label="${text(`${fullDate.format(date)}${mood?` · ${mood}`:" · chưa ghi cảm xúc"}`)}">${day}</button>`);
  }
  return `<div class="mood-calendar">
    <div class="calendar-head">${button("‹ Tháng trước","mood-prev")}<strong aria-live="polite">${text(monthLabel.format(first))}</strong>${button("Tháng sau ›","mood-next")}</div>
    <div class="calendar-weekdays" aria-hidden="true">${days.map(day=>`<span>${day}</span>`).join("")}</div>
    <div class="calendar-grid" role="group" aria-label="Chọn ngày để ghi cảm xúc">${cells.join("")}</div>
  </div>`;
}
function habitsView() {
  const dates = weekKeys();
  const pickedMood = state.moods[moodDate];
  return `${habitsHeader()}<div class="habit-tools card">${addButton("Thói quen","habit")}${button("Tuần trước","week-prev")}
    <strong>${shortDate.format(calendarDate(dates[0]))} – ${shortDate.format(calendarDate(dates[6]))}</strong>
    ${button("Tuần sau","week-next")}${button("Về tuần hiện tại","week-reset")}</div>
    <div class="stack">
      <section class="card"><h2>Nhịp thói quen</h2>
        ${state.habits.length?`<div class="table-scroll"><table class="habits-table">
        <thead><tr><th scope="col">Thói quen</th>${dates.map((date,index)=>`<th scope="col">${days[index]}<br><span class="quiet">${shortDate.format(calendarDate(date))}</span></th>`).join("")}<th scope="col">Sửa</th></tr></thead>
        <tbody>${state.habits.map(habit=>`<tr><th scope="row">${text(habit.title)}</th>
          ${dates.map(date=>`<td>${checkButton(`${habit.title} · ${shortDate.format(calendarDate(date))}`,habit.dates[date],"toggle-habit",habit.id,`data-date="${date}"`)}</td>`).join("")}
          <td>${editButton("habit",habit.id,"Sửa",habit.title)}</td></tr>`).join("")}</tbody>
        </table></div>`:'<p class="empty">Thêm thói quen đầu tiên để bắt đầu theo dõi.</p>'}
      </section>
      ${gardenView(dates)}
      <section class="card mood-layout">${monthCalendar()}<div><div class="section-head"><div><h2>Hôm nay của bạn mang màu gì?</h2><p class="quiet">Chọn một ngày trong tháng, rồi ghi cảm xúc bên dưới.</p></div><label>Ngày ghi nhận <input id="mood-date" type="date" value="${text(moodDate)}"></label></div>
        ${moodLegend()}
        <p class="quiet mood-picked">Đang chọn: <strong>${fullDate.format(calendarDate(moodDate))}</strong>${pickedMood?` · ${text(pickedMood)}`:""}</p>
        <div class="spectrum"></div><div class="mood">${moods.map(mood=>button(mood,"mood",mood,`aria-pressed="${state.moods[moodDate]===mood}"`)).join("")}</div></div>
      </section>
    </div>`;
}
function summaryView() {
  const yearTasks = state.tasks.filter(task=>task.date.startsWith("2027-"));
  const doneTasks = yearTasks.filter(task=>task.done).length;
  const completeGoals = state.goals.filter(goal=>goal.steps.length && goal.steps.every(step=>step.done)).length;
  const habitDates = weekKeys();
  const habitDone = habitsCount(habitDates);
  const moodsLogged = Object.entries(state.moods).filter(([date])=>date.startsWith("2027-"));
  return `<div class="stats">${stat(`${completeGoals}/${state.goals.length}`,"Mục tiêu hoàn thành")}${stat(`${doneTasks}/${yearTasks.length}`,"Việc xong trong năm")}${stat(moodsLogged.length,"Ngày ghi cảm xúc")}</div>
    <div class="grid">
      <section class="card stack"><h2>Tiến độ theo mục tiêu</h2>${state.goals.length?state.goals.map(goal=>`<div><strong>${text(goal.title)}</strong>${progress(goal.steps.filter(step=>step.done).length,goal.steps.length,goal.title)}</div>`).join(""):'<p class="empty">Chưa có dữ liệu.</p>'}</section>
      <section class="card stack"><h2>Nhịp thói quen theo tuần</h2><p class="quiet">${shortDate.format(calendarDate(habitDates[0]))} – ${shortDate.format(calendarDate(habitDates[6]))}</p>
        <div>${progress(habitDone,state.habits.length*7,"Tổng số lượt đánh dấu trong tuần")}</div>
        <h2>Cảm xúc trong năm</h2>
        ${moodsLogged.length?moods.map(mood=>`<div><strong>${mood}</strong>${progress(moodsLogged.filter(([,value])=>value===mood).length,moodsLogged.length,mood)}</div>`).join(""):'<p class="empty">Chưa có ngày ghi cảm xúc.</p>'}
      </section>
    </div>`;
}
const views = {today:homeScreen,vision:visionScreen,goals:planScreen,map:mapScreen,tasks:taskScreen,habits:habitsView,summary:dashboardScreen};

function render() {
  const page = route();
  const lastNav = document.querySelector("nav [aria-current]")?.getBoundingClientRect?.();
  const prevPage = renderedPage;

  document.querySelectorAll("nav a").forEach(link=>{
    if (link.hash===`#${page}`) link.setAttribute("aria-current","page");
    else link.removeAttribute("aria-current");
  });
  const entering = renderedPage !== page;
  renderedPage = page;
  if (prevPage === "map" && page !== "map" && typeof unmountMapView === "function") unmountMapView();
  document.title = page === "today"
    ? "Breathe · Không gian tập trung & Sổ kế hoạch 2027"
    : `${routes[page][0]} · Breathe · My 2027`;
  main.classList.remove("arriving");
  main.dataset.page=page;
  main.classList.toggle("is-entering", entering);
  document.getElementById("greeting").textContent = [state.displayName || "Breathe",fullDate.format(calendarDate(selectedDate))].join("   ·   ");
  if (!entering && page === "map" && main.querySelector("#breathe-map-app") && typeof refreshMapView === "function") {
    refreshMapView();
    return;
  }
  const oldDials=entering?[]:[...main.querySelectorAll(".dial")].map(el=>el.style.getPropertyValue("--amount"));
  const previousCover = page==="today" && !entering ? main.querySelector(".cover") : null;
  const markup=views[page]();
  let retainedCover=false;
  if(previousCover && previousCover.parentNode===main && main.firstElementChild===previousCover){
    // Leave the cover connected so its CSS animations keep their current times.
    const fresh=document.createElement("template");
    fresh.innerHTML=markup;
    const nextCover=fresh.content.querySelector(".cover");
    if(nextCover && previousCover.querySelector(".cover-title p")?.textContent===nextCover.querySelector(".cover-title p")?.textContent){
      nextCover.remove();
      while(previousCover.nextSibling)previousCover.nextSibling.remove();
      main.append(fresh.content);
      retainedCover=true;
    }
  }
  if(!retainedCover)main.innerHTML=markup;
  if(page==="map" && typeof mountMapView === "function") mountMapView(main);
  motionAfterRender(main,entering,page);
  if(entering) {
    animateNav(lastNav);
    runDetails(main);
  } else animateChange(main,oldDials);
  if(page==="today" && !retainedCover) attachCover(main.querySelector(".cover"));
  flowerPulse = null;
}

const groups = {vision:"vision",goal:"goals",task:"tasks",habit:"habits"};
const names = {vision:"thẻ tầm nhìn",goal:"mục tiêu",task:"công việc",habit:"thói quen",step:"mốc"};
function records(data,kind,parent) {
  return kind==="step" ? data.goals.find(goal=>goal.id===parent)?.steps : data[groups[kind]];
}
function field(label,name,value="",type="text",required=false) {
  return `<label>${label}<input name="${name}" type="${type}" value="${text(value)}" ${required?"required":""} ${type==="text"?'maxlength="140"':""}></label>`;
}
function noteField(value) {
  return `<label>Ghi chú<textarea name="note" maxlength="500" rows="2">${text(value)}</textarea></label>`;
}
function showEditor(kind,id,parent) {
  const item = records(state,kind,parent)?.find(record=>record.id===id);
  const values = item || {};
  previousFocus = document.activeElement;
  editing = {kind,id,parent,item};
  let fields = field("Tên "+names[kind],"title",values.title,"text",true);
  if (kind==="goal" || kind==="vision") fields += field("Nhóm","category",values.category);
  if (kind==="goal") fields +=
    `<label>Lĩnh vực<select name="area">${lifeAreas.map(name=>`<option ${areaFor(values)===name?"selected":""}>${name}</option>`).join("")}</select></label>`;
  if (kind==="goal") fields += field("Hạn hoàn thành","due",values.due,"date");
  if (kind==="goal"||kind==="vision") fields+=noteField(values.note);
  if (kind==="vision") fields += `<label>Ảnh (tùy chọn)<input name="photo" type="file" accept="image/*"></label>
    ${values.photo?'<label class="row"><span>Bỏ ảnh đang dùng</span><input style="width:20px;min-height:20px" name="removePhoto" type="checkbox"></label>':""}`;
  if (kind==="task") fields += field("Ngày (bỏ trống nếu chưa xếp lịch)","date",values.date??(route()==="tasks" && taskDate || selectedDate),"date") +
    field("Giờ nhắc khi có ngày · Việt Nam","reminderTime",values.reminderTime||(item?"09:00":state.profile?.focusTime||"09:00"),"time",true) +
    `<label>Mục tiêu liên quan<select name="goalId"><option value="">Không gắn mục tiêu</option>${state.goals.map(goal=>`<option value="${text(goal.id)}" ${goal.id===values.goalId?"selected":""}>${text(goal.title)}</option>`).join("")}</select></label>`;
  editor.innerHTML = `<div class="row"><span aria-hidden="true" class="aim">◎</span><h2 id="form-title">${item?"Sửa":"Thêm"} ${names[kind]}</h2><button type="button" class="btn cross" aria-label="Đóng" data-command="close-editor">×</button></div>
    <form class="form"><div class="sheet-fields">${fields}</div><div class="tools"><p class="form-error" role="alert"></p>${item?'<button class="btn danger" data-command="delete" type="button">Xóa</button>':""}
    <button type="button" class="btn" data-command="close-editor">Hủy</button><button class="btn primary" type="submit">Lưu ${names[kind]}</button></div></form>`;
  editor.showModal();
  editor.querySelector('input[name="title"]').focus();
}

function resizedPhoto(file) {
  if (!file.type.startsWith("image/") || file.size > 12*1024*1024) throw new Error("Chọn ảnh dưới 12 MB.");
  return new Promise((resolve,reject)=>{
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = ()=>{
      try {
        const scale = Math.min(1,1000/Math.max(image.naturalWidth,image.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1,Math.round(image.naturalWidth*scale));
        canvas.height = Math.max(1,Math.round(image.naturalHeight*scale));
        const context = canvas.getContext("2d");
        context.fillStyle = "#fffdf7";
        context.fillRect(0,0,canvas.width,canvas.height);
        context.drawImage(image,0,0,canvas.width,canvas.height);
        resolve(canvas.toDataURL("image/jpeg",.82));
      } catch {
        reject(new Error("Không thể xử lý ảnh này."));
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    image.onerror = ()=>{
      URL.revokeObjectURL(url);
      reject(new Error("Không thể đọc ảnh này."));
    };
    image.src = url;
  });
}

editor.addEventListener("submit",async event=>{
  event.preventDefault();
  const form = event.target;
  const data = new FormData(form);
  const error = form.querySelector(".form-error");
  const {kind,id,parent,item} = editing;
  const title = data.get("title").trim();
  if (!title) { error.textContent="Hãy nhập tên."; return; }
  const confirmButton = form.querySelector('[type="submit"]');
  confirmButton.disabled = true;
  try {
    const record = {...item,id:id||uid(),title};
    if (kind==="vision" || kind==="goal") {
      record.category = data.get("category").trim();
      record.note = data.get("note").trim();
    }
    if (kind==="goal") { record.area=data.get("area"); record.due=data.get("due"); record.steps??=[]; }
    if (kind==="vision") {
      const file = data.get("photo");
      if (data.has("removePhoto")) delete record.photo;
      if (file.size) record.photo = await resizedPhoto(file);
    }
    if (kind==="task") {
      record.date = data.get("date");
      record.reminderTime = data.get("reminderTime")||"09:00";
      record.goalId = data.get("goalId");
      record.done ??= false;
    }
    if (kind==="step") record.done ??= false;
    if (kind==="habit") record.dates ??= {};
    if (!editor.open || editor.querySelector("form")!==form) return;
    const saved = update(next=>{
      const list = records(next,kind,parent);
      const index = list.findIndex(entry=>entry.id===record.id);
      if (index<0) list.push(record);
      else list[index]=record;
    });
    if (saved) { editor.close(); alertToast(hosted?"Đang đồng bộ…":"Đã lưu."); }
    else error.textContent="Chưa lưu được thay đổi. Dữ liệu trước đó vẫn còn.";
  } catch (issue) {
    error.textContent = issue.message;
  } finally {
    confirmButton.disabled = false;
  }
});

function deleteRecord() {
  const {kind,id,parent,item} = editing;
  if (!item || !window.confirm(`Xóa “${item.title}”?`)) return;
  if (update(next=>{
    const list = records(next,kind,parent);
    const index = list.findIndex(record=>record.id===id);
    if (index>=0) list.splice(index,1);
    if (kind==="goal") next.tasks.filter(task=>task.goalId===id).forEach(task=>{task.goalId=""});
  })) {
    editor.close();
    alertToast("Đã xóa.");
  }
}
function restoreFocus(target) {
  if (target?.isConnected) {
    target.focus();
    return;
  }
  if (target?.dataset?.command) {
    const replacement = [...main.querySelectorAll("[data-command]")].find(button=>
      ["command","id","kind","parent"].every(key=>button.dataset[key]===target.dataset[key]));
    if (replacement) {
      replacement.focus({preventScroll:true});
      return;
    }
  }
  document.querySelector(".quick button")?.focus();
}
editor.addEventListener("close",()=>restoreFocus(previousFocus));

function changeWeek(nextWeek) {
  week = nextWeek;
  if (moodDate < week || moodDate > offsetDate(week,6)) moodDate=week;
  render();
}
function shiftMonth(offset) {
  const date = calendarDate(moodDate);
  moodDate = dateKey(new Date(date.getFullYear(),date.getMonth()+offset,1,12));
  render();
}
const commands = {
  edit: target=>showEditor(target.dataset.kind,target.dataset.id,target.dataset.parent),
  delete: deleteRecord,
  "close-editor":()=>editor.close(),
  dismiss:()=>update(next=>{next.showExamples=false}),
  "week-prev":()=>changeWeek(offsetDate(week,-7)),
  "week-next":()=>changeWeek(offsetDate(week,7)),
  "week-reset":()=>{moodDate=plannerDate();changeWeek(monday(moodDate))},
  "toggle-task":target=>update(next=>{
    const task = next.tasks.find(item=>item.id===target.dataset.id);
    task.done = !task.done;
    if(task.done) task.completedAt=dateKey(new Date());
    else delete task.completedAt;
    globalThis.BreatheCoach?.sync(next,task);
  }),
  "toggle-step":target=>update(next=>{
    const step = records(next,"step",target.dataset.parent).find(item=>item.id===target.dataset.id);
    step.done = !step.done;
  }),
  "toggle-habit":target=>{
    const {id,date} = target.dataset;
    const wasChecked = Boolean(state.habits.find(item=>item.id===id)?.dates[date]);
    flowerPulse = wasChecked ? null : id;
    const saved = update(next=>{
      const habit = next.habits.find(item=>item.id===id);
      if (habit.dates[date]) delete habit.dates[date];
      else habit.dates[date]=true;
    });
    if (!saved) flowerPulse = null;
  },
  "mood-prev":()=>shiftMonth(-1),
  "mood-next":()=>shiftMonth(1),
  "mood-pick":target=>{
    if (target.dataset.date) { moodDate = target.dataset.date; render(); }
  },
  mood:target=>update(next=>{
    const mood = target.dataset.id;
    if (next.moods[moodDate]===mood) delete next.moods[moodDate];
    else next.moods[moodDate]=mood;
  })
};
document.addEventListener("click",event=>{
  const target = event.target.closest("[data-command]");
  if (!target || !Object.hasOwn(commands,target.dataset.command)) return;
  commands[target.dataset.command](target);
  if (target.isConnected || editor.open) return;
  const replacement = [...main.querySelectorAll("[data-command]")].find(button=>
    ["command","id","date","parent","kind"].every(key=>button.dataset[key]===target.dataset[key]));
  if (target.classList.contains("check") && replacement?.getAttribute("aria-pressed")==="true") replacement.classList.add("is-fresh");
  replacement?.focus({preventScroll:true});
  if(replacement) finishMark(replacement);
});
main.addEventListener("change",event=>{
  const {id,value} = event.target;
  if(id==="flow-task")return;
  if (id==="status") taskStatus=value;
  if (id==="task-date") {
    taskDate=value;
    if(actionMode==="all") actionMode="day";
  }
  if (id==="group") taskGroup=value;
  if (id==="quarter") taskQuarter=value;
  if (id==="selected-date") {
    selectedDate=value||plannerDate();
    week=monday(selectedDate);
    moodDate=selectedDate;
  }
  if (id==="mood-date") moodDate=value||plannerDate();
  render();
  document.getElementById(id)?.focus({preventScroll:true});
});
window.addEventListener("hashchange",()=>{if(hosted&&!currentUser)return;render();window.scrollTo(0,0)});
window.addEventListener("storage",event=>{
  if (!hosted && event.key===storageKey) {state=loadState();render()}
});
if(hosted)bootGate();else bootWorkspace();

