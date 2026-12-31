"use strict";
function makeTrackStore(scope) {
  const dbName = `track-store:${String(scope)}`;
  const store = 'tracks';
  const limit = 40;
  const maxBytes = 120 * 1024 * 1024;
  const suffix = /\.(mp3|wav|wave|ogg|oga|m4a|m4b|aac|flac|opus|weba|webm|aiff?|alac|wma|amr|ape|caf|midi?|mp2|mpga|mka)$/i;
  const keyOf = item => JSON.stringify([item.name, item.size]);
  const error = message => new Error(message);
  const open = () => new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) return reject(error('Không thể truy cập bộ nhớ cục bộ.'));
    let request, blocked = false;
    try { request = globalThis.indexedDB.open(dbName, 1); }
    catch { return reject(error('Không thể truy cập bộ nhớ cục bộ.')); }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath: 'id' });
    };
    request.onerror = () => reject(error('Không thể mở bộ nhớ cục bộ.'));
    request.onblocked = () => { blocked = true; reject(error('Bộ nhớ cục bộ đang bị chặn.')); };
    request.onsuccess = () => blocked ? request.result.close() : resolve(request.result);
  });
  const run = async (mode, body) => {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        let tx, result, failure;
        const fail = msg => { failure = error(msg); try { tx?.abort(); } catch {} };
        try { tx = db.transaction(store, mode); }
        catch { return reject(error('Không thể truy cập thư viện.')); }
        tx.oncomplete = () => failure ? reject(failure) : resolve(result);
        tx.onabort = () => reject(failure || error('Không thể truy cập thư viện.'));
        try { body(tx, value => { result = value; }, fail); }
        catch { fail('Không thể truy cập thư viện.'); }
      });
    } finally { db.close(); }
  };
  const list = () => run('readonly', (tx, set, fail) => {
    const request = tx.objectStore(store).getAll();
    request.onsuccess = () => set((request.result || []).map(({ id, name }) => ({ id, name })));
    request.onerror = () => fail('Không thể đọc thư viện.');
  });
  const add = files => run('readwrite', (tx, set, fail) => {
    const batch = Array.from(files || []);
    const objectStore = tx.objectStore(store);
    const request = objectStore.getAll();
    request.onerror = () => fail('Không thể đọc thư viện.');
    request.onsuccess = () => {
      try {
        const existing = request.result || [];
        const seen = new Set(existing.map(keyOf));
        if (existing.length + batch.length > limit) return fail('Thư viện tối đa 40 tệp.');
        for (const file of batch) {
          if (!file || typeof file.name !== 'string' || !file.name.trim() || typeof file.size !== 'number' || !Number.isFinite(file.size) || file.size < 0) return fail('Tệp không hợp lệ.');
          const type = typeof file.type === 'string' ? file.type : '';
          if (!/^audio\//i.test(type) && !suffix.test(file.name)) return fail('Chỉ nhận tệp âm thanh.');
          if (file.size > maxBytes) return fail('Tệp vượt quá 120MB.');
          const key = keyOf(file);
          if (seen.has(key)) return fail('Bài hát đã có trong thư viện.');
          seen.add(key);
        }
        const added = [];
        for (const file of batch) {
          const id = globalThis.crypto?.randomUUID?.();
          if (typeof id !== 'string' || !id) return fail('Không thể tạo mã bài hát.');
          const put = objectStore.put({ id, name: file.name, size: file.size, type: file.type, file });
          put.onerror = () => fail('Không thể lưu bài hát.');
          added.push({ id, name: file.name });
        }
        set(added);
      } catch { fail('Không thể thêm bài hát.'); }
    };
  });
  const read = id => run('readonly', (tx, set, fail) => {
    const request = tx.objectStore(store).get(id);
    request.onsuccess = () => set(request.result ? request.result.file : null);
    request.onerror = () => fail('Không thể đọc bài hát.');
  });
  const remove = id => run('readwrite', (tx, _set, fail) => {
    const request = tx.objectStore(store).delete(id);
    request.onerror = () => fail('Không thể xoá bài hát.');
  });
  return { list, add, read, remove };
}

