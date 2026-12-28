'use strict';
const http=require('node:http'),crypto=require('node:crypto'),fs=require('node:fs'),p=require('node:path'),{spawn}=require('node:child_process');
const source=require('./lib/collect.cjs'),rules=require('./lib/rules.cjs'),store=require('./lib/store.cjs'),cloud=require('./lib/cloud.cjs'),ag=require('./lib/agency-sources.cjs');
const sample={sample:true,day:'',status:[],rows:require('./lib/sample.cjs')};
function app(){
 const key=crypto.randomBytes(32).toString('hex');
 let config=rules.validate(store.read('rules.json',rules.defaults)),report=store.read('last.json',sample),lastReal=report;
 let job={running:false,message:''},origin;
 let ranked=rules.rank(report.rows,config);
 if(!fs.existsSync(p.join(store.root,'rules.json')))store.write('rules.json',config);
 const view=()=>({...report,rows:ranked});
 const replace=data=>{report=data;ranked=rules.rank(data.rows,config);if(!data.sample){store.write('last.json',data);lastReal=data}};
 const run=async fn=>{
  job={running:true,message:'準備中…'};
  try{job.message=await fn()}catch(e){job.message='未完成 ｜ '+e.message.slice(0,220)}
  finally{job.running=false}
 };
 const sync=()=>cloud.sync(view(),config);
 async function api(action,b){
  if(action==='state')return {rules:config,report:view(),cloud:cloud.info(),job,today:source.today(),sources:source.sources.map(({id,name})=>({id,name})),hasData:!lastReal.sample};
  if(action==='status')return job;
  if(job.running)throw Error('請等目前工作結束');
  if(action==='review'){
   if(report.sample||b.at!==report.at)throw Error('清單已更新，請重新整理');
   if(!['','保留','排除','待確認','市場情報'].includes(b.review)||typeof b.note!=='string'||b.note.length>300)throw Error('請確認覆核選項與備註');
   const i=report.rows.findIndex(r=>r.source===b.source&&r.link===b.link&&r.title===b.title&&r.caseNo===b.caseNo&&r.noticeType===b.noticeType);
   if(i<0)throw Error('找不到此筆公告');
   const rows=report.rows.slice();
   rows[i]={...rows[i],review:b.review,reviewNote:b.note.trim()};
   replace({...report,rows});return {};
  }
  if(action==='fetch'){
   source.validateDay(b.day);
   void run(async()=>{
    const data=await source.collect(b.day,b.ids,t=>job.message=t);
    if(data.status.every(t=>t.kept===null))throw Error('所有來源均未取得，保留前次資料。'+data.status.map(t=>t.name+' '+t.note).join(' / '));
    replace(data);
    if(cloud.info().connected&&data.status.some(t=>t.id==='pcc'&&t.kept!==null)){
     job.message='公告已存本機，正在同步雲端…';
     await sync();return '本機與 Google 試算表已更新，請留意各來源狀態。';
    }
    return '已更新本機資料。若未取得採購網資料，不會自動覆蓋雲端報表。';
   });return {started:true};
  }
  if(action==='connect'){void run(async()=>{job.message='請在瀏覽器完成 Demo 帳號授權…';const d=await cloud.connect();return d.menu?'專屬試算表、暫存檔和選單已就緒。':'試算表已建立。選用的 Apps Script 選單未啟用，仍可從本機同步。'});return {started:true}}
  if(action==='sync'){void run(async()=>{await sync();return '雲端報表已讀回確認。'});return {started:true}}
  if(action==='sample'){replace(b.real?lastReal:sample);return {}}
  if(action==='default')return rules.defaults;
  if(action==='undo'){
   const prev=store.read('previous.json');if(!prev)throw Error('沒有可還原的上一版');
   b.config=prev;action='save';
  }
  if(action==='preview'||action==='save'){
   const next=rules.validate(b.config),nextRows=rules.rank(report.rows,next);
   if(action==='preview'){
    const old=new Map(ranked.map(x=>[JSON.stringify([x.source,x.caseNo,x.link,x.title]),x]));
    return {old:ranked.filter(x=>x.pass).length,now:nextRows.filter(x=>x.pass).length,changes:nextRows.flatMap(r=>{
      const o=old.get(JSON.stringify([r.source,r.caseNo,r.link,r.title]));
      return o.pass===r.pass&&o.score===r.score?[]:[{title:r.title,from:o.score,to:r.score,old:o.pass,now:r.pass,reason:r.reason}]
    }),trial:b.title?rules.compile(next)({agency:b.agency,title:b.title,budget:b.budget}):null};
   }
   store.write('previous.json',config);store.write('rules.json',next);ranked=nextRows;config=next;return {};
  }
  if(action==='csv')return {body:rules.csv(b.passed?ranked.filter(r=>r.pass):ranked)};
  if(action==='taipei'){
   source.validateDay(b.day);
   if(report.day!==b.day||report.sample)throw Error('請先抓取相同日期的公開清單。');
   const parsed=ag.parseTaipei(b.html),local=parsed.rows.filter(x=>x.announced===b.day).map(source.fromAgency);
   if(!local.length)throw Error('此頁沒有指定日期的案件。');
   const existing=report.rows.filter(x=>x.source==='taipei'),map=new Map([...local,...existing].map(x=>[x.link,x]));
   replace({...report,rows:report.rows.filter(x=>x.source!=='taipei').concat([...map.values()]),status:report.status.filter(x=>x.id!=='taipei').concat({id:'taipei',name:'臺北住都',observed:parsed.rows.length,kept:map.size,state:'手動匯入',note:'僅限已匯入頁面，請核對是否還有下一頁'})});return {};
  }
  throw Error('不支援的動作');
 }
 const server=http.createServer(async(req,res)=>{
  const send=(code,obj,type='application/json; charset=utf-8')=>{res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'"});res.end(typeof obj==='string'?obj:JSON.stringify(obj))};
  try{
   if('http://'+req.headers.host!==origin)return send(403,{});
   if(req.method==='GET'&&['/','/app.js','/style.css'].includes(req.url))return send(200,fs.readFileSync(p.join(__dirname,'ui',req.url==='/'?'index.html':req.url.slice(1)),'utf8'),(req.url==='/'?'text/html':req.url.endsWith('.js')?'text/javascript':'text/css')+'; charset=utf-8');
   if(req.method!=='POST'||req.headers.origin!==origin||req.headers['x-demo-session']!==key||!req.url.startsWith('/api/'))return send(403,{});
   let len=0,buf=[];for await(const chunk of req){len+=chunk.length;if(len>3500000)throw Error('檔案超過 3.5 MB');buf.push(chunk)}
   send(200,await api(req.url.slice(5),JSON.parse(Buffer.concat(buf).toString())));
  }catch(e){send(400,{error:e.message.slice(0,220)})}
 });
 return {server,listening(){origin='http://127.0.0.1:'+server.address().port;return origin+'/#'+key}};
}
module.exports=app;
if(require.main===module){
 const a=app();a.server.listen(0,'127.0.0.1',()=>{
  const url=a.listening();console.log('PCC Tender Demo ｜ 關閉這個視窗即可停止本機服務。若瀏覽器未開啟，請使用下方私人網址，勿分享。\n'+url);
  if(!process.argv.includes('--no-browser')){
   const args=process.platform==='win32'?[p.join(process.env.SystemRoot,'System32','rundll32.exe'),['url.dll,FileProtocolHandler',url]]:[process.platform==='darwin'?'open':'xdg-open',[url]];
   spawn(...args,{stdio:'ignore'}).on('error',()=>{});
  }
 });
}
