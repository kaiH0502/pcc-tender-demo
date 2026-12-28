'use strict';
// Drive import fallback for a dedicated report when the OAuth project lacks Sheets API.
// Minimal XLSX, inline strings only. No external processes, macros or formulas.
const {deflateRawSync,inflateRawSync,crc32}=require('node:zlib');
const mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const spreadsheet='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rels='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const esc=s=>String(s??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function zip(files){
 const chunks=[],index=[];let offset=0;
 for(const [name,xml] of Object.entries(files)){
  const path=Buffer.from(name),raw=Buffer.from(xml),packed=deflateRawSync(raw);
  const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(8,8);h.writeUInt16LE(33,12);
  h.writeUInt32LE(crc32(raw),14);h.writeUInt32LE(packed.length,18);h.writeUInt32LE(raw.length,22);h.writeUInt16LE(path.length,26);
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);h.copy(c,6,4);c.writeUInt32LE(offset,42);
  chunks.push(h,path,packed);index.push(c,path);offset+=h.length+path.length+packed.length;
 }
 const directory=Buffer.concat(index),end=Buffer.alloc(22);
 end.writeUInt32LE(0x06054b50);end.writeUInt16LE(index.length/2,8);end.writeUInt16LE(index.length/2,10);
 end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...chunks,directory,end]);
}
function workbook(names,groups){
 const files={},types=[],sheets=[],links=[];
 const relationships=rows=>'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+rows.join('')+'</Relationships>';
 files['_rels/.rels']=relationships(['<Relationship Id="rId1" Type="'+rels+'/officeDocument" Target="xl/workbook.xml"/>']);
 function part(file,type,xml){
  files['xl/'+file]=xml;
  types.push('<Override PartName="/xl/'+file+'" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.'+type+'+xml"/>');
 }
 groups.forEach((values,i)=>{
  const n=i+1,path='worksheets/sheet'+n+'.xml';
  sheets.push('<sheet name="'+esc(names[i])+'" sheetId="'+n+'" r:id="rId'+n+'"/>');
  links.push('<Relationship Id="rId'+n+'" Type="'+rels+'/worksheet" Target="'+path+'"/>');
  const widths=i===3?[16,38,14,11,11,50,26,30]:[15,29,21,60,19,14,22,10,16,21,18,9,9,15,53,27,16,36];
  const cols=values[0].map((_,j)=>'<col min="'+(j+1)+'" max="'+(j+1)+'" width="'+(widths[j]||18)+'" customWidth="1"/>').join('');
  const urls=[],refs=[];
  const rows=values.map((row,k)=>{
   const cells=row.map((v,j)=>{
    const addr=String.fromCharCode(65+j)+(k+1);
    const link=j===15&&/^https:\/\//.test(v);
    if(link){
     const id='rId'+(urls.length+1);
     urls.push('<Relationship Id="'+id+'" Type="'+rels+'/hyperlink" Target="'+esc(v)+'" TargetMode="External"/>');
     refs.push('<hyperlink ref="'+addr+'" r:id="'+id+'"/>');
    }
    const a='<c r="'+addr+'" s="'+(!k?1:link?2:0)+'"';
    return typeof v==='number'?a+'><v>'+v+'</v></c>':a+' t="inlineStr"><is><t xml:space="preserve">'+esc(v)+'</t></is></c>';
   }).join('');
   return '<row r="'+(k+1)+'" ht="'+(!k?28:52)+'" customHeight="1">'+cells+'</row>';
  }).join('');
  if(urls.length)files['xl/worksheets/_rels/sheet'+n+'.xml.rels']=relationships(urls);
  part(path,'worksheet','<worksheet xmlns="'+spreadsheet+'" xmlns:r="'+rels+'"><sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>'+cols+'</cols><sheetData>'+rows+'</sheetData>'+(refs.length?'<hyperlinks>'+refs.join('')+'</hyperlinks>':'')+'</worksheet>');
 });
 links.push('<Relationship Id="style" Type="'+rels+'/styles" Target="styles.xml"/>');
 files['xl/_rels/workbook.xml.rels']=relationships(links);
 part('workbook.xml','sheet.main','<workbook xmlns="'+spreadsheet+'" xmlns:r="'+rels+'"><sheets>'+sheets.join('')+'</sheets></workbook>');
 const fonts=['<color rgb="FF193233"/>','<b/><color rgb="FFFFFFFF"/>','<u/><color rgb="FF086393"/>'].map(x=>'<font><sz val="11"/>'+x+'<name val="Arial"/></font>').join('');
 const formats=[0,1,2].map(i=>'<xf numFmtId="0" fontId="'+i+'" fillId="'+(i===1?2:0)+'" borderId="0" xfId="0" applyAlignment="1" applyFont="1" applyFill="1"><alignment vertical="center" wrapText="1"/></xf>').join('');
 part('styles.xml','styles','<styleSheet xmlns="'+spreadsheet+'"><fonts count="3">'+fonts+'</fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF103B40"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3">'+formats+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
 files['[Content_Types].xml']='<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+types.join('')+'</Types>';
 return zip(files);
}
// Inspect Drive's exported workbook in memory. Never unpack paths onto disk.
function inspect(buf){
 const fail=()=>{throw Error('無法核對 Google 報表格式')};
 const end=buf.lastIndexOf(Buffer.from([80,75,5,6]));if(end<0)fail();
 const xml={};let size=0;
 for(let pos=buf.readUInt32LE(end+16);pos<end;){
  if(buf.readUInt32LE(pos)!==0x02014b50)fail();
  const len=buf.readUInt16LE(pos+28),key=buf.toString('utf8',pos+46,pos+46+len);
  if(/^xl\/(workbook|sharedStrings|worksheets\/sheet\d+)\.xml$/.test(key)){
   const start=buf.readUInt32LE(pos+42),data=start+30+buf.readUInt16LE(start+26)+buf.readUInt16LE(start+28);
   const packed=buf.subarray(data,data+buf.readUInt32LE(pos+20));
   const raw=buf.readUInt16LE(pos+10)===0?packed:inflateRawSync(packed,{maxOutputLength:32*1024*1024});
   if((size+=raw.length)>64*1024*1024||crc32(raw)!==buf.readUInt32LE(pos+16))fail();
   xml[key]=raw.toString();
  }
  pos+=46+len+buf.readUInt16LE(pos+30)+buf.readUInt16LE(pos+32);
 }
 const names=Array.from((xml['xl/workbook.xml']||'').matchAll(/<sheet\b[^>]*\bname="([^"]+)"/g),m=>m[1]);
 if(!names.length)fail();
 const tabs=names.map((_,i)=>xml['xl/worksheets/sheet'+(i+1)+'.xml']||'');
 const strings=Array.from((xml['xl/sharedStrings.xml']||'').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g),m=>m[1].replace(/<[^>]*>/g,''));
 const cell=tabs[names.indexOf('來源狀態')]?.match(/<c\b[^>]*\br="A2"[^>]*>([\s\S]*?)<\/c>/);
 const value=cell?.[1].replace(/<[^>]*>/g,'');
 const digest=require('node:crypto').createHash('sha256').update(JSON.stringify([names,strings,tabs])).digest('hex');
 return {names,digest,day:cell&&/\bt="s"/.test(cell[0])?strings[Number(value)]:value,
  counts:tabs.map(t=>(t.match(/<c\b[^>]*\br="A\d+"/g)||[]).length),empty:tabs.every(t=>t&&!/<(?:v|f|is)\b/.test(t))};
}
module.exports={mime,workbook,inspect};
