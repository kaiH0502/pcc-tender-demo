$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$dist=Join-Path $PSScriptRoot 'dist'
[IO.Directory]::CreateDirectory($dist) | Out-Null
$zipPath=Join-Path $dist 'app.zip'
$stream=[IO.File]::Open($zipPath,[IO.FileMode]::Create)
try {
 $zip=[IO.Compression.ZipArchive]::new($stream,[IO.Compression.ZipArchiveMode]::Create)
 try {
  $paths=@('app.cjs','rules.json','installer/setup.cjs','google/DemoMenu.js','ui/index.html','ui/style.css','ui/app.js')
  $paths+=@(Get-ChildItem -LiteralPath lib -Filter *.cjs -File | ForEach-Object {'lib/'+$_.Name})
  $paths+='lib/agency-sources.json'
  foreach($item in $paths){
   $entry=$item.Replace('installer/','')
   [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,(Join-Path $PSScriptRoot $item),$entry) | Out-Null
  }
 }finally{$zip.Dispose()}
}finally{$stream.Dispose()}
$exe=Join-Path $dist 'PCC-Tender-Demo-Setup.exe'
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /platform:anycpu /target:exe /optimize+ /codepage:65001 /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll "/resource:$zipPath,PccPayload" /win32manifest:installer\Setup.manifest "/out:$exe" installer\Bootstrap.cs
if($LASTEXITCODE -ne 0){throw 'Compilation failed'}
Get-FileHash -LiteralPath $exe
