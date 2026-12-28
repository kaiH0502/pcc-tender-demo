'use strict';
const fs=require('node:fs'),p=require('node:path'),{spawn}=require('node:child_process'),crypto=require('node:crypto');
const store=require('./store.cjs'),{matrix}=require('./rules.cjs');
const auth=p.join(store.root,'google');
// Only use an existing clasp profile when explicitly selected by the launcher.
const useClasp=process.env.PCC_USE_CLASP==='1';
const tokenFile=p.join(useClasp?require('node:os').homedir():auth,'.clasprc.json');
const drive='https://www.googleapis.com/drive/v3/files',sheet='https://sheets.googleapis.com/v4/spreadsheets/',script='https://script.googleapis.com/v1/projects';
const snapshot=require('./snapshot.cjs');
const layouts=['初篩通過','全部公告','市場情報','來源狀態'];
const id=x=>{if(!/^[\w-]{8,180}$/.test(x||''))throw Error('Demo 識別碼無效');return x};
const state=()=>store.read('workspace.json',{});
function info(){
 const s=state();return {connected:!!s.ready,useClasp,driveMode:!!s.driveMode,menu:!!s.menu,url:s.ready?'https://docs.google.com/spreadsheets/d/'+id(s.book)+'/edit':''};
}
async function login(){
 if(fs.existsSync(tokenFile))return;
 if(useClasp)throw Error('找不到現有的 clasp 授權，請先執行 clasp login。');
 fs.mkdirSync(auth,{recursive:true,mode:0o700});
 const bin=p.dirname(process.execPath);
 const cli=process.platform==='win32'?p.join(bin,'node_modules','npm','bin','npx-cli.js'):p.join(bin,'npx');
 if(!fs.existsSync(cli))throw Error('找不到 npx，請安裝含 npm 的 Node.js。');
 const env={...process.env,HOME:auth,USERPROFILE:auth,NODE_USE_SYSTEM_CA:'1',npm_config_cache:p.join(store.root,'npm-cache')};
 const key=Object.keys(env).find(k=>k.toLowerCase()==='path')||'PATH';
 env[key]=bin+p.delimiter+(env[key]||'');
 const flags=['--yes','--package=@google/clasp@3.4.1','--','clasp','--auth',tokenFile,'login'];
 const custom=p.join(auth,'client.json');if(fs.existsSync(custom))flags.push('--creds',custom);
 await new Promise((resolve,reject)=>{
  const cmd=process.platform==='win32'?[process.execPath,'--use-system-ca',cli]:[cli];
  const child=spawn(cmd[0],[...cmd.slice(1),...flags],{env,cwd:auth,stdio:'inherit',shell:false,timeout:300000});
  child.once('error',()=>reject(Error('Google 登入工具無法啟動')));
  child.once('exit',code=>code===0&&fs.existsSync(tokenFile)?resolve():reject(Error('登入未完成。請確認網路與 Google 授權，再重試。')));
 });
}
async function googleFetch(url,opts){
 for(let n=0;;n++){
  try{return await fetch(url,{...opts,signal:AbortSignal.timeout(90000)})}
  catch(e){
   const code=e.cause?.code||e.name;
   const transient=['UND_ERR_CONNECT_TIMEOUT','ETIMEDOUT','EAI_AGAIN'].includes(code);
   if(n>=2||!(transient||opts.method==='GET'&&['ECONNRESET','UND_ERR_SOCKET','TimeoutError'].includes(code)))throw Error('Google 連線失敗 '+code+'，請重試同步。');
   await new Promise(r=>setTimeout(r,2000*2**n));
  }
 }
}
async function api(){
 if(!fs.existsSync(tokenFile))throw Error('請先連接 Demo 專屬帳號');
 const {client_id,client_secret,refresh_token}=JSON.parse(fs.readFileSync(tokenFile,'utf8')).tokens?.default||{};
 if(!client_id||!client_secret||!refresh_token)throw Error('缺少 Demo 登入授權。');
 const t=await googleFetch('https://oauth2.googleapis.com/token',{method:'POST',redirect:'error',body:new URLSearchParams({client_id,client_secret,refresh_token,grant_type:'refresh_token'})});
 const token=(await t.json()).access_token;
 if(!t.ok||!token)throw Error('Demo 授權無效。請依 README 重新連接帳號。');
 return async function request(url,method='GET',body,attempt=0){
  const u=new URL(url);
  if(u.protocol!=='https:'||!['www.googleapis.com','sheets.googleapis.com','script.googleapis.com'].includes(u.host))throw Error('拒絕未知 Google 目的地');
  const binary=Buffer.isBuffer(body);
  const r=await googleFetch(url,{method,redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':binary?snapshot.mime:'application/json'},body:binary||body===undefined?body:JSON.stringify(body)});
  if(r.ok&&u.pathname.endsWith('/export'))return Buffer.from(await r.arrayBuffer());
  const data=await r.json().catch(()=>null);
  if(!r.ok||data==null){
   const reason=data?.error?.details?.find(x=>x.reason)?.reason||data?.error?.status||'';
   if(attempt<5&&(reason==='RATE_LIMIT_EXCEEDED'||r.status===429||method==='GET'&&[500,502,503,504].includes(r.status))){
    await new Promise(done=>setTimeout(done,2500*2**attempt+Math.random()*1000));
    return request(url,method,body,attempt+1);
   }
   throw Object.assign(Error('Google '+u.host+' '+r.status+' '+String(reason).slice(0,60)+'，請檢查 API 權限及網路'),{reason});
  }
  return data;
 };
}
async function verify(call,s,which){
 const m=await call(drive+'/'+id(s[which])+'?fields=id,modifiedTime,mimeType,appProperties,ownedByMe,trashed,shared,capabilities(canEdit)');
 if(m.id!==s[which]||m.ownedByMe!==true||m.trashed!==false||!m.capabilities?.canEdit||m.appProperties?.pccDemo!==s.instance||m.appProperties?.role!==which||which==='cache'&&m.shared!==false)throw Error('雲端目的地與本次 Demo 不符，已拒絕寫入。請確認帳號、檔案和暫存檔共用設定。');
 return m;
}
function grid(index){return {sheetId:100+index,title:layouts[index],gridProperties:{rowCount:100,columnCount:18,frozenRowCount:1,frozenColumnCount:1}}}
function menuFiles(){
 return [{name:'appsscript',type:'JSON',source:JSON.stringify({timeZone:'Asia/Taipei',runtimeVersion:'V8',oauthScopes:['https://www.googleapis.com/auth/spreadsheets.currentonly','https://www.googleapis.com/auth/script.container.ui']})},
 {name:'DemoMenu',type:'SERVER_JS',source:fs.readFileSync(p.join(__dirname,'../google/DemoMenu.js'),'utf8')}];
}
async function initialize(call,s,save){
 if(!s.instance){s.instance=crypto.randomUUID();save(s)}
 if(!/^[0-9a-f-]{36}$/.test(s.instance))throw Error('Demo 工作區識別碼無效');
 for(const which of ['book','cache']){
  if(!s[which]){
   const q="trashed=false and 'me' in owners and appProperties has { key='pccDemo' and value='"+s.instance+"' } and appProperties has { key='role' and value='"+which+"' }";
   const list=(await call(drive+'?fields=files(id)&q='+encodeURIComponent(q))).files;
   if(list.length>1)throw Error('重複的 Demo 檔案，已停止初始化。');
   const target=list[0]||await call(drive+'?fields=id','POST',{name:which==='book'?'PCC Demo｜標案初篩':'PCC Demo｜私人資料暫存.json',mimeType:which==='book'?'application/vnd.google-apps.spreadsheet':'application/json',appProperties:{pccDemo:s.instance,role:which}});
   s[which]=id(target.id);save(s);
  }
  await verify(call,s,which);
 }
 let meta;
 if(!s.driveMode){
  try{meta=await call(sheet+s.book+'?fields=sheets(properties(sheetId,title))')}
  catch(e){
   if(e.reason!=='SERVICE_DISABLED'||s.grids)throw e;
   s.driveMode=true;
  }
 }
 if(s.driveMode){
  if(s.stamp)checkLayout(await readSnapshot(call,s));
  else{
   const initial=await readSnapshot(call,s);
   if(initial.names.length!==1||!initial.empty)throw Error('新報表已有內容，停止初始化');
   await writeSnapshot(call,s,groups({rows:[],status:[]},{}),undefined,save);
  }
 }else{

 if(!s.grids){
  const existing=meta.sheets.map(v=>v.properties);
  if(existing.length===1&&!layouts.includes(existing[0].title)){
   const first=grid(0);first.sheetId=existing[0].sheetId;
   await call(sheet+s.book+':batchUpdate','POST',{requests:[{updateSheetProperties:{properties:first,fields:'title,gridProperties'}},...[1,2,3].map(i=>({addSheet:{properties:grid(i)}}))]});
   s.grids=[first.sheetId,101,102,103];
  }else if(layouts.every(t=>existing.some(x=>x.title===t)))s.grids=layouts.map(t=>existing.find(x=>x.title===t).sheetId);
  else throw Error('Demo 工作表版面不同，已停止。');
  save(s);
 }
 if(!layouts.every((t,i)=>meta.sheets.some(x=>x.properties.sheetId===s.grids[i]&&x.properties.title===t))&&meta.sheets.length>1)throw Error('Demo 分頁已更動，請恢復原名。');

 }
 if(!s.menu){
  // Creating a bound menu also changes Drive's modifiedTime.
  if(s.driveMode&&(await verify(call,s,'book')).modifiedTime!==s.stamp)throw Error('報表已被更動，停止新增選單。');
  try{
   if(!s.script){s.script=id((await call(script,'POST',{title:'PCC Demo 選單',parentId:s.book})).scriptId);save(s)}
   const project=await call(script+'/'+id(s.script));
   if(project.parentId!==s.book)throw Error('選單綁定不符');
   const url=script+'/'+s.script+'/content',files=menuFiles();
   const prior=(await call(url)).files||[];
   if(prior.some(f=>f.name!=='appsscript'&&f.name!=='DemoMenu'&&f.source?.trim()))throw Error('已有自訂程式，已停止');
   await call(url,'PUT',{files});
   if(!(await call(url)).files.some(f=>f.name==='DemoMenu'&&f.source.trim()===files[1].source.trim()))throw Error('選單驗證失敗');
   s.menu=true;
  }catch{ s.menu=false; }
  if(s.driveMode)s.stamp=(await verify(call,s,'book')).modifiedTime;
 }
 s.ready=true;save(s);return s;
}
async function readSnapshot(call,s){
 return snapshot.inspect(await call(drive+'/'+id(s.book)+'/export?mimeType='+encodeURIComponent(snapshot.mime)));
}
function checkLayout(info){
 if(JSON.stringify(info.names)!==JSON.stringify(layouts))throw Error('專用報表分頁已更動，停止覆寫。');
}
async function writeSnapshot(call,s,tables,day,save){
 const upload='https://www.googleapis.com/upload/drive/v3/files/'+id(s.book)+'?uploadType=media&fields=id,modifiedTime';
 const result=await call(upload,'PATCH',snapshot.workbook(layouts,tables));
 if(result.id!==s.book||!result.modifiedTime)throw Error('Google Drive 未確認報表更新');
 s.stamp=result.modifiedTime;delete s.digest;save(s);
 const info=await readSnapshot(call,s);
 checkLayout(info);
 if((day&&info.day!==day)||tables.some((t,i)=>info.counts[i]!==t.length))throw Error('報表讀回日期或列數不符，請核對試算表。');
 // Drive's import may finish after the PATCH response. Read back the final time.
 s.digest=info.digest;save(s);
 s.stamp=(await verify(call,s,'book')).modifiedTime;save(s);
}
function groups(data,rules){
 const rows=data.rows, groups=[matrix(rows.filter(r=>r.pass)),matrix(rows),matrix(rows.filter(r=>r.intel)),
 [['公告日','來源','狀態','觀測','當日','說明','規則版本','抓取時間 UTC'],...data.status.map(t=>[data.day,t.name,t.state,t.observed??'',t.kept??'',t.note,rules.version,data.at])]];
 return groups;
}
function updates(s,data,rules){
 const groupsOfRows=groups(data,rules);
 const requests=[];
 groupsOfRows.forEach((values,i)=>{
  const sheetId=s.grids[i],n=values[0].length;
  const cell=(v,k,j)=>({userEnteredValue:typeof v==='number'?{numberValue:v}:{stringValue:String(v??'')},userEnteredFormat:{verticalAlignment:'MIDDLE',wrapStrategy:'WRAP',...(j===0?{backgroundColor:{red:0.06,green:0.23,blue:0.25},textFormat:{bold:true,foregroundColor:{red:1,green:1,blue:1}}}:k===15&&String(v).startsWith('https://')?{textFormat:{link:{uri:v}}}:{})}});
  requests.push({updateSheetProperties:{properties:{sheetId,gridProperties:{rowCount:Math.max(values.length+1,50),columnCount:n,frozenRowCount:1,frozenColumnCount:1}},fields:'gridProperties'}});
  requests.push({updateCells:{range:{sheetId},rows:values.map((row,j)=>({values:row.map((v,k)=>cell(v,k,j))})),fields:'userEnteredValue,userEnteredFormat'}});
  for(const [k,width] of (i===3?[[1,270],[5,280],[6,220],[7,220]]:[[1,200],[2,160],[3,420],[8,120],[9,160],[10,125],[14,400],[15,220],[16,120],[17,260]]))
   requests.push({updateDimensionProperties:{range:{sheetId,dimension:'COLUMNS',startIndex:k,endIndex:k+1},properties:{pixelSize:width},fields:'pixelSize'}});
 });return {requests};
}
async function publish(call,s,data,rules,save=v=>store.write("workspace.json",v)){
 if(!s.ready||!s.instance||(!s.driveMode&&s.grids?.length!==layouts.length)||!data.day||!data.status.some(t=>t.kept!==null)||data.sample)throw Error('無可同步的實測資料');
 await verify(call,s,'cache');
 const book=await verify(call,s,'book');
 const cache={schema:1,version:rules.version,day:data.day,at:data.at,status:data.status,rows:data.rows};
 const cacheUrl='https://www.googleapis.com/upload/drive/v3/files/'+s.cache+'?uploadType=media';
 if(s.driveMode){
  if(!s.stamp||book.mimeType!=='application/vnd.google-apps.spreadsheet')throw Error('雲端檔案類型或配對時間不符，停止覆寫。');
  // Avoid a second quota-intensive export when the last verified report is unchanged.
  if(!s.digest||book.modifiedTime!==s.stamp){
   const current=await readSnapshot(call,s);
   checkLayout(current);
   if(book.modifiedTime!==s.stamp&&(!s.digest||current.digest!==s.digest))throw Error('雲端報表已被變更，停止覆寫。請保留手動編輯，另建工作區。');
  }
  await call(cacheUrl,'PATCH',cache);
  return writeSnapshot(call,s,groups(data,rules),data.day,save);
 }
 const meta=await call(sheet+s.book+'?fields=sheets(properties(sheetId,title))');
 if(!layouts.every((t,i)=>meta.sheets.some(x=>x.properties.sheetId===s.grids[i]&&x.properties.title===t)))throw Error('Demo 分頁已更動，已停止');
 const body=updates(s,data,rules);
 await call(cacheUrl,'PATCH',cache);
 await call(sheet+s.book+':batchUpdate','POST',body);
 const confirm=await call(sheet+s.book+'/values/'+encodeURIComponent("'來源狀態'!A2:A2"));
 if(confirm.values?.[0]?.[0]!==data.day)throw Error('同步後未能確認公告日，請檢查試算表。');
}
async function connect(){await login();await initialize(await api(),state(),s=>store.write('workspace.json',s));return info()}
module.exports={connect,info,sync:async(data,rules)=>publish(await api(),state(),data,rules),initialize,publish,updates};