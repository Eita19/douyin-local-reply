'use strict'
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {execFileSync:run}=require('node:child_process')
const readline=require('node:readline/promises')
process.umask(0o077)
const base=path.resolve(__dirname,'..')
const appName='DouyinLocalReply.app'
const src=[path.join(base,appName),path.join(base,'dist',appName)].find(p=>fs.existsSync(p))
const home=os.homedir()
const root=path.join(home,'Library','Application Support','DouyinLocalReply')
const app=path.join(home,'Applications',appName)
const label='local.douyin-local-reply.worker'
const domain='gui/'+process.getuid()
const file=path.join(home,'Library','LaunchAgents',label+'.plist')
const worker=path.join(root,'Worker')
const settings=path.join(root,'settings.json')
const xml=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
function stop(){
 if(!fs.existsSync(file))return
 try{run('/bin/launchctl',['print',domain+'/'+label],{stdio:'ignore'})}catch{return}
 run('/bin/launchctl',['bootout',domain+'/'+label])
}
function checkIdle(){
 const profiles=path.join(root,'profiles')
 const dirs=[root,...(fs.existsSync(profiles)?fs.readdirSync(profiles).map(n=>path.join(profiles,n)):[])]
 for(const dir of dirs){
  const f=path.join(dir,'tasks.json')
  if(!fs.existsSync(f))continue
  const data=JSON.parse(fs.readFileSync(f))
  if(data.jobs.some(j=>['busy','planned','sending','unknown'].includes(j.status)))throw Error('有任务待执行、正在发送或回执未核实，暂不覆盖。')
 }
}
async function setup(){
 if(process.platform!=='darwin'||Number(process.versions.node.split('.')[0])<22)throw Error('需要 macOS 和 Node.js 22 或更新版本。')
 const option=process.argv[2]
 if(option==='--stop'){checkIdle();stop();console.log('已停止此独立版的后台。登录配置和历史记录保留。');return}
 if(option&&!['--check','--stage'].includes(option))throw Error('未知参数')
 if(!src)throw Error('缺少应用包。源码目录请先执行 npm run build。')
 run('/usr/bin/codesign',['--verify','--strict','--deep',src])
 const chrome='Google Chrome.app'
 if(!['/Applications',path.join(home,'Applications')].some(dir=>fs.existsSync(path.join(dir,chrome))))throw Error('请安装 Google Chrome。')
 const bin=run('/usr/bin/which',['ollama'],{encoding:'utf8'}).trim()
 const lib=path.join(src,'Contents','Resources')
 const policy=require(path.join(lib,'reply-policy.cjs'))
 const inventory=await fetch('http://127.0.0.1:11434/api/tags',{redirect:'error',signal:AbortSignal.timeout(6000)}).then(r=>r.json()).catch(()=>{throw Error('请先启动 Ollama。')})
 const pins={}
 for(const m of inventory.models||[]){
  if(!m.remote_host&&!m.remote_model&&/^[a-f0-9]{64}$/.test(m.digest)&&policy.menu.some(x=>x.value===m.name))pins[m.name]=m.digest
 }
 const model=pins['gemma4:latest']?'gemma4:latest':Object.keys(pins)[0]
 if(!model)throw Error('本机没有受支持的模型，请先运行 ollama pull gemma4 或 ollama pull qwen3.5:4b-q4_K_M。')
 console.log('本地模型',Object.keys(pins).join('、'))
 if(option==='--check')return
 const stage=option==='--stage'
 if(stage&&(!home.startsWith('/tmp/dy-stage-')||fs.existsSync(settings)))throw Error('测试安装仅限独立临时目录。')
 if(fs.existsSync(app)&&!fs.existsSync(settings))throw Error('已存在同名应用，未覆盖。')
 const prior=fs.existsSync(settings)?JSON.parse(fs.readFileSync(settings,'utf8')):null
 let handle=prior?.handle
 if(!handle&&stage)handle='test_owner'
 if(!handle){
  const cli=readline.createInterface({input:process.stdin,output:process.stdout})
  try{handle=(await cli.question('输入个人主页的抖音号（不含 @，不是昵称） ')).trim()}finally{cli.close()}
 }
 if(!/^[\w.-]{2,40}$/.test(handle))throw Error('抖音号格式无效，未安装。')
 checkIdle()
 if(!stage)stop()
 for(let n=0;n<60&&fs.existsSync(path.join(root,'app.pid'));n++)await new Promise(resolve=>setTimeout(resolve,200))
 if(fs.existsSync(path.join(root,'app.pid')))throw Error('原后台仍在运行，暂不覆盖。')
 for(const dir of [root,worker,path.dirname(file),path.dirname(app)])fs.mkdirSync(dir,{recursive:true,mode:0o700})
 run('/usr/bin/ditto',[src,app])
 run('/usr/bin/codesign',['--verify','--strict','--deep',app])
 for(const name of fs.readdirSync(lib).filter(n=>n.endsWith('.cjs')))fs.copyFileSync(path.join(lib,name),path.join(worker,name))
 run('/usr/bin/ditto',[path.join(lib,'node_modules'),path.join(worker,'node_modules')])
 const config={handle,model:pins[prior?.model]?prior.model:model,ollama:bin,pins}
 fs.writeFileSync(settings,JSON.stringify(config,null,2)+'\n',{mode:0o600})
 fs.writeFileSync(path.join(root,'node-path'),process.execPath+'\n',{mode:0o600})
 const plist=['<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>',
 '<key>Label</key><string>'+label+'</string>',
 '<key>ProgramArguments</key><array><string>'+xml(process.execPath)+'</string><string>'+xml(path.join(worker,'engine.cjs'))+'</string><string>--worker</string></array>',
 '<key>WorkingDirectory</key><string>'+xml(worker)+'</string>',
 '<key>RunAtLoad</key><true/><key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>10</integer>',
 '<key>LimitLoadToSessionType</key><string>Aqua</string><key>ProcessType</key><string>Interactive</string>',
 '<key>StandardErrorPath</key><string>'+xml(path.join(root,'worker-errors.log'))+'</string>',
 '</dict></plist>'].join('\n')
 fs.writeFileSync(file,plist,{mode:0o600})
 run('/usr/bin/plutil',['-lint',file])
 if(stage){console.log('PASS staged install without registering or launching');return}
 run('/bin/launchctl',['bootstrap',domain,file])
 for(let i=0;i<150;i++){
  if(fs.existsSync(path.join(root,'studio.sock'))&&fs.existsSync(path.join(root,'app.pid'))){
   console.log('已安装。首次使用时请在账号连接页登录并核验。')
   run('/usr/bin/open',[app]);return
  }
  await new Promise(resolve=>setTimeout(resolve,200))
 }
 throw Error('后台启动超时，请检查 '+path.join(root,'worker-errors.log'))
}
setup().catch(e=>{console.error(e.message);process.exitCode=1})
