'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process'),assert=require('node:assert/strict');
const bin=path.dirname(process.execPath);
assert.match(path.basename(bin),/^node-v24\.24\.0-win-(arm64|x64)$/i);
assert(fs.existsSync(path.join(bin,'node_modules/npm/bin/npx-cli.js')));
assert(fs.existsSync(path.join(bin,'LICENSE')));
const rules=require('./lib/rules.cjs'),sample=require('./lib/sample.cjs');
assert.equal(typeof require('./app.cjs'),'function');
const scored=rules.rank(sample,rules.defaults);
assert(scored.some(r=>r.pass)&&scored.some(r=>!r.pass));
const check=process.argv.includes('--check');
const root=path.join(check?__dirname:process.env.LOCALAPPDATA,'PCC-Tender-Demo');
const dest=path.join(root,'app-1.0.0');
fs.mkdirSync(root,{recursive:true});
const staging=fs.mkdtempSync(path.join(root,'install-'));
for(const item of ['app.cjs','ui','lib','google','rules.json'])fs.cpSync(path.join(__dirname,item),path.join(staging,item),{recursive:true});
fs.cpSync(bin,path.join(staging,'node'),{recursive:true});
fs.writeFileSync(path.join(staging,'Start Demo.cmd'),'@echo off\r\ncd /d "%~dp0"\r\n".\\node\\node.exe" --use-system-ca app.cjs\r\n');
fs.writeFileSync(path.join(staging,'PCC-Demo.version'),'1.0.0');
if(fs.existsSync(dest)){
 assert.equal(fs.readFileSync(path.join(dest,'PCC-Demo.version'),'utf8'),'1.0.0');
 const old=path.join(root,'previous-'+Date.now());
 fs.renameSync(dest,old);
 try{fs.renameSync(staging,dest)}catch(e){fs.renameSync(old,dest);throw e}
}else fs.renameSync(staging,dest);
const exe=path.join(dest,'node','node.exe');
const result=spawnSync(exe,['--use-system-ca','-e', "const app=require('./app.cjs')();app.server.listen(0,'127.0.0.1',async()=>{const [origin,key]=app.listening().split('/#');try{const r=await fetch(origin+'/api/state',{method:'POST',headers:{Origin:origin,'X-Demo-Session':key},body:'{}'});if(!(await r.json()).report.sample)throw Error('sample')}finally{app.server.close()}})"],{cwd:dest,env:{...process.env,LOCALAPPDATA:path.join(__dirname,'test-profile')},stdio:'inherit',timeout:30000});
assert.equal(result.status,0);
if(check){console.log('PASS: portable Node + npm, installed app, isolated HTTP profile, '+scored.length+' samples.');process.exit(0)}
const code=[
 "$ErrorActionPreference='Stop'",
 "$file=Join-Path ([Environment]::GetFolderPath('Desktop')) 'PCC Tender Demo.lnk'",
 "$link=(New-Object -ComObject WScript.Shell).CreateShortcut($file)",
 "if ((Test-Path -LiteralPath $file) -and $link.TargetPath -ne $env:DEMO_NODE){throw 'Shortcut already exists'}",
 "$link.TargetPath=$env:DEMO_NODE",
 "$link.Arguments='--use-system-ca app.cjs'",
 "$link.WorkingDirectory=Split-Path (Split-Path $env:DEMO_NODE)",
 "$link.Save()"
].join('\n');
const shortcut=spawnSync(path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),['-NoProfile','-NonInteractive','-Command',code],{cwd:dest,env:{...process.env,DEMO_NODE:exe},stdio:'inherit'});
console.log(shortcut.status===0?'下次請使用桌面 PCC Tender Demo。':'無法建立捷徑，請開啟 '+path.join(dest,'Start Demo.cmd'));