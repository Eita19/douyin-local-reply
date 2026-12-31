'use strict'
const {ensure,normal}=require('./site.cjs')
const inbox=require('./inbox.cjs')
const policy=require('./reply-policy.cjs')
const minute=60000,spacing=15000,day=1440*minute
const settings=require('./settings.cjs')
const target=Object.freeze({handle:settings.handle,author:settings.fixture?'示例昵称甲':''})
// Example content in reply-policy is used only for synthetic integration tests.
function isEpisode(work){return settings.fixture&&work.handle===target.handle&&work.id==='7000000000000000001'}
function initial(binding=target){
 return {scope:'account',handle:binding.handle,mode:'off',from:0,seen:[],notices:[],checked:0,next:0,note:'未开启',hold:false,errors:0,ownerAt:0,handled:0}
}
function record(j){return j.kind==='reply'&&j.continuous===true}
const attested=new WeakMap()
function snapshot(t){return JSON.stringify([t.id,t.url,t.cid,t.author,t.parent,t.policy,t.text,t.model,t.signature,t.notice,t.account,t.isolated,t.action,t.thread,t.threadOwner,t.threadViewer,t.continuous,t.approved])}
function replyName(a){return a.useSignature===false?'':a.signature}
function prefix(name){return name?name+'：':''}
function bodyOK(parent,choice,name){return typeof name==='string'&&policy.validChoice(parent,choice,prefix(name))}
function allowJob(t,binding=target){
 const stamp=attested.get(t)
 if(!stamp||stamp.snapshot!==snapshot(t)||!record(t))return false
 const w=stamp.work
 return (t.thread===w.thread&&(!w.thread||t.threadOwner===w.owner&&t.threadViewer===w.uid))&&w.inbox===true&&t.account===binding.handle&&w.handle===binding.handle&&w.notice===t.notice&&w.cid===t.cid&&w.url===t.url&&
  /^\d{15,21}$/.test(t.cid)&&normal(t.author)!==normal(binding.author)&&
  bodyOK(t.parent,{verified:policy.version,intent:t.policy,text:t.text},t.signature)
}
function destination(t,binding){
 ensure(allowJob(t,binding),'未能确认账号与原评论。')
 return attested.get(t).work
}
class Continuous{
 constructor(app,adapters={}){
  this.app=app;this.binding=app.binding||target
  this.reader=adapters.reader||inbox
  this.generate=adapters.generate||policy.generate
  const prev=app.state.continuous
  if(!prev||prev.scope!=='account'){
   const a=initial(this.binding)
   if(prev&&['off','draft','auto'].includes(prev.mode)){
    Object.assign(a,{mode:prev.mode,hold:!!prev.hold,model:prev.model,seen:prev.seen||[],from:Date.now()})
   }
   app.state.continuous=a
  }
  const a=this.data=app.state.continuous
  if(a.handle!==this.binding.handle||!['off','auto','draft'].includes(a.mode))Object.assign(a,initial(this.binding))
  if(!/^[\p{Script=Han}A-Za-z0-9]{1,12}$/u.test(a.signature||''))a.signature='阿柒'
  if(!policy.menu.some(x=>x.value===a.model))a.model=policy.defaultReplyModel
  // Recover recent unresolved notifications on upgrade, never discard actual comment IDs or receipts.
  if(a.indexVersion!==2){
   a.notices=[];a.indexVersion=2;delete a.unresolved
   a.recoverAfter=Math.max(a.from,Date.now()-3600000)
  }
  // On this policy upgrade reconsider only recent input rejects that never reached a send.
  if(!a.languageVersion){
   a.languageVersion=1
   for(const j of app.state.jobs){
    if(a.mode!=='auto'||app.state.paused||a.hold||j.account!==a.handle||!record(j)||j.status!=='skipped'||j.policy||j.approved||!j.notice||j.submitAt||j.target||j.created<Math.max(a.from,Date.now()-3600000)||!j.note?.includes('隐私、交易、争议或意图不明'))continue
    if(app.state.jobs.some(o=>o!==j&&o.cid===j.cid&&(o.target||o.submitAt||['unknown','done','manual','sending'].includes(o.status))))continue
    j.status='cancel';j.resumeUnsent=true;j.note='旧版在调用模型前跳过，已交新版重新核对。'
    a.seen=a.seen.filter(id=>id!==j.cid)
    a.notices=a.notices.filter(id=>id!==j.notice)
    a.handled=Math.max(0,(a.handled||0)-1)
   }
  }
  // Re-evaluate pre-submit follow-ups misclassified by the previous scheduling rule, once.
  if(!a.threadPolicy){
   a.threadPolicy=1
   for(const j of app.state.jobs){
    if(!j.thread||j.status!=='skipped'||j.account!==a.handle||!j.notice||j.approved||j.target||j.submitAt||j.echoAt||j.policy||!j.note?.endsWith('与近期回复重复')||Date.now()-j.created>1800000||a.mode!=='auto'||app.state.paused||a.hold)continue
    if(app.state.jobs.some(o=>o!==j&&o.cid===j.cid&&(o.target||o.submitAt||o.echoId||['unknown','done','manual','sending'].includes(o.status))))continue
    j.status='cancel';j.resumeUnsent=true;j.note='在发送前停止，重新按楼中楼语境核验。'
    a.seen=a.seen.filter(id=>id!==j.cid);a.notices=a.notices.filter(k=>k!==j.notice)
    a.handled=Math.max(0,(a.handled||0)-1)
   }
  }
  if(!a.mediaVersion){a.mediaVersion=1;a.retry={}}
  if(!a.threadSince)a.threadSince=Math.max(a.from,Date.now()-30*minute)
  if(a.mode!=='off'&&!a.hold){a.next=Date.now()+2200;a.ownerAt=0;a.note='准备核对账号的互动通知'}
 }
 info(){
  const {seen,notices,retry,workKeys,...meta}=this.data
  meta.handle=meta.displayHandle||meta.handle
  const jobs=this.app.state.jobs.filter(record)
  return {...meta,title:'全部作品的新增评论',lastSkip:jobs.find(t=>t.status==='skipped')?.note||'',models:policy.menu,seenCount:seen.length,
   sent:jobs.filter(j=>['done','manual'].includes(j.status)&&!j.echoOnly).length,skipped:jobs.filter(j=>j.status==='skipped').length,
   watching:!!meta.ownerAt&&!meta.hold&&meta.mode!=='off',waiting:jobs.filter(j=>['review','hold','unknown','busy','planned','sending'].includes(j.status)).length}
 }
 setMode(mode){
  const a=this.data,app=this.app
  ensure(['off','draft','auto'].includes(mode),'请选择有效的回复模式。')
  if(mode!=='off')ensure(!app.state.paused&&!app.watch,'请先恢复队列或结束单次等候。')
  if(app.busy==='continuous'||app.busy==='run'&&app.state.jobs.some(x=>x.continuous&&x.status==='busy'))app.abort?.abort()
  this.epoch=(this.epoch||0)+1
  for(const t of app.state.jobs){
   if(t.continuous&&['planned','busy'].includes(t.status)){t.status='review';t.note='模式更改，已退回审核。'}
  }
  if(mode==='off')app.site.stopFeed?.().catch(()=>{})
  if(!a.from||a.mode==='off'&&mode!=='off'){a.from=Date.now();a.handled=0}
  Object.assign(a,{mode,hold:false,errors:0,next:mode==='off'?0:Date.now(),note:mode==='off'?'已停止':'准备核对互动通知',ownerAt:0})
  app.save()
 }
 due(now){
  const a=this.data
  return a.mode!=='off'&&!a.hold&&(now>=a.next||(!a.errors&&a.ownerAt&&now>=(this.peekNext||0)))
 }
 async tick(signal){
  const app=this.app,site=app.site,a=this.data,epoch=this.epoch,b=this.binding
  const active=()=>!signal.aborted&&epoch===this.epoch&&!app.state.paused&&a.mode!=='off'&&!a.hold
  if(!active()||app.state.jobs.some(j=>record(j)&&j.status==='planned'))return
  this.peekNext=Date.now()+950
  try{
   const refresh=!a.ownerAt||Date.now()>=a.next
   if(!a.ownerAt){a.note='正在核对账号与互动消息';app.save()}
   if(!refresh&&!a.backlog&&!Object.values(a.retry||{}).some(t=>t.after<=Date.now())&&this.reader.changed&&!await this.reader.changed(site))return
   const {cards,checked,pages}=await this.reader.scan(site,b,a,signal,refresh)
   if(!active())return
   const lastErrors=a.errors
   a.ownerAt=checked;a.errors=0;a.pages=pages
   if(refresh){a.next=checked+15000;a.checked=checked}
   const memo=new Set(a.notices)
   const mark=x=>{if(!memo.has(x.key)){memo.add(x.key);a.notices.push(x.key)}}
   const pending=[]
   for(const c of cards){
    if(memo.has(c.key))continue
    if(!c.ts||c.ts<Math.floor(Math.max(a.from,a.recoverAfter||0,c.nested?(a.threadSince||0):0)/minute)*minute||c.ts>checked+minute||!c.author||!c.parent||c.author===b.author){
     mark(c);continue
    }
    if(cards.filter(y=>y.key===c.key).length!==1){mark(c);continue}
    if((a.retry?.[c.key]?.after||0)<=checked)pending.push(c)
   }
   const automatic=a.mode==='auto'
   const recent=app.state.jobs.filter(j=>j.kind==='reply'&&j.status!=='cancel'&&checked-Math.max(j.created,j.updated||0)<day)
   const wait=automatic&&recent.some(j=>record(j)&&j.status==='done'&&checked-(j.echoAt||j.updated)<spacing)
   const dirty=a.notices.length>8192
   if(dirty)a.notices=a.notices.slice(-8192)
   if(refresh&&a.retry){
    for(const k of Object.keys(a.retry))if(!cards.some(c=>c.key===k)&&a.retry[k].after<checked-60*minute)delete a.retry[k]
   }
   a.backlog=pending.length>0||Object.values(a.retry||{}).some(t=>t.after<=checked)
   a.note=pending.length?(wait?'有新评论，正在等候发送间隔':'正在核实新评论所属的作品'):a.backlog?'原评论未匹配，等待重查':'正在监听全部作品的新评论'
   if(refresh||pending.length||dirty||lastErrors)app.save()
   if(!pending.length||wait)return
   const c=pending.sort((x,y)=>x.ts-y.ts||y.index-x.index)[0]
   const detectedAt=Date.now()
   const resolved=await this.reader.resolve(site,b,c,signal,app.state.jobs)
   if(!active())return
   if(resolved?.ignore){mark(c);if(a.retry)delete a.retry[c.key];a.note='非本人作品或非直接回复，已跳过';app.save();return}
   if(!resolved){
    const retry=a.retry??={}
    const attempts=(retry[c.key]?.attempts||0)+1
    retry[c.key]={attempts,after:Date.now()+Math.min(300000,5000*2**Math.min(6,attempts-1))}
    a.note='原评论未匹配，保留通知稍后重查';a.next=Date.now()+5000;app.save();return
   }
   const {row:x,work:w}=resolved
   ensure(w.inbox&&w.handle===b.handle&&w.cid===x.id&&w.uid===x.viewer&&w.uid===c.uid&&w.notice===c.key&&w.url.match(/^https:\/\/www\.douyin\.com\/(video|note)\/\d{15,21}$/)&&w.url.endsWith('/'+w.id)&&!!x.author&&inbox.sameContent(x,c),'账号与原评论不匹配。')
   if(c.nested&&(!w.thread||w.thread!==x.parentId||!w.owner||x.viewer===w.owner||x.replyTo!==w.recipient)||!c.nested&&x.parentId){mark(c);app.save();return}
   if(a.seen.includes(x.id)||x.skip||x.own||app.state.jobs.some(j=>j.kind==='reply'&&!j.resumeUnsent&&j.url===w.url&&j.cid===x.id)){
    if(a.retry)delete a.retry[c.key];mark(c);a.note='已略过处理过的留言';app.save();return
   }
   const chosenModel=a.model,signature=replyName(a)
   a.note=signature+'正在结合对话生成回复';app.save()
   const inferenceAt=Date.now()
   if(automatic&&policy.classify(x.parent))site.prime?.(w,signal)
   const choice=await this.generate(x.parent,new Set(recent.map(j=>j.text)),signal,chosenModel,!isEpisode(w),w.detail,prefix(signature))
   if(!active()||chosenModel!==a.model||signature!==replyName(a))return
   if(automatic&&(!bodyOK(x.parent,choice,signature)||recent.some(j=>j.text===choice.text))){
    // One failed generation must not block later comments.
    const retry=a.retry??={}
    const attempts=(retry[c.key]?.attempts||0)+1
    retry[c.key]={attempts,after:Date.now()+Math.min(5,attempts)*minute}
    a.note='本机模型稍后重试，已保留原留言';app.save();return
   }
   if(a.retry)delete a.retry[c.key]
   const guarded=!bodyOK(x.parent,choice,signature)||recent.some(j=>j.text===choice.text)
   const t=await app.checkedReply({kind:'reply',author:x.author,parent:x.parent,cid:x.id,url:w.url,context:w.title,text:guarded?policy.reviewText:choice.text})
   if(!active()||chosenModel!==a.model||signature!==replyName(a))return
   Object.assign(t,{signature,detectedAt,inferenceAt,generatedAt:Date.now(),id:require('node:crypto').randomUUID(),continuous:true,account:b.handle,notice:c.key,model:chosenModel,policy:choice?.intent||'',created:Date.now(),updated:Date.now()})
   t.action=choice.action||''
   t.contextTurns=choice.turns||0
   t.isolated=choice.intent==='boundary'||policy.classify(x.parent)==='boundary'
   if(w.thread)Object.assign(t,{thread:w.thread,threadOwner:w.owner,threadViewer:w.uid})
   if(!guarded&&t.text===choice.text&&t.parent===x.parent)attested.set(t,{signature,snapshot:snapshot(t),work:Object.freeze({...w})})
   t.needsEdit=guarded||!allowJob(t,b)
   t.status=!automatic?'review':t.needsEdit?'skipped':'planned'
   t.due=0
   t.note=t.status==='skipped'?'自动跳过 · '+(choice?.manual||'安全或重复检查未通过'):automatic?'正在准备回复。':'按逐条审核设置保留'
   if(t.status==='skipped'){t.author='';t.parent='';t.text=''}
   app.state.jobs.unshift(t)
   a.seen.push(x.id);mark(c);a.handled++
   a.note=t.status==='skipped'?'已自动跳过不适合回复的内容':t.status==='review'?'按设置保留草稿':'等待抖音确认回复'
   app.save()
  }catch(e){
   if(!active())return
   a.errors++
   const transient=/超时|Timeout|net::ERR_|暂不可用|页面已关闭|通知页已变化|context.*closed|Target page/i.test(e.message)&&!/风控|平台提示验证|操作频繁|账号不一致/.test(e.message)
   if(transient){a.note='暂时无法读取互动通知，稍后自动重查';a.next=Date.now()+Math.min(120000,5000*2**Math.min(5,a.errors-1))}
   else{
    a.note=/^[\u4e00-\u9fa5]/.test(e.message)?e.message.slice(0,94):'未能确认目标页面，已暂停。'
    a.hold=true;a.next=0
    if(/平台提示验证|操作频繁/.test(a.note)){app.pause(a.note);return}
   }
   app.save()
  }finally{
   if(!app.state.jobs.some(j=>record(j)&&j.status==='planned')){
    await site.discardPrime?.()
    await this.reader.reset?.(site).catch(()=>{})
   }
  }
 }
}
module.exports={Continuous,target,policy,initial,allowJob,destination,spacing}
