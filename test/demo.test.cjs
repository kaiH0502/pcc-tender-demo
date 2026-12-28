'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
process.env.LOCALAPPDATA=fs.mkdtempSync(path.join(os.tmpdir(),'demo-test-'));
const rules=require('../lib/rules.cjs'),samples=require('../lib/sample.cjs'),ag=require('../lib/agency-sources.cjs'),collect=require('../lib/collect.cjs'),cloud=require('../lib/cloud.cjs');
const copy=()=>structuredClone(rules.defaults);
test('預設初篩及市場情報優先順序',()=>{
 const rows=rules.rank(samples,copy());assert.equal(rows.filter(x=>x.pass).length,5);
 assert.equal(rows.find(x=>x.intel).pass,false);assert.equal(rows[0].score,100);
 const c=copy();c.hardExclude=['印表機'];c.hardInclude=['印表機','ROT'];
 assert.equal(rules.rank(samples,c).filter(x=>x.pass).length,4)
});
test('新關鍵字為純文字，支援條件、例外及自訂分數',()=>{
 const c=copy();c.rules=[{id:'demo',label:'測試',points:52,group:'specific',keywords:['臺灣.*'],patterns:[],requireAny:['Ab'],unless:['例外'],enabled:true,protect:false}];
 c.threshold=50;c.channels.v2=false;
 const f=rules.compile(c);assert.equal(f({title:'台灣產品AB'}).score,0);assert.equal(f({title:'台 灣.*AB'}).score,52);
 assert.equal(f({title:'台 灣.*AB例外'}).score,0);assert.equal(f({title:'台灣.*'}).score,0);
 c.rules[0].points=32;assert.equal(rules.compile(c)({title:'台灣.*ab'}).pass,false)
});
test('拒絕任意正規式、額外欄位、重複 ID 及非法數值',()=>{
 for(const edit of [c=>c.rules[0].patterns.push('(.+)+'),c=>c.extra=true,c=>c.rules.push(c.rules[0]),c=>c.threshold=101,c=>c.rules[0].points=null]){
  const c=copy();edit(c);assert.throws(()=>rules.compile(c))
 }
 assert(rules.csv([{title:'=1+2'}]).includes("'=1+2"));
});
test('臺北 HTML 僅接受原站案號及有效日期，阻擋頁不可當成零筆',()=>{
 const html='採購專區 公告日期 案名<table><tr><td>0001<span>決標公告</span></td><td>115/12/24</td><td>勞務</td><td>公開</td><td><a href="/ThurcTaipei/Portal/ProcurementDetail?id=4">委託估價</a></td><td>附件</td></tr></table>';
 const x=collect.fromAgency(ag.parseTaipei(html).rows[0]);assert.equal(x.announced,'2026-12-24');assert.equal(x.intel,true);assert.equal(x.caseNo,'0001');
 assert.throws(()=>ag.parseTaipei(html.replace('/ThurcTaipei','https://example.org')));assert.throws(()=>ag.parseTaipei('<title>Access Denied</title>'));
 assert.throws(()=>collect.validateDay('2026-02-29'))
});
test('新北截止日與公告日分開計算',()=>{
 const x=ag.parseNewTaipei('<li><a href="/procurements/12">公告</a><dt>採購案號</dt><dd>A</dd><dt>案名</dt><dd>環境清潔</dd><dt>公告日期</dt><dd>115/12/23</dd><dt>截止日期</dt><dd>115/12/28 17:00</dd></li>').rows[0];
 assert.equal(x.announced,'2026-12-23');assert.equal(x.deadline,'2026-12-28 17:00')
});
test('促參依明細歷程篩選當日事件，結果公告不當作招商',async()=>{
 const fetchImpl=async(url,opts)=>{
  if(url.endsWith('index'))return new Response('let csrfToken = "test"; announcementDateStart',{headers:{'set-cookie':'session=sample'}});
  if(url.endsWith('searchCasePage')){
   assert.equal(opts.body.get('announcementDateStart'),'115-12-28');
   return Response.json({recordsFiltered:1,data:[{unsignedCaseNumber:'D001',uid:'Q',caseName:'示範場館 ROT 案'}]})
  }
  return new Response('D001<table>公告開始日期 公告截止日期<tr><td>招商公告</td><td>115-12-24</td><td>-</td></tr><tr><td>公告議/簽約結果</td><td>115-12-28</td><td>-</td></tr></table>')
 };
 const r=await require('../lib/ppp.cjs').collect('2026-12-28',{gapMs:0,fetchImpl});assert.equal(r.rows.length,1);assert(collect.fromAgency(r.rows[0]).intel);
});
test('工作台拒絕非本機來源與無金鑰請求。預覽、儲存、重啟、還原皆在獨立目錄',async t=>{
 async function start(){
  const a=require('../app.cjs')();await new Promise(r=>a.server.listen(0,'127.0.0.1',r));t.after(()=>a.server.close());
  const [origin,key]=a.listening().split('/#');
  return (action,body={},extra={})=>fetch(origin+'/api/'+action,{method:'POST',headers:{origin,'x-demo-session':key,...extra},body:JSON.stringify(body)})
 }
 const api=await start();assert.equal((await api('state',{}, {origin:'https://example.org'})).status,403);assert.equal((await api('state',{}, {'x-demo-session':'wrong'})).status,403);
 const s=await (await api('state')).json();assert(!s.cloud.connected&&s.report.sample);
 const config=s.rules;config.hardExclude.push('印表機');
 const delta=await (await api('preview',{config})).json();assert.equal(delta.old-delta.now,1);assert.equal(delta.changes.length,1);
 assert.equal((await (await api('state')).json()).report.rows.filter(r=>r.pass).length,5);
 assert((await api('save',{config})).ok);const again=await start();
 assert.equal((await (await again('state')).json()).report.rows.filter(r=>r.pass).length,4);
 assert((await again('undo')).ok);assert.equal((await (await again('state')).json()).report.rows.filter(r=>r.pass).length,5)
});
test('Google API 模擬初始化、重試、選單、同步及異常停止',async()=>{
 let props=[{sheetId:0,title:'Sheet1'}],files=[],writes=0,created=0,bad='',menus=false;
 const roles={},s={},save=()=>{};
 const call=async(url,method='GET',body)=>{
  if(url.includes('/drive/v3/files?')){
   if(method==='GET')return {files:[]};
   const id='demofile'+(++created);roles[id]=body.appProperties;return {id}
  }
  if(url.includes('/upload/')){writes++;return {}}
  if(url.includes('/drive/v3/files/')){
   const id=new URL(url).pathname.split('/').pop();return {id,ownedByMe:true,trashed:false,capabilities:{canEdit:true},shared:bad==='shared',appProperties:bad==='wrong'?{}:roles[id]}
  }
  if(url.includes('/values/'))return {values:[['2026-12-28']]};
  if(url.includes('script.googleapis.com')){
   if(!menus)throw Error('optional menu disabled');
   if(method==='POST')return {scriptId:'mockscript'};
   if(!url.endsWith('/content'))return {parentId:s.book};
   if(method==='PUT')files=body.files;return {files}
  }
  if(url.includes(':batchUpdate')){
   if(body.requests.some(r=>r.addSheet))props=body.requests.map(r=>(r.addSheet||r.updateSheetProperties).properties);
   else{assert.equal(body.requests.filter(r=>r.updateCells).length,4);assert(!JSON.stringify(body).includes('formulaValue'));writes++}
   return {}
  }
  return {sheets:props.map(properties=>({properties}))}
 };
 await cloud.initialize(call,s,save);assert(s.ready&&!s.menu);menus=true;await cloud.initialize(call,s,save);
 assert(s.menu);assert.equal(created,2);assert.equal(files.length,2);
 const c=copy(),data={day:'2026-12-28',rows:rules.rank(samples,c),status:[{kept:7}]};
 await cloud.publish(call,s,data,c);assert.equal(writes,2);
 await assert.rejects(cloud.publish(call,s,{...data,sample:true},c));
 for(bad of ['shared','wrong'])await assert.rejects(cloud.publish(call,s,data,c));bad='';props[0].title='Changed';
 await assert.rejects(cloud.publish(call,s,data,c));assert.equal(writes,2)
});