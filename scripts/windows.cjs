'use strict'
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {spawn}=require('node:child_process')
const test=process.argv.includes('--self-test')
async function start(){
 if(!test&&process.platform!=='win32')throw Error('此入口面向 Windows。')
 if(+process.versions.node.split('.')[0]<22)throw Error('需要 Node.js 22 或更新版本。')
 const home=test?fs.mkdtempSync(path.join(os.tmpdir(),'dy-shell-')):os.homedir()
 const base=test?home:process.env.LOCALAPPDATA
 const root=process.platform==='win32'?path.join(base,'DouyinLocalReply'):path.join(home,'Library','Application Support','DouyinLocalReply')
 const lib=path.resolve(__dirname,'../src')
 const file=path.join(root,'settings.json')
 const env={...process.env,DY_TEST_FIXTURE:'0'}
 if(test){
  if(process.platform==='win32')env.DY_SELF_TEST_ROOT=root
  else env.HOME=home
 }
 for(const k of ['NODE_OPTIONS','NODE_PATH','DEBUG','PWDEBUG'])delete env[k]
 fs.mkdirSync(root,{recursive:true,mode:0o700})
 try{
  if(test)fs.writeFileSync(file,JSON.stringify({handle:'test_owner'}))
  else{
   const policy=require(path.join(lib,'reply-policy.cjs'))
   const data=await fetch('http://127.0.0.1:11434/api/tags',{redirect:'error',signal:AbortSignal.timeout(6000)}).then(r=>r.json()).catch(()=>{throw Error('请先启动 Ollama。')})
   const pins={}
   for(const m of data.models||[]){
    if(!m.remote_host&&!m.remote_model&&/^[a-f0-9]{64}$/.test(m.digest)&&policy.menu.some(x=>x.value===m.name))pins[m.name]=m.digest
   }
   if(!Object.keys(pins).length)throw Error('未找到受支持的模型，请在终端运行 ollama pull gemma4 或 ollama pull qwen3.5:4b-q4_K_M')
   if(!fs.existsSync(file)||process.argv.includes('--configure')){
    const existing=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):null
    let handle=existing?.handle
    if(!handle){
     const input=require('node:readline/promises').createInterface({input:process.stdin,output:process.stdout})
     try{handle=(await input.question('输入主账号抖音号（不含 @，不是昵称） ')).trim()}finally{input.close()}
    }
    if(!/^[\w.-]{2,40}$/.test(handle))throw Error('无效的抖音号。')
    fs.writeFileSync(file,JSON.stringify({handle,model:pins['gemma4:latest']?'gemma4:latest':Object.keys(pins)[0],pins},null,2))
   }
  }
  const child=spawn(process.execPath,[path.join(lib,'engine.cjs'),'--worker','--desktop',...(test?['--self-test']:[])],{env,stdio:'inherit'})
  const code=await new Promise((resolve,reject)=>{child.on('error',reject);child.on('exit',resolve)})
  if(code===12)throw Error('已在运行，请回到原来的终端窗口按回车。')
  if(code!==0)throw Error('工作进程已停止，请查看上方原因。')
 }finally{if(test)fs.rmSync(home,{force:true,recursive:true,maxRetries:5})}
}
start().catch(e=>{console.error(e.message);process.exitCode=1})
