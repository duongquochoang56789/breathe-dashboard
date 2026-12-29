"use strict";
/* One timeline in seconds drives the inline SVG and the rendered preview. */
function breatheScene(W,H,images){
  const portrait=W/H<.96;
  const s=Math.min(W/(portrait?790:1440),H/(portrait?1140:810));
  const w=W/s,h=H/s, X=w/2,Y=h/2;
  const round=v=>Math.round(v*1000)/1000, clamp=x=>Math.max(0,Math.min(1,x));
  const lerp=(a,b,u)=>a+(b-a)*u;
  const range=(x,y,t)=>clamp((t-x)/(y-x));
  const ease=x=>x*x*(3-2*x);
  const flow=x=>x*x*x*(x*(x*6-15)+10);
  const out=x=>1-(1-x)**4;
  const sequence=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join("");
  const label=(x,y,msg,size,face="Instrument Serif",style="normal",space=0,fill="#254c40",extra="")=>
   `<text x="${x}" y="${y}" font-size="${size}" font-family="${face}" font-style="${style}" letter-spacing="${space}" text-anchor="middle" fill="${fill}" ${extra}>${msg}</text>`;
  const star=(x,y,r,fill)=>`<path transform="translate(${x} ${y}) scale(${r})" fill="${fill}" d="M0 -1C.07 -.21 .23 -.1 .82 0C.22 .11 .09 .2 0 1C-.09 .2 -.22 .11 -.82 0C-.23 -.1 -.07 -.21 0 -1"/>`;
  const ticks=sequence(144,i=>`M${round(Math.sin(i*Math.PI/72)*229)} ${round(Math.cos(i*Math.PI/72)*229)}L${round(Math.sin(i*Math.PI/72)*(i%6?232:236))} ${round(Math.cos(i*Math.PI/72)*(i%6?232:236))}`);
  const words=["Bình yên","Yêu thương","Khám phá","Tự do","Trưởng thành","Sáng tạo"];
  const steps=[];
  function layer(id,initial,render,child=""){
    steps.push([id,render]);
    return `<g id="br-${id}" ${initial}>${child}</g>`;
  }
  const place=(x,y,k=1,a=0)=>`translate(${round(x)} ${round(y)}) rotate(${round(a)}) scale(${round(k)})`;
  const alpha=n=>round(clamp(n));
  const attrs=(transform,opacity=1)=>({transform,opacity:alpha(opacity)});
  const dots=sequence(13,i=>{
    const x=((i*179+32)%983)/983*w,y=((i*59+37)%259)/259*h;
    return layer("speck"+i,"",t=>attrs(place(x+9*Math.sin(t+i),y-10*t,1+.3*Math.sin(2*t+i)),(.42+.36*Math.cos(3*t+i))*ease(range(.08,.86,t))),star(0,0,i%3?4:7,i%2?"#82a89c":"#c39181"));
  });
  const softWords=sequence(4,i=>layer("whisper"+i,"",t=>attrs(place(X+(i%2?1:-1)*(t*22-45),h*[.127,.414,.64,.933][i]),.048),label(0,0,Array.from({length:10},(_,j)=>words[(i+j)%6]).join("　　 "),portrait?76:102,"Cormorant Garamond","italic",-2,"#669288")));
  const arc=Array.from("BREATHE / MY YEAR").map((letter,i)=>layer("type"+i,"",t=>{
    const p=out(range(.24+i*.033,.92+i*.033,t));
    return attrs(place(0,0,.84+.16*p,(i-8)*5.65-9*(1-p)),p);
  },label(0,-159,letter,13.2,"Be Vietnam Pro","normal",0,"#41665b"))).join("");
  const veil=sequence(7,i=>layer("wave"+i,"",t=>{
    const a=(t*.35+i/7)%1;
    return attrs(place(0,0,.975+.24*a,35*t+i*41),(.48-.2*a)*Math.sin(Math.PI*a));
  },`<ellipse rx="218" ry="210" stroke="url(#br-prism)" stroke-width="${i%2?2.4:1.3}" fill="none"/>`));
  const cluster=layer("pearl","",t=>{
    const a=out(range(0,1.16,t)),b=flow(range(2.42,3.28,t));
    return attrs(place(X,Y,.74+.26*a+.045*Math.sin(t*1.5)+.62*b),(.2+.8*a)*(1-b));
  },`<circle r="327" fill="url(#br-air)"/>${veil}<circle r="211" fill="url(#br-opal)" stroke="url(#br-prism)" stroke-width="2.5"/>
   ${layer("clock","",t=>attrs(place(0,0,1,t*6),.58),`<path d="${ticks}" fill="none" stroke="#769788" stroke-width="1.05"/>`)}
   ${layer("orbit","",t=>attrs(place(0,0,1,t*33-38)),`<circle r="220" fill="none" stroke="#85a99f" stroke-width=".8"/><circle cy="-220" r="5" fill="#91b8a8"/><circle cy="220" r="5" fill="#e7b7bc"/>`)}
   ${arc}
   ${layer("north","",t=>attrs(place(0,-109,1+.17*Math.cos(t*5),14*Math.sin(t*3))),star(0,0,17,"#578875"))}
   ${layer("vision","",t=>{const a=out(range(.13,1.27,t));return attrs(place(0,27*(1-a)),a)},label(0,-9,"Vision",98,"Instrument Serif","normal",-2.7,"#233831"))}
   ${layer("board","",t=>{const a=out(range(.35,1.49,t));return attrs(place(0,36*(1-a)),a)},label(-4,85,"Board",105,"Instrument Serif","italic",-2.8,"#4e826d"))}
   ${layer("date","",t=>attrs(place(0,0),ease(range(.63,1.37,t))),label(3,146,"2027",23,"Instrument Serif","normal",6,"#436b5d")+'<path d="M-79 139H-43M43 139H79" stroke="#648c77"/>')}`);
  const terms=words.map((txt,i)=>{
    const row=i%3,sign=i<3?-1:1;
    const x=portrait?X+(row-1)*246:X+sign*(row===1?506:443);
    const y=portrait?Y+sign*363:Y+136*(row-1);
    const delay=.38+row*.18+(i>=3?.095:0);
    return layer("word"+i,"",t=>{
      const p=out(range(delay,delay+.86,t)),q=flow(range(2.17+row*.09,3.02+row*.09,t));
      return attrs(place(lerp(x,X,q*.72),y+26*(1-p)+Math.sin(t*1.8+i)*4,.9+.1*p-.2*q),p*(1-q));
    },star(0,-42,7,"#86ac99")+label(0,9,txt,portrait?36:41,"Cormorant Garamond","italic",-.75,"#39574c",'font-weight="500"'));
  }).join("");
  const side=portrait?500:378,half=side/2,step=side+18,bar=42,span=step*7+18;
  const stops=["#b2dfd5","#d2d1ef","#ffe5bc","#bde6c1","#addde6","#f0cedf","#bde6ce"];
  const gradients=stops.map((c,i)=>`<stop offset="${i/6}" stop-color="${c}"/>`).join("");
  const perf=sequence(Math.floor(span/30),i=>`M${i*30-span/2+15} ${-half-30}h17v14h-17zM${i*30-span/2+15} ${half+16}h17v14h-17z`);
  const stills=[10,0,1,-1,2,3,11].map((n,i)=>{
    const x=(i-3)*step;
    if(n<0)return `<g clip-path="url(#br-perf)"><use xlink:href="#br-panorama"/></g>`;
    return `<g transform="translate(${x} 0)" clip-path="url(#br-perf)"><use xlink:href="#br-negative" x="${-half-(n%4)*side}" y="${-half-Math.floor(n/4)*side}"/></g>`;
  }).join("");
  const film=layer("reel","",t=>{
    const f=out(range(2.62,4.83,t)),g=flow(range(4.72,5.83,t));
    const offset=(1-flow(range(2.45,4.62,t)))*step*2.95;
    return attrs(place(X+offset,Y+(1-f)*135,1-.14*(1-f)+.16*g,-10*(1-f)-4*Math.sin(f*Math.PI)),ease(range(2.62,3.27,t))*(1-g));
  },`<rect x="${-span/2}" y="${-half-bar+14}" width="${span}" height="${side+bar*2}" rx="10" fill="#45685f" opacity=".07"/>
   <rect x="${-span/2}" y="${-half-bar}" width="${span}" height="${side+bar*2}" rx="10" fill="url(#br-film)"/>
   <path fill="#fff" fill-opacity=".94" d="${perf}"/>${stills}
   ${layer("gleam","",t=>attrs(place((range(3.12,4.92,t)-.5)*w*1.8,0,1),.45),`<rect x="-185" y="${-half-bar}" width="370" height="${side+bar*2}" fill="url(#br-glass)" transform="skewX(-17)"/>`)}`);
  const cap=layer("caption","",t=>attrs(place(X,Y-half-92+22*(1-out(range(2.9,3.8,t)))),ease(range(2.95,3.5,t))*(1-ease(range(4.43,4.86,t)))),label(1,0,"BREATHE   ·   2027",22,"Instrument Serif","normal",5));
  const bg=layer("paper","",t=>attrs("",1-ease(range(5.3,5.9,t))),`<rect width="${w}" height="${h}" fill="#fafaf8"/><ellipse cx="${X*.4}" cy="${Y}" rx="${w*.7}" ry="${h}" fill="url(#br-air)"/><ellipse cx="${X*1.7}" cy="${Y*.55}" rx="${w*.66}" ry="${h*.86}" fill="url(#br-rose)"/>
  ${layer("mist","",t=>attrs("",1-ease(range(2.46,3.2,t))),softWords+dots)}${cluster}${terms}${cap}${film}`);
  const defs=`<defs>
  <radialGradient id="br-air"><stop stop-color="#c8eddd" stop-opacity=".68"/><stop offset="1" stop-color="#caebf0" stop-opacity="0"/></radialGradient>
  <radialGradient id="br-rose"><stop stop-color="#f6dfef" stop-opacity=".65"/><stop offset="1" stop-color="#f7e8e0" stop-opacity="0"/></radialGradient>
  <radialGradient id="br-opal" cx=".5" cy=".46" r=".57"><stop stop-color="#fffafc"/><stop offset=".47" stop-color="#f3f9f6"/><stop offset=".8" stop-color="#c5ebde"/><stop offset="1" stop-color="#f8fcff"/></radialGradient>
  <linearGradient id="br-film" x1="0" y1="0" x2=".86" y2=".26" spreadMethod="reflect">${gradients}</linearGradient>
  <linearGradient id="br-prism" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fab5d6"/><stop offset=".27" stop-color="#93c7ec"/><stop offset=".6" stop-color="#69bfaa"/><stop offset=".8" stop-color="#efaac4"/><stop offset="1" stop-color="#80b1eb"/></linearGradient>
  <linearGradient id="br-glass"><stop stop-color="white" stop-opacity="0"/><stop offset=".51" stop-color="white"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient>
  <linearGradient id="br-shade"><stop stop-color="#102e19" stop-opacity=".86"/><stop offset=".26" stop-color="#1a4a2b" stop-opacity=".76"/><stop offset=".58" stop-color="#1e4327" stop-opacity=".2"/><stop offset=".83" stop-color="#1e4327" stop-opacity="0"/></linearGradient>
  <image id="br-negative" width="${side*4}" height="${side*3}" xlink:href="${images.sheet}" preserveAspectRatio="none"/>
  <image id="br-panorama" x="${-side*1.5}" y="${-half}" width="${side*3}" height="${side}" xlink:href="${images.lake}" preserveAspectRatio="none"/>
  <clipPath id="br-perf"><rect x="${-half}" y="${-half}" width="${side}" height="${side}" rx="10"/></clipPath>
  <clipPath id="br-window"><rect id="br-cut"/></clipPath>
  </defs>`;
  const landing=`<g id="br-land" clip-path="url(#br-window)"><use id="br-photo" xlink:href="#br-panorama"/><rect id="br-shadow" fill="url(#br-shade)"/></g>`;
  const titleSize=portrait?164:188;
  const decoration=layer("decoration","",t=>({opacity:alpha(1-ease(range(6.77,7.29,t)))}),
    star(0,-135,19,"#fffdf2")+label(4,-72,"BREATHE    /    MY YEAR",16,"Be Vietnam Pro","normal",5,"#fffdf2"));
  const captions=`<g id="br-end">${decoration}${label(0,89,"My 2027",titleSize,"Instrument Serif","italic",-5,"#fffdf2",'id="br-hero-title"')}</g>`;
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" aria-hidden="true" width="${W}" height="${H}" viewBox="0 0 ${w} ${h}">${defs}${bg}${landing}${captions}</svg>`;
  function paint(t,box,write,heading=null){
    for(const [id,fn] of steps) {
      if(t>5.91 && id!=="decoration" && id!=="paper") continue;
      write(id,fn(t));
    }
    const zoom=flow(range(4.72,5.92,t)),dock=flow(range(6.87,7.97,t));
    const landing=box?dock:0;
    const p=out(range(5.47,6.49,t)),exit=ease(range(6.66,7.23,t));
    if(heading && box){
      const k=lerp(1,heading.size/(s*titleSize),dock);
      const baseline=lerp(Y+89+42*(1-p),heading.y/s,dock);
      write("end",attrs(place(lerp(X,heading.x/s,dock),baseline-89*k,k),p*(1-ease(range(7.94,8.13,t)))));
      write("hero-title",{"letter-spacing":round(lerp(-5,-.042*titleSize,dock))});
    }else{
      write("end",attrs(place(X,Y+42*(1-p),1+.045*exit),p*(1-exit)));
    }
    const width=lerp(lerp(side,w,zoom),box?box.width/s:w,landing);
    const height=lerp(lerp(side,h,zoom),box?box.height/s:h,landing);
    const cx=lerp(X,box?(box.left+box.width/2)/s:X,landing),cy=lerp(Y,box?(box.top+box.height/2)/s:Y,landing);
    const rect={x:round(cx-width/2),y:round(cy-height/2),width:round(width),height:round(height),rx:round(10*(1-zoom)+24/s*landing)};
    write("cut",rect);
    write("land",{opacity:t<4.68?0:alpha(1-ease(range(box?7.94:7.06,box?8.13:7.82,t)))});
    write("photo",{transform:place(cx,cy,Math.max(width/3,height)/side)});
    write("shadow",{...rect,opacity:alpha(zoom)});
  }
  return {svg,paint};
}
