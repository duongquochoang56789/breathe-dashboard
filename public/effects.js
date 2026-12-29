"use strict";
function calmMode(){
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}
const fxClaimed = new WeakSet();
function animateNav(prev) {
  if(calmMode()) return;
  const item=document.querySelector("nav [aria-current]");
  if(!item?.getBoundingClientRect) return;
  const r=item.getBoundingClientRect();
  if(prev && r.width && item.animate) {
    item.animate([{transform:`translateX(${prev.left-r.left+(prev.width-r.width)/2}px) scaleX(${prev.width/r.width})`,color:"#ffffff00"},
      {transform:"translateX(0) scaleX(1)",color:"#fff"}],{duration:450,easing:"cubic-bezier(.17,.8,.24,1)"});
  }
  const bar=item.parentElement;
  if(bar.scrollWidth>bar.clientWidth) bar.scrollTo({left:item.offsetLeft-(bar.clientWidth-r.width)/2,behavior:"smooth"});
}
function animateChange(root,previous) {
  if(calmMode())return;
  root.querySelectorAll(".dial").forEach((el,i)=>{
    const from=previous[i], to=el.style.getPropertyValue("--amount");
    if(!from||from===to||!el.animate)return;
    el.animate([{"--amount":from},{"--amount":to}],{duration:620,easing:"cubic-bezier(.22,.73,.24,1)"});
    el.querySelector("div")?.animate?.([{scale:".84",opacity:.25},{scale:"1.06",offset:.55},{scale:"1",opacity:1}],{duration:540});
  });
}
function runDetails(root) {
  if(calmMode()) return;
  const ease="cubic-bezier(.16,.85,.24,1)";
  const group=(selector,start,delay,stagger,length)=>{
    root.querySelectorAll(selector).forEach((el,i)=>{
      if(el.animate) fxClaimed.add(el);
      el.animate?.([start,{opacity:1,translate:"0px 0px",scale:"1",filter:"blur(0px)"}],
        {duration:length,delay:delay+Math.min(i,34)*stagger,easing:ease,fill:"backwards"});
    });
  };
  group(".trio > .card,.shortcuts a",{opacity:0,translate:"0px 32px",scale:".96"},155,68,800);
  if(typeof IntersectionObserver!=="function")group(".calendar-day",{opacity:0,scale:".52",translate:"0px 5px"},180,16,440);
  group(".sectors button,.mood .btn,.filters .btn",{opacity:0,translate:"-13px 0px"},95,48,480);
  group(".mini-habits .dot-row .check",{opacity:0,scale:".15"},480,21,425);
  group(".theme h1,.forest h1,.dash-title h1,.plan-cover h1,.letter h2",{opacity:0,translate:"0px 20px",filter:"blur(7px)"},120,110,890);
  group(".memory-grid .memory",{opacity:0,translate:"0px 24px",scale:".93"},210,105,740);
  root.querySelectorAll(".dial div").forEach(el=>{
    const label=el.firstChild, value=parseInt(label?.nodeValue,10);
    if(!value) return;
    const t0=performance.now()+180;
    const count=t=>{
      if(!el.isConnected) return;
      let x=Math.min(1,Math.max(0,(t-t0)/950));
      label.nodeValue=Math.round(value*(1-Math.pow(1-x,3)))+"%";
      if(x<1) requestAnimationFrame(count);
    };
    requestAnimationFrame(count);
  });
}
function attachCover(cover){
  if(!cover?.getBoundingClientRect||calmMode())return;
  const move=(x,y)=>{
    cover.style.setProperty("--shift-x",x*12+"px");
    cover.style.setProperty("--shift-y",y*10+"px");
    cover.style.setProperty("--light",(50+43*x)+"%");
    cover.style.setProperty("--tilt",x*4+"deg");
  };
  cover.addEventListener("pointermove",ev=>{
    if(ev.pointerType==="touch")return;
    const r=cover.getBoundingClientRect();
    move(2*(ev.clientX-r.left)/r.width-1,2*(ev.clientY-r.top)/r.height-1);
  });
  cover.addEventListener("pointerleave",()=>move(0,0));
}
function finishMark(button) {
  if(calmMode()||!button?.animate||button.getAttribute("aria-pressed")!=="true") return;
  if(!button.matches(".check,[data-command=mood],[data-command=mood-pick]")) return;
  const r=button.getBoundingClientRect();
  const mood=button.dataset.command==="mood";
  if(mood) main.querySelector(".calendar-day.is-selected")?.animate?.(
    [{scale:".72",borderRadius:"50%"},{scale:"1.15",offset:.58},{scale:"1"}],{duration:530});
  const colors=["#478966","#df9b96","#e1ba61","#7dbbb3"];
  for(let i=0;i<10;i++){
    const leaf=document.createElement("i");
    const angle=Math.PI*2*i/10;
    leaf.className=i%3===0?"mark-leaf glint":"mark-leaf";
    const radius=i%2?36:25;
    const x=radius*Math.cos(angle),y=radius*Math.sin(angle);
    Object.assign(leaf.style,{left:(r.left+r.width/2)+"px",top:(r.top+r.height/2)+"px",color:colors[i%4]});
    document.body.append(leaf);
    const fx=leaf.animate([{transform:"translate(-50%,-50%) scale(.18)",opacity:0},
      {transform:`translate(${x*.6}px,${y*.6-5}px) rotate(${i*36}deg)`,opacity:1,offset:.32},
      {transform:`translate(${x}px,${y+5}px) rotate(${i*36+90}deg) scale(.25)`,opacity:0}],
      {duration:580+i*17,easing:"cubic-bezier(.23,.7,.32,1)"});
    fx.onfinish=fx.oncancel=()=>leaf.remove();
  }
}
(function plannerMotion(){
  const root=document.getElementById("main")||document.querySelector("main");
  const EASE="cubic-bezier(.2,.8,.3,1)";
  const HOLD_PROPS=["opacity","transform","transform-origin","translate","scale"];
  let io=null,mo=null,generation=0,mq=null;
  let hidden=new Set(),pending=new Map();
  let scrollAnims=new Set(),modeAnims=new Set();
  let hoverSector=null,focusSector=null,activeWheel=null;

  const reduced=()=>{
    try{return typeof matchMedia==="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches;}
    catch{return false;}
  };
  const canAnimate=el=>!!el&&typeof el.animate==="function";
  const schedule=fn=>{
    if(typeof queueMicrotask==="function") queueMicrotask(fn);
    else Promise.resolve().then(fn);
  };

  function hold(el,styles){
    const saved=HOLD_PROPS.map(prop=>[prop,el.style.getPropertyValue(prop)]);
    for(const prop of Object.keys(styles)) el.style.setProperty(prop,styles[prop]);
    const record={el,saved};
    hidden.add(record);
    return record;
  }
  function restore(record){
    if(!record?.el?.style) return;
    for(const prop of HOLD_PROPS) record.el.style.removeProperty(prop);
    for(const [prop,value] of record.saved){
      if(value) record.el.style.setProperty(prop,value);
    }
  }
  function forceRestoreHidden(){
    for(const record of Array.from(hidden)){
      restore(record);
      hidden.delete(record);
    }
    pending.clear();
  }
  function cancelBucket(bucket){
    for(const record of Array.from(bucket)){
      bucket.delete(record);
      try{record.anim.cancel();}catch{}
    }
  }
  function play(el,frames,options,bucket){
    if(!canAnimate(el)) return null;
    let anim=null;
    try{anim=el.animate(frames,options);}catch{return null;}
    const record={anim,el};
    bucket.add(record);
    const done=()=>bucket.delete(record);
    anim.onfinish=done;
    anim.oncancel=done;
    return anim;
  }

  function cleanupScroll(){
    generation++;
    if(io){
      try{io.disconnect();}catch{}
      io=null;
    }
    forceRestoreHidden();
    cancelBucket(scrollAnims);
  }

  function reveal(target){
    if(!target||target.done) return;
    target.done=true;
    for(const item of target.items){
      hidden.delete(item.record);
      restore(item.record);
    }
    for(const item of target.items){
      const {el,index}=item;
      if(!el.isConnected) continue;
      fxClaimed.add(el);
      if(target.kind==="bars"){
        play(el,
          [{opacity:.18,transform:"scaleY(.18)"},{opacity:1,transform:"scaleY(1.06)",offset:.72},{opacity:1,transform:"scaleY(1)"}],
          {duration:520,delay:Math.min(index,12)*42,easing:EASE,fill:"backwards"},scrollAnims);
      } else {
        play(el,
          [{opacity:0,translate:"0 7px",scale:".72"},{opacity:1,translate:"0 0",scale:"1"}],
          {duration:420,delay:Math.min(index,31)*16,easing:EASE,fill:"backwards"},scrollAnims);
      }
    }
  }

  function setupScroll(container){
    if(!container||reduced()||typeof IntersectionObserver!=="function") return;
    const targets=new Map();
    for(const box of Array.from(container.querySelectorAll(".bars"))){
      if(!box.isConnected||box.closest?.(".report")) continue;
      const items=[];
      Array.from(box.querySelectorAll("i")).forEach((el,index)=>{
        if(!canAnimate(el)||fxClaimed.has(el)) return;
        try{el.getAnimations?.().forEach(anim=>{try{anim.cancel();}catch{}});}catch{}
        items.push({el,index,record:hold(el,{opacity:"0",transform:"scaleY(.18)","transform-origin":"bottom"})});
      });
      if(items.length) targets.set(box,{kind:"bars",items,done:false});
    }
    for(const grid of Array.from(container.querySelectorAll(".calendar-grid"))){
      if(!grid.isConnected||grid.closest?.(".report")) continue;
      const items=[];
      Array.from(grid.querySelectorAll(".calendar-day")).forEach((el,index)=>{
        if(!canAnimate(el)||fxClaimed.has(el)) return;
        let busy=false;
        try{busy=typeof el.getAnimations==="function"&&el.getAnimations().length>0;}catch{busy=false;}
        if(busy) return;
        items.push({el,index,record:hold(el,{opacity:"0",translate:"0 7px",scale:".72"})});
      });
      if(items.length) targets.set(grid,{kind:"days",items,done:false});
    }
    if(!targets.size) return;
    pending=targets;
    const token=generation;
    let observer=null;
    try{
      observer=new IntersectionObserver(entries=>{
        if(token!==generation) return;
        for(const entry of entries){
          if(!entry?.isIntersecting) continue;
          const target=targets.get(entry.target);
          if(!target) continue;
          targets.delete(entry.target);
          try{observer.unobserve(entry.target);}catch{}
          reveal(target);
        }
        if(!targets.size){
          pending.clear();
          try{observer.disconnect();}catch{}
          if(io===observer) io=null;
        }
      },{root:null,rootMargin:"0px 0px -8% 0px",threshold:.1});
    }catch{observer=null;}
    if(!observer){
      forceRestoreHidden();
      return;
    }
    io=observer;
    try{
      for(const target of Array.from(targets.keys())){
        if(targets.has(target)) observer.observe(target);
      }
    }catch{
      try{observer.disconnect();}catch{}
      if(io===observer) io=null;
      forceRestoreHidden();
    }
  }

  function pruneModeAnims(){
    for(const record of Array.from(modeAnims)){
      if(record.el?.isConnected) continue;
      modeAnims.delete(record);
      try{record.anim.cancel();}catch{}
    }
  }
  function animateMode(direction){
    cancelBucket(modeAnims);
    if(!root) return;
    Array.from(root.children).forEach((el,index)=>{
      play(el,
        [{opacity:.35,translate:`${direction*16}px 0`},{opacity:1,translate:"0 0"}],
        {duration:260,delay:Math.min(index,6)*22,easing:"cubic-bezier(.2,.78,.25,1)",fill:"backwards"},modeAnims);
    });
  }

  function sectorButton(node){
    return node?.closest?.(".sectors button")||null;
  }
  function clearWheel(){
    if(activeWheel?.classList) activeWheel.classList.remove("is-sector-emphasis");
    activeWheel=null;
  }
  function showSector(button){
    const card=button.closest(".wheel-card");
    const nextWheel=card?.querySelector(".wheel");
    if(!nextWheel?.classList) return;
    if(activeWheel&&activeWheel!==nextWheel) clearWheel();
    const siblings=Array.from(button.parentElement?.children||[]);
    const index=Math.max(0,siblings.indexOf(button));
    const swatch=button.querySelector("i");
    const accent=(swatch&&(swatch.style.backgroundColor||swatch.style.background))||"#8bb89d";
    try{
      nextWheel.style.setProperty("--wheel-angle",(index*36)+"deg");
      nextWheel.style.setProperty("--wheel-accent",accent);
    }catch{}
    nextWheel.classList.add("is-sector-emphasis");
    activeWheel=nextWheel;
  }
  function applySector(){
    const button=focusSector||hoverSector;
    if(!button||!root?.contains(button)){
      clearWheel();
      return;
    }
    showSector(button);
  }
  function clearSector(){
    hoverSector=null;
    focusSector=null;
    clearWheel();
    root?.querySelectorAll(".wheel.is-sector-emphasis").forEach(wheel=>wheel.classList.remove("is-sector-emphasis"));
  }

  function sync(){
    cleanupScroll();
    clearSector();
    pruneModeAnims();
    if(reduced()) return;
    if(root?.classList?.contains?.("is-entering"))setupScroll(root);
  }

  if(root){
    root.addEventListener("pointerover",event=>{
      if(reduced()||event.pointerType==="touch") return;
      const button=sectorButton(event.target);
      if(!button||hoverSector===button) return;
      hoverSector=button;
      applySector();
    });
    root.addEventListener("pointerout",event=>{
      const button=sectorButton(event.target);
      if(!button||hoverSector!==button) return;
      const next=sectorButton(event.relatedTarget);
      if(next===button) return;
      hoverSector=next||null;
      applySector();
    });
    root.addEventListener("focusin",event=>{
      if(reduced()) return;
      const button=sectorButton(event.target);
      if(!button) return;
      let keyboard=true;
      try{keyboard=typeof button.matches!=="function"||button.matches(":focus-visible");}catch{keyboard=true;}
      if(!keyboard) return;
      focusSector=button;
      applySector();
    });
    root.addEventListener("focusout",event=>{
      const button=sectorButton(event.target);
      if(!button||focusSector!==button) return;
      if(sectorButton(event.relatedTarget)===button) return;
      focusSector=null;
      applySector();
    });
    root.addEventListener("click",event=>{
      const button=event.target?.closest?.('[data-command="task-mode"],[data-command="goal-mode"]');
      if(!button||!root.contains(button)) return;
      const command=button.dataset.command;
      const buttons=Array.from(button.parentElement?.querySelectorAll?.(`[data-command="${command}"]`)||[]);
      const nextIndex=buttons.indexOf(button);
      const activeIndex=buttons.findIndex(item=>item.getAttribute("aria-pressed")==="true");
      const direction=activeIndex>=0&&nextIndex>=0&&nextIndex<activeIndex?-1:1;
      const before=root.firstElementChild;
      schedule(()=>{
        if(reduced()) return;
        if(root.firstElementChild===before) return;
        if(!mo) sync();
        animateMode(direction);
      });
    });

    if(typeof MutationObserver==="function"){
      try{
        mo=new MutationObserver(records=>{
          let replaced=false;
          for(const record of records){
            if(record?.type==="childList"&&record.target===root){
              replaced=true;
              break;
            }
          }
          if(replaced) sync();
        });
        mo.observe(root,{childList:true});
      }catch{mo=null;}
    }
    if(root.children.length) sync();
    else if(!mo){
      const initial=()=>sync();
      if(typeof requestAnimationFrame==="function") requestAnimationFrame(initial);
      else setTimeout(initial,0);
    }
  }

  try{
    mq=typeof matchMedia==="function"?matchMedia("(prefers-reduced-motion: reduce)"):null;
  }catch{mq=null;}
  if(mq){
    const onChange=()=>{
      if(mq.matches){
        cleanupScroll();
        cancelBucket(modeAnims);
        clearSector();
      } else sync();
    };
    if(typeof mq.addEventListener==="function") mq.addEventListener("change",onChange);
    else if(typeof mq.addListener==="function") mq.addListener(onChange);
  }
})();
