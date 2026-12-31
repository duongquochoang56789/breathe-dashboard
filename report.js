function reportDate(raw){
  if(typeof raw!=="string")return "";
  if(/^\d{4}-\d\d-\d\d$/.test(raw)){
    const ms=Date.parse(raw);
    return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===raw?raw:"";
  }
  if(!/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(raw))return "";
  const ms=Date.parse(raw);
  return Number.isFinite(ms)?new Date(ms+7*3600000).toISOString().slice(0,10):"";
}
function annualTasks(tasks,year){
  const months=Array.from({length:12},(_,i)=>({label:"T"+(i+1),total:0,done:0}));
  let onTime=0,late=0,unknown=0,legacy=0,n=0,planned=0;
  for(const t of tasks){
    if(!t||t.deleted||t.cancelled||t.canceled||["deleted","cancelled","canceled"].includes(t.status))continue;
    const due=reportDate(t.date),comp=reportDate(t.completedAt);
    if(due.startsWith(year+"-")){months[Number(due.slice(5,7))-1].total++;planned++}
    if(!t.done)continue;
    if(!comp){legacy++;continue}
    if(!comp.startsWith(year+"-"))continue;
    months[Number(comp.slice(5,7))-1].done++;n++;
    if(!due)unknown++;else if(comp<=due)onTime++;else late++;
  }
  return {months,onTime,late,unknown,legacy,n,planned};
}
function annualReport(year) {
  const s = state || {};
  const tasks = Array.isArray(s.tasks) ? s.tasks : [];
  const goals = Array.isArray(s.goals) ? s.goals : [];
  const habits = Array.isArray(s.habits) ? s.habits : [];
  let inferred = 0;
  const scan = d => { const y = Number(String(d || '').slice(0, 4)); if (Number.isInteger(y) && y >= 2000) inferred = Math.max(inferred, y); };
  tasks.forEach(t => { if (t) { scan(t.date); scan(t.completedAt); } });
  habits.forEach(h => Object.keys((h && h.dates) || {}).forEach(scan));
  year = Number(year) || Number(s.year) || inferred || new Date().getFullYear();
  const {months,onTime,late,unknown,legacy,n,planned}=annualTasks(tasks,year);
  const peak=Math.max(1,...months.flatMap(m=>[m.total,m.done]));
  const columns=months.map((m,i)=>{
    const tip=m.label+" · "+m.total+" đến hạn · "+m.done+" đã xong";
    const bar=(count,color)=>`<i class="fill" style="height:${count/peak*150}px;--d:${i*45};background:${color};width:38%"></i>`;
    return `<div class="col" title="${tip}" aria-label="${tip}"><span class="val">${m.total} · ${m.done}</span><div class="track">${bar(m.total,"#9bc9b5")}${bar(m.done,"#145842")}</div><span class="mon">${m.label}</span></div>`;
  }).join("");
  const onPct = n ? onTime / n * 100 : 0, latePct = n ? late / n * 100 : 0;
  const donut = `<div class="donut" style="--on:${onPct.toFixed(2)}%;--late:${latePct.toFixed(2)}%"><div class="mid"><strong>${n}</strong><span>đã xong</span></div></div>`;
  const catMap = new Map();
  goals.forEach(g => {
    if (!g) return;
    const name = String(g.category || 'Chưa phân loại');
    const c = catMap.get(name) || { total: 0, done: 0 };
    c.total++;
    if (Array.isArray(g.steps) && g.steps.length && g.steps.every(x => x && x.done)) c.done++;
    catMap.set(name, c);
  });
  const cats = [...catMap.entries()].sort((a, b) => b[1].total - a[1].total || b[1].done - a[1].done || a[0].localeCompare(b[0], 'vi'));
  const categoryRows = cats.map(([name, c]) => {
    const pct = Math.round(c.done / c.total * 100);
    return `<div class="cat"><div class="cat-top"><span>${text(name)}</span><b>${c.done}/${c.total}</b></div><div class="cat-track" role="progressbar" aria-label="${text(name)}" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div></div>`;
  }).join('');
  const achieved = goals.filter(g => g && Array.isArray(g.steps) && g.steps.length > 0 && g.steps.every(x => x && x.done));
  const goalItems = achieved.map(g => `<li><span class="goal-dot"></span><span class="goal-title">${text(g.title || 'Chưa đặt tên')}</span>${g.category ? `<em>${text(g.category)}</em>` : ''}</li>`).join('');
  const goalList = achieved.length ? `<ul class="goals">${goalItems}</ul>` : '<p class="empty">Chưa có mục tiêu nào hoàn thành.</p>';
  const heatRows = habits.filter(h => h).map(h => {
    const dates = h.dates || {};
    const counts = Array.from({ length: 12 }, (_, m) => {
      const prefix = `${year}-${String(m + 1).padStart(2, '0')}`;
      return Object.keys(dates).filter(d => d.startsWith(prefix) && dates[d]).length;
    });
    return { title: h.title || 'Thói quen', counts };
  });
  const heatMax = Math.max(0, ...heatRows.flatMap(r => r.counts));
  const heatHead = `<div class="heat-row head"><span></span>${Array.from({ length: 12 }, (_, m) => `<span>T${m + 1}</span>`).join('')}</div>`;
  const heatBody = heatRows.map(r => `<div class="heat-row"><span class="habit" title="${text(r.title)}">${text(r.title)}</span>${r.counts.map((c, m) => {
    const label = text(`${r.title} — T${m + 1}: ${c} ngày`);
    const alpha = heatMax && c ? 0.16 + 0.84 * c / heatMax : 0;
    const bg = c ? `rgba(31,111,74,${alpha.toFixed(2)})` : '#f1f8f4';
    const fg = heatMax && c / heatMax > 0.55 ? '#fff' : '#14532d';
    return `<span class="cell" title="${label}" aria-label="${label}" style="background:${bg};color:${fg}">${c}</span>`;
  }).join('')}</div>`).join('');
  return `<style>
.report{--mint:#dff5ea;--mint2:#b9edd7;--forest:#14532d;--leaf:#2f8f5b;--pink:#f48fb1;--ink:#17352a;--line:#dcece4;font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:linear-gradient(135deg,#f4fbf7,#fff7fa);border-radius:24px;padding:22px;box-sizing:border-box}
.report *{box-sizing:border-box}.report h1{margin:0 0 4px;font-size:clamp(22px,3vw,32px);color:var(--forest)}.report .sub{margin:0 0 18px;color:#547367;font-size:13px}
.report .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,310px),1fr));gap:16px;align-items:start}.report .card{min-width:0;background:linear-gradient(180deg,#fff,#f8fffb);border:1px solid var(--line);border-radius:18px;padding:16px;box-shadow:0 10px 26px rgba(20,83,45,.07)}.report .card.wide{grid-column:1/-1}
.report h2{margin:0 0 12px;font-size:15px;color:var(--forest);display:flex;justify-content:space-between;gap:8px;align-items:baseline}.report h2 small{font-size:11px;font-weight:500;color:#6b8b7d}
.report .month-scroll,.report .heat-scroll{overflow-x:auto;padding-bottom:4px}.report .cols{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:6px;min-width:440px;align-items:end}.report .col{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:0}
.report .val{font-size:10px;font-weight:700;color:#537465;white-space:nowrap}.report .track{height:150px;width:100%;display:flex;align-items:flex-end;justify-content:center;border-bottom:1px solid var(--line)}.report .mon{font-size:10px;color:#6b8b7d}
.report .fill{display:block;width:min(72%,26px);border-radius:8px 8px 3px 3px;background:linear-gradient(180deg,var(--mint),var(--mint2));overflow:hidden;position:relative;transform-origin:bottom;animation:ar-grow .7s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--d)*1ms)}.report .fill b{position:absolute;left:0;right:0;bottom:0;display:block;border-radius:6px 6px 2px 2px;background:linear-gradient(180deg,var(--leaf),var(--forest))}
@keyframes ar-grow{from{transform:scaleY(0);opacity:.35}to{transform:scaleY(1);opacity:1}}@media (prefers-reduced-motion:reduce){.report .fill{animation:none}}
.report .donut-wrap{display:flex;flex-wrap:wrap;gap:18px;align-items:center;justify-content:center}.report .donut{width:164px;aspect-ratio:1;border-radius:50%;display:grid;place-items:center;position:relative;background:conic-gradient(var(--forest) 0 var(--on),var(--pink) var(--on) calc(var(--on) + var(--late)),#dbe9e1 0);box-shadow:0 8px 20px rgba(20,83,45,.12)}.report .donut::before{content:"";position:absolute;inset:21px;border-radius:50%;background:#fff;box-shadow:inset 0 0 0 1px var(--line)}
.report .mid{position:relative;text-align:center;display:flex;flex-direction:column;line-height:1.1}.report .mid strong{font-size:29px;color:var(--forest)}.report .mid span{font-size:10px;color:#6b8b7d;text-transform:uppercase;letter-spacing:.04em}.report .legend{display:grid;gap:8px;min-width:150px}
.report .legend span{display:flex;align-items:center;gap:7px;font-size:12px;color:#45685a}.report .legend i{width:10px;height:10px;border-radius:50%;flex:none}.report .legend b{margin-left:auto;color:var(--forest)}
.report .cat{display:grid;gap:5px;margin-bottom:11px}.report .cat:last-child{margin-bottom:0}.report .cat-top{display:flex;justify-content:space-between;gap:10px;font-size:12px}.report .cat-top span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.report .cat-top b{color:var(--forest);flex:none}.report .cat-track{height:9px;border-radius:99px;background:var(--mint);overflow:hidden}.report .cat-track span{display:block;height:100%;border-radius:inherit;background:linear-gradient(90deg,var(--pink),#ffb7cf 45%,var(--forest))}
.report .goals{list-style:none;margin:0;padding:0;display:grid;gap:8px;max-height:220px;overflow:auto}.report .goals li{display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:linear-gradient(90deg,#f5fcf8,#fff8fb);font-size:12px}.report .goal-dot{width:8px;height:8px;border-radius:50%;background:var(--leaf);box-shadow:0 0 0 3px var(--mint);flex:none}.report .goal-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
.report .goals em{font-style:normal;font-size:10px;color:#a13e65;background:#ffe4ee;padding:2px 7px;border-radius:99px;white-space:nowrap;max-width:42%;overflow:hidden;text-overflow:ellipsis}.report .empty{margin:0;padding:16px;border:1px dashed #c7e4d6;border-radius:12px;color:#6b8b7d;font-size:12px;text-align:center}
.report .heat{display:grid;gap:4px;min-width:560px}.report .heat-row{display:grid;grid-template-columns:minmax(105px,1.5fr) repeat(12,minmax(24px,1fr));gap:4px;align-items:center}.report .heat-row.head span{font-size:10px;color:#6b8b7d;text-align:center}.report .habit{font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-right:4px}
.report .cell{height:27px;border-radius:6px;display:grid;place-items:center;font-size:10px;font-weight:700}.report .heat-key{display:flex;align-items:center;justify-content:flex-end;gap:6px;margin-top:8px;font-size:10px;color:#6b8b7d}.report .heat-key i{display:inline-block;width:18px;height:9px;border-radius:3px}
@media (max-width:520px){.report{padding:14px;border-radius:18px}.report .card{padding:13px}.report .donut{width:145px}}
</style>
<div class="report">
<h1>Báo cáo năm ${text(String(year))}</h1><p class="sub">Tổng hợp mục tiêu, nhiệm vụ và thói quen từ dữ liệu của bạn.</p>
<div class="grid">
<article class="card wide"><h2>Nhiệm vụ theo tháng <small>Giờ Việt Nam</small></h2><p id="year-counts">Cột trái · ${planned} việc đến hạn — Cột phải · ${n} việc hoàn thành</p><p>Hai cột tính độc lập theo ngày hạn và ngày hoàn thành.</p>${legacy?`<p id="year-legacy">Toàn sổ có ${legacy} việc đã xong thiếu ngày hoàn thành, chưa tính vào năm nào.</p>`:""}<div class="month-scroll"><div class="cols" role="img" aria-label="Số việc đến hạn và hoàn thành theo tháng">${columns}</div></div></article>
<article class="card"><h2>Đúng hạn &amp; trễ hạn <small>${n} nhiệm vụ đã xong</small></h2><div class="donut-wrap">${donut}<div class="legend"><span><i style="background:var(--forest)"></i>Đúng hạn <b>${onTime}</b></span><span><i style="background:var(--pink)"></i>Trễ hạn <b>${late}</b></span><span><i style="background:#dbe9e1"></i>Không có hạn hợp lệ <b>${unknown}</b></span></div></div></article>
<article class="card"><h2>Mục tiêu theo danh mục <small>đã đạt / tổng</small></h2>${categoryRows || '<p class="empty">Chưa có mục tiêu.</p>'}</article>
<article class="card"><h2>Mục tiêu đã đạt <small>${achieved.length}</small></h2>${goalList}</article>
<article class="card wide"><h2>Mật độ thói quen theo tháng <small>số ngày ghi nhận</small></h2>${heatRows.length ? `<div class="heat-scroll"><div class="heat">${heatHead}${heatBody}</div></div><div class="heat-key"><span>Ít</span><i style="background:#f1f8f4"></i><i style="background:rgba(31,111,74,.4)"></i><i style="background:rgba(31,111,74,.75)"></i><i style="background:#1f6f4a"></i><span>Nhiều</span></div>` : '<p class="empty">Chưa có thói quen.</p>'}</article>
</div></div>`;
}