const Soundscape=(()=>{
 const scenes={shore:"Bờ biển",lake:"Hồ chiều",hero:"Bên cửa sổ"};
 let menuOpen=false;
 let key,store,settings,tracks=[],dialog,waves,selected="",active="",seq=0,selectedTab="mix",external="",warn="",playingId="",sessionGoal="",blocked=false;
 const by=id=>document.getElementById(id);
 const defaults=()=>({scene:"shore",volume:36,enabled:true,presets:[]});
 const esc=x=>text(x??"");
 const read=()=>{try{return JSON.parse(localStorage.getItem(key))||{}}catch{return {}}};
 function write(){
   try{localStorage.setItem(key,JSON.stringify(settings));return true}
   catch{message("Trình duyệt đang chặn lưu cài đặt.");return false}
 }
 const message=t=>{const p=by("mix-note");if(p&&dialog?.open)p.textContent=t;else tideMessage(t)};
 function scene(value){
   const n=Object.hasOwn(scenes,value)?value:"shore";
   settings.scene=n;deepBox.dataset.scene=n;
 }
 function volume(){
   const v=Math.max(0,Math.min(1,(Number(settings.volume)||0)/100))*(localOn||player.playing||external?.length?0.24:1);if(waves.volume!==v)waves.volume=v;
 }
 function indicators(){
   const on=waves&&!waves.paused&&settings.enabled;
   document.querySelectorAll("[data-mix=waves]").forEach(b=>{
     b.setAttribute("aria-pressed",String(on));
     const title=on?"Tắt sóng và gió":"Bật sóng và gió";
     b.title=title;b.setAttribute("aria-label",title);
     b.querySelector("span").textContent=on?"Sóng & gió":blocked?"Chạm để nghe":"Bật âm biển";
   });
   for(const title of document.querySelectorAll("#deck-title"))title.textContent=playingId?trackName:"Nhạc của mình";
   for(const b of document.querySelectorAll(".mix-deck [data-mix=play]"))b.textContent=localOn?"Tạm dừng":"Phát";
   for(const b of document.querySelectorAll(".mix-deck [data-song]"))b.setAttribute("aria-pressed",String(b.dataset.song===playingId&&localOn));
   const labels=document.querySelectorAll("[data-mix=library] span");
   for(const el of labels)el.textContent=external||((playingId&&localOn)?trackName:"Chọn bài");
   if(by("mix-transport"))by("mix-transport").textContent=localOn?"Tạm dừng":"Phát";
   if(by("mix-now"))by("mix-now").textContent=playingId?trackName:"Chọn một bài bên dưới";
   if(dialog)for(const b of dialog.querySelectorAll("[data-song]"))b.setAttribute("aria-pressed",String(b.dataset.song===playingId&&localOn));
   volume();
 }
 function ambient(){
   if(!settings.enabled||!settings.volume){waves.pause();blocked=false;indicators();return}
   volume();
   waves.play().then(()=>{blocked=false;indicators()}).catch(e=>{blocked=e.name==="NotAllowedError";indicators();if(e.name==="NotSupportedError")message("Chưa tải được âm thanh biển.")});
 }
 const waveButton=()=>`<button type="button" data-mix="waves" aria-label="Sóng và gió" aria-pressed="${!!waves&&!waves.paused}"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M2 8q3-4 7 0t7 0q3-3 6 0M2 13q3-4 7 0t7 0q3-3 6 0M2 18q3-4 7 0t7 0q3-3 6 0"/></svg><span>${waves&&!waves.paused?"Sóng & gió":blocked?"Chạm để nghe":"Bật âm biển"}</span></button>`;
 function deck(){
   const title=playingId?trackName:"Nhạc của mình";
   return `<section class="mix-deck" aria-label="Máy phát nhạc trên thiết bị">
     <div class="vinyl" aria-hidden="true"><i></i></div>
     <div class="mix-info"><small>NHẠC FLOW · TRÊN THIẾT BỊ</small>
       <strong id="deck-title">${esc(title)}</strong>
       <div class="mix-controls">
         <button type="button" data-mix="prev" aria-label="Bài trước" ${tracks.length?"":"disabled"}>❮</button>
         <button type="button" data-mix="play" ${tracks.length?"":"disabled"}>${localOn?"Tạm dừng":"Phát"}</button>
         <button type="button" data-mix="next" aria-label="Bài kế" ${tracks.length?"":"disabled"}>❯</button>
       </div>
     </div>
     <details id="deck-list" ${menuOpen?"open":""}><summary>Danh sách bài · ${tracks.length}</summary>
       <div class="deck-items">${tracks.map(t=>`<button type="button" data-song="${esc(t.id)}" aria-pressed="${t.id===playingId&&localOn}">▷　${esc(t.name)}</button>`).join("")}</div>
       <label class="deck-add">＋ Thêm nhạc từ máy<input type="file" multiple accept="audio/*" id="deck-files"></label>
       <small>Tệp được lưu trong trình duyệt này.</small>
       <small role="status" id="deck-status">${esc(warn)}</small>
     </details>
   </section>`;
 }
 function quick(){
   if(!settings)return "";
   return `${deck()}<div class="mix-quick">${waveButton()}<button type="button" data-mix="library">♫ <span>${esc(external||(localOn?trackName:"Chọn bài"))}</span></button><button type="button" data-mix="mix">Không gian <b>＋</b></button></div>
   ${settings.presets.length?`<div class="mix-tiles">${settings.presets.map(p=>`<button type="button" data-run="${esc(p.id)}" class="mix-tile" data-scene="${esc(p.scene)}"><span>${esc(p.name)}</span><small>▶　${p.minutes} phút</small></button>`).join("")}</div>`:""}`;
 }
 function refresh(){
   const strip=by("mix-strip");if(strip)strip.innerHTML=quick();
   indicators();
 }
 const currentSong=()=>tracks.find(t=>t.id===playingId);
 const validUrl=()=>FlowMusic.prefs().uri?FlowMusic.prefs().url:"https://open.spotify.com/playlist/37i9dQZF1DWZZbwlv3Vmtr";
 function stopFrame(){
   by("mix-stream")?.replaceChildren();external="";indicators();
 }
 function stream(label,url){
   if(external===label&&by("mix-stream").childElementCount)return;
   audioTide.pause();stopFrame();external=label;
   const frame=document.createElement("iframe");
   frame.title=label;frame.src=url;frame.allow="autoplay; encrypted-media; fullscreen; picture-in-picture";frame.referrerPolicy="strict-origin-when-cross-origin";
   by("mix-stream").append(frame);indicators();
 }
 function stopLocal(){
   seq++;audioTide.pause();audioTide.removeAttribute("src");audioTide.load();
   if(trackUrl)URL.revokeObjectURL(trackUrl);trackUrl=trackName=playingId="";indicators();
 }
 async function play(id){
   const n=++seq;
   try{
     if(id!==playingId||!trackUrl){
       const f=await store.read(id);if(n!==seq)return;
       if(!f)throw Error("Bài này không còn trên thiết bị.");
       audioTide.pause();if(trackUrl)URL.revokeObjectURL(trackUrl);
       trackUrl=URL.createObjectURL(f);trackName=f.name;playingId=id;audioTide.src=trackUrl;
     }
     stopFrame();await audioTide.play();indicators();
   }catch(e){if(n===seq)message(e.name==="NotAllowedError"?"Chạm Phát trong thư viện để nghe.":e.message||"Không mở được tệp.")}
 }
 function skip(step){
   if(!tracks.length)return message("Thêm tệp nhạc để tạo danh sách.");
   const i=tracks.findIndex(t=>t.id===playingId);
   play(tracks[i<0?0:(i+step+tracks.length)%tracks.length].id);
 }
 function library(){
   by("mix-files").innerHTML=`<div class="mix-line"><strong id="mix-now"></strong><button type="button" data-mix="add">＋ Thêm nhạc</button></div>
     <input id="mix-input" type="file" accept="audio/*" hidden multiple>
     ${tracks.length?`<div class="mix-line mix-transport"><button data-mix="prev" aria-label="Bài trước">❮</button><button data-mix="play" id="mix-transport">Phát</button><button data-mix="next" aria-label="Bài kế">❯</button></div>
     <div class="mix-list">${tracks.map(t=>`<div><button data-song="${esc(t.id)}">▶　${esc(t.name)}</button><button aria-label="Bỏ ${esc(t.name)}" data-remove="${esc(t.id)}">×</button></div>`).join("")}</div>`:""}
     <small>${esc(warn||"Chọn nhiều bài để phát liên tiếp. Tệp chỉ lưu trong trình duyệt này.")}</small>`;
   by("mix-input").onchange=async e=>{
     if(!e.target.files.length)return;
     try{const added=await store.add(e.target.files);tracks=await store.list();warn="";refresh();library();if(added.length)play(added[0].id)}
     catch(err){message(err.message)}
   };indicators();
 }
 const option=(v,l,s)=>`<option value="${esc(v)}"${s===v?" selected":""}>${esc(l)}</option>`;
 function editorData(p){
   const id=p?.id||"",n=p?.scene||settings.scene;
   const g=state.tasks.find(t=>t.id===flow.task)?.goalId||"";
   const pick=p?.song??(external==="Spotify"?"spotify":external==="NhacCuaTui"?"nct":currentSong()?.id||"");
   by("mix-form").innerHTML=`<input type="hidden" name="id" value="${esc(id)}">
     <div class="mix-scenes">${Object.entries(scenes).map(([k,v])=>`<label data-scene="${k}"><input type="radio" name="scene" value="${k}" ${k===n?"checked":""}><span>${v}</span></label>`).join("")}</div>
     <div class="mix-line mix-sound">${waveButton()}<input name="volume" type="range" min="0" max="100" aria-label="Âm lượng sóng và gió" value="${settings.volume}"><output>${settings.volume}%</output></div>
     <div class="mix-grid"><label>Tên không gian<input name="label" required maxlength="40" placeholder="Buổi sáng của tôi" value="${esc(p?.name||"")}"></label>
     <label>Thời lượng<select name="minutes">${[15,25,45].map(m=>option(m,m+" phút",p?.minutes||flow.minutes)).join("")}</select></label></div>
     <label>Mục tiêu<select name="goal">${option("","Tập trung tự do",p?.goal??g)+state.goals.map(x=>option(x.id,x.title,p?.goal??g)).join("")}</select></label>
     <label>Nhạc đi kèm<select name="song">${option("","Chỉ dùng âm nền",pick)+option("nct","NhacCuaTui · Chọn bài",pick)+option("spotify","Spotify · Chọn bài",pick)+tracks.map(t=>option(t.id,t.name,pick)).join("")}</select></label>
     <div class="mix-line"><button type="button" data-mix="library">Thêm bài hát</button><button class="mix-primary" type="submit">${id?"Cập nhật":"Lưu không gian"}</button></div>
     <small>Lưu trên trình duyệt này. Nhạc trực tuyến có thể cần bấm phát.</small>`;
   by("mix-saved").innerHTML=settings.presets.map(x=>`<div class="mix-line"><button data-run="${esc(x.id)}">▶　${esc(x.name)} · ${x.minutes}′</button><button data-edit="${esc(x.id)}">Sửa</button><button data-trash="${esc(x.id)}" aria-label="Xóa ${esc(x.name)}">×</button></div>`).join("");
   indicators();
 }
 let ownSession=false,resumeLocal=false;
 function run(id){
   const p=settings.presets.find(v=>v.id===id);if(!p)return;
   if(flow.until||flow.left!==flow.minutes*60)return message("Hãy kết thúc phiên hiện tại trước khi đổi không gian.");
   const goal=state.goals.find(g=>g.id===p.goal);
   if(p.goal&&!goal)return message("Mục tiêu đã bị xóa. Hãy sửa không gian này.");
   if(p.song&&!["spotify","nct"].includes(p.song)&&!tracks.some(t=>t.id===p.song))return message("Hãy chọn lại bài hát cho không gian này.");
   const task=goal?state.tasks.find(t=>t.goalId===goal.id&&!t.done):null;
   dialog.close();scene(p.scene);settings.volume=p.volume;settings.enabled=p.enabled;write();
   sessionGoal=goal?.title||"";ownSession=true;
   flow.minutes=p.minutes;flow.left=p.minutes*60;flow.task=task?.id||"";
   stopLocal();if(!["nct","spotify"].includes(p.song))stopFrame();
   ambient();flowAction("start");
   if(["spotify","nct"].includes(p.song))open(p.song,p.url);else if(p.song)play(p.song);
 }
 function session(start,fresh){
   if(!ownSession)return false;
   if(!start){
     resumeLocal=!audioTide.paused;
     audioTide.pause();
     if(flow.until||flow.left===flow.minutes*60){ownSession=false;resumeLocal=false;sessionGoal="";stopFrame()}
   }else if(!fresh&&resumeLocal&&playingId)play(playingId);
   return true;
 }
 function open(tab="library",url=""){
   selectedTab=tab;
   
   dialog.dataset.tab=tab;
   for(const el of dialog.querySelectorAll("[data-tab]"))if(el!==dialog)el.setAttribute("aria-pressed",String(el.dataset.tab===tab));
   for(const el of dialog.querySelectorAll("[data-area]"))el.hidden=!el.dataset.area.split(" ").includes(tab);
   if(tab==="mix")editorData();
   if(tab==="library")library();
   if(tab==="nct")stream("NhacCuaTui",FlowMusic.recent);
   if(tab==="spotify"){
     const src=FlowMusic.source(url);
     const link=src?.uri?src.url:validUrl();
     if(by("mix-url").value!==link&&external==="Spotify")stopFrame();
     by("mix-url").value=link;
     stream("Spotify",link.replace("/playlist/","/embed/playlist/"));
   }
   by("mix-note").textContent="";
   by("mix-end").hidden=!external;
   if(!dialog.open)dialog.showModal();
   if(tab==="nct"&&by("mix-stream").scrollWidth>by("mix-stream").clientWidth)by("mix-stream").scrollLeft=226;
   dialog.scrollTop=0;indicators();
 }
 function build(){
   dialog=document.createElement("dialog");dialog.id="mix-box";dialog.setAttribute("aria-labelledby","mix-head");
   dialog.innerHTML=`<div class="mix-line"><h2 id="mix-head">Nhạc Flow</h2><button id="mix-end" data-mix="stop" hidden>Dừng phát</button><button data-mix="close" aria-label="Đóng Nhạc Flow">×</button></div>
    <div class="mix-tabs">${[["mix","Không gian"],["library","Bài của tôi"],["nct","NhacCuaTui"],["spotify","Spotify"]].map(([k,l])=>`<button data-tab="${k}">${l}</button>`).join("")}</div>
    <div data-area="mix"><form id="mix-form"></form><div id="mix-saved"></div></div>
    <div data-area="library" id="mix-files"></div>
    <div data-area="nct"><small>Chọn Khám Phá hoặc tìm bài. Lịch sử nghe phụ thuộc vào phiên đăng nhập.</small>
    <div class="mix-pan"><button data-mix="pan-left">Danh mục</button><button data-mix="pan-main">Tìm bài</button><button data-mix="pan-right">Cuối trang →</button></div></div>
    <div data-area="spotify"><form id="mix-link" class="mix-line"><input type="url" id="mix-url" aria-label="Link playlist Spotify" required maxlength="500"><button type="submit">Mở</button></form></div>
    <div id="mix-stream" data-area="nct spotify"></div>
    <div data-area="spotify"><small>Spotify quyết định thời lượng phát theo tài khoản.</small> <button data-mix="connect">Kết nối Spotify</button></div>
    <div data-area="nct"><a href="${FlowMusic.recent}" rel="noopener noreferrer" target="_blank">Mở riêng nếu cần đăng nhập ↗</a></div>
    <div id="mix-note" role="status"></div>`;
   document.body.append(dialog);
   by("mix-form").onsubmit=e=>{
     e.preventDefault();const f=new FormData(e.target);
     const p={id:f.get("id")||uid(),name:f.get("label").trim(),scene:f.get("scene"),enabled:settings.enabled,volume:settings.volume,goal:f.get("goal"),minutes:Number(f.get("minutes")),song:f.get("song"),url:validUrl()};
     if(!p.name)return message("Đặt tên cho không gian trước khi lưu.");
     if(!f.get("id")&&settings.presets.length>=12)return message("Đã có 12 không gian. Bạn có thể sửa một mục đã lưu.");
     const old=settings.presets;settings.presets=[p,...old.filter(x=>x.id!==p.id)];
     if(!write()){settings.presets=old;return}
     dialog.close();refresh();tideMessage("Đã lưu "+p.name+". Chạm thẻ để bắt đầu.");
   };
   by("mix-link").onsubmit=e=>{
     e.preventDefault();const link=FlowMusic.source(by("mix-url").value);
     if(!link?.uri)return message("Hãy dán link playlist từ open.spotify.com.");
     try{localStorage.setItem("breathe.music.1."+(currentUser?.id||"guest"),JSON.stringify({url:link.url,auto:false}))}catch{}
     stopFrame();open("spotify",link.url);
   };
   dialog.addEventListener("input",e=>{
     const el=e.target;
     if(el.name==="scene"){scene(el.value);write()}
     if(el.name==="volume"){
       settings.volume=Number(el.value);settings.enabled=settings.volume>0;
       el.nextElementSibling.textContent=settings.volume+"%";ambient();write();
     }
   });
 }
 async function click(e){
   const b=e.target.closest("button");if(!b)return;
   const {run:r,mix:k,tab,song,edit,trash,remove}=b.dataset;
   if(!b.closest("#mix-box,#mix-strip,#deep"))return;
   if(r)return run(r);
   if(tab)return open(tab);
   if(song)return play(song);
   if(edit)return editorData(settings.presets.find(v=>v.id===edit));
   if(trash&&confirm("Xóa không gian này?")){
     settings.presets=settings.presets.filter(x=>x.id!==trash);write();editorData();refresh();return;
   }
   if(remove&&confirm("Bỏ bài khỏi thư viện Breathe trên trình duyệt này?")){
     try{await store.remove(remove);if(playingId===remove)stopLocal();tracks=await store.list();refresh();library()}
     catch(err){message(err.message)}
     return;
   }
   if(k?.startsWith("pan-")){
     const box=by("mix-stream");box.scrollTo({left:k==="pan-left"?0:k==="pan-right"?box.scrollWidth:226,behavior:"smooth"});return;
   }
   if(k==="close")dialog.close();
   if(k==="mix"||k==="library")open(k==="library"&&!dialog.open&&external?(external==="Spotify"?"spotify":"nct"):k);
   if(k==="waves"){
     settings.enabled=waves.paused;
     if(settings.enabled&&!settings.volume)settings.volume=36;
     const slider=dialog.querySelector("input[name=volume]");
     if(slider){slider.value=settings.volume;slider.nextElementSibling.textContent=settings.volume+"%"}
     ambient();write()
   }
   if(k==="add")by("mix-input").click();
   if(k==="stop"){stopFrame();open("library")}
   if(k==="prev"||k==="next")skip(k==="next"?1:-1);
   if(k==="play"){if(localOn)audioTide.pause();else if(playingId)play(playingId);else skip(1)}
   if(k==="connect"){dialog.close();tideLink("spotify")}
 }
 function init(){
   if(settings)return;
   const scope=currentUser?.id||"guest";
   key="breathe.space.2."+scope;settings={...defaults(),...read()};
   if(!Array.isArray(settings.presets))settings.presets=[];
   store=makeTrackStore(scope);
   waves=new Audio("assets/waves.mp3");waves.loop=true;waves.preload="auto";
   waves.addEventListener("playing",indicators);waves.addEventListener("pause",indicators);
   build();scene(settings.scene);
   store.list().then(list=>{tracks=list;refresh();if(dialog.open&&selectedTab==="library")library()}).catch(()=>{warn="Bộ nhớ đang bị chặn. Cho phép lưu dữ liệu trang để thêm bài."});
   document.addEventListener("toggle",e=>{if(e.target.id==="deck-list")menuOpen=e.target.open},true);
   document.addEventListener("change",async e=>{
     if(e.target.id!=="deck-files"||!e.target.files.length)return;
     try{
       await store.add(e.target.files);
       tracks=await store.list();menuOpen=true;warn="";refresh();
     }catch(err){warn=err.message;refresh()}
   });
   document.addEventListener("click",click);
   const unlock=e=>{
     if(!waves.paused||!settings.enabled||document.hidden||e.target.closest?.("[data-mix=waves]"))return;
     ambient();
   };
   document.addEventListener("pointerdown",unlock,true);document.addEventListener("keydown",unlock,true);
   document.addEventListener("visibilitychange",()=>{if(!document.hidden&&waves.paused&&settings.enabled)ambient()});
   if(!document.hidden)ambient();
   audioTide.addEventListener("ended",()=>{if(playingId&&tracks.length>1)skip(1)});
   for(const evt of ["playing","pause","ended","error"])audioTide.addEventListener(evt,indicators);
   refresh();
 }
 return {init,open,quick,session,volume,goal:()=>sessionGoal,active:()=>!!settings};
})();
window.Soundscape=Soundscape;
