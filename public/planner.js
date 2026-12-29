"use strict";
// Pure local planning. Training data is built into intent.js. No prompt leaves the browser.
globalThis.BreathePlanner=(()=>{
  const normalize=s=>s.normalize("NFD").replace(/\p{M}/gu,"").replace(/đ/gi,"d").toLowerCase();
  const pad=n=>String(n).padStart(2,"0");
  const clean=s=>s.trim().replace(/^[\s:.,–—-]+|[\s.,!?]+$/gu,"").replace(/\s+/g," ");
  const durationWords={một:1,hai:2,ba:3,bốn:4,năm:5,sáu:6,bảy:7,tám:8,chín:9,mười:10};
  const normalizeDuration=s=>s.replace(/\b(trong|sau)\s+(một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười)\s+(tuần|tháng|ngày)/giu,(_,a,n,u)=>a+" "+durationWords[n.toLowerCase()]+" "+u);
  function timing(input,today){
    input=normalizeDuration(input);
    let title=input,date="",time="",invalid=false;
    const year=+today.slice(0,4);
    const day=n=>new Date(Date.parse(today+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
    function take(re,cb){
      // "Gọi cho Mai" names a person. Preserve the name even when a date follows.
      const match=normalize(title).replace(/\b(cho|gap|goi|chi|ban|co|em|voi|gui|anh)\s+mai\b/g,x=>x.slice(0,-3)+"___").match(re);
      if(match){
        cb(...match);
        title=title.slice(0,match.index)+" "+title.slice(match.index+match[0].length);
      }
    }
    const prefix="(?:\\b(?:(?:co )?han(?: hoan thanh| chot)?|deadline|xong|truoc|vao|trong|den|cho den|ngay)\\s*:?\\s+)?";
    take(new RegExp(prefix+"\\b(?:ngay )?(\\d{1,2})[/-](\\d{1,2})(?:[/-](\\d{4}))?\\b"),(_,d,m,y)=>{
      const md=pad(m)+"-"+pad(d);
      date=(y||year+(md<today.slice(5)?1:0))+"-"+md;
      const stamp=Date.parse(date+"T00:00:00Z");
      if(!Number.isFinite(stamp)||new Date(stamp).toISOString().slice(0,10)!==date){date="";invalid=true}
    });
    if(!invalid&&!date)take(/\b(?:(?:trong|sau)\s+(\d{1,3})\s+(ngay|tuan|thang)|(\d{1,3})\s+(ngay|tuan|thang)\s+nua)\b/,(_,n,u,m,v)=>{
      const count=+(n||m),unit=u||v;
      if(unit!=="thang"){date=day(count*(unit==="tuan"?7:1));return}
      const month=+today.slice(5,7)-1+count;
      const cap=new Date(Date.UTC(year,month+1,0)).getUTCDate();
      date=new Date(Date.UTC(year,month,Math.min(cap,+today.slice(8)))).toISOString().slice(0,10);
    });
    if(!invalid&&!date)take(new RegExp(prefix+"\\b(hom nay|ngay mai|mai|ngay kia|ngay mot|tuan sau|cuoi tuan|cuoi nam(?! (?:sau|toi|nay|20))|cuoi thang(?: sau| nay)?|(?:cuoi )?nam (?:sau|toi|nay|20\\d\\d)|(?:thu (?:[2-7]|hai|ba|tu|nam|sau|bay)|chu nhat)(?: tuan (?:sau|nay))?)\\b"),(_,d)=>{
      const dow=(new Date(today+"T00:00:00Z").getUTCDay()+6)%7;
      if(d==="cuoi nam")date=year+"-12-31";
      else if(d.includes("nam ")&&!d.startsWith("thu"))date=(Number(d.slice(-4))||year+(d.endsWith("nay")?0:1))+"-12-31";
      else if(d.startsWith("cuoi thang"))date=new Date(Date.UTC(year,+today.slice(5,7)+(d.endsWith("sau")?1:0),0)).toISOString().slice(0,10);
      else if(d.startsWith("thu ")||d.startsWith("chu ")){
        const k=d.split(" ")[1],i=d.startsWith("chu")?6:/^\d$/.test(k)?+k-2:["hai","ba","tu","nam","sau","bay"].indexOf(k);
        date=day(i-dow+(d.endsWith("tuan sau")?7:d.endsWith("tuan nay")?0:i<dow?7:0));
      }else date=day({"hom nay":0,"ngay mai":1,mai:1,"ngay kia":2,"ngay mot":2,"tuan sau":7,"cuoi tuan":6-dow}[d]);
    });
    take(/\b(?:vao\s+)?(?:luc\s+)?(?:(sang|chieu|toi|trua)\s+)?(\d{1,2})(?::(\d\d)|\s*(?:h|gio)(?:\s*(\d{1,2})(?:\s*phut)?|\s*(ruoi))?)(?:\s+(sang|chieu|toi|trua))?\b/,(_,before,h,m,n,half,after)=>{
      const period=after||before||normalize(input).match(/\b(sang|chieu|trua|toi) (?:ngay )?mai\b/)?.[1];
      h=+h;const minute=Number(m||n||(half?30:0));
      if(h>23||minute>59){invalid=true;return}
      if(period&&period!=="sang"&&h<12)h+=12;
      if(h===12&&period==="sang")h=0;
      time=pad(h)+":"+pad(minute);
    });
    if(date)title=title.replace(/(^|\s)(sáng|chiều|trưa|tối)(?=\s|$)/iu," ");
    return {date,time,title:clean(title),invalid};
  }
  function areaIndex(s){
    const t=normalize(s);
    if(/\b(can nha|ngoi nha|nha ven bien|can ho)\b/.test(t))return 7;
    return [ [/tiet kiem|trieu|ty dong|tai chinh|thu nhap|dau tu|tra no/,1],
      [/chay bo|chay \d|marathon|gym|boi loi|suc khoe|tap the|giam can|yoga|the duc|di bo|dap xe/,2],
      [/gia dinh|ban be|cha me|bo me|nguoi yeu|ket hon/,3],
      [/thien|thu gian|tinh than|binh yen|giac ngu/,5],
      [/doc sach|cuon sach|ngoai ngu|hoc |tieng anh|ielts|chung chi|du lich|cay dan/,6],
      [/can ho|ngoi nha|nha rieng|nha ven|vuon cay|chung cu|bien xanh|noi that/,7],
      [/tinh nguyen|cong dong|tu thien/,8],[/tam linh|biet on/,9],
      [/du an|khach hang|kinh doanh|su nghiep|cong viec|ra mat|san pham|doanh thu|thuong hieu/,0]
    ].find(([re])=>re.test(t))?.[1]??4;
  }
  function related(s,goals){
    const fold=t=>normalize(t).replace(/[^\p{L}\d]+/gu," ").trim();
    const terms=t=>new Set(fold(t).split(" ").filter(w=>w.length>1&&!/^(cua|voi|cho|nhung|cac|mot|lan|muc|tieu|viec|hang|moi|ngay|nam|thang|tuan|dat|nhac|toi|anh|em|va|de|di|duoc|thanh|lam)$/.test(w)));
    const tokens=terms(s);
    const scored=goals.map(g=>{
      const words=[...terms(g.title)];
      const count=words.filter(w=>tokens.has(w)).length;
      return {g,score:fold(g.title).length>=4&&(" "+fold(s)+" ").includes(" "+fold(g.title)+" ")?10+words.length:
        count>=2||words.some(w=>w.length>=5&&tokens.has(w))?count/Math.max(1,words.length)+count:0};
    }).sort((a,b)=>b.score-a.score);
    return scored[0]?.score>(scored[1]?.score||0)?scored[0].g.id:"";
  }
  const start=/^(?:(?:hãy|giúp (?:anh|em|tôi|mình)|(?:anh|em|tôi|mình) (?:muốn|cần)|cho (?:anh|em|tôi|mình)|tạo|thêm|lập|đặt(?= (?:cho |giúp |một |mục tiêu|thói quen|việc|lịch nhắc|nhắc))|một(?= (?:mục tiêu|thói quen|việc|công việc|thẻ tầm nhìn))|ghi lại|lên lịch|giúp|giùm)\s+)*(?:(mục tiêu|công việc|việc|task|tầm nhìn|thẻ tầm nhìn|thói quen|nhắc (?:tôi|mình|anh|em)|nhắc việc|nhắc)(?=\s|:|$)\s*(?:(?:là|cho (?:anh|em|tôi|mình))\s+)?)?[\s:–-]*/iu;
  const explicit={"mục tiêu":"goal","tầm nhìn":"vision","thẻ tầm nhìn":"vision","thói quen":"habit"};
  const splitInput=input=>input.normalize("NFC").replace(/\s+(?:và|rồi|sau đó)\s+(?=(?:gọi |mua |nộp |gửi |viết |đi |đặt lịch |họp |chuẩn bị |kiểm tra |thanh toán |tập |đọc |làm |nhắn ))/giu,"; ").split(/[\n;]+|(?:[,.]\s+|\s+(?:và|rồi|sau đó)\s+)(?=(?:ngày mai|hôm nay|mai |sáng mai|chiều mai|tối mai|thứ [2-7]|lúc \d|\d{1,2}(?:h|:\d)|(?:thêm |tạo |đặt )?(?:nhắc |mục tiêu|thói quen|việc |công việc |tầm nhìn)|mỗi (?:ngày|sáng|tối)))/iu).map(clean).filter(Boolean);
  function plan(input,ctx){
    const pieces=splitInput(input);
    if(pieces.length>12)throw Error("Hãy chia thành từng tin tối đa 12 mục để dễ kiểm tra.");
    let parent=ctx.parent||"",lastDate="";
    const goals=[...ctx.goals],result=[];
    for(const raw of pieces){
      const m=raw.match(start),label=m[1]?.toLowerCase();
      let body=raw.slice(m[0].length).trim().replace(/^(?:là |muốn |cần )/iu,"");
      const meta={};
      body=body.replace(/(?:^|[, ]+)(ghi chú|nhóm|lĩnh vực)\s*:?\s+([^,]+)/giu,(_,k,v)=>{meta[k.toLowerCase()]=clean(v);return " "});
      const t=timing(body,ctx.today);
      const k=label?(explicit[label]||"task"):parent&&result.length&&!/^(?:mỗi|hằng|hàng) /iu.test(body)?"task":BreatheIntent.predict(body,ctx.kind);
      const kind=label?k:/\b(moi ngay|hang ngay|moi sang|moi toi|moi tuan|moi dem)\b/.test(normalize(body))?"habit":t.time||/^(?:mai|hôm nay|ngày mai|sáng mai|chiều mai|tối mai)\s/iu.test(body)?"task":k;
      const area=ctx.areas.find(a=>normalize(a)===normalize(meta["lĩnh vực"]||""))||ctx.areas[areaIndex(body)];
      const linked=body.match(/\s+(?:gắn (?:với |vào )?|thuộc |cho |của |liên kết với )mục tiêu\s+(.+)$/iu);
      let title=kind==="vision"||kind==="habit"?clean(body):t.title;
      const match=related(linked?.[1]||title,goals);
      if(kind==="task"&&linked&&match)title=clean(title.split(/\s+(?:gắn (?:với |vào )?|thuộc |cho |của |liên kết với )mục tiêu\s+/iu)[0]);
      const id=ctx.uid();
      if(kind==="goal"){goals.push({id,title});parent=id}
      if(kind==="task"&&t.date)lastDate=t.date;
      if(kind!=="task")lastDate="";
      result.push({id,kind,title:title.charAt(0).toUpperCase()+title.slice(1),category:meta["nhóm"]||area,area,note:meta["ghi chú"]||"",
        due:t.date,date:t.date||(t.invalid?"":(t.time&&lastDate)||ctx.selected||ctx.today),reminderTime:t.time||ctx.clock||"09:00",goalId:linked?match:parent||match,invalid:t.invalid});
    }
    // A trailing date scopes an otherwise undated coordinated list.
    if(result.length>1&&result.every(d=>d.kind==="task")&&!/[;\n]/.test(input)){
      const dates=pieces.map(p=>timing(p,ctx.today).date);
      if(dates.filter(Boolean).length===1){
        const shared=dates.find(Boolean);
        for(const d of result)if(!d.invalid)d.date=shared;
      }
    }
    return result;
  }
  function record(d){
    const names={goal:["category","note","due","area"],vision:["category","note"],task:["date","reminderTime","goalId"],habit:[]};
    const base={goal:{steps:[]},task:{done:false},habit:{dates:{}},vision:{}}[d.kind];
    for(const key of ["id","title",...names[d.kind]])base[key]=d[key].trim();
    return base;
  }
  function append(next,drafts){
    const key={goal:"goals",vision:"vision",habit:"habits",task:"tasks"};
    for(const d of drafts)next[key[d.kind]].push(record(d));
  }
  return {plan,record,timing,related,append,splitInput,normalizeDuration};
})();

