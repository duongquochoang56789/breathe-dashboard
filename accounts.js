"use strict";
// The account session stays in this tab's memory. Only public client identifiers are persisted.
let sToken="",gToken="",player={},authGeneration=0;
let serverConfig={spotifyClientId:"",googleClientId:""},configLoaded=false;
const isHostedEnv=()=>document.documentElement.dataset?.server==="yes";
const hostOK=()=>location.protocol==="https:"||(location.protocol==="http:"&&["127.0.0.1","[::1]"].includes(location.hostname));
const redirect=()=>location.origin+location.pathname;
async function loadServerConfig(){
 if(!isHostedEnv()||configLoaded)return serverConfig;
 try{
  const resp=await fetch("/api/config",{cache:"no-store"});
  if(resp.ok){
   const data=await resp.json();
   serverConfig={spotifyClientId:String(data.spotifyClientId||""),googleClientId:String(data.googleClientId||"")};
  }
 }catch{}
 configLoaded=true;
 return serverConfig;
}
if(isHostedEnv())void loadServerConfig();
function publicId(service){
 try{
  const saved=localStorage.getItem("breathe.id."+(currentUser?.id||"local")+"."+service)||"";
  if(saved)return saved;
 }catch{}
 return service==="spotify"?serverConfig.spotifyClientId:service==="google"?serverConfig.googleClientId:"";
}
function copyTextValue(val,label){
 if(navigator.clipboard?.writeText){
  navigator.clipboard.writeText(val).then(()=>alertToast("Đã sao chép "+label+"."),()=>alertToast("Không sao chép được."));
 }else{alertToast("Hãy bôi đen và sao chép thủ công.")}
}
async function setupAccounts(){
 await loadServerConfig();
 const dlg=document.getElementById("accounts");
 const spotifyRedirect=redirect();
 const googleOrigin=location.origin;
 dlg.innerHTML=`<form method="dialog" class="row"><h2 id="account-title">Tài khoản</h2><button class="btn">Đóng</button></form>
 <h3>Spotify</h3><p>${sToken?"Đã cấp quyền trong thẻ này.":"Chưa liên kết với bản web."} Điều khiển thiết bị đang mở Spotify.</p>
 <h3>Google Calendar</h3><p>${gToken?"Đã cấp quyền trong thẻ này.":"Chưa có đồng bộ trực tiếp."} Chỉ đọc thời gian bận của lịch chính. Không lấy nội dung cuộc hẹn.</p>
 ${hostOK()?`<form id="config" class="form"><label>Spotify Client ID<input name="spotify" value="${text(publicId('spotify'))}" pattern="[a-zA-Z0-9]{32}"></label>
 <label>Google OAuth Client ID<input name="google" value="${text(publicId('google'))}" pattern="[a-zA-Z0-9.\\-]+[.]apps[.]googleusercontent[.]com"></label>
 <p class="quiet">Địa chỉ trả về Spotify · <code>${text(spotifyRedirect)}</code> <button type="button" class="btn" id="copy-spotify-uri">Sao chép</button><br>Nguồn JavaScript Google · <code>${text(googleOrigin)}</code> <button type="button" class="btn" id="copy-google-origin">Sao chép</button></p>
 <p>Chỉ nhập mã ứng dụng công khai. Lưu rồi chọn Kết nối ở thẻ tương ứng.</p><button class="btn primary">Lưu cấu hình</button></form>`:
 '<p class="notice">File ngoại tuyến chỉ mở được từng dịch vụ. Đăng nhập trực tiếp cần bản web đã đăng ký địa chỉ với Google và Spotify.</p>'}
 <div class="flow-actions"><a class="btn" rel="noopener noreferrer" target="_blank" href="https://open.spotify.com/">Mở Spotify ↗</a><a class="btn" rel="noopener noreferrer" target="_blank" href="https://calendar.google.com/">Mở lịch ↗</a>
 ${sToken||gToken?'<button class="btn" id="forget-session">Ngắt cả hai trong thẻ này</button>':""}</div>`;
 dlg.querySelector("#copy-spotify-uri")?.addEventListener("click",()=>copyTextValue(spotifyRedirect,"địa chỉ Spotify"));
 dlg.querySelector("#copy-google-origin")?.addEventListener("click",()=>copyTextValue(googleOrigin,"nguồn Google"));
 const form=dlg.querySelector("#config");
 if(form)form.onsubmit=e=>{e.preventDefault();try{
  for(const [k,v] of new FormData(form))localStorage.setItem("breathe.id."+(currentUser?.id||"local")+"."+k,v.trim());
  dlg.close();alertToast("Đã lưu mã ứng dụng trên máy này.")
 }catch{alertToast("Máy không cho phép lưu cấu hình.")}};
 const leave=dlg.querySelector("#forget-session");
 if(leave)leave.onclick=()=>{authGeneration++;sToken=gToken="";agenda=snapshot;player={};dlg.close();render()};
 dlg.showModal();
}
function b64url(bytes){return btoa(String.fromCharCode(...bytes)).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_")}
async function startSpotify(){
 const random=()=>b64url(crypto.getRandomValues(new Uint8Array(48)));
 const verifier=random(),nonce=random();
 const challenge=b64url(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier))));
 sessionStorage.setItem("breathe.pending."+(currentUser?.id||"local"),JSON.stringify({verifier,nonce,time:Date.now()}));
 const qs=new URLSearchParams({client_id:publicId("spotify"),response_type:"code",redirect_uri:redirect(),scope:"user-read-playback-state user-modify-playback-state",state:nonce,code_challenge:challenge,code_challenge_method:"S256"});
 location.assign("https://accounts.spotify.com/authorize?"+qs);
}
async function resumeSpotify(){
 if(!hostOK())return;
 const q=new URLSearchParams(location.search);
 if(!q.has("state")||(!q.has("code")&&!q.has("error")))return;
 const stash=JSON.parse(sessionStorage.getItem("breathe.pending."+(currentUser?.id||"local"))||"null");
 sessionStorage.removeItem("breathe.pending."+(currentUser?.id||"local"));
 history.replaceState(null,"",location.pathname+"#summary");
 document.getElementById("opening")?.close();
 render();
 if(!stash||q.get("state")!==stash.nonce||!q.has("code")||Date.now()-stash.time>600000){alertToast("Chưa cấp quyền Spotify. Hãy kết nối lại.");return}
 try{
 const res=await fetch("https://accounts.spotify.com/api/token",{method:"POST",body:new URLSearchParams({client_id:publicId("spotify"),grant_type:"authorization_code",code:q.get("code"),redirect_uri:redirect(),code_verifier:stash.verifier})});
 if(!res.ok)throw Error();
 sToken=(await res.json()).access_token;
 if(!sToken)throw Error();
 await accountAction("spotify");
 }catch{alertToast("Không thể hoàn tất đăng nhập Spotify.")}
}
async function spotifyRequest(op,quiet=false){
 const gen=authGeneration;
 const url="https://api.spotify.com/v1/me/player";
 const response=await fetch(op?url+"/"+op:url,{method:op?"PUT":"GET",headers:{Authorization:"Bearer "+sToken}});
 if(gen!==authGeneration)return;
 if(response.status===401){sToken="";player={};render();throw Error("Phiên Spotify đã hết hạn. Hãy kết nối lại.")}
 if(response.status===429){nextSpotify=Date.now()+Math.max(30,Number(response.headers.get("Retry-After"))||30)*1000;throw Error("Spotify yêu cầu chờ.")}
 if(!response.ok)throw Error(response.status===403?"Spotify không cho phép điều khiển thiết bị này. Kiểm tra quyền và gói tài khoản.":"Mở Spotify trên một thiết bị và thử lại.");
 if(op){setTimeout(()=>{if(gen===authGeneration)accountAction("spotify")},800);return}
 const x=response.status===204?null:await response.json();
 if(gen!==authGeneration)return;
 player=x?{active:true,playing:x.is_playing,title:x.item?.name||"Spotify",note:[x.item?.artists?.map(v=>v.name).join(", "),x.is_playing?"Đang phát":"Tạm dừng"].filter(Boolean).join(" · ")}:{note:"Chưa có thiết bị phát. Mở Spotify rồi cập nhật."};
 if(!quiet&&route()==="summary")render();
}
function googleSignIn(){
 const gen=authGeneration;
 if(!window.google?.accounts?.oauth2){
   let lib=document.getElementById("google-oauth");
   if(lib)return;
   lib=document.createElement("script");lib.id="google-oauth";lib.src="https://accounts.google.com/gsi/client";
   lib.onload=()=>alertToast("Google đã sẵn sàng. Bấm Kết nối để chọn tài khoản.");
   lib.onerror=()=>{lib.remove();alertToast("Không tải được Google. Kiểm tra mạng.")};
   document.head.append(lib);return;
 }
 google.accounts.oauth2.initTokenClient({client_id:publicId("google"),scope:"https://www.googleapis.com/auth/calendar.freebusy",include_granted_scopes:false,
 callback:r=>{if(gen!==authGeneration)return;if(!r.access_token){alertToast("Google chưa cấp quyền.");return}gToken=r.access_token;accountAction("google")},
 error_callback:()=>alertToast("Đăng nhập Google chưa hoàn tất.")}).requestAccessToken();
}
let calendarRequest=0;
async function syncGoogle(){
 const ticket=++calendarRequest;
 const gen=authGeneration,from=localDay(),to=offsetDate(from,7);
 try{
 const resp=await fetch("https://www.googleapis.com/calendar/v3/freeBusy",{method:"POST",headers:{Authorization:"Bearer "+gToken,"Content-Type":"application/json"},body:JSON.stringify({items:[{id:"primary"}],timeMin:from+"T00:00:00+07:00",timeMax:to+"T00:00:00+07:00",timeZone:"Asia/Ho_Chi_Minh"})});
 if(gen!==authGeneration||ticket!==calendarRequest)return;
 if(resp.status===401){gToken="";throw Error("Google đã hết phiên. Hãy kết nối lại.")}
 if(!resp.ok)throw Error("Chưa cập nhật được lịch.");
 const data=(await resp.json()).calendars?.primary;
 if(!Array.isArray(data?.busy)||data.errors?.length||data.busy.some(b=>!(Date.parse(b?.end)>Date.parse(b?.start))))throw Error("Không đọc được lịch chính.");
 if(gen!==authGeneration||ticket!==calendarRequest)return;
 agenda={checked:true,from,to,busy:data.busy,source:"Đã kiểm tra "+short(from)+" – "+short(offsetDate(to,-1))+" · "+clockVN(Date.now())};
 }catch(error){
   if(gen!==authGeneration||ticket!==calendarRequest)return;
   agenda={checked:false,from:"",to:"",busy:[],source:"Cập nhật lỗi · chưa biết lịch bận"};
   if(route()==="summary")render();
   throw error;
 }
 if(route()==="summary")render();
}
async function accountAction(key){
 try{
 if(key==="setup"||!hostOK())return setupAccounts();
 if(key==="toggle"&&sToken)return await spotifyRequest(player.playing?"pause":"play");
 if(!publicId(key))return setupAccounts();
 if(key==="spotify")return sToken?await spotifyRequest():await startSpotify();
 if(key==="google")return gToken?await syncGoogle():googleSignIn();
 }catch(e){if(key==="spotify"||key==="toggle")player={};alertToast(e.message||"Không thể kết nối.")}
}

