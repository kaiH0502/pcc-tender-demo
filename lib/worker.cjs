'use strict';
const parser=require('./PccParser.cjs'),crypto=require('node:crypto'),sleep=ms=>new Promise(r=>setTimeout(r,ms)),CONFIG={requestGapMs:3000,maxPages:60};
const hash=v=>crypto.createHash('sha256').update(typeof v==='string'?v:JSON.stringify(v),'utf8').digest('hex');
function query(day){const date=day.replace(/-/g,'/');return parser.url(date,date).replace('radProctrgCate=RAD_PROCTRG_CATE_3','radProctrgCate=');}
function allowedNext(next,base,day){const u=new URL(next,base),d=day.replace(/-/g,'/');
 if(u.protocol!=='https:'||u.host!=='web.pcc.gov.tw'||u.pathname!=='/prkms/tender/common/basic/readTenderBasic'||u.searchParams.get('tenderStartDate')!==d||u.searchParams.get('tenderEndDate')!==d||(u.searchParams.get('radProctrgCate')||'')!==''||u.searchParams.get('pageSize')!=='50')throw Error('PCC_NEXT_QUERY_CHANGED');return u.href;}
function total(html){const noRows=html.replace(/<tr[\s\S]*?<\/tr>/gi,m=>m.includes('urlSelector/common/tpam?pk=')?' ':m),text=parser.text(noRows),a=[...text.matchAll(/共\s*有?\s*([\d,]+)\s*筆/g)].map(m=>Number(m[1].replace(/,/g,'')));
 if(!a.length||a.some(n=>n!==a[0]||!Number.isSafeInteger(n)||n<0))throw Error('PCC_TOTAL_UNPROVEN');return a[0];}
async function collect(day,{fetchPage,gapMs=CONFIG.requestGapMs,maxPages=CONFIG.maxPages,onPage=()=>{}}={}){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!parser.date(day))throw Error('INVALID_DAY');
 const get=fetchPage||async function(url){const r=await fetch(url,{redirect:'manual',headers:{'User-Agent':'Mozilla/5.0 (compatible; TenderPool/4.0)'},signal:AbortSignal.timeout(60000)});
   if(r.status!==200)throw Error('PCC_HTTP_'+r.status);return r.text();};
 const pages=[],all=[],seen=new Set(),deadline=Date.now()+8*60000;let url=query(day),expected=null;
 while(url){if(Date.now()>deadline-65000)throw Error('PCC_RUN_BUDGET');if(pages.length>=maxPages)throw Error('PCC_PAGE_CAP');if(pages.length)await sleep(gapMs);
   const html=await get(url);if(/captcha|驗證碼|recaptcha|hcaptcha|Access Denied|異常存取/i.test(html))throw Error('PCC_VERIFICATION_OR_BLOCK');
   if(!/政府電子採購網|招標查詢|readTenderBasic/.test(html))throw Error('PCC_IDENTITY_INVALID');
   const rows=JSON.parse(JSON.stringify(parser.rows(html))),n=total(html),links=new Set(html.match(/urlSelector\/common\/tpam\?pk=[^"'\s<>]+/g)||[]);
   if(rows.length!==links.size)throw Error('PCC_PARSER_PARTIAL');if(expected!==null&&expected!==n)throw Error('PCC_TOTAL_CHANGED');expected=n;
   if(!rows.length&&n!==0)throw Error('PCC_EMPTY_PAGE_UNPROVEN');
   for(const r of rows){if(!parser.date(r[9]))throw Error('PCC_INVALID_DATE');if(!String(r[8]).trim())throw Error('PCC_CATEGORY_MISSING');if(!/^https:\/\/web\.pcc\.gov\.tw\/prkms\/urlSelector\/common\/tpam\?pk=/.test(r[12]))throw Error('PCC_LINK_INVALID');if(seen.has(r[12]))throw Error('PCC_DUPLICATE_PAGE_OR_EVENT');seen.add(r[12]);all.push(r);}
   const next=parser.next(html),page={n:pages.length+1,url,rows:rows.length,total:n,sha256:hash(html),next:!!next};pages.push(page);await onPage(page,html);
   if(next&&rows.length!==50)throw Error('PCC_PAGE_SIZE_CONFLICT');url=next?allowedNext(next,url,day):'';
 }
 if(all.length!==expected)throw Error('PCC_TOTAL_MISMATCH');
 const key=parser.date(day).key,rows=all.filter(r=>parser.date(r[9]).key===key),outsideRows=all.filter(r=>parser.date(r[9]).key!==key);
 return {rows,outsideRows,proof:{pages,total:expected,observed:all.length,uniqueLinks:seen.size,kept:rows.length,outside:outsideRows.length,terminalVerified:true}};
}

module.exports={collect,parser,hash};
