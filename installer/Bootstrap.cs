using System;
using System.Text;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Diagnostics;
using System.Reflection;
using System.Security.Cryptography;
using System.Threading;
[assembly:AssemblyTitle("PCC Tender Demo｜第一次設置")]
[assembly:AssemblyProduct("PCC Tender Demo")]
[assembly:AssemblyVersion("1.0.0.0")]
internal static class Install {
 const string Version="v24.24.0";
 const string X64Zip="97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc";
 const string ArmZip="e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f";
 const string X64Node="48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e";
 const string ArmNode="d195496fd982b3eb399836039a4e94a110c887aa500d33ac3e4c0a4f347de096";
 static void Verify(string path,string expected){
   using(var sha=SHA256.Create())using(var stream=File.OpenRead(path)){
    string actual=BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","").ToLowerInvariant();
    if(actual!=expected)throw new InvalidDataException("Node.js 檔案驗證失敗，已停止安裝。請重新下載或聯絡管理員。");
   }
 }
 static void Download(string filename,string dest) {
   ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
   var req=(HttpWebRequest)WebRequest.Create("https://nodejs.org/dist/"+Version+"/"+filename);
   req.AllowAutoRedirect=false;req.Timeout=90000;req.ReadWriteTimeout=90000;
   using(var response=(HttpWebResponse)req.GetResponse()){
    if(response.StatusCode!=HttpStatusCode.OK || response.ContentLength>80000000)throw new IOException("無法下載官方 Node.js 版本。");
    using(var input=response.GetResponseStream())using(var output=File.Open(dest,FileMode.CreateNew,FileAccess.Write)){
      byte[] b=new byte[131072]; int n; long next=5000000;
      while((n=input.Read(b,0,b.Length))>0){
        if(output.Length+n>80000000)throw new IOException("下載檔大小異常。");
        output.Write(b,0,n);
        if(output.Length>=next){Console.WriteLine("  已下載 "+(output.Length/1000000)+" MB");next+=5000000;}
      }
    }
   }
 }
 static int Run(string temp,bool check,string offline) {
   if(!Environment.Is64BitOperatingSystem)throw new PlatformNotSupportedException("請使用 64 位元 Windows。");
   string cpu=Environment.GetEnvironmentVariable("PROCESSOR_ARCHITEW6432")??Environment.GetEnvironmentVariable("PROCESSOR_ARCHITECTURE");
   bool arm=String.Equals(cpu,"ARM64",StringComparison.OrdinalIgnoreCase);
   string name="node-"+Version+"-win-"+(arm?"arm64":"x64");
   Console.WriteLine("PCC Tender Demo  ／  "+(check?"安裝檢查":"第一次設置"));
   Console.WriteLine("1/3  準備專用 Node.js "+Version+"，不更動系統環境。");
   string archive=Path.Combine(temp,"node.zip");
   if(check && offline!=null)File.Copy(offline,archive);else Download(name+".zip",archive);
   Verify(archive,arm?ArmZip:X64Zip);
   Console.WriteLine("2/3  下載檔已通過校驗，正在準備本機程式…");
   ZipFile.ExtractToDirectory(archive,temp);
   string bin=Path.Combine(temp,name),node=Path.Combine(bin,"node.exe");
   Verify(node,arm?ArmNode:X64Node);
   string dir=Path.Combine(temp,"setup");
   using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("PccPayload"))
   using(var zip=new ZipArchive(stream,ZipArchiveMode.Read)){zip.ExtractToDirectory(dir);}
   Console.WriteLine("3/3  建立並測試獨立環境。登入 Google 為選用功能。");
   var info=new ProcessStartInfo(node,"--use-system-ca setup.cjs"+(check?" --check":""));
   info.UseShellExecute=false;info.WorkingDirectory=dir;
   info.EnvironmentVariables["PATH"]=bin+";"+Environment.GetEnvironmentVariable("PATH");
   info.EnvironmentVariables["NODE_USE_SYSTEM_CA"]="1";
   info.EnvironmentVariables.Remove("NODE_OPTIONS");info.EnvironmentVariables.Remove("NODE_PATH");
   using(var task=Process.Start(info)){task.WaitForExit();if(check || task.ExitCode!=0)return task.ExitCode;}
   string target=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"PCC-Tender-Demo","app-1.0.0");
   var launch=new ProcessStartInfo(Path.Combine(target,"node","node.exe"),"--use-system-ca app.cjs");
   launch.WorkingDirectory=target;launch.UseShellExecute=true;
   Process.Start(launch);return 0;
 }
 static int Main(string[] args) {
   Console.OutputEncoding=new UTF8Encoding(false);
   bool check=args.Length>0 && args[0]=="--check";
   if(args.Length>0&& !check || args.Length>2)return 2;
   string root=Path.GetFullPath(Path.GetTempPath()).TrimEnd('\\'),temp=Path.Combine(root,"PccDemoSetup-"+Guid.NewGuid().ToString("N").Substring(0,12));
   int result=1;
   try{
    Directory.CreateDirectory(temp);
    using(var mutex=new Mutex(false,@"Local\PCCDemoFirstSetup")){
     bool locked=false;
     try{
      try{locked=mutex.WaitOne(0);}catch(AbandonedMutexException){locked=true;}
      if(!locked)throw new InvalidOperationException("另一個安裝程式正在執行。");
      result=Run(temp,check,args.Length==2?args[1]:null);
     }finally{if(locked)mutex.ReleaseMutex();}
    }
   }catch(WebException){Console.Error.WriteLine("無法連線至 nodejs.org，請確認網路及公司網路政策後再試。");}
    catch(Exception e){Console.Error.WriteLine(e.Message);}
   finally{
    try{
     if(Directory.Exists(temp) && Path.GetDirectoryName(Path.GetFullPath(temp))==root && Path.GetFileName(temp).StartsWith("PccDemoSetup-") && (File.GetAttributes(temp)&FileAttributes.ReparsePoint)==0)Directory.Delete(temp,true);
    }catch{Console.Error.WriteLine("暫存目錄稍後可由 Windows 清理。");}
   }
   if(result!=0)Console.Error.WriteLine("設置未完成，請依上方提示處理。");
   if(result!=0 && !check && !Console.IsInputRedirected){Console.WriteLine("按任意鍵關閉視窗。");Console.ReadKey(true);}
   return result;
 }
}
