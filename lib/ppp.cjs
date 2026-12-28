'use strict';
// Public case-search form only. No credentials, no PDF export.
const {catalog,notice,date,text,attr,cells,blocks,safeUrl}=require('./agency-sources.cjs');
const source=catalog.sources.find(s=>s.id==='ppp');
const base=new URL('.',source.url).href;
const check=(ok,m)=>{if(!ok)throw Error('PPP_'+m)};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
function events(html,record){
 const no=String(record.unsignedCaseNumber||'').trim();
 check(no&&record.caseName&&text(html).includes(no),'CASE_ID');
 let rows=[];
 for(const table of blocks(html,'table').filter(t=>/公告開始日期/.test(t)&&/公告截止日期/.test(t))){
  let round='';
  for(const tr of blocks(table,'tr')){
   const c=cells(tr);
   if(!c.length)continue;
   if(/無資料|尚無資料/.test(text(tr))&&c.length===1)continue;
   check(c.length>=3,'ROW');
   const t=c.at(-3),a=blocks(t,'a')[0],type=text(t);
   const value=col=>attr((col.match(/<input\b[^>]*>/i)||[''])[0],'value')||text(col).replace(/^[－—-]$/,'');
   const d=date(value(c.at(-2))),end=date(value(c.at(-1)));
   round=text(blocks(tr,'th')[0]||'')||round;
   check(d&&type,'DATE');
   const uri=a&&attr(a,'href')||base+'viewCase?uid='+encodeURIComponent(record.uid);
   const link=safeUrl(uri,source.url);
   check(new URL(link).pathname===new URL(base+'viewCase').pathname,'LINK');
   rows.push(notice(source,{id:[no,d,type,round].join(':'),caseNo:no,title:record.caseName,agency:record.authorityInCharge,
    nature:'促參',method:record.caseType?.name||'',round,noticeType:type,announced:d,deadline:end,link}));
  }
 }
 check(rows.length,'NO_HISTORY');return rows;
}
async function collect(day,{fetchImpl=fetch,gapMs=1800}={}){
 const get=async(url,opts={})=>{const r=await fetchImpl(url,{...opts,redirect:'error',signal:AbortSignal.timeout(30000)});check(r.ok,'HTTP_'+r.status);return r;};
 const first=await get(source.url),h=await first.text();
 const token=h.match(/let csrfToken\s*=\s*"([^"]+)"/)?.[1];
 const cookie=first.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ');
 check(token&&cookie&&h.includes('announcementDateStart'),'SEARCH_FORM');
 const roc=String(Number(day.slice(0,4))-1911)+day.slice(4);
 const cases=new Map(),rows=new Map();let total=null,unverified=0;
 for(let start=0;start===0||start<total;start+=10){
   check(start<600,'PAGE_LIMIT');await delay(gapMs);
   const body=new URLSearchParams({draw:start/10+1,start,length:10,'order[0][column]':1,'order[0][dir]':'desc','order[0][name]':'','search[value]':'','search[regex]':'false',unsignedCaseNumber:'',caseName:'',caseType:'',isMajorConstruction:'',_csrf:token,announcementDateStart:roc,announcementDateEnd:roc,projectStage:''});
   ['unsignedCaseNumber','1','authorityInCharge','caseType.name','projectStage.name'].forEach((n,i)=>Object.entries({data:n,name:'',searchable:true,orderable:true,'search][value':'','search][regex':false}).forEach(([k,v])=>body.set('columns['+i+']['+k+']',v)));
   const r=await get(base+'searchCasePage',{method:'POST',body,headers:{'X-CSRF-TOKEN':token,Cookie:cookie,Origin:new URL(base).origin,Referer:source.url,Accept:'application/json, text/javascript, */*; q=0.01','X-Requested-With':'XMLHttpRequest'}});
   const data=await r.json();
   check(Array.isArray(data.data)&&Number.isInteger(data.recordsFiltered)&&data.recordsFiltered>=0,'RESULT');
   if(total===null)total=data.recordsFiltered;
   check(total===data.recordsFiltered&&data.data.length===Math.min(10,total-start),'PAGINATION');
   for(const row of data.data){
    check(row.uid&&row.unsignedCaseNumber,'CASE');
    cases.set(row.unsignedCaseNumber,row);
   }
 }
 for(const record of cases.values()){
   await delay(gapMs);
   try{
    const response=await get(base+'viewCase?uid='+encodeURIComponent(record.uid),{headers:{Cookie:cookie}});
    const matching=events(await response.text(),record).filter(r=>r.announced===day);
    if(!matching.length)unverified++;
    matching.forEach(r=>rows.set(r.eventId,r));
   }catch(e){if(/HTTP_403|HTTP_429/.test(e.message))throw e;unverified++}
 }
 return {rows:[...rows.values()],observed:total,warning:unverified?unverified+' 案歷程未確認當日公告，已略過':''};
}
module.exports={collect,events};