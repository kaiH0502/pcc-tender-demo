'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const ag=require('../lib/agency-sources.cjs'),collect=require('../lib/collect.cjs');
const snapshot=require('../lib/snapshot.cjs'),cloud=require('../lib/cloud.cjs');
const source=ag.catalog.sources[0];
const row=(id,date,type='決標公告')=>'<tr><td><div></div><span>'+type+'</span></td><td>'+date+'</td><td>勞務</td><td>公開</td><td>測試案</td><td><a href="/ThurcTaipei/Portal/ProcurementDetail?id='+id+'">詳情</a></td></tr>';
const page=(num,body,next)=>'採購專區 公告日期 案名<table>'+body+'</table><nav class="pagination"><a aria-current="page">'+num+'</a>'+(next?'<a href="?pageIndex='+next+'" aria-label="下一頁">下一頁</a>':'')+'</nav>';
test('臺北同日跨頁、讀到較早日期才停止，詳情與歷史招標分類',async()=>{
 const requests=[];
 const x=await ag.collectSource(source,{day:'2026-12-09',request:async url=>{
  requests.push(url);
  if(url.includes('Detail'))return '測試案 公告日期：115/12/09 截止日期：115/12/22 [預算金額]新臺幣1,255萬8,719元';
  return url===source.url?page(1,row(4,'115/12/09'),2):page(2,row(3,'115/12/09','歷史招標公告')+row(2,'115/12/08'),3);
 }});
 assert.equal(requests.length,3);assert.equal(x.proof.dateBoundary,true);assert.equal(x.proof.terminalVerified,false);
 const detail=collect.fromAgency(x.rows[1]);assert.equal(detail.deadline,'2026-12-22');assert.equal(detail.budget,12558719);assert.ok(detail.intel);
});
test('臺北非當日不讀詳情，空白案號保持空白',async()=>{
 const x=await ag.collectSource(source,{day:'2026-12-28',request:async u=>{assert.equal(u,source.url);return page(1,row(4,'115/12/24'),2)}});
 assert.equal(x.rows[0].caseNo,'');assert.equal(x.rows.filter(r=>r.announced==='2026-12-28').length,0);
});
test('臺北暫時錯誤才重試，拒絕異常分頁、殘缺列及非公告連結',async()=>{
 let n=0;
 const x=await ag.collectSource(source,{gapMs:0,request:async()=>{if(!n++)throw Error('SOURCE_HTTP_503');return page(1,row(4,'115/12/24'))}});
 assert.equal(n,2);assert.equal(x.rows.length,1);
 n=0;await assert.rejects(ag.collectSource(source,{gapMs:0,request:async()=>{n++;throw Error('SOURCE_BLOCKED_HTTP_403')}}));assert.equal(n,1);
 const a=row(4,'115/12/24');
 for(const h of [page(1,a,3),page(1,a.replace('<td>勞務</td>','')),page(1,a.replace('Portal/','Bad/'))])assert.throws(()=>ag.parseTaipei(h));
 await assert.rejects(ag.collectSource(source,{request:async()=>page(1,a,2)}),/PAGE_MISMATCH/);
});
test('臺北詳情異常仍保留公告，標示部分結果',async()=>{
 const r=await ag.collectSource(source,{day:'2026-12-09',request:async u=>u===source.url?page(1,row(5,'115/12/09','招標公告')):'網站維護'});
 assert.equal(r.rows.length,1);assert.match(r.warning,/詳情/);assert.equal(r.rows[0].deadline,'');
});
test('Drive 備援只覆蓋配對的四頁快照，手動異動與假資料拒絕寫入',async()=>{
 const names=['初篩通過','全部公告','市場情報','來源狀態'];
 let file=snapshot.workbook(names,names.map(()=>[['測試']])),stamp='1',writes=0,exportsRead=0;
 const s={instance:'demo',book:'demo-book',cache:'demo-cache',ready:true,driveMode:true,stamp};
 const call=async(url,method,body)=>{
  if(url.includes('/export?')){exportsRead++;return file}
  if(url.includes('/upload/')){
   writes++;
   if(Buffer.isBuffer(body)){file=body;stamp=String(Number(stamp)+1);return {id:s.book,modifiedTime:stamp}}
   return {};
  }
  const role=url.includes(s.book)?'book':'cache';
  return {id:s[role],modifiedTime:stamp,mimeType:'application/vnd.google-apps.spreadsheet',appProperties:{pccDemo:'demo',role},ownedByMe:true,trashed:false,shared:false,capabilities:{canEdit:true}};
 };
 const data={day:'2026-12-09',at:'now',status:[{kept:1}],rows:[{source:'test',title:'=2+3',pass:true}]};
 const sync=()=>cloud.publish(call,s,data,{version:'test'},()=>{});
 await sync();assert.deepEqual(snapshot.inspect(file).counts,[2,2,1,2]);
 data.day='2026-12-28';data.rows=[];data.status[0].kept=0;
 await sync();assert.equal(exportsRead,3);const result=snapshot.inspect(file);
 assert.deepEqual(result.names,names);assert.equal(result.day,data.day);assert.deepEqual(result.counts,[1,1,1,2]);
 stamp='metadata-only';await sync();
 stamp='user-change';file=snapshot.workbook(names,names.map(()=>[['edited']]));await assert.rejects(sync(),/已被變更/);data.sample=true;await assert.rejects(sync(),/實測/);assert.equal(writes,6);
});

test('人工覆核只屬當次快照，重抓不沿用，失敗不清空',async t=>{
 const store=require('../lib/store.cjs'),files=new Map(),saved=[store.read,store.write,collect.collect];
 store.read=(k,d)=>files.get(k)??d;store.write=(k,v)=>files.set(k,v);
 const real={day:'2026-12-09',at:'one',rows:[{source:'taipei',link:source.url,title:'測試',caseNo:'1',noticeType:'招標公告',agency:'臺北住都'}],status:[{kept:1}]};
 files.set('last.json',real);files.set('workspace.json',{});
 const a=require('../app.cjs')();await new Promise(r=>a.server.listen(0,'127.0.0.1',r));
 t.after(()=>{a.server.close();[store.read,store.write,collect.collect]=saved});
 const [origin,key]=a.listening().split('/#');
 const api=async(act,body={})=>fetch(origin+'/api/'+act,{method:'POST',headers:{origin,'x-demo-session':key},body:JSON.stringify(body)});
 const review={...real.rows[0],at:'one',review:'保留',note:'=1+1'};
 assert.ok((await api('review',review)).ok);assert.equal(files.get('last.json').rows[0].review,'保留');
 assert.ok((await (await api('csv')).json()).body.includes("'=1+1"));
 collect.collect=async()=>({...real,rows:[],status:[{kept:null}]});
 await api('fetch',{day:real.day});assert.equal(files.get('last.json').rows[0].review,'保留');
 collect.collect=async()=>({...real,at:'two'});await api('fetch',{day:real.day});
 assert.equal(files.get('last.json').rows[0].review,undefined);
 assert.equal((await api('review',review)).status,400);
});
