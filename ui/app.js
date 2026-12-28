'use strict';
const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;if(cls)x.className=cls;return x};
const key=location.hash.slice(1)||sessionStorage.getItem('session');
if(key){sessionStorage.setItem('session',key);history.replaceState(null,'','/')}
let data,draft,filter='all',page=0,dirty=false,names={},checked=null;
const fmt=new Intl.NumberFormat('zh-TW');
const notice=(m,bad=false)=>{$('alert').hidden=!m;$('alert').textContent=m;$('alert').className=bad?'error':''};
async function api(act,obj={}){
 const r=await fetch('/api/'+act,{method:'POST',headers:{'Content-Type':'application/json','X-Demo-Session':key},body:JSON.stringify(obj)});
 const v=await r.json();if(!r.ok)throw Error(v.error||'連線已失效，請從桌面重新開啟。');return v;
}
function safe(fn){return (...a)=>Promise.resolve().then(()=>fn(...a)).catch(e=>notice(e.message,true))}
function click(id,fn){$(id).onclick=safe(fn)}
function download(name,body,type='application/json'){
 const a=el('a');a.href=URL.createObjectURL(new Blob([body],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
function sources(){
 const d=data.report;
 $('mode').textContent=d.sample?'本機範例 ・ 7 筆模擬案件':d.day+' 公告 ・ '+data.rules.version;
 $('first').hidden=!d.sample;$('sourceTitle').textContent='資料來源與抓取狀態'+(d.sample?'':'　'+d.status.filter(x=>x.state==='完成').length+' / '+d.status.length+' 完成');
 $('sourceList').replaceChildren();
 for(const s of data.sources){
  names[s.id]=s.name;const t=d.status.find(x=>x.id===s.id),l=el('label'),x=el('input');x.type='checkbox';x.value=s.id;x.checked=!checked||checked.includes(s.id);
  l.append(x,' '+s.name);if(t)l.append(el('small',t.state+' ｜ 讀取 '+(t.observed??'—')+' 筆 ，當日 '+(t.kept??'—')+' 筆 '+t.note));$('sourceList').append(l)
 }
 if(d.status.some(x=>x.state!=='完成'))$('sourceTitle').parentElement.open=true;
 $('sync').disabled=d.sample||!data.cloud.connected;$('switch').disabled=!data.hasData;
 $('switch').textContent=d.sample?'返回實測':'切換範例';
 $('snapshotNote').textContent='只保留最近一次抓取。請在工作台覆核，重新抓取前可匯出 CSV。'+(data.cloud.driveMode?' Google 使用 Drive 整份匯入，請勿直接修改報表。':'');
 $('sheet').hidden=!data.cloud.connected;$('sheet').href=data.cloud.url;
 if(data.cloud.useClasp)$('accountInfo').textContent='使用本機 clasp 預設帳號。請先以 clasp show-authorized-user 核對帳號。首次連線會建立私人試算表、JSON 暫存檔與選用的報表選單。';
 $('connect').textContent=!data.cloud.connected?'連接 Google':data.cloud.menu?'檢查連線':'重試安裝選單'
}
function reviewBox(r){
 const box=el('details'),summary=el('summary','人工覆核 ・ '+(r.review||'未覆核'));
 const choice=el('select'),note=el('textarea'),save=el('button','儲存本次覆核');
 choice.setAttribute('aria-label','人工覆核');
 for(const label of ['','保留','排除','待確認','市場情報'])choice.add(new Option(label||'未覆核',label));
 choice.value=r.review||'';note.value=r.reviewNote||'';note.maxLength=300;
 note.placeholder='覆核備註，最多 300 字';note.setAttribute('aria-label','覆核備註');
 const at=data.report.at;
 save.onclick=safe(async()=>{
  const {source,link,title,caseNo,noticeType}=r;
  await api('review',{at,source,link,title,caseNo,noticeType,review:choice.value,note:note.value});
  await load();notice('覆核已存於本次清單。請按「同步報表」更新 Google，重新抓取會清除本次覆核。');
 });
 box.append(summary,choice,note,save);return box;
}
function render(){
 const rows=data.report.rows,match={all:r=>true,passed:r=>r.pass,no:r=>!r.pass&&!r.intel,intel:r=>r.intel};
 $('metrics').replaceChildren();
 for(const [k,label] of Object.entries({all:'全部公告',passed:'初篩通過',no:'未通過',intel:'市場情報'})){
  const b=el('button',label,filter===k?'chosen':'');b.append(el('b',fmt.format(rows.filter(match[k]).length)));b.onclick=()=>{filter=k;page=0;render()};$('metrics').append(b)
 }
 const q=$('search').value.toLowerCase().trim(),rr=rows.filter(r=>match[filter](r)&&[r.title,r.agency,r.caseNo].join(' ').toLowerCase().includes(q));
 page=Math.max(0,Math.min(page,Math.ceil(rr.length/30)-1));const start=page*30;
 $('rows').replaceChildren();$('empty').hidden=!!rr.length;
 for(const r of rr.slice(start,start+30)){
  const tr=el('tr'),td=(...items)=>{const t=el('td');t.append(...items);tr.append(t)};
  td(el('span',r.intel?'市場情報':r.pass?'通過':'未通過','tag '+(r.intel?'intel':r.pass?'yes':'')));
  td(el('b',r.score));const title=el(r.link?'a':'b',r.title);
  if(/^https:\/\//.test(r.link)){title.href=r.link;title.target='_blank';title.rel='noreferrer'}
  const detail=el('details');detail.append(el('summary','查看評分依據'),r.reason,el('small','V2 '+r.v2+' 分 ・ '+Object.entries(r.breakdown).filter(a=>a[1]).map(([k,n])=>groups[k]+' '+n).join(' / ')));
  td(title,el('small',r.agency+' ・ '+(r.caseNo||'待查')),detail,...(data.report.sample?[]:[reviewBox(r)]));
  td(names[r.source]||r.source,el('small',[r.noticeType,r.method].filter(Boolean).join(' / ')));td(r.deadline||'—');td(r.budget===0?'0（查公告）':r.budget==null?'—':fmt.format(r.budget));$('rows').append(tr)
 }
 $('result').textContent=(rr.length?start+1:0)+'–'+Math.min(start+30,rr.length)+' / '+rr.length+' 筆 ｜ 依 R6 分數排序，通過與否另計保護規則。';
 $('prev').disabled=!page;$('next').disabled=start+30>=rr.length;
}
const groups={high:'高訊號',specific:'特定業務',domain:'領域',professional:'專業服務',generic:'一般服務',agency:'機關',negative:'扣分',combo:'組合'};
const toggle=(edit)=>{$('list').classList.toggle('on',!edit);$('edit').classList.toggle('on',edit);$('work').hidden=edit;$('rules').hidden=!edit;window.scrollTo(0,0)};
function change(){dirty=true;$('save').disabled=true;$('diff').replaceChildren();notice('尚未儲存。請先預覽差異。')}
function field(parent,o,k,label,kind='number'){
 const l=el('label',label),x=el(kind==='words'?'textarea':kind==='group'?'select':'input');
 if(kind==='group'){for(const [v,n] of Object.entries(groups))if(v!=='combo')x.add(new Option(n,v))}
 else if(kind!=='words')x.type=kind;
 if(kind==='checkbox')x.checked=o[k];else x.value=kind==='words'?o[k].join('、'):o[k];
 x.oninput=()=>{o[k]=kind==='number'?x.valueAsNumber:kind==='checkbox'?x.checked:kind==='words'?x.value.split(/[、,，\n]/).map(a=>a.trim()).filter(Boolean):x.value;change()};
 l.append(x);parent.append(l);return x;
}
function ruleList(){
 const box=$('ruleList');box.replaceChildren();const q=$('filter').value.trim().toLowerCase();
 draft.rules.forEach((r,i)=>{
  if(q&&!JSON.stringify(r).toLowerCase().includes(q))return;
  const block=el('details'),head=el('summary'),label=()=>{head.replaceChildren(el('span',(r.points>0?'+':'')+r.points+' 分'),(r.enabled?'':'停用 ・ ')+r.label)};
  label();const flags=el('div',null,'actions'),a=el('div',null,'fields'),terms=el('div');
  field(flags,r,'enabled','啟用','checkbox');field(flags,r,'protect','保護通道','checkbox');
  field(a,r,'label','名稱','text');field(a,r,'points','分數');field(a,r,'group','分組','group');
  for(const [k,l] of [['keywords','關鍵字（任一項，用頓號分隔）'],['requireAny','須同時出現的詞（擇一）'],['unless','這條規則的例外詞']]){
   const f=el('div',null,'fields');field(f,r,k,l,'words');terms.append(f);
  }
  const remove=el('button','移除');remove.onclick=()=>{draft.rules.splice(i,1);change();ruleList()};flags.append(remove);
  block.append(head,el('small',groups[r.group]+' ・ '+[...r.keywords,...r.patterns].join('、').slice(0,95)),flags,a,terms);
  if(r.patterns.length)block.append(el('small','內建進階式，可從 JSON 刪減：'+r.patterns.join(' ｜ ')));
  block.addEventListener('input',label);box.append(block)
 });
}
function editor(obj){
 draft=structuredClone(obj);for(const id of ['general','channels','caps','v2','hard','guide'])$(id).replaceChildren();
 field($('general'),draft,'version','規則版本','text');field($('general'),draft,'threshold','R6 通過門檻');field($('general'),draft,'combination','組合加分');
 for(const [k,t] of Object.entries({weighted:'分數達標',high:'高訊號直通',protect:'保護規則',v2:'V2 保護'}))field($('channels'),draft.channels,k,t,'checkbox');
 for(const [k,t] of [['hardExclude','優先排除（案名，用頓號分隔）'],['hardInclude','指定納入（排除優先）']])field($('hard'),draft,k,t,'words');
 for(const k in draft.caps)field($('caps'),draft.caps,k,groups[k]+' 上限');
 const v=draft.v2;field($('v2'),v,'SCORE_MIN','V2 通過門檻');field($('v2'),v,'BUDGET_MIN','預算加分起點');field($('v2'),v,'pathsEnabled','特殊通道','checkbox');
 for(const [k,t] of Object.entries({DIRECT:'直接命中',CORE:'核心詞',ACTION:'業務行為',AGENCIES:'機關',EXCLUDES:'排除詞',budget:'預算'})){
  if(k!=='budget')field($('v2'),v,k,'V2 '+t,'words');field($('v2'),v.points,k,t+' 分數');
 }
 for(const s of draft.guide)$('guide').append(el('p',s));$('filter').value='';ruleList();$('diff').replaceChildren();$('save').disabled=true;
}
async function load(){
 data=await api('state');if(dirty)change();if(!$('day').value)$('day').value=data.today;$('day').max=data.today;
 if(!dirty)editor(data.rules);sources();render();if(data.job.running)await poll()
}
async function poll(){
 let state;
 do{state=await api('status');notice(state.message,state.message.includes('未完成'));if(state.running)await new Promise(r=>setTimeout(r,1300))}while(state.running);
 await load();
}
const task=async(a,b)=>{await api(a,b);await poll()};
click('fetch',async()=>{
 if(data.report.rows.some(r=>r.review||r.reviewNote)&&!confirm('重新抓取會替換本次清單和覆核紀錄。需要保留請先匯出 CSV。繼續抓取？'))return;
 checked=[...document.querySelectorAll('#sourceList input:checked')].map(x=>x.value);if(!checked.length)throw Error('請選擇來源');page=0;filter='all';await task('fetch',{day:$('day').value,ids:checked})});
click('connect',()=>$('consent').showModal());click('cancel',()=>$('consent').close());click('confirm',()=>{$('consent').close();return task('connect')});
click('sync',()=>{if(data.report.status.some(t=>t.id==='pcc'&&t.kept!==null)||confirm('這份資料沒有政府電子採購網清單，仍要覆蓋 Demo 雲端報表嗎？'))return task('sync')});click('switch',async()=>{await api('sample',{real:data.report.sample});page=0;filter='all';await load()});
for(const id of ['export','passed'])click(id,async()=>download('PCC-Demo-'+(data.report.day||'範例')+(id==='passed'?'-通過':'')+'.csv',(await api('csv',{passed:id==='passed'})).body,'text/csv;charset=utf-8'));
click('prev',()=>{page--;render()});click('next',()=>{page++;render()});$('search').oninput=()=>{page=0;render()};
click('list',()=>toggle(false));click('edit',()=>toggle(true));$('filter').oninput=ruleList;
click('newrule',()=>{draft.rules.unshift({id:'custom_'+Date.now(),label:'自訂關鍵字',group:'specific',points:35,enabled:true,protect:false,keywords:[],patterns:[],requireAny:[],unless:[]});$('filter').value='';change();ruleList();$('ruleList').firstChild.open=true});
click('preview',async()=>{
 const body=JSON.stringify(draft),s=await api('preview',{config:draft,title:$('trial').value,agency:$('agency').value,budget:Number($('budget').value)});
 if(body!==JSON.stringify(draft))return;
 const panel=$('diff');panel.replaceChildren(el('b','通過 '+s.old+' → '+s.now+' 筆'));
 if(s.trial)panel.append(el('p','試算 '+s.trial.score+' 分 ・ '+(s.trial.pass?'通過':'未過')+' ｜ '+s.trial.reason));
 panel.append(el('small',s.changes.length+' 筆分數或通過狀態改變'));
 for(const x of s.changes){const d=el('details');d.append(el('summary',(x.old===x.now?'改分':x.now?'新通過':'移除')+' '+x.from+' → '+x.to+' '+x.title),x.reason);panel.append(d)}
 $('save').disabled=false;notice('預覽完成。儲存只更新本機規則，雲端報表另按「同步報表」。')
});
click('save',async()=>{await api('save',{config:draft});dirty=false;await load();notice('已儲存並重算。');toggle(false)});
click('undo',async()=>{await api('undo');dirty=false;await load();notice('已還原上一版。')});
click('reset',async()=>{editor(await api('default'));change()});
click('download',async()=>{await api('preview',{config:draft});download('rules.json',JSON.stringify(draft,null,2))});
$('import').onchange=safe(async e=>{const f=e.target.files[0];if(!f)return;e.target.value='';const obj=JSON.parse(await f.text());await api('preview',{config:obj});obj.guide=data.rules.guide;obj.reference=data.rules.reference;editor(obj);change();$('preview').click()});
$('html').onchange=safe(async e=>{const f=e.target.files[0];if(!f)return;e.target.value='';await api('taipei',{day:$('day').value,html:await f.text()});await load();notice('已合併指定日期的臺北住都公告。')});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
safe(load)();