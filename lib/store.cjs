'use strict';
const fs=require('node:fs'),os=require('node:os'),p=require('node:path');
const root=p.join(process.env.LOCALAPPDATA||p.join(os.homedir(),'.local','share'),'PCC-Tender-Demo','data');
function read(key,fallback){const file=p.join(root,key);return fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')):fallback}
function write(key,obj){
 fs.mkdirSync(root,{recursive:true,mode:0o700});
 const target=p.join(root,key),tmp=target+'.'+process.pid+'.tmp';
 fs.writeFileSync(tmp,JSON.stringify(obj,null,2),{mode:0o600});
 fs.renameSync(tmp,target);
}
module.exports={root,read,write};