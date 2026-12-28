'use strict';
const agency=require('./agency-sources.cjs'),pcc=require('./worker.cjs'),ppp=require('./ppp.cjs');
function today(){return new Date(Date.now()+8*3600000).toISOString().slice(0,10)}
function validateDay(d){if(typeof d!=='string'||!/^\d{4}-\d\d-\d\d$/.test(d)||d<'2000-01-01'||d>today()||agency.date(d)!==d)throw Error('請指定有效且不晚於今天的日期。')}
function fromAgency(r){
 const {agency:name,caseNo,title,noticeType,announced,deadline,method,nature,round,link,sourceId}=r;
 return {source:sourceId,agency:name,caseNo,title,noticeType,announced,deadline,method,nature,round,link,budget:r.budget??null,
 intel:/決標|甄審結果|審核結果|委員|歷史招標|廢標|流標|簽約結果|議約結果|撤銷|終止/.test(noticeType)};
}
function fromPcc(r,day){
 const [, , ,name,no,title,round,method,nature,announced,d,budget,link]=r;
 if(!link.startsWith('https://web.pcc.gov.tw/')||agency.date(String(announced).replace(/^'/,''))!==day)throw Error('PCC_ROW_CHECK');
 return {source:'pcc',agency:name,caseNo:no,title,round,method,nature,noticeType:'招標公告',announced:day,deadline:d?agency.date(String(d).replace(/^'/,'')):'',budget:typeof budget==='number'?budget:null,link,intel:false};
}
const sources=[{id:'pcc',name:'政府電子採購網'},...agency.catalog.sources.filter(s=>s.enabled)];
async function collect(day,ids=sources.map(s=>s.id),progress=()=>{}){
 validateDay(day);
 const rows=[],status=[];
 const source=async s=>{
  const log={id:s.id,name:s.name,observed:null,kept:0,state:'完成',note:''};
  try{
   progress(s.name+' 查詢中');let records;
   if(s.id==='pcc'){
    let data;
    try{data=await pcc.collect(day,{onPage:q=>progress('政府電子採購網 第 '+q.n+' 頁，共 '+q.total+' 筆')})}
    catch(e){data=await require('./mirror.cjs').collectMirror(day);log.state='鏡像';log.note='原站未完成，鏡像可能缺少預算及截止日'}
    log.observed=data.proof.observed;records=data.rows.map(r=>fromPcc(r,day));
   }else{
    const a=s.id==='ppp'?await ppp.collect(day):await agency.collectSource(s,{day,gapMs:2000});
    log.observed=a.observed??a.rows.length;
    if(a.warning){log.state='部分';log.note=a.warning}
    else if(s.id!=='ppp')log.note=a.note||'限目前公開清單';
    records=a.rows.filter(r=>r.announced===day).map(fromAgency);
   }
   log.kept=records.length;rows.push(...records);
  }catch(e){
   log.state='未取得';log.kept=null;log.note=/BLOCKED|403|429/.test(e.message)?'網站或網路限制，請確認存取權限':String(e.message).replace(/https?:\/\/\S+/g,'').slice(0,100);
  }
  status.push(log);progress(log.name+' '+log.state);
 };
 const chosen=sources.filter(s=>ids.includes(s.id));if(!chosen.length)throw Error('請選資料來源');
 await Promise.all(chosen.map(source));
 status.sort((a,b)=>a.id.localeCompare(b.id));
 return {day,at:new Date().toISOString(),status,rows};
}
module.exports={sources,collect,today,validateDay,fromAgency,fromPcc};
if(require.main===module)collect(process.argv[2]||today(),process.argv.length>3?process.argv.slice(3):undefined,console.error).then(r=>{console.log(JSON.stringify(r));if(r.status.every(s=>s.kept===null))process.exitCode=1});