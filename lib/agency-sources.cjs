'use strict';
// Public agency notices, independent of PCC. No login, credentials, payment, AI or sheet writes.
// Node >= 22.19: launch with --use-system-ca to honour the Windows enterprise trust store.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const catalog = require('./agency-sources.json');
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const decode = s => String(s || '').replace(/&#(x[0-9a-f]+|\d+);/gi, (_, v) => String.fromCodePoint(v[0].toLowerCase() === 'x' ? parseInt(v.slice(1), 16) : +v))
  .replace(/&(amp|quot|apos|lt|gt|nbsp);/g, (_, v) => ({amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '})[v]);
const text = s => decode(String(s || '').replace(/<script\b[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const attr = (html, key) => decode(new RegExp('(?:^|\\s)' + key + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i').exec(html)?.slice(1).find(v => v !== undefined) || '');
const blocks = (html, tag) => Array.from(html.matchAll(new RegExp('<' + tag + '\\b[^>]*>[\\s\\S]*?<\\/' + tag + '>', 'gi')), m => m[0]);
const cells = tr => blocks(tr, 'td');
const byLabel = (html, tag, attribute, label) => blocks(html, tag).find(s => attr(s.slice(0, s.indexOf('>') + 1), attribute) === label) || '';
function date(value) {
  if (!value) return '';
  const m = /^(\d{2,4})[\/-](\d{1,2})[\/-](\d{1,2})(?:[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?)?$/.exec(String(value).trim());
  if (!m) throw Error('SOURCE_DATE_INVALID');
  let y = +m[1]; if (y < 1911) y += 1911;
  const d = new Date(Date.UTC(y, +m[2] - 1, +m[3]));
  if (d.getUTCFullYear() !== y || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3] || m[4] && (+m[4] > 23 || +m[5] > 59)) throw Error('SOURCE_DATE_INVALID');
  return `${y}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}` + (m[4] ? ` ${m[4]}:${m[5]}` : '');
}
function safeUrl(value, base) {
  const u = new URL(decode(value), base), b = new URL(base);
  if (u.protocol !== 'https:' || u.origin !== b.origin || u.username || u.password) throw Error('SOURCE_URL_OUTSIDE_ORIGIN');
  return u.href;
}
function notice(source, v) {
  const announced = date(v.announced), deadline = date(v.deadline);
  if (!v.id || !v.title || !announced || announced.length !== 10) throw Error('SOURCE_IDENTITY_MISSING');
  const out = { sourceId:source.id, sourceName:source.name, sourceNoticeId:String(v.id), caseNo:v.caseNo || '', agency:v.agency || source.name,
    title:v.title, nature:v.nature || '', method:v.method || '', noticeType:v.noticeType || '招標公告', round:v.round || '', unit:v.unit || '',
    announced, deadline, link:safeUrl(v.link || source.url, source.url), attachments:v.attachments || [] };
  // Whitelist output fields: the public API also returns administrative/password fields, which are never retained here.
  out.attachments = out.attachments.map(a => a.method === 'POST' ? {name:a.name, url:safeUrl(a.url, source.url), method:'POST', fields:{spar:a.fields.spar}}
    : {name:a.name, url:safeUrl(a.url, source.url), method:'GET'});
  out.eventId = source.id + ':' + out.sourceNoticeId;
  out.contentSha256 = hash(JSON.stringify(out));
  return out;
}
function guard(html) {
  if (/Internet Security by Zscaler|Proceeding to visit the site may violate|<title[^>]*>[^<]*(?:Access Denied|Just a moment|captcha)|cf-chl-|異常存取/i.test(html)) throw Error('SOURCE_BLOCKED');
}
function parseTaipei(html, source = catalog.sources[0]) {
  guard(html);
  const rows=require('./taipei.cjs')(html,source,{blocks,cells,text,attr,notice,safeUrl});
  const pagination=blocks(html,'nav').find(n=>/class=["']pagination\b/.test(n))||'';
  const links=blocks(pagination||html,'a').map(a=>({tag:a,url:attr(a,'href')})).filter(x=>/pageIndex=\d+/.test(x.url));
  const active=blocks(pagination,'a').find(a=>attr(a,'aria-current')==='page');
  const page=Number(active?text(active):new URL(source.url).searchParams.get('pageIndex')||1);
  const index=a=>Number(new URL(a.url,source.url).searchParams.get('pageIndex'));
  const next=links.find(a=>index(a)===page+1);
  if(!next&&(links.some(a=>index(a)>page)||blocks(pagination,'a').some(a=>attr(a,'aria-label')==='下一頁')))throw Error('TAIPEI_NEXT_MISSING');
  if(pagination&&!active)throw Error('TAIPEI_PAGE_UNKNOWN');
  return {rows,page,next:next?safeUrl(next.url,source.url):''};
}
function parseNewTaipei(html, source = catalog.sources[1]) {
  guard(html);
  if (!/採購案號/.test(html) || !/截止日期/.test(html)) throw Error('SOURCE_IDENTITY_INVALID');
  const rows = blocks(html,'li').filter(li => /href=["'][^"']*\/procurements\/\d+/.test(li)).map(li => {
    const f = {}; for (const m of li.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/gi)) f[text(m[1])] = text(m[2]);
    const a = blocks(li,'a').find(a => /\/procurements\/\d+/.test(attr(a,'href'))), link = attr(a || '','href');
    return notice(source,{id:/\/procurements\/(\d+)/.exec(link)?.[1],caseNo:f['採購案號'],title:f['案名'],announced:f['公告日期'],deadline:f['截止日期'],method:f['招標類型'],nature:f['採購性質'],link});
  });
  const a = blocks(html,'a').find(a => /(?:jscroll-next|pagination__next)/.test(attr(a,'class')) || attr(a,'rel') === 'next');
  if (!rows.length && !/查無|無符合|目前沒有|尚無/.test(text(html))) throw Error('SOURCE_EMPTY_UNPROVEN');
  return {rows,next:a ? safeUrl(attr(a,'href'),source.url) : ''};
}
function parseTaoyuan(data, source = catalog.sources[2]) {
  if (data.StatusCode !== 200 || data.Success !== true || !Array.isArray(data.Data)) throw Error('SOURCE_JSON_SHAPE');
  const nature = {'01':'財物','02':'工程','03':'勞務','99':'其他'};
  return {rows:data.Data.map(v => {
    const m = v.MainData, files = Object.entries(v.Files || {}).flatMap(([kind, list]) => list.map(f => ({kind,name:f.GN_FILENAME,
      url:new URL('/TaoyuanColiving/Portalsvc/api/Procurement/DownloadPublicFile?fileHid=' + encodeURIComponent(f.HID),source.url).href})));
    if (!m || m.IS_VALID !== 1 || !nature[m.SC_TYPE]) throw Error('SOURCE_JSON_ROW');
    const awarded = files.some(f=>f.kind === 'PF005');
    return notice(source,{id:m.HID,caseNo:m.CASE_NO,title:m.CASE_NAME,nature:nature[m.SC_TYPE],announced:m.DT_ANNOUNCE && m.DT_ANNOUNCE.slice(0,10),deadline:m.DT_DEADLINE,
      noticeType:awarded ? '採購案（附決標結果）' : '招標公告',attachments:files,link:files.find(f=>f.kind === 'PF003' || f.kind === 'PF001')?.url || source.url});
  }),next:''};
}
function parseNational(html, source = catalog.sources[3]) {
  guard(html);
  const table = blocks(html,'table').find(t => /採購案號/.test(t) && /領標資料/.test(t));
  if (!table) throw Error('SOURCE_IDENTITY_INVALID');
  const rows = blocks(table,'tr').filter(tr => cells(tr).length === 8).map(tr => {
    const c = cells(tr), val = i => text(c[i].replace(/<strong\b[\s\S]*?<\/strong>/gi,''));
    const attachments = blocks(c[7],'a').flatMap(a => {
      const m = /fundown(?:2)?\('([^']+)'/.exec(decode(attr(a,'onclick')));
      return m ? [{name:text(a),url:new URL('procurement/filedown',source.url).href,method:'POST',fields:{spar:m[1]}}] : [];
    });
    // These downloads are form POSTs. A guessed /FileUploads path or a javascript: URL is not a working document link.
    return notice(source,{id:val(0) + ':' + date(val(4)),caseNo:val(0),nature:val(1),title:val(2),unit:val(3),announced:val(4),deadline:val(5),noticeType:val(6),attachments,
      link:source.url + '#case=' + encodeURIComponent(val(0))});
  });
  if (!rows.length && !/查無|無資料|尚無/.test(text(table))) throw Error('SOURCE_EMPTY_UNPROVEN');
  // The current procurement list is a single table; refuse a future paginated layout until its contract is inspected.
  if (/class=["'][^"']*(?:pagination|pager)[^"']*["']/i.test(html)) throw Error('SOURCE_PAGINATION_CHANGED');
  return {rows,next:''};
}
function transport(source, {fetchImpl = fetch, gapMs = 1500, onRaw = ()=>{}} = {}) {
  const cookies = new Map(); let calls = 0;
  return async (url, body) => {
    safeUrl(url,source.url);
    if (calls++) await sleep(gapMs);
    const headers = {'User-Agent':'Mozilla/5.0 (compatible; TenderSourceResearch/1.0)','Accept':'text/html,application/json'};
    if (cookies.size) headers.Cookie = Array.from(cookies,([k,v])=>k+'='+v).join('; ');
    if (body) headers['Content-Type'] = 'application/x-www-form-urlencoded';
    // Redirects are inspected before following, so public source reads cannot silently turn into login/foreign requests.
    let r = await fetchImpl(url,{method:body ? 'POST' : 'GET',body:body ? body.toString() : undefined,headers,redirect:'manual',signal:AbortSignal.timeout(30000)});
    for (let redirects=0; r.status >= 300 && r.status < 400; redirects++) {
      if (redirects >= 3 || body) throw Error('SOURCE_REDIRECT_UNEXPECTED');
      try { url = safeUrl(r.headers.get('location'),url); } catch { throw Error('SOURCE_BLOCKED_REDIRECT'); }
      r = await fetchImpl(url,{headers,redirect:'manual',signal:AbortSignal.timeout(30000)});
    }
    if ([403,429].includes(r.status)) throw Error('SOURCE_BLOCKED_HTTP_'+r.status);
    if (r.status!==200) throw Error('SOURCE_HTTP_'+r.status);
    for (const c of r.headers.getSetCookie?.() || []) { const kv=c.split(';')[0], i=kv.indexOf('='); if(i>0)cookies.set(kv.slice(0,i),kv.slice(i+1)); }
    const raw = await r.text(); guard(raw); await onRaw({sourceId:source.id,url,method:body ? 'POST' : 'GET',sha256:hash(raw)},raw);
    return raw;
  };
}
const parsers={taipei:parseTaipei,newtaipei:parseNewTaipei,taoyuan:parseTaoyuan,national:parseNational};
async function collectSource(source,{day,request,maxPages=60,gapMs=1500,fetchImpl,onRaw,now=()=>new Date()}={}) {
  const get = request || transport(source,{gapMs,fetchImpl,onRaw}), rows=[],pages=[],seen=new Set();
  let url=source.api || source.url, body, expected=null;
  let sorted=true, lastDate='', bounded=false, missingDetails=0;
  const taipei=source.id==='taipei';
  const read=async url=>{
    for(let attempt=0;;attempt++){
      try{return await get(url,body)}
      catch(e){
        const temporary=/^SOURCE_HTTP_50[0234]$/.test(e.message)||e.name==='TimeoutError'||['ETIMEDOUT','ECONNRESET','UND_ERR_CONNECT_TIMEOUT','UND_ERR_SOCKET','EAI_AGAIN'].includes(e.cause?.code);
        if(!taipei||!temporary||attempt>=2)throw e;
        await sleep(gapMs*2**attempt);
      }
    }
  };
  for (let n=1; ; n++) {
    if(n>maxPages)throw Error('SOURCE_PAGE_CAP');
    const raw=await read(url), p=parsers[source.id](source.id==='taoyuan' ? JSON.parse(raw) : raw,source.id==='taipei'?{...source,url}:source);
    if(taipei&&p.page!==n)throw Error('TAIPEI_PAGE_MISMATCH');
    if(taipei)for(const row of p.rows){
      if(lastDate&&row.announced>lastDate)sorted=false;
      lastDate=row.announced;
    }
    if(p.paging){if(p.paging.current!==n || expected!==null && p.paging.total!==expected)throw Error('SOURCE_PAGINATION_CHANGED');expected=p.paging.total;}
    for(const r of p.rows){if(seen.has(r.eventId))throw Error('SOURCE_DUPLICATE_PAGE_OR_EVENT');seen.add(r.eventId);rows.push(r);}
    pages.push({n,url,method:body?'POST':'GET',count:p.rows.length,sha256:hash(raw),next:!!p.next});
    if(!p.next)break;
    // The site's list is newest first. Equal dates may straddle pages.
    if(taipei&&day&&sorted&&lastDate&&lastDate<day){bounded=true;break;}
    {const next=new URL(p.next);if(next.pathname!==new URL(source.url).pathname)throw Error('SOURCE_NEXT_PATH');url=safeUrl(p.next,source.url);}
  }
  if(expected!==null && rows.length!==expected)throw Error('SOURCE_TOTAL_MISMATCH');
  if(taipei&&day){
    for(const row of rows.filter(r=>r.announced===day&&/招標|招商|公開徵求|公開閱覽/.test(r.noticeType))){
      try{
        const extra=require('./taipei.cjs').detail(await read(row.link),row,{text,date});
        Object.assign(row,extra);
        const {contentSha256,...payload}=row;
        row.contentSha256=hash(JSON.stringify(payload));
      }catch(e){
        missingDetails++;
        if(/BLOCKED|403|429/.test(e.message))break;
      }
    }
  }
  const scope=bounded?'按公告日降冪讀至較早日期':'公開清單全部分頁（非全歷史資料庫）';
  const note=taipei?scope+'，共 '+pages.length+' 頁'+(rows.length?'，最新公告 '+rows.reduce((d,r)=>r.announced>d?r.announced:d,''):''):'';
  return {sourceId:source.id,state:'COMPLETE',method:source.adapter,fetchedAt:now().toISOString(),rows,note,
    warning:missingDetails?note+'。部分詳情未取得，請核對原文':'',
    proof:{scope,pages,total:rows.length,terminalVerified:!bounded,dateBoundary:bounded}};

}
function classify(row,now=new Date()) {
  if(/決標|無法決標|甄審結果|審核結果|委員|歷史招標|廢標|流標/.test(row.noticeType))return '市場情報';
  // Date-only cutoffs remain date-only: no fabricated 00:00 or 23:59, and no invented timezone from the host.
  const taipei=new Date(now.getTime()+8*3600000).toISOString().slice(0,16).replace('T',' ');
  if(row.deadline && row.deadline < taipei.slice(0,row.deadline.length))return '已截止';
  return row.deadline ? '可評估（資格待核實）' : '截止時間待核實';
}
// Read-only bridge for the existing 13-column intake. This does NOT call the PCC-only uploader/validator.
// day must be the real announcement date, never the crawl date. Full metadata remains in the source archive.
function toIntakeRow(r) {
  const roc = d => d ? String(+d.slice(0,4)-1911)+'/'+d.slice(5,7)+'/'+d.slice(8,10) : '';
  return ['','','',r.agency,r.caseNo || '['+r.sourceId+':'+r.sourceNoticeId+']',r.title,r.round,[r.method,r.noticeType].filter(Boolean).join('｜'),r.nature,roc(r.announced),roc(r.deadline),'',r.link];
}

module.exports={catalog,date,text,attr,notice,blocks,cells,safeUrl,parseTaipei,parseNewTaipei,parseTaoyuan,parseNational,collectSource,classify,toIntakeRow};
