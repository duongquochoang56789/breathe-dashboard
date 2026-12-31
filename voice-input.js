"use strict";
globalThis.BreatheVoice={
  create(Recognition,{onText,onStatus,onEnd}){
    let active=null,timeout;
    function finish(r,abort=false){
      if(!r||active!==r)return;
      active=null;clearTimeout(timeout);
      if(abort)try{r.abort()}catch{}
      onEnd();
    }
    function stop(){
      const r=active;if(!r)return;
      clearTimeout(timeout);
      timeout=setTimeout(()=>finish(r,true),3500);
      try{r.stop()}catch{finish(r,true)}
    }
    function start(){
      if(active)return;
      if(!Recognition){onStatus("Trình duyệt chưa hỗ trợ nhận giọng nói. Bạn có thể gõ hoặc dùng mic trên bàn phím.");onEnd();return}
      let r,last="";
      try{
        r=active=new Recognition();
        r.lang="vi-VN";r.interimResults=true;r.continuous=true;r.maxAlternatives=1;
        r.onresult=e=>{
          if(active!==r)return;
          const parts=[];
          for(const item of Array.from(e.results)){
            if(item.isFinal===true)parts.push(item[0].transcript.trim());
          }
          const result=parts.join(" ").trim();if(last!==result){last=result;onText(result)}
        };
        r.onerror=e=>{
          if(active!==r)return;
          const reason={"not-allowed":"Chưa có quyền mic. Cho phép mic trong cài đặt trang hoặc nhập bằng chữ.","service-not-allowed":"Trình duyệt không cho phép nhận giọng nói. Bạn có thể gõ bên dưới.","no-speech":"Chưa nghe rõ. Bạn có thể nói lại hoặc gõ.","audio-capture":"Không tìm thấy mic. Bạn có thể gõ bên dưới.",network:"Dịch vụ nhận giọng nói không phản hồi. Bạn có thể gõ bên dưới."};
          onStatus(reason[e.error]||"Chưa nhận được giọng nói. Bạn có thể gõ bên dưới.");finish(r,true);
        };
        r.onend=()=>finish(r);
        timeout=setTimeout(stop,60000);
        r.start();
      }catch{
        onStatus("Không mở được mic. Bạn có thể nhập bằng chữ.");
        if(r)finish(r,true);else onEnd();
      }
    }
    return {start,stop,cancel:()=>finish(active,true)};
  }
};
