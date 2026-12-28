'use strict';
const W=require('./worker.cjs');
async function collectMirror(day,{get}={}){
 const request=get||async function(url){const r=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(60000)});if(r.status!==200)throw Error('MIRROR_HTTP_'+r.status);return r.json();};
 const info=await request('https://pcc-api.openfun.app/api/getinfo'),last=new Date(info['最新資料時間']);
 if(isNaN(last)||new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei'}).format(last)<day)throw Error('MIRROR_NOT_UPDATED');
 await new Promise(r=>setTimeout(r,get?0:3100));
 const url='https://pcc-api.openfun.app/api/listbydate?date='+day.replaceAll('-',''),data=await request(url);
 if(!Array.isArray(data.records))throw Error('MIRROR_LIST_INVALID');
 const seen=new Set(),rows=[];
 for(const r of data.records){const b=r.brief||{};
  if(Number(r.date)!==Number(day.replaceAll('-',''))||!/(招標(\(個案\))?|報價單或企劃書)(更正)?公告$/.test(String(b.type||''))||/決標|定期彙送|公開閱覽|參考資料/.test(String(b.type||'')))continue;
  if(!String(b.category||'').trim())throw Error('MIRROR_CATEGORY_MISSING');
  if(!r.unit_id||!r.job_number||!r.unit_name||!r.filename||!b.title)throw Error('MIRROR_EVENT_FIELDS_MISSING');
  const key=JSON.stringify([r.unit_id,r.job_number,r.date,r.filename]);if(seen.has(key))continue;seen.add(key);
  const link=new URL(W.parser.url(day.replaceAll('-','/'),day.replaceAll('-','/')));link.searchParams.set('radProctrgCate','');link.searchParams.set('orgName',r.unit_name);link.searchParams.set('tenderId',r.job_number);link.hash='mirror-event-'+encodeURIComponent(r.filename);
  rows.push(['','','',String(r.unit_name),String(r.job_number)+(/更正/.test(b.type)?' (更正公告)':''),String(b.title),'',String(b.type),String(b.category),day.replaceAll('-','/'),'','',link.href]);
 }
 return{source:'PCC鏡像（本機備援）',rows,outsideRows:[],proof:{pages:[{n:1,url,rows:rows.length,total:rows.length,sha256:W.hash(data),next:false}],total:rows.length,observed:rows.length,uniqueLinks:rows.length,kept:rows.length,outside:0,terminalVerified:true}};
}
module.exports={collectMirror};
