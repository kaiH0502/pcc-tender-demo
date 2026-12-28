'use strict';
// Read only published tables or locally saved HTML. Dates are in Taipei time.
function parse(html,source,{blocks,cells,text,attr,notice,safeUrl}){
 const visible=text(html);
 if(!visible.includes('採購專區')||!visible.includes('公告日期')||!visible.includes('案名'))throw Error('TAIPEI_TABLE_MISSING');
 const rows=[];
 for(const tr of blocks(html,'tr')){
  const cols=cells(tr);
  if(!cols.length)continue;
  if(cols.length===1&&/查無|無符合|目前沒有|尚無/.test(text(tr)))continue;
  if(cols.length!==6)throw Error('TAIPEI_ROW_CHANGED');
  const link=blocks(tr,'a').map(a=>attr(a,'href')).find(x=>/ProcurementDetail\?/.test(x));
  if(!link)throw Error('TAIPEI_LINK_MISSING');
  const u=new URL(safeUrl(link,source.url)),key=u.searchParams.get('id');
  if(u.pathname!=='/ThurcTaipei/Portal/ProcurementDetail'||!/^\d+$/.test(key)||u.searchParams.getAll('id').length!==1)throw Error('TAIPEI_LINK_INVALID');
  const col=(label,index)=>cols.find(t=>attr(t,'data-label')===label)||cols[index];
  const first=col('案號',0),tag=text(blocks(first,'span')[0]||'')||text(first).match(/(?:無法決標|歷史招標|決標|流標|招標|廢標|更正)公告/)?.[0]||'';
  rows.push(notice(source,{id:key,caseNo:text(first).replace(tag,'').trim(),title:text(col('案名',4)),announced:text(col('公告日期',1)),nature:text(col('性質',2)),method:text(col('類型',3)),noticeType:tag||'公告（類別待核）',link:u.href}));
 }
 if(!rows.length&&!/查無|無符合|目前沒有|尚無/.test(visible))throw Error('TAIPEI_NO_PROOF');
 return rows;
}
function detail(html,row,{text,date}){
 const t=text(html).normalize('NFKC').replace(/\s+/g,'');
 const announced=t.match(/公告日期:(\d{2,4}[/-]\d{1,2}[/-]\d{1,2})/)?.[1];
 if(!t.includes(row.title.normalize('NFKC').replace(/\s+/g,''))||date(announced)!==row.announced)throw Error('TAIPEI_DETAIL_MISMATCH');
 const d=t.match(/截止日期:(\d{2,4}[/-]\d{1,2}[/-]\d{1,2})(?!\d)(?:T?(\d\d:\d\d))?/);
 const m=t.replaceAll(',','').match(/\[預算金額\](?:新[臺台]幣|NT\$)?(?:(\d+)億)?(?:(\d+)萬)?(\d*)元/);
 const amount=m&&Number(m[1]||0)*1e8+Number(m[2]||0)*1e4+Number(m[3]||0);
 return {deadline:d?date(d[1]+(d[2]?' '+d[2]:'')):'',budget:Number.isSafeInteger(amount)&&amount>0?amount:null};
}
module.exports=Object.assign(parse,{detail});
