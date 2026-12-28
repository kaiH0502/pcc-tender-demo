'use strict';
const defaults=require('../rules.json'),engine=require('./engine.cjs');
const need=(b,k)=>{if(!b)throw Error('規則欄位不正確：'+k)};
const number=(x,min,max,k)=>need(Number.isInteger(x)&&x>=min&&x<=max,k);
const list=(x,k)=>need(Array.isArray(x)&&x.length<=300&&x.every(t=>typeof t==='string'&&t.trim()&&t.length<=100),k);
const norm=x=>x.normalize('NFKC').replace(/\s+/g,'').replace(/臺/g,'台').toLowerCase();
const literal=x=>norm(x).replace(/[.*+?^$(){}|[\]\\]/g,'\\$&');
function fields(obj,allowed){need(obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).every(k=>Object.hasOwn(allowed,k)),'僅支援規則欄位')}
function validate(c){
 fields(c,defaults);fields(c.channels,defaults.channels);fields(c.caps,defaults.caps);fields(c.v2,defaults.v2);fields(c.v2.points,defaults.v2.points);
 need(c&&c.schema===1&&typeof c.version==='string'&&c.version.trim()&&c.version.length<90,'schema / version');
 need(JSON.stringify(c).length<140000,'檔案過大');
 number(c.threshold,0,100,'threshold');number(c.combination,0,100,'combination');
 for(const k in defaults.caps)number(c.caps?.[k],0,100,'caps.'+k);
 need(Object.keys(c.caps).length===7,'caps');
 for(const k in defaults.channels)need(typeof c.channels?.[k]==='boolean','channels.'+k);
 for(const k of ['hardExclude','hardInclude'])list(c[k],k);
 need(Array.isArray(c.rules)&&c.rules.length<=120,'rules');
 const ids=new Set();
 for(const r of c.rules){
  fields(r,defaults.rules[0]);need(typeof r.id==='string'&&/^[a-z][a-z0-9_]{0,62}$/.test(r.id)&&!ids.has(r.id)&&typeof r.label==='string'&&r.label.length<=60,'重複或不合法的 id / label');ids.add(r.id);
  need(Object.hasOwn(defaults.caps,r.group)&&typeof r.enabled==='boolean'&&typeof r.protect==='boolean',r.id);
  const neg=r.group==='negative';number(r.points,neg?-100:0,neg?0:100,r.id+' 分數');
  need(!neg||!r.protect,r.id+' 負分不可直通');
  for(const k of ['keywords','requireAny','unless'])list(r[k],r.id+'.'+k);
  const approved=defaults.rules.find(d=>d.id===r.id)?.patterns||[];
  need(Array.isArray(r.patterns)&&r.patterns.length<=approved.length&&r.patterns.every(p=>approved.includes(p)),r.id+' 進階式只可刪減，新增請用純文字 keywords');
 }
 const v=c.v2;need(v&&typeof v.pathsEnabled==='boolean','v2.pathsEnabled');
 for(const k of ['DIRECT','CORE','ACTION','AGENCIES','EXCLUDES'])list(v[k],'v2.'+k);
 for(const k in defaults.v2.points)number(v.points?.[k],k==='EXCLUDES'?-200:0,k==='EXCLUDES'?0:200,'v2.points.'+k);
 number(v.BUDGET_MIN,0,1e12,'v2.BUDGET_MIN');number(v.SCORE_MIN,0,1000,'v2.SCORE_MIN');
 return {...c,reference:defaults.reference,guide:defaults.guide};
}
function compile(c=defaults){
 const conf=validate(c);
 const active=conf.rules.filter(r=>r.enabled).map(r=>({...r,pattern:[...r.keywords.map(literal),...r.patterns].join('|')||'(?!)',
 requireAny:r.requireAny.map(norm),unless:r.unless.map(norm)}));
 return engine(conf,active);
}
function rank(rows,config){
 const score=compile(config);
 return rows.map(r=>{const s=score(r);return {...r,...s,pass:s.pass&&!r.intel,reason:r.intel?'市場情報，不列入招標初篩 ｜ '+s.reason:s.reason}})
 .sort((a,b)=>b.score-a.score||a.agency.localeCompare(b.agency,'zh-TW')||a.caseNo.localeCompare(b.caseNo));
}
const columns={source:'來源',agency:'機關',caseNo:'案號',title:'案名',noticeType:'公告類型',nature:'性質',method:'招標方式',round:'次數',announced:'公告日',deadline:'截止',budget:'預算（元）',score:'R6',v2:'V2',decision:'初篩',reason:'判斷依據',link:'官方公告',review:'人工覆核',reviewNote:'覆核備註'};
function matrix(rows){return [Object.values(columns),...rows.map(r=>Object.keys(columns).map(k=>k==='decision'?(r.intel?'市場情報':r.pass?'通過':'未通過'):r[k]??''))]}
function csv(rows){return '\uFEFF'+matrix(rows).map(r=>r.map(x=>'"'+String(x).replace(/^\s*[=+\-@\t\r]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n')}
module.exports={compile,rank,validate,defaults,matrix,csv};