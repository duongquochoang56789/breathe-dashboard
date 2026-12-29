"use strict";
// Multinomial Naive Bayes, trained only on these synthetic phrases.
// A short title with little lexical evidence inherits the current screen.
globalThis.BreatheIntent=(()=>{
  const examples={
    goal:"mục tiêu năm nay|đạt doanh thu một tỷ|tiết kiệm 50 triệu|hoàn thành trước cuối năm|đạt trình độ ielts 7|đạt chứng chỉ|để dành đủ tiền|tăng doanh thu|giảm 5 kg|chạy được 5 km|xây dựng thương hiệu|đọc 12 cuốn sách năm tới|đạt mốc 100 khách hàng|trả hết nợ|hoàn thành dự án trước tháng 6|tốt nghiệp đại học|ra mắt sản phẩm|mua được nhà|đạt được trong năm nay",
    vision:"tầm nhìn của mình|một ngôi nhà ven biển|căn hộ ngập nắng|ước mơ của tôi|mong muốn sống bình yên|mơ về một khu vườn|sau này có một căn nhà|cuộc sống trong mơ|trở thành một nhà thiết kế|một ngày lý tưởng|được đi khắp thế giới|tự do tài chính|sống gần thiên nhiên|gia đình hạnh phúc|mở một quán cà phê nhỏ|góc làm việc nhìn ra biển|một tương lai bền vững",
    task:"gọi điện cho khách hàng|nhắc tôi đi họp|nhắc anh gửi báo cáo|nộp bài vào thứ hai|hôm nay đi mua đồ|đặt lịch hẹn|mai gửi báo giá|họp nhóm chiều nay|đi khám lúc 9 giờ|mua sách|thanh toán tiền điện|viết email cho đối tác|trả lời tin nhắn|kiểm tra hợp đồng|làm bài tập|chuẩn bị tài liệu|lên lịch họp|đặt vé máy bay|hoàn tất báo cáo|đón con lúc 5 giờ|gửi hợp đồng",
    habit:"thói quen mỗi ngày|hằng ngày uống đủ nước|mỗi sáng tập yoga|chạy bộ đều đặn|đọc sách hàng ngày|duy trì thói quen|ngủ sớm mỗi tối|thiền mỗi ngày|mỗi tuần tập ba buổi|tập thể dục đều đặn|đọc sách trước khi ngủ|dậy sớm mỗi sáng|viết nhật ký mỗi tối|hàng tuần dọn nhà|luyện nghe mỗi ngày|đều đặn mỗi ngày|tập thể dục sau khi ngủ dậy"
  };
  const fold=s=>s.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").replace(/đ/g,"d").replace(/\d+/g,"#").replace(/[^a-z#]+/g," ").trim();
  function features(s){
    const words=fold(s).split(" ");
    return words.concat(words.slice(1).map((w,i)=>words[i]+" "+w));
  }
  const lex=new Set();
  const models=Object.entries(examples).map(([kind,data])=>{
    const hist=new Map(),tokens=data.split("|").flatMap(features);
    for(const x of tokens){lex.add(x);hist.set(x,(hist.get(x)||0)+1)}
    return {kind,hist,n:tokens.length};
  });
  function predict(s,context){
    const input=fold(s);
    if(/^(?:muc tieu|dat muc tieu|tiet kiem|phan dau|dat moc)\b|\b(?:nam toi|nam sau|cuoi nam|trong nam)\b/.test(input))return "goal";
    if(/^(?:tam nhin|uoc mo|mo ve|cuoc song trong mo)\b/.test(input))return "vision";
    if(/\b(?:thoi quen|moi ngay|moi sang|moi toi|hang ngay|hang tuan|deu dan)\b/.test(input))return "habit";
    if(/^(?:nhac |mai |ngay mai |hom nay |gui |goi dien |hop |dat lich )/.test(input))return "task";
    const tokens=features(s).filter(x=>lex.has(x));
    return models.map(({kind,hist,n})=>{
      const score=kind===(context||"task")?2.8:0;
      return {kind,score:tokens.reduce((v,x)=>v+Math.log(((hist.get(x)||0)+0.6)/(n+lex.size*0.6)),score)};
    }).sort((a,b)=>b.score-a.score)[0].kind;
  }
  return {predict};
})();
