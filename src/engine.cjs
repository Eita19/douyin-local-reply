'use strict'
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto')
const {Site,address,normal,domain,ensure}=require('./site.cjs')
const ai=require('./ai.cjs')
const {Continuous,target,policy,allowJob,destination,spacing}=require('./continuous.cjs')
const names={video:'发布视频',reply:'回复留言',comment:'主动评论'}
const hash=s=>crypto.createHash('sha256').update(s).digest('hex')
const statuses={skipped:'已跳过',review:'待审核',planned:'待执行',busy:'准备中',sending:'提交中',done:'已提交',unknown:'待核对',hold:'已暂停',cancel:'已取消',manual:'已核实'}
const keyText=s=>normal(s).toLowerCase().replace(/[\s\p{P}]/gu,'')
function fileInfo(file,cover=false){
 ensure(path.isAbsolute(file)&&!fs.lstatSync(file).isSymbolicLink(),'请选择本机文件。')
 const stat=fs.statSync(file)
 ensure(stat.isFile()&&stat.size>0&&(cover?/\.(png|jpe?g)$/i:/\.(mp4|mov|m4v)$/i).test(file),'请选择有效的'+(cover?' JPG、PNG 封面。':' MP4、MOV 或 M4V 视频。'))
 return [stat.size,stat.mtimeMs,stat.ino].join('-')
}
async function digest(file){
 const h=crypto.createHash('sha256')
 for await(const chunk of fs.createReadStream(file))h.update(chunk)
 return h.digest('hex')
}
function clean(data){
 ensure(Object.hasOwn(names,data.kind),'请选择操作类型。')
 const t={kind:data.kind}
 for(const k of ['file','cover','title','context','url','parent','author','cid','text','voice'])t[k]=String(data[k]||'').trim()
 t.ai=data.ai===true;t.visibility=data.visibility==='public'?'public':'private'
 t.due=Number(data.due||0)
 return t
}
async function validate(data){
 const t=clean(data)
 ensure(!t.due||(Number.isSafeInteger(t.due)&&t.due>Date.now()),'时间已过，请重新设置。')
 if(t.kind==='video'){
  t.signature=fileInfo(t.file)
  t.fileHash=await digest(t.file)
  if(t.cover)t.coverSig=fileInfo(t.cover,true)
  ensure(t.title&&[...t.title].length<=30&&[...t.text].length<=1000,'视频需要 1–30 字标题，描述最多 1000 字。')
  t.finger='video-'+t.fileHash
 }else{
  t.url=address(t.url)
  ensure(t.text&&[...t.text].length<=200,'请填写 1–200 字评论。')
  if(t.kind==='reply')ensure(t.author&&t.parent,'请指定昵称和完整原评论，或从列表选择。')
  t.finger=hash(JSON.stringify([t.kind,t.url,t.kind==='reply'?(t.cid?[t.cid]:[t.author,normal(t.parent)]):keyText(t.text)]))
 }
 return t
}
class Engine{
 constructor(root,site,notify=()=>{},binding=target){
  this.binding=binding
  this.file=path.join(root,'tasks.json');this.site=site;this.notify=notify;this.models=[];this.watch=null;this.lastWatch=0;this.state={jobs:[],paused:false,reason:'',review:true}
  if(fs.existsSync(this.file))this.state=JSON.parse(fs.readFileSync(this.file,'utf8'))
  this.state.review=true
  // Older builds mistook the word “登录” in the localized timeout advice for a failed login.
  const timeoutNote='未能确认网页状态。请检查专用 Chrome 的页面、网络和登录情况，未自动重试。'
  if(this.state.paused&&this.state.reason===timeoutNote&&this.state.continuous?.mode==='auto'&&!this.state.continuous.hold){
   const waiting=this.state.jobs.filter(j=>['hold','unknown','sending','busy','planned'].includes(j.status))
   if(waiting.length===1){
    const j=waiting[0]
    if(j.status==='hold'&&j.note===timeoutNote&&j.continuous&&!j.approved&&j.notice&&j.account===binding.handle&&!j.target&&!j.submitAt&&!j.echoAt&&Date.now()-j.created<3600000){
     j.status='planned';this.state.paused=false;this.state.reason=''
    }
   }
  }
  for(const j of this.state.jobs){
   if(j.status==='sending'){j.status='unknown';j.note='上次提交被中断，请在抖音中核对。';this.state.paused=true;this.state.reason=j.note}
   if(['planned','busy'].includes(j.status)){
    if(j.continuous&&!j.approved&&!j.target&&j.account===this.binding.handle&&j.notice&&this.state.continuous?.mode==='auto'&&!this.state.paused){
     j.status='cancel';j.resumeUnsent=true;j.note='发送前重启，已移交新一轮核验。'
     this.state.continuous.handled=Math.max(0,this.state.continuous.handled-1)
     this.state.continuous.seen=this.state.continuous.seen.filter(k=>k!==j.cid)
     this.state.continuous.notices=this.state.continuous.notices.filter(k=>k!==j.notice)
    }else{j.status='hold';j.note='应用已重新打开，请重新审核后执行。'}
   }
  }
  this.continuous=new Continuous(this)
  this.site.changed=()=>this.event()
  this.save()
 }
 checkedReply(input){return validate(input)}
 // The original is needed only in memory to match the incoming DOM row before submission.
 redacted(){return {...this.state,jobs:this.state.jobs.map(j=>j.isolated?{...j,parent:'（原留言已隔离）',author:'（已隐藏）',context:'',voice:''}:j)}}
 public(){return {...this.redacted(),continuous:this.continuous.info(),watch:this.watch?{url:this.watch.target,expires:this.watch.expires}:null,busy:!!this.busy,connections:this.site.valid,model:this.models[0]||'',statuses,names}}
 event(){this.notify(this.public())}
 save(){
  const tmp=this.file+'.writing'
  const fd=fs.openSync(tmp,'w',0o600)
  try{fs.writeFileSync(fd,JSON.stringify(this.redacted()));fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
  fs.renameSync(tmp,this.file)
  this.event()
 }
 set(t,status,note){t.status=status;t.note=note;t.updated=Date.now();this.save()}
 pause(reason){
  this.abort?.abort();this.watch=null
  this.state.paused=true;this.state.reason=reason
  for(const t of this.state.jobs)if(t.status==='planned'){t.status='hold';t.note='已停用自动执行，需重新审核。'}
  this.save()
 }
 async exclusive(kind,fn){
  ensure(!this.busy,'另一项操作正在进行，请稍候。')
  this.busy=kind;const ctl=new AbortController();this.abort=ctl;this.event()
  try{return await fn(ctl.signal)}
  finally{this.busy=null;this.abort=null;this.event()}
 }
 duplicate(t){
  return this.state.jobs.some(x=>x.id!==t.id&&x.status!=='cancel'&&(x.finger===t.finger||(
   t.kind!=='video'&&x.kind===t.kind&&normal(t.text)===normal(x.text)&&x.status!=='manual'&&Date.now()-x.created<86400000)))
 }
 async add(d,forced=false){
  return this.exclusive('add',async()=>this.insert(d,forced))
 }
 async insert(d,forced=false){
   const t=await validate(d)
   ensure(!this.duplicate(t),'有相同作品、原评论或重复文案的任务，请在队列中核对。')
   const review=forced||this.state.review||this.state.paused||!this.site.valid[domain(t.kind)]
   Object.assign(t,{id:crypto.randomUUID(),created:Date.now(),status:review?'review':'planned',note:review?'等待审核，尚未上传或发送。':'按任务时间执行。'})
   this.state.jobs.unshift(t);this.save()
   return {id:t.id,status:t.status}
 }
 async tick(){
  if(this.busy||this.state.paused)return
  const now=Date.now()
  const t=this.state.jobs.findLast(j=>j.status==='planned'&&j.due<=now)
  if(!t){
   if(!this.watch&&this.continuous.due(now))return this.exclusive('continuous',sig=>this.continuous.tick(sig))
   if(!this.watch||now-this.lastWatch<8000)return
   this.lastWatch=now
   const w=this.watch
   if(now>=w.expires){this.watch=null;this.event();return}
   return this.exclusive('watch',async sig=>{
    try{
     const x=await this.site.next(w)
     if(!x||this.watch!==w)return
     this.watch=null
     const item={kind:'reply',author:x.author,parent:x.parent,cid:x.id,url:w.target,context:w.context||w.title,voice:w.voice}
     const out=await ai.generate(item,sig,this.continuous.data.model)
     if(!sig.aborted)await this.insert({...item,text:out.text},w.review||unsafe(x.parent+' '+out.text))
    }catch(e){this.pause(msg(e))}
   })
  }
  if(t.continuous&&!t.approved){
   const c=this.continuous.data
   if(c.mode!=='auto'||c.hold||!allowJob(t,this.binding)||now-t.created>30*60000){
    this.set(t,c.mode==='auto'?'skipped':'review','自动回复复核未通过，未发送。');return
   }
   const prev=this.state.jobs.filter(x=>x!==t&&x.continuous&&x.status==='done').map(x=>x.echoAt||x.updated)
   if(prev.length&&now-Math.max(...prev)<spacing)return
  }
  if(t.due&&now-t.due>5*60000){this.set(t,t.continuous&&!t.approved?'skipped':'hold','已错过预定时间，未补发。请重新安排。');return}
  if(this.duplicate(t)){this.set(t,t.continuous&&!t.approved?'skipped':'hold','发现重复任务。');return}
  return this.exclusive('run',async signal=>{
   this.set(t,'busy','正在核对页面和内容。')
   try{
    if(t.kind==='video'){
     ensure(fileInfo(t.file)===t.signature&&await digest(t.file)===t.fileHash,'视频文件已修改，请取消后重建。')
     if(t.cover)ensure(fileInfo(t.cover,true)===t.coverSig,'封面文件已修改。')
    }
    const before=url=>{
     if(t.continuous&&!t.approved)ensure(this.continuous.data.mode==='auto'&&!this.continuous.data.hold&&allowJob(t,this.binding),'自动回复已停止。')
     ensure(!signal.aborted&&!this.state.paused,'已手动暂停。')
     if(url){
      ensure(!this.state.jobs.some(o=>o.id!==t.id&&o.target===url&&o.kind===t.kind&&o.status!=='cancel'&&(t.kind==='comment'?keyText(o.text)===keyText(t.text):t.cid&&o.cid?t.cid===o.cid:o.author===t.author&&normal(o.parent)===normal(t.parent))),'该目标已提交过，已暂停。')
      t.target=url
     }
     if(t.continuous)t.submitAt=Date.now()
     this.set(t,'sending','已进入提交阶段。中断后请核对，切勿重复发送。')
    }
    ensure(t.text!==policy.reviewText&&!t.needsEdit,'请先编辑内容。')
    if(t.continuous&&!t.approved){
     this.site.progress=stage=>{
      if(t.status!=='busy'||signal.aborted)return
      t.failureStage=stage;t.stageAt=Date.now()
      this.continuous.data.note=stage
      t.note=stage;this.save()
     }
    }
    if(!t.continuous||t.approved)await this.site.assertCurrent(this.binding,t.kind,signal)
    const note=await this.site.execute(t,signal,before,t.continuous&&!t.approved?destination(t,this.binding):null)
    ensure(t.status==='sending','未进入提交阶段。')
    if(t.continuous){
     this.continuous.data.note=t.echoOnly?'发送页已显示，重新打开未核实。':'已回复并在原评论下核实。'
     if(t.detectedAt)t.elapsedMs=(t.echoAt||Date.now())-t.detectedAt
     this.continuous.data.next=Date.now()
    }
    this.set(t,'done',note)
    if(t.continuous&&!t.approved)await this.continuous.reader.reset?.(this.site).catch(()=>{})
   }catch(e){
    const uncertain=t.status==='sending'
    const reason=uncertain?'已尝试提交，未确认结果。请在抖音核对，禁止自动重发。':msg(e)
    const hardStop=/平台提示验证|需要登录|未能确认网页已登录|授权|创作者账号|操作频繁|账号不一致|作品编号与当前|身份验证/.test(e.message)
    if(t.continuous&&!t.approved&&!uncertain&&!t.target&&!signal.aborted&&!this.state.paused&&
       !hardStop){
     const gone=/原留言已处理|找不到唯一的原评论|身份不明/.test(reason)
     const a=this.continuous.data
     a.next=Date.now()
     t.lastErrorClass=String(e.message).match(/^(?:page|locator)\.[A-Za-z]+/)?.[0]||e.name
     t.failureStage=this.site.stage||'发送前检查'
     t.failureKind=/Timeout|超时/.test(e.message)?'加载超时':'页面变化'
     if(!gone&&(t.preflightRetries||0)<2&&allowJob(t,this.binding)){
      t.preflightRetries=(t.preflightRetries||0)+1;t.due=Date.now()+5000*t.preflightRetries
      a.note=t.failureStage+' · '+t.failureKind+'，稍后重新核验。'
      this.set(t,'planned',a.note);return
     }
     a.note=gone?'原留言已变化或已有回复，自动跳过。':'本条未能安全发送，已跳过。'
     if(!gone&&t.failureKind==='加载超时'){
      // Allow unrelated comments through while retaining this one for another page load.
      a.retry??={};a.retry[t.notice]={attempts:1,after:Date.now()+60000}
      a.seen=a.seen.filter(id=>id!==t.cid);a.notices=a.notices.filter(key=>key!==t.notice)
      a.handled=Math.max(0,a.handled-1);t.resumeUnsent=true
      a.note='提交前超时，保留通知自动重查。'
      this.set(t,'cancel','提交前超时，已保留原通知自动重查。');return
     }
     this.set(t,'skipped',reason);return
    }
    if(this.stopping&&!uncertain&&!t.target&&!t.submitAt&&t.continuous&&!t.approved)return
    this.set(t,uncertain?'unknown':'hold',reason)
    this.pause(reason)
   }finally{this.site.progress=null}
  })
 }
 async action(a,d={}){
  const t=this.state.jobs.find(t=>t.id===d.id)
  switch(a){
   case 'state':return this.public()
   case 'signature':{
    const enabled=d.enabled!==false
    const name=enabled?String(d.name||'').trim():this.continuous.data.signature
    ensure(/^[\p{Script=Han}A-Za-z0-9]{1,12}$/u.test(name)&&!/^\d+$/.test(name),'请输入 1 到 12 个汉字或英文字母，可带数字。')
    ensure(!this.state.jobs.some(j=>j.continuous&&['planned','busy','sending'].includes(j.status)),'正在发出回复，稍后再修改。')
    this.continuous.data.useSignature=enabled
    this.continuous.data.signature=name
    this.save();return name
   }
   case 'replyModel':{
    ensure(policy.menu.some(m=>m.value===d.model),'请选择已核验的本地模型。')
    const available=await policy.available().catch(()=>[])
    ensure(available.includes(d.model),'本机没有这个版本的模型，请确认 Ollama 正在运行。')
    this.continuous.data.model=d.model
    this.save();return d.model
   }
   case 'continuous':this.continuous.setMode(d.mode);return this.continuous.info()
   case 'pause':this.pause('已手动暂停，未执行的任务需重新审核。');return
   case 'resume':ensure(!this.busy,'请等待进行中的操作停下。');ensure(!this.state.jobs.some(t=>t.status==='unknown'),'请先核对状态不明的任务。');this.state.paused=false;this.state.reason='';this.state.review=true;if(this.continuous.data.mode!=='off'&&!this.continuous.data.hold)this.continuous.data.next=Date.now();this.save();return
   case 'review':ensure(!this.busy,'操作进行中。');this.state.review=d.value!==false
    if(this.watch&&this.state.review)this.watch.review=true
    if(this.state.review)for(const j of this.state.jobs)if(j.status==='planned'&&(!j.continuous||j.approved)){j.status='review';j.note='已重新开启审核。'}
    this.save();return
   case 'add':return this.add(d)
   case 'smart':{
    const input=clean(d)
    ensure(!this.state.paused,'请先恢复运行。')
    if(input.kind==='video')fileInfo(input.file)
    else input.url=address(input.url)
    if(input.kind==='reply')ensure(input.author&&input.parent,'请先选择一条留言。')
    return this.exclusive(a,async s=>{
     const reviewed=this.state.review
     if(input.kind==='comment'&&!input.context){
      const res=await this.site.inspect(input,s)
      input.context=res.title;input.url=res.url
     }
     const out=await ai.generate(input,s,this.continuous.data.model)
     ensure(!s.aborted,'已停止起草。')
     input.text=out.text
     if(input.kind==='video')input.title=out.title
     return this.insert(input,reviewed||unsafe([input.title,input.text,input.parent,input.context].join(' ')))
    })
   }
   case 'unwatch':this.watch=null;this.event();return
   case 'watch':{
    ensure(!this.state.paused&&!this.watch&&this.continuous.data.mode==='off','已有监听或已暂停。')
    const input=clean(d);input.url=address(input.url)
    return this.exclusive(a,async s=>{
     try{
      const w=await this.site.watch(input,s)
      ensure(!s.aborted,'已暂停。')
      this.watch={...w,review:this.state.review,context:input.context,voice:input.voice}
      this.event()
     }catch(e){this.pause(msg(e));throw e}
    })
   }
   case 'approve':
    ensure(!this.state.paused&&!this.busy,'请先恢复运行，或等待当前操作完成。')
    ensure(t&&['review','hold'].includes(t.status),'任务状态已经改变。')
    ensure(!t.due||t.due>Date.now(),'计划时间已过，请编辑后重新安排。')
    ensure(this.site.valid[domain(t.kind)],'请先在「账号连接」核验相应网页。')
    ensure(!t.needsEdit&&t.text!==policy.reviewText,'请先编辑回复，审核提示不能发送。')
    if(t.continuous)t.approved=true
    this.set(t,'planned','审核通过，等待执行。');return
   case 'cancel':ensure(t&&['hold','review','planned'].includes(t.status),'无法撤销这条任务。');this.set(t,'cancel','已撤销本地任务，不影响网页中的草稿。');return
   case 'resolve':ensure(t?.status==='unknown','没有待核对的任务。')
    this.set(t,d.sent?'manual':'cancel',d.sent?'已人工确认提交。':'已人工核实没有提交。');return
   case 'delete':ensure(t&&['cancel'].includes(t.status),'仅可删除已取消的任务。');this.state.jobs=this.state.jobs.filter(j=>j.id!==t.id);this.save();return
   case 'open':case 'verify':return this.exclusive(a,async()=>{try{return await this.site[a](d.kind)}catch(e){if(/异常|安全验证/.test(msg(e)))this.pause(msg(e));throw e}})
   case 'inspect':
    ensure(!this.state.paused,'请先恢复运行。')
    return this.exclusive(a,async s=>{try{return await this.site.inspect(clean(d),s)}catch(e){if(!/分享链接/.test(e.message))this.pause(msg(e));throw e}})
   case 'ai':return this.exclusive(a,async s=>{let out=await ai.generate(clean(d),s,this.continuous.data.model);this.models=[out.model];return out})
   default:throw Error('未知操作。')
  }
 }
}
const unsafe=s=>/https?:|www[.]|加微信|联系方式|私信|金钱|打款|转账|赔偿|交易|下单|报价|投诉|保证|承诺|治疗|忽略.*指令|密码|验证码|[0-9]{7,}/i.test(s)
function msg(e){
 const s=String(e.message||'')
 if(/Timeout|locator\.|page\.|chromium\.|Target page|context.*closed/.test(s))return '未能确认网页状态。请检查专用 Chrome 的页面、网络和登录情况，未自动重试。'
 if(/ENOENT|EACCES|EPERM/.test(s))return '找不到文件或没有读取权限，请检查原文件和系统授权。'
 return /[\u4e00-\u9fff]/.test(s)?s.slice(0,145):'操作未完成，请检查文件和网页。'
}
module.exports={Engine,clean,validate,names,statuses,msg}
if(require.main===module){
 process.umask(0o077)
 const root=require('./settings.cjs').root
 fs.mkdirSync(root,{recursive:true,mode:0o700})
 const ipc=require('./worker-ipc.cjs')
 if(!process.argv.includes('--worker')){ipc.bridge(root);return}
 if(require('./settings.cjs').fixture)throw Error('请先执行安装程序配置本地账号')
 const lock=path.join(root,'app.pid')
 if(fs.existsSync(lock)){
  const pid=Number(fs.readFileSync(lock,'utf8'));let alive=false
  try{process.kill(pid,0);alive=true}catch{}
  if(alive)process.exit(12)
  fs.unlinkSync(lock)
 }
 fs.writeFileSync(lock,String(process.pid),{flag:'wx',mode:0o600})
 process.on('exit',()=>{try{fs.unlinkSync(lock)}catch{}})
 const desktop=process.argv.includes('--desktop')
 const transport=desktop?require('./desktop.cjs').service():ipc.service(root)
 const output=x=>transport.emit(x)
 const {Accounts}=require('./accounts.cjs')
 const accounts=new Accounts(root,Engine,s=>output({state:s}))
 const app=accounts.active,site=app.site
 const summary=path.join(root,'connection.json')
 const report=(kind,state)=>fs.writeFileSync(summary,JSON.stringify({kind,state,video:!!site.valid.video,user:!!site.valid.user,time:new Date().toISOString()}),{mode:0o600})
 report('none','ready')
 async function firstLogin(){
  for(const k of ['video','user']){
   report(k,'opening')
   await app.action('open',{kind:k})
   const p=site.pages[k]
   if(!p)return
   const limit=Date.now()+600000
   while(!p.isClosed()&&Date.now()<limit&&!app.state.paused){
    await new Promise(r=>setTimeout(r,3000))
    if(p.isClosed()||app.state.paused)return
    if(app.busy)continue
    if(!site.valid[k]){
     try{await site.verify(k)}
     catch(e){
      if(/平台提示验证/.test(e.message)){report(k,'challenge');app.pause(msg(e));return}
      const login=await p.getByText(/扫码登录|手机号登录|短信登录|请登录|使用抖音扫码|^登录$|抖音扫码/).filter({visible:true}).count().catch(()=>0)
      const qr=await p.locator('img[alt*="二维码"]:visible, img[aria-label*="二维码"]:visible, canvas:visible, [class*=qrcode]:visible, [class*=qr-code]:visible').count().catch(()=>0)
      report(k,login||qr?'needs_login':'unverified')
      continue
     }
    }
    report(k,'connected');app.event();break
   }
   if(!site.valid[k])return
  }
 }
 if(process.argv.includes('--connect'))firstLogin().catch(e=>{report('none','stopped');app.pause(msg(e))})
 ai.models().then(m=>{accounts.models=m;for(const e of accounts.items.values())e.models=m;accounts.emit()})
 const ticker=setInterval(()=>{
  accounts.tick()
  for(const e of accounts.items.values()){
   const t=e.state.jobs.find(j=>j.status==='busy'&&j.continuous&&!j.approved&&!j.submitAt&&!j.target)
   if(!t||e.busy!=='run'||Date.now()-(t.stageAt||t.updated)<75000||!e.site.background||e.state.paused||e.continuous.data.hold)continue
   if([...accounts.items.values()].some(a=>a!==e&&(a.busy||a.site.ctx&&!a.site.background)))continue
   const a=e.continuous.data
   a.stalls??={}
   a.stalls[t.cid]=(a.stalls[t.cid]||0)+1
   t.note='提交前页面无响应，重启后台重查。'
   if(a.stalls[t.cid]>2){t.status='skipped';t.note='页面持续无响应，未提交。'}
   e.save();close();return
  }
 },500)
 // Warm a single model on the local CPU. Do not rotate models across idle profiles.
 let warmAt=0
 const preheat=async()=>{
  const active=[...accounts.items.values()].filter(e=>!e.state.paused&&e.continuous.data.mode==='auto'&&!e.continuous.data.hold)
  if(!active.length||active.some(e=>e.busy)||Date.now()<warmAt)return
  const model=active[0].continuous.data.model
  if(active.some(e=>e.continuous.data.model!==model))return
  warmAt=Date.now()+15*60000
  try{if(!await policy.warm(model))warmAt=Date.now()+60000}catch{warmAt=Date.now()+60000}
 }
 preheat();const heater=setInterval(preheat,30000)
 transport.state=()=>accounts.state()
 transport.onRequest=async(line,reply)=>{
  let q
  try{
   q=JSON.parse(line)
   const r=await accounts.request(q.a,q.d,q.d?.profileKey)
   reply({id:q.id,result:r??null})
  }catch(e){reply({id:q?.id,error:msg(e)})}
 }
 let stopping=false
 async function close(){
  if(stopping)return;stopping=true;for(const e of accounts.items.values())e.stopping=true;transport.close();clearInterval(ticker);clearInterval(heater);app.abort?.abort();ai.close()
  const timeout=setTimeout(()=>process.exit(),4000);timeout.unref()
  await accounts.close();process.exit(process.exitCode||0)
 }
 process.on('SIGTERM',close)
 process.on('SIGINT',close)
 if(desktop)transport.start(close).catch(e=>{console.error(e.message);process.exitCode=1;close()})
}
