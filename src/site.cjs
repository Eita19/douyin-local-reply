'use strict'
const path=require('node:path')
const fs=require('node:fs')
const {chromium}=require('playwright-core')
const home={video:'https://creator.douyin.com/creator-micro/content/upload',user:'https://www.douyin.com/'}
const domain=k=>k==='video'?'video':'user'
const normal=s=>String(s||'').replace(/\s+/g,' ').trim()
function address(input){
 const s=String(input||'').trim()
 const id=/^\d{15,21}$/.test(s)?s:s.match(/https:\/\/(?:www\.)?douyin\.com\/video\/(\d{15,21})(?=[?/#\s]|$)/)?.[1]
 if(id)return 'https://www.douyin.com/video/'+id
 const photo=s.match(/^https:\/\/www[.]douyin[.]com\/note\/(\d{15,21})(?:[?#/]|$)/)
 if(photo)return 'https://www.douyin.com/note/'+photo[1]
 const sh=s.match(/https:\/\/v\.douyin\.com\/([a-zA-Z0-9_-]{4,36})(?=[?/#\s]|$)/)
 if(sh)return 'https://v.douyin.com/'+sh[1]+'/'
 throw Error('请粘贴单条抖音视频的分享链接或作品 ID。')
}
const safeURL=(url,kind)=>{
 const u=new URL(url)
 return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&(kind==='video'?u.hostname==='creator.douyin.com':['www.douyin.com','v.douyin.com','douyin.com'].includes(u.hostname))
}
function ensure(ok,msg){if(!ok)throw Error(msg)}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const rows='[data-e2e="comment-item"]'
const editor='[data-e2e="comment-input"] [contenteditable="true"]:visible,[data-e2e="comment-input"][contenteditable="true"]:visible,[data-e2e="comment-input"] textarea:visible,[data-e2e="comment-input"] input:visible,.public-DraftEditor-content[contenteditable=true]:visible,textarea[placeholder*="评论"]:visible,textarea[placeholder*="回复"]:visible'
const send='[data-e2e="comment-publish"]:visible,[data-e2e="comment-send"]:visible,button:visible:text-is("发送"),button[aria-label="发送评论"]:visible,[data-e2e="comment-input"] button:visible:text-is("发送"),[data-e2e="comment-input"] button:visible:text-is("发布")'
async function one(loc,msg){
 ensure((await loc.count())===1,msg)
 return loc.first()
}
async function pageRows(page) {
 const list=await page.locator(rows).evaluateAll(items=>items.map((el,index)=>{
  const info=el.querySelector('.comment-item-info-wrap')
  const user=(info||el).querySelector('a[href*="/user/"],[data-e2e="comment-user-name"],a')
  const body=el.querySelector('[data-e2e="comment-content"]')||info?.nextElementSibling
  if(!user||!body||!el.getClientRects().length)return null
  const copy=body.cloneNode(true)
  copy.querySelectorAll('.comment-item-tag,.comment-item-tag-text,.semi-tag,[data-e2e=comment-author-tag]').forEach(tag=>tag.remove())
  const mediaOnly=!copy.textContent.trim()&&!!copy.querySelector('img,[role=img],video,canvas')
  copy.querySelectorAll('img,[role=img],video,canvas').forEach(im=>{
   const label=(im.getAttribute('alt')||im.getAttribute('aria-label')||'').trim()
   const safe=label.length<=24&&!/[<>{}\\/]/.test(label)
   im.replaceWith(document.createTextNode(label&&safe?label:'[表情]'))
  })
  const id=el.getAttribute('data-cid')||el.querySelector('[data-e2e="video-comment-more"] [id^="tooltip_"]')?.id?.slice(8)||''
  const ownerTag=[...el.querySelectorAll('.comment-item-tag-text,[data-e2e="comment-author-tag"]')].some(n=>n.innerText.trim()==='作者')
  const skip=ownerTag||!!el.parentElement?.closest('[data-e2e="comment-item"]')||/^(作者|已回复|我)$/m.test(el.innerText)||/展开.*回复|条回复/.test(el.innerText)
  const top=el.parentElement?.closest('[data-e2e="comment-item"]')
  const parentId=top?.getAttribute('data-cid')||top?.querySelector('[data-e2e="video-comment-more"] [id^="tooltip_"]')?.id?.slice(8)||''
  const own=[...info?.querySelectorAll('.comment-item-tag-text,[data-e2e="comment-author-tag"]')||[]].some(n=>n.innerText.trim()==='作者')
  const viewer=user.href&&new URL(user.href).hostname==='www.douyin.com'?new URL(user.href).pathname:''
  const recipients=Array.from(info?.querySelectorAll('a[href*="/user/"]')||[]).slice(1)
  const second=recipients.length===1?new URL(recipients[0].href):null
  const replyTo=second?.hostname==='www.douyin.com'&&/^\/user\/[^/]+$/.test(second.pathname)?second.pathname:''
  return {index,skip,own,parentId,viewer,replyTo,mediaOnly,id:/^\d+$/.test(id)?id:'',author:user.innerText.trim(),parent:copy.textContent.trim()}
 }).filter(x=>x&&x.author&&x.parent&&x.parent.length<=800))
 return list.map(r=>({...r,replyTo:r.replyTo?require('node:crypto').createHash('sha256').update(r.replyTo).digest('hex'):'',viewer:r.viewer?require('node:crypto').createHash('sha256').update(r.viewer).digest('hex'):''}))
}
function permitted(rows,x,t,b){
 if(!b?.thread)return !x.skip&&!x.parentId
 if(x.own||x.id!==t.cid||x.viewer!==b.uid||x.parentId!==b.thread||x.replyTo!==b.recipient)return false
 const group=rows.filter(r=>r.id===b.thread||r.parentId===b.thread)
 const owner=group.some(r=>r.own&&r.viewer===b.owner&&(b.recipient?b.recipient===b.owner:r.id===b.thread))
 return owner&&!group.some(r=>r.own&&r.viewer===b.owner&&r.replyTo===b.uid&&/^\d+$/.test(r.id)&&BigInt(r.id)>BigInt(x.id))
}
async function reveal(p,thread,sig){
 if(!thread||sig.aborted)return
 const roots=(await pageRows(p)).filter(r=>r.id===thread&&!r.parentId)
 if(roots.length!==1)return
 const a=p.locator(rows).nth(roots[0].index)
 const more=a.getByText(/^展开.*回复|^查看.*回复/).filter({visible:true})
 if(await more.count()===1)await more.click({timeout:4000})
}
async function getValue(box){
 return normal(await box.evaluate(e=>{
  if(!e.isContentEditable)return e.value
  const val=e.innerText.replace(/[\u200B\uFEFF]/g,'')
  return val
 }))
}
async function put(box,text){
 await box.click({timeout:4000})
 ensure(!await getValue(box),'发现未发送的输入内容，已保留，未覆盖。')
 if(await box.evaluate(e=>e.isContentEditable))await box.page().keyboard.insertText(text)
 else await box.fill(text)
 ensure(await getValue(box)===normal(text),'编辑器内容与原文不一致，已停止。')
}
// Web reply boxes have three inline controls (mention, emoji, submit).
// Stay within this exact reply and require the enabled, rightmost arrow.
async function inlineSubmit(box,anchor){
 const bar=box.locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " comment-input-inner-container ")][1]')
 const arrows=bar.locator('.commentInput-right-ct span:visible').filter({has:box.page().locator('svg')})
 if(await bar.count()!==1||await arrows.count()!==3)return null
 const b=arrows.last()
 const ok=await b.evaluate((e,id)=>{
  const root=e.closest('[data-e2e="comment-item"]')
  const wrap=e.closest('.comment-input-inner-container')
  const group=e.closest('.commentInput-right-ct')
  const r=e.getBoundingClientRect(),box=wrap?.getBoundingClientRect()
  const widgets=group?[...group.querySelectorAll('span')].filter(x=>x.getClientRects().length&&x.querySelector('svg')):[]
  const items=wrap?[...wrap.querySelectorAll('[contenteditable=true]')].filter(x=>x.getClientRects().length):[]
  return {
   thread:id===null?!root:!!root&&!!id&&id===(root.getAttribute('data-cid')||root.querySelector('[data-e2e="video-comment-more"] [id^="tooltip_"]')?.id?.slice(8)),
   editing:items.length===1&&!!items[0].innerText.trim()&&(id===null?
    !root&&!/回复/.test([items[0].getAttribute('aria-label'),items[0].getAttribute('placeholder'),wrap.querySelector('.public-DraftEditorPlaceholder-root')?.innerText].join(' ')):
    !!root&&/回复中/.test(root.innerText)),
   rightmost:widgets.length===3&&widgets[2]===e&&widgets.slice(0,2).every(x=>x.getBoundingClientRect().right<=r.left+1),
   shape:r.width>12&&Math.abs(r.width-r.height)<4&&r.left>box.left+box.width*.7,
   enabled:getComputedStyle(e).cursor==='pointer'&&e.getAttribute('aria-disabled')!=='true',
   icon:!!e.querySelector('svg')&&e.classList.length>=1
  }
 },anchor?await anchor.evaluate(e=>e.getAttribute('data-cid')||e.querySelector('[data-e2e="video-comment-more"] [id^="tooltip_"]')?.id?.slice(8)||''):null)
 return Object.values(ok).every(Boolean)?b:null
}
class Site{
 set stage(value){this.currentStage=value;this.progress?.(value)}
 get stage(){return this.currentStage}
 constructor(dir,config={}){this.dir=dir;this.test=config.simulate;this.timeout=this.test?1500:12000;this.pages={};this.valid={};this.changed=()=>{}}
 async start(interactive=false){
  if(this.ctx)return
  fs.mkdirSync(this.dir,{recursive:true,mode:0o700})
  this.background=!!this.test||!interactive
  const ctx=await chromium.launchPersistentContext(this.dir,{channel:'chrome',headless:this.background,viewport:this.background?{width:1360,height:870}:null,acceptDownloads:false,serviceWorkers:this.test?'block':'allow',args:['--no-first-run','--no-default-browser-check','--mute-audio']})
  this.ctx=ctx
  ctx.setDefaultTimeout(this.timeout)
  ctx.on('close',()=>{if(this.ctx===ctx){this.ctx=null;this.pages={};this.valid={};this.changed()}})
  if(this.test)await ctx.route('**/*',this.test)
  else await ctx.route('**/*',route=>{
   const req=route.request()
   if(req.isNavigationRequest()&&!req.frame().parentFrame()){
    const url=new URL(req.url())
    if(url.protocol!=='https:'||!(url.hostname==='douyin.com'||url.hostname.endsWith('.douyin.com')))return route.abort()
   }
   return route.continue()
  })
 }
 async open(kind,forMonitor=false){
  const k=domain(kind)
  if(!forMonitor&&!this.test&&this.ctx&&this.background){
   await this.close()
   this.feed=null
  }
  await this.start(!forMonitor)
  let p=this.pages[k]
  if(p&&!p.isClosed()&&!safeURL(p.url(),k)){
   delete this.pages[k];delete this.valid[k];p=null
  }
  if(!p||p.isClosed()){
   p=this.ctx.pages().find(x=>x.url()==='about:blank'&&!Object.values(this.pages).includes(x))||await this.ctx.newPage()
   this.pages[k]=p
   p.on('close',()=>{if(this.pages[k]===p){delete this.valid[k];delete this.pages[k];this.changed()}})
   try{ await p.goto(forMonitor&&k==='user'?'https://www.douyin.com/user/self':home[k],{waitUntil:'domcontentloaded',timeout:35000}) }
   catch(e){delete this.pages[k];throw e}
  }
  if(!forMonitor)await p.bringToFront()
  return '已打开专用 Chrome。请核对登录账号，再回来点「核验」。'
 }
 async guard(p,k,signal){
  if(signal?.aborted)throw Error('任务已暂停。')
  ensure(!p.isClosed()&&safeURL(p.url(),k),'页面已关闭或跳转，请重新核验。')
  const [risk,blocked,login]=await Promise.all([
   p.locator('iframe[src*="captcha"]:visible,iframe[src*="verifycenter"]:visible,[id*="captcha"]:visible,[class*="captcha_verify"]:visible').count(),
   p.getByText(/^(请完成安全验证|请完成验证|访问过于频繁|操作过于频繁|检测到异常|账号存在风险|安全验证|请进行身份验证|操作频繁|验证后继续|请拖动滑块|当前账号已被限制|账号异常|请先进行验证)/).filter({visible:true}).count(),
   p.getByText(/^(手机号登录|扫码登录|登录后发表评论|登录后即可发布|请先登录|登录后体验更多功能|请登录后继续|登录抖音创作者中心)$/).filter({visible:true}).count()
  ])
  if(risk||blocked){this.valid={};throw Error('平台提示验证或异常。已停止全部任务，请在官方页面查看，不会自动重试。')}
  if(login||/\/login(?:[/?#]|$)/.test(p.url())){delete this.valid[domain(k)];throw Error('需要登录，请在专用 Chrome 内完成后点核验。')}
 }
 async verify(kind){
  delete this.valid[domain(kind)]
  const k=domain(kind),p=this.pages[k]
  ensure(p&&!p.isClosed(),'请先打开对应的网页窗口。')
  await this.guard(p,k)
  const marker=k==='video'?'input[type="file"],[data-e2e="user-avatar"]:visible,[class*="user-info"] img:visible':'[data-e2e="user-avatar"]:visible,header img[src*="aweme-avatar"]:visible,header [class*="avatar"] img:visible,[data-e2e="top-avatar"]:visible,a[href*="/user/self"]:visible'
  const nav=await p.getByText(k==='video'?/^(发布视频|上传视频|作品管理|发布作品)$/:/^我的?$/).filter({visible:true}).count()
  const loginBtn=await p.getByText(/^(登录|登录注册|登录\/注册)$/).filter({visible:true}).count()
  ensure(!loginBtn&&((await p.locator(marker).count())|| (k==='video'&&nav&&p.url().includes('creator-micro'))),'未能确认网页已登录。请在专用窗口检查账号，完成登录后再次核验。')
  this.valid[k]=true
  return k==='video'?'发布页已连接。':'抖音网页已连接。'
 }
 async readLogin(){
  const deadline=Date.now()+300000
  while(Date.now()<deadline){
   const p=this.pages.user
   ensure(p&&!p.isClosed(),'已关闭登录窗口，未添加账号。')
   try{await this.verify('user')}catch(e){
    if(!/需要登录|未能确认网页已登录/.test(e.message))throw e
    await sleep(1600);continue
   }
   const profile=await this.navigate('user','https://www.douyin.com/user/self',new AbortController().signal)
   try{
    const handle=await this.profileHandle(profile)
    return {handle}
   }finally{await profile.close().catch(()=>{})}
  }
  throw Error('登录等待已结束，请重新点加号。')
 }
 async profileHandle(p,sig){
  await p.getByText(/抖音号\s*[:：]/).filter({visible:true}).first().waitFor({timeout:this.test?1000:22000}).catch(()=>{})
  await this.guard(p,'user',sig)
  ensure(new URL(p.url()).pathname==='/user/self','未进入本人主页。')
  const values=await p.getByText(/抖音号\s*[:：]/).filter({visible:true}).evaluateAll(es=>es.filter(e=>!e.closest('[data-e2e=comment-item],[data-e2e=user-post-list],[data-e2e=listDlgTest-container]')).map(e=>e.innerText.trim().match(/^抖音号\s*[:：]\s*([\w.-]{2,40})$/)?.[1]).filter(Boolean))
  ensure(values.length===1,'暂时无法识别本人主页。')
  return values[0]
 }
 async ready(k,sig){
  const key=domain(k),p=this.pages[key]
  ensure(this.valid[key]&&p&&!p.isClosed(),'请先到「账号连接」打开并核验'+(key==='video'?'创作者中心。':'抖音网页。'))
  await this.guard(p,k,sig)
  await this.verify(k)
  return p
 }
 async navigate(k,url,sig){
  await this.ready(k,sig)
  const p=await this.ctx.newPage()
  try {
   const res=await p.goto(url,{waitUntil:'domcontentloaded',timeout:35000})
   ensure(res&&res.ok(),'平台页面暂不可用，已暂停。')
   await this.guard(p,k,sig)
   return p
  }catch(err){if(this.background)await p.close().catch(()=>{});else await p.bringToFront().catch(()=>{});throw err}
 }
 async prepare(url,sig,comments){
  const p=await this.navigate('user',address(url),sig)
  try{
  if(url.includes('v.douyin.com/'))await p.waitForURL(/^https:\/\/www\.douyin\.com\/(?:video|note)\/\d{15,21}(?:[?#/]|$)/,{waitUntil:'domcontentloaded',timeout:this.timeout})
  const target=address(p.url())
  if(!url.includes('v.douyin.com/'))ensure(address(url)===target,'作品发生跳转，已停止。')
  await p.locator('[data-e2e="detail-video-info"],video,h1,'+rows).first().waitFor({state:'attached',timeout:this.test?this.timeout:25000})
  await this.guard(p,'user',sig)
  const title=await p.evaluate(()=>document.querySelector('[data-e2e="detail-video-info"] h1,h1')?.innerText||document.title.replace(/\s*-\s*抖音$/,''))
  if(comments){
   if(!await p.locator(rows+':visible,'+editor).count()){
    const icon=p.locator('[data-e2e="feed-comment-icon"]:visible,[data-e2e="comment-icon"]:visible')
    if(await icon.count()===1)await icon.click()
   }
   await p.locator(rows+':visible,'+editor).first().waitFor({timeout:this.timeout}).catch(()=>{})
   await this.guard(p,'user',sig)
   if(!await p.locator(editor).count()){
    const hint=p.getByText(/^(留下你的精彩评论吧?|留下你的精彩评论|说点什么|写评论)$/).filter({visible:true})
    if(await hint.count()===1)await hint.click({timeout:2500})
   }
  }
  return {p,target,title:normal(title).slice(0,220)}
  }catch(error){if(this.background)await p.close().catch(()=>{});throw error}
 }
 async inspect(t,sig){
  const {p,target,title}=await this.prepare(t.url,sig,t.kind==='reply')
  if(t.kind==='reply')await p.locator(rows).first().waitFor({timeout:4200}).catch(()=>{})
  const list=t.kind==='reply'?await pageRows(p):[]
  await this.guard(p,'user',sig)
  if(title||list.length)await p.close()
  return {url:target,title,list:list.slice(0,25)}
 }
 async watch(t,sig){
  const result=await this.prepare(t.url,sig,true)
  const {p,target}=result
  await p.locator(rows+':visible,[data-e2e="comment-list"]:visible').first().waitFor()
  await this.guard(p,'user',sig)
  const initial=await pageRows(p)
  ensure(initial.length||await p.getByText(/暂无评论|还没有评论|还没有人评论/).filter({visible:true}).count(),'无法建立评论基线，请选择已显示留言的作品。')
  return {...result,seen:new Set(initial.map(x=>x.id)),expires:Date.now()+1800000}
 }
 async next(w){
  const {p,target,seen}=w
  await this.guard(p,'user')
  ensure(address(p.url())===target,'关注的作品已变化，监听已结束。')
  const entries=await pageRows(p)
  for(const x of entries){
   if(!x.id||seen.has(x.id)||x.skip)continue
   seen.add(x.id)
   const recent=await p.locator(rows).nth(x.index).innerText()
   if(!/(刚刚|[0-9]+秒前|1分钟前)/.test(recent))continue
   if(entries.filter(i=>i.author===x.author&&normal(i.parent)===normal(x.parent)).length!==1)continue
   return x
  }
 }
 async assertOwner(binding,sig,expected=this.identity?.displayHandle||binding.handle){
  if(sig.aborted)throw Error('已暂停。')
  await this.start()
  const p=await this.ctx.newPage()
  try{
   const homeUrl='https://creator.douyin.com/creator-micro/home'
   const r=await p.goto(homeUrl,{waitUntil:'domcontentloaded',timeout:35000})
   ensure(r&&r.ok(),'创作者中心暂不可用。')
   await this.guard(p,'video',sig)
   const owner=p.getByText(new RegExp('抖音号\\s*[:：]\\s*'+expected.replaceAll('.','[.]')+'(?![A-Za-z0-9_.-])')).filter({visible:true})
   await owner.first().waitFor({timeout:this.test?1000:24000}).catch(()=>{})
   await this.guard(p,'video',sig)
   ensure(new URL(p.url()).pathname==='/creator-micro/home'&&await owner.count()===1,'无法确认创作者账号，请在账号连接页核对。')
  }finally{await p.close().catch(()=>{})}
 }
 async assertCurrent(binding,kind,sig){
  if(kind==='video')return this.assertOwner(binding,sig)
  await this.start()
  const profile=await this.ctx.newPage()
  try{
   this.stage='重新核对登录账号'
   const res=await profile.goto('https://www.douyin.com/user/self',{waitUntil:'domcontentloaded',timeout:35000})
   ensure(res&&res.ok(),'账号主页暂不可用。')
   await this.guard(profile,'user',sig)
   this.stage='确认抖音号'
   await this.checkHandle(profile,binding,sig)
   ensure(new URL(profile.url()).pathname==='/user/self','账号主页发生跳转，已停止。')
  }
  finally{await Promise.race([profile.close().catch(()=>{}),sleep(2000)])}
 }
 async checkHandle(profile,binding,sig){
   const a=this.identity
   const handle=await this.profileHandle(profile,sig)
   const changed=handle!==(a?.displayHandle||binding.handle)
   const mismatch='抖音网页与创作者账号不一致，未发送。'
   if(!a)return ensure(!changed,mismatch)
   if(!changed&&a.workKeys?.length&&Date.now()-this.keysAt<3600000)return
   const posts=profile.locator('[data-e2e=user-post-list] a[href*="/video/"]:visible')
   if(changed)await posts.first().waitFor({timeout:this.test?300:8000}).catch(()=>{})
   const ids=await posts.evaluateAll(es=>es.slice(0,30).map(e=>new URL(e.href)).filter(u=>u.origin==='https://www.douyin.com'&&/^[/]video[/][0-9]{15,22}$/.test(u.pathname)).map(u=>u.pathname))
   const keys=ids.map(id=>require('node:crypto').createHash('sha256').update(id).digest('hex'))
   if(changed){
    ensure(keys.some(k=>a.workKeys?.includes(k)),mismatch)
    await this.assertOwner(binding,sig,handle)
    ensure(await this.profileHandle(profile,sig)===handle,mismatch)
    this.checkUnique(handle)
    a.displayHandle=handle
   }
   if(keys.length){
    this.keysAt=Date.now()
    const next=[...new Set([...keys,...(a.workKeys||[])])].slice(0,90)
    if(changed||String(next)!==String(a.workKeys)){a.workKeys=next;this.persistIdentity()}
   }
 }
 async checkOwn(p,binding,sig){
  await require('./inbox.cjs').verifyThread(this,p,binding,sig)
 }
 async stopFeed(){
  const p=this.feed
  this.feed=null
  if(!p||p.isClosed())return
  const unused=await p.evaluate(()=>![...document.querySelectorAll('[contenteditable=true],textarea')].some(e=>(e.innerText||e.value||'').replace(/[\s\u200b\ufeff]/g,''))).catch(()=>false)
  if(unused&&p.url().split(/[?#]/)[0]===this.feedUrl)await p.close().catch(()=>{})
 }
 async receipt(p,t,known){
  const match=(await pageRows(p)).filter(x=>(t.thread?(x.parentId===t.thread&&x.replyTo===t.threadViewer&&x.viewer===t.threadOwner):x.parentId===t.cid)&&x.own&&x.id&&!known.has(x.id)&&normal(x.parent)===normal(t.text))
  if(match.length!==1)return ''
  return '抖音原评论下已核实作者回复，编号 '+match[0].id
 }
 async checkPublished(binding,t,sig,expected='',known=new Set()){
  const {p}=await this.prepare(t.url,sig,false)
  try{
   await p.locator(rows+':visible').first().waitFor({timeout:this.test?500:14000})
   await this.checkOwn(p,binding,sig)
   if(t.thread&&!(await pageRows(p)).some(x=>x.id===t.cid))await reveal(p,t.thread,sig)
   const match=(await pageRows(p)).filter(x=>(!t.thread||x.parentId===t.thread)&&x.id===t.cid&&x.author===t.author&&x.parent===t.parent&&x.viewer===binding.uid)
   if(match.length!==1)return ''
   const confirm=async()=>{
    const note=await this.receipt(p,t,known)
    if(!note||(expected&&note!==expected))return ''
    const id=note.match(/\d{15,21}/)?.[0]
    if(!id)return ''
    const root=t.thread?(await pageRows(p)).find(x=>x.id===t.thread):match[0]
    if(!root)return ''
    const el=p.locator(rows).nth(root.index)
    const still=(await pageRows(p)).find(x=>x.index===match[0].index)
    if(still?.id!==t.cid||still.viewer!==binding.uid||!await this.receipt(p,t,known))return ''
    t.reopenedAt=Date.now()
    if(!this.test&&!t.isolated){
     const dir=path.join(path.dirname(this.dir),'Receipts')
     try{
      fs.mkdirSync(dir,{recursive:true,mode:0o700})
      const bounds=await el.boundingBox()
      const group=await pageRows(p)
      const safeGroup=group.filter(x=>x.id===(t.thread||t.cid)||x.parentId===(t.thread||t.cid)).every(x=>require('./reply-policy.cjs').classify(x.parent)==='dialogue')
      if(safeGroup&&bounds&&bounds.height<1600&&bounds.width<1500){
       await el.screenshot({path:path.join(dir,id+'.png'),timeout:5000})
       t.proof=id+'.png'
      }
     }catch{} // Absence of a screenshot cannot authorize a second send.
    }
    return note
   }
   const visible=await confirm()
   if(visible)return visible
   if(t.thread){
    await reveal(p,t.thread,sig)
    for(let k=0;k<(this.test?1:6);k++){
     await sleep(this.test?40:400);await this.checkOwn(p,binding,sig)
     const result=await confirm();if(result)return result
    }
    return ''
   }
   const anchor=p.locator(rows).nth(match[0].index)
   const more=anchor.getByText(/展开.*回复|展开.*条|查看.*回复/).filter({visible:true})
   if(await more.count()!==1)return ''
   await this.checkOwn(p,binding,sig)
   await more.click({timeout:3400})
   for(let n=0;n<(this.test?1:6);n++){
    await sleep(480);await this.checkOwn(p,binding,sig)
    const answer=await confirm()
    if(answer)return answer
   }
   return ''
  }finally{await p.close().catch(()=>{})}
 }

 // Only read the work page while Ollama is running. No typing or clicks.
 prime(w,sig){
  if(!this.background||this.primeJob)return
  const job=this.primeJob={cid:w.cid,url:w.url}
  job.promise=this.prepare(w.url,sig,false).then(doc=>({doc}),error=>({error}))
  // Verify identity in a separate tab while the model writes. Never skip a failed check.
  job.owner=(async()=>{
   await sleep(this.test?1:450)
   if(sig.aborted||job.cancelled)return null
   await this.assertCurrent(w,'user',sig)
   return {at:Date.now()}
  })().catch(error=>({error}))

 }
 async discardPrime(){
  const job=this.primeJob;this.primeJob=null
  if(job){job.cancelled=true;const r=await job.promise;if(r.doc)await r.doc.p.close().catch(()=>{})}
 }
 async execute(t,sig,before,binding){
  if(!binding)return this.submit(t,sig,before)
  ensure(t.kind==='reply'&&t.url===binding.url&&t.cid,'目标不符合授权。')
  ensure(binding.inbox&&binding.cid===t.cid&&binding.notice===t.notice&&binding.handle===t.account,'授权通知不符，已停止。')
  this.stage='核对通知页'
  const p=this.feed
  ensure(p&&!p.isClosed(),'无法确认原通知的作品页面。')
  await this.checkOwn(p,binding,sig)
  const job=this.primeJob
  if(job&&(job.url!==binding.url||job.cid!==binding.cid))await this.discardPrime()
  this.stage='加载原作品'
  const ready=this.primeJob?.promise
  const opened=ready?await ready.then(({doc,error})=>{this.primeJob=null;if(error)throw error;return doc}):await this.prepare(binding.url,sig,false)
  try{
   this.stage='检查账号主页'
   const identity=ready?await job.owner:null
   if(identity?.error)throw identity.error
   if(!identity||Date.now()-identity.at>25000)await this.assertCurrent(binding,'user',sig)
   this.stage='定位原评论'
   await this.checkOwn(p,binding,sig)
   await opened.p.locator(rows+':visible').first().waitFor({timeout:this.test?400:18000}).catch(()=>{})
   this.stage='核对作品编号'
   await this.checkOwn(opened.p,binding,sig)
   this.stage='核对原留言'
   const found=()=>pageRows(opened.p).then(rs=>rs.filter(r=>r.id===t.cid&&r.viewer===binding.uid&&r.author===t.author&&normal(r.parent)===normal(t.parent)))
   let matches=await found()
   if(binding.thread&&!matches.length)await reveal(opened.p,binding.thread,sig)
   for(let n=0;!matches.length&&n<(this.test?1:8);n++){await sleep(this.test?25:380);matches=await found()}
   if(matches.length===1)return await this.submit(t,sig,before,opened,binding)
  }finally{await Promise.race([opened.p.close().catch(()=>{}),sleep(2000)])}
  // Older work pages may not initially display a newly notified comment.
  await this.checkOwn(p,binding,sig)
  return this.submit(t,sig,before,{p,target:binding.url},binding)
 }
 async submit(t,sig,before,prepared,binding){
  if(t.kind==='video')return this.upload(t,sig,before)
  const {p,target}=prepared||await this.prepare(t.url,sig,true)
  const reply=t.kind==='reply'
  const check=async()=>{
   if(binding)await this.checkOwn(p,binding,sig)
   else{await this.guard(p,'user',sig);ensure(address(p.url())===target,'目标视频已改变，停止发送。')}
   const vid=await p.evaluate(()=>document.querySelector('[data-e2e="detail-video-info"][data-e2e-aweme-id]')?.dataset.e2eAwemeId||'')
   if(vid)ensure(target.endsWith('/'+vid),'当前播放的视频已变化。')
  }
  this.stage='确认发送目标'
  await check()
  if(reply)await p.locator(rows).first().waitFor({timeout:this.timeout})
  const previous=await pageRows(p)
  ensure(!previous.some(x=>normal(x.parent)===normal(t.text)),'页面已有相同内容，为防重发已停止。')
  const matching=all=>all.filter(x=>normal(x.author)===normal(t.author)&&normal(x.parent)===normal(t.parent)&&(!t.cid||t.cid===x.id)&&(!binding||x.viewer===binding.uid))
  let box,button,anchor,usingArrow=false
  if(reply){
   const found=matching(previous)
   ensure(found.length===1,'找不到唯一的原评论。请重新读取，或改为在原页面处理。')
   if(binding)ensure(permitted(previous,found[0],t,binding)&&previous.filter(x=>x.id===t.cid).length===1,'原留言已处理或身份不明，未发送。')
   anchor=p.locator(rows).nth(found[0].index)
   const b=await one(anchor.getByText('回复',{exact:true}).filter({visible:true}),'无法唯一确认这条评论的回复按钮。')
   await check()
   this.stage='打开原评论输入框'
   await b.click({timeout:this.test?3500:10000})
   await anchor.locator(editor).first().waitFor({timeout:this.test?350:2500}).catch(()=>{})
   if(await anchor.locator(editor).count()===1)box=anchor.locator(editor).first()
   else {
    ensure(!binding?.thread,'未能确认楼中楼专属输入框，未发送。')
    const inputs=p.locator(editor)
    const which=await inputs.evaluateAll((es,name)=>es.map((e,i)=>({i,v:[e.getAttribute('placeholder'),e.getAttribute('aria-label'),e.parentElement?.innerText].join(' ')})).filter(q=>q.v.includes('回复')&&q.v.includes(name)).map(q=>q.i),t.author)
    ensure(which.length===1,'无法确认回复对象，未改发普通评论。')
    box=inputs.nth(which[0])
   }
  }else{
   await p.locator(editor).first().waitFor({timeout:this.timeout})
   box=await one(p.locator(editor),'当前有多个输入框，无法确认发送位置。')
   ensure(!await box.evaluate(e=>!!e.closest('[data-e2e="comment-item"]')||/回复/.test(e.getAttribute('placeholder')||'')),'输入框处于回复状态，已停止。')
  }
  this.stage='检查输入框'
  await put(box,t.text)
  this.stage='查找原评论发送箭头'
  const local=box.locator('xpath=ancestor::*[@data-e2e="comment-input" or @data-e2e="comment-item"][1]')
  if(await local.count()&&await local.locator(send).count()===1)button=local.locator(send)
  else if(anchor&&await anchor.locator(send).count()===1)button=anchor.locator(send)
  else if((reply&&await anchor.locator(editor).count()===1)||(!reply&&await box.evaluate(e=>!!e.closest('.comment-input-inner-container')))){
   usingArrow=true
   for(let i=0;i<10&&!button;i++){
    if(i)await sleep(130)
    button=await inlineSubmit(box,anchor)
   }
   ensure(button,'发送箭头无法确认，尚未点击。')
  }
  else{
   ensure(!reply||!await anchor.locator(editor).count(),'未在原评论内定位到回复按钮。')
   button=await one(p.locator(send),'无法确认发送按钮，未提交。')
  }
  await check()
  if(reply){
   const now=matching(await pageRows(p))
   ensure(now.length===1&&now[0].index===matching(previous)[0].index,'原评论顺序或内容已发生改变。')
  }
  ensure(await getValue(box)===normal(t.text)&&await button.isEnabled(),'发送前校验未通过。')
  this.stage='核验发送按钮'
  await button.click({trial:true,timeout:this.test?3500:10000})
  await check()
  if(binding){
   const current=await pageRows(p),fresh=matching(current)
   ensure(fresh.length===1&&permitted(current,fresh[0],t,binding)&&fresh[0].index===matching(previous)[0].index,'原留言已变化，停止回复。')
   ensure(await getValue(box)===normal(t.text),'回复框内容已改变。')
  }
  if(usingArrow){
   ensure(await inlineSubmit(box,anchor)&&await getValue(box)===normal(t.text),'输入区已变化，尚未发送。')
  }
  before(target)
  await button.click({timeout:4000})
  for(let i=0;i<(this.test?3:12);i++){
   await sleep(this.test?40:750)
   await check()
   if(binding){
    const receipt=await this.receipt(p,t,new Set(previous.map(x=>x.id)))
    if(receipt){
     t.echoAt=Date.now()
     t.echoId=receipt.match(/\d{15,21}/)?.[0]
     const confirmed=await this.checkPublished(binding,t,sig,receipt,new Set(previous.map(x=>x.id))).catch(e=>{
      if(/验证|频繁|异常|登录/.test(e.message))throw e
      return ''
     })
     if(confirmed)return confirmed
     t.echoOnly=true
     return '发送页已显示，重新打开未核实，不自动重发。编号 '+t.echoId
    }
    continue
   }
   const added=(await pageRows(p)).filter(x=>x.id&&normal(x.parent)===normal(t.text)&&!previous.some(y=>y.id===x.id))
   if(added.length===1)return '抖音页面已出现新回复，编号 '+added[0].id
   if(await p.getByText(/^(回复成功|评论成功|评论发布成功|发送成功)$/).filter({visible:true}).count())return '页面已提示发送成功。'
  }
  if(binding){
   const receipt=await this.checkPublished(binding,t,sig,'',new Set(previous.map(x=>x.id)))
   if(receipt)return receipt
  }
  throw Error('未读到发送结果。')
 }

 async upload(t,sig,before){
  const p=await this.navigate('video',home.video,sig)
  const check=async()=>{await this.guard(p,'video',sig);ensure(/^\/creator-micro\/content\/(upload|post)(\/|$)/.test(new URL(p.url()).pathname),'发布页面已变化。')}
  const videoInput=p.locator('input[type=file][accept*="video"],input[type=file][accept*="mp4"]')
  await p.locator('input[type=file]').first().waitFor({state:'attached'})
  await check()
  const picker=await one(await videoInput.count()?videoInput:p.locator('input[type=file]'),'无法确定视频上传区域。')
  await picker.setInputFiles(t.file,{timeout:30000})
  const title=p.locator('input[placeholder*="作品标题"]:visible,input[placeholder*="填写标题"]:visible,[data-e2e="title-input"] input:visible')
  const desc=p.locator('div.zone-container[contenteditable=true]:visible,[data-e2e="description-input"] [contenteditable=true]:visible,textarea[placeholder*="作品描述"]:visible')
  for(let i=0;i<(this.test?4:200);i++){
   await check()
   if(await p.getByText(/上传失败|解析失败|文件不支持|视频格式不支持/).filter({visible:true}).count())throw Error('网页提示上传失败。')
   if(await title.count()===1&&!await p.getByText(/^(上传中|文件解析中|正在上传|正在转码|处理中|\d+% 上传中)/).filter({visible:true}).count())break
   await sleep(this.test?50:1100)
  }
  await check()
  await one(title,'无法确定标题栏，已保留现场。')
  ensure(!await getValue(title)||await getValue(title)===normal(path.parse(t.file).name)||await getValue(title)===normal(t.title),'发现非默认标题，已停止。')
  await title.fill(t.title)
  if(t.text)await put(await one(desc,'无法确认描述栏。'),t.text)
  await title.click()
  if(t.cover){
   await check()
   const entry=await one(p.getByText(/^(设置封面|选择封面|编辑封面)$/).filter({visible:true}),'无法确定封面按钮。')
   await entry.click()
   const modal=p.locator('[role="dialog"]:visible,.semi-modal-content:visible').last()
   await modal.waitFor()
   const custom=modal.getByText(/^(上传封面|本地上传|上传图片)$/).filter({visible:true})
   if(await custom.count()===1)await custom.click()
   const pick=await one(modal.locator('input[type=file][accept*="image"],input[type=file][accept*="jpg"]'),'未识别封面文件框。')
   await pick.setInputFiles(t.cover)
   const done=await one(modal.getByText(/^(确定|完成|保存)$/).filter({visible:true}),'无法确定封面保存按钮。')
   await done.click()
   await modal.waitFor({state:'hidden'})
  }
  if(t.ai){
   const select=await one(p.getByText(/^(请选择自主声明|请选择声明类型|添加自主声明|自主声明|作品声明)$/).filter({visible:true}),'未找到 AI 声明入口，请在抖音检查。')
   await select.click()
   const option=p.getByText('内容由AI生成',{exact:true}).filter({visible:true})
   await option.first().waitFor()
   await (await one(option,'AI 声明选项不明确。')).click()
   const done=p.getByText(/^(确定|确认)$/).filter({visible:true})
   if(await done.count()===1)await done.click()
   await p.getByText('内容由AI生成',{exact:true}).filter({visible:true}).first().waitFor()
  }
  const visibility=t.visibility==='private'?/^(仅自己可见|私密|仅自己可见（私密）)$/:/^(公开|公开可见|所有人可见)$/
  const vis=await one(p.getByText(visibility).filter({visible:true}),'不能确定作品可见范围。')
  await vis.click()
  await check()
  const isSelected=()=>vis.evaluate(e=>{
   const node=e.closest('label,[role="radio"],[class*="radio"],[class*="Radio"]')||e
   return (e.closest('[aria-checked="true"]')||node.querySelector('input:checked,[aria-checked="true"]')||/checked|selected|active/i.test(node.className))?true:false
  })
  ensure(await isSelected(),'可见范围未得到确认，已停止。')
  const btn=await one(p.locator('button:visible').filter({hasText:/^\s*发布\s*$/}),'发布按钮不明确。')
  await btn.click({trial:true,timeout:this.test?1000:30000})
  await check()
  ensure(await getValue(title)===normal(t.title)&&(!t.text||await getValue(desc)===normal(t.text))&&await isSelected(),'标题、描述或可见范围变化，已暂停。')
  if(t.ai)ensure(await p.getByText('内容由AI生成',{exact:true}).filter({visible:true}).count()===1,'AI 声明未核实，已暂停。')
  ensure(!await p.getByText(/^(正在上传|上传中|上传失败|文件解析中|正在转码)/).filter({visible:true}).count(),'视频未准备好。')
  before('')
  await btn.click({timeout:4000})
  for(let i=0;i<(this.test?5:20);i++){
   await sleep(this.test?45:800)
   await this.guard(p,'video',sig)
   if(await p.getByText(/^(发布成功|作品发布成功|发布成功，审核中|投稿成功|提交成功)$/).filter({visible:true}).count())return '抖音提示提交成功，审核及公开状态请看作品管理。'
   if(p.url().includes('/creator-micro/content/manage')&&await p.getByText(t.title,{exact:true}).filter({visible:true}).count()===1)return '已在作品管理中看到相符标题，审核状态以平台为准。'
  }
  throw Error('没有收到明确的发布回执。')
 }
 async close(){await this.ctx?.close().catch(()=>{});this.valid={}}
}
module.exports={Site,address,normal,domain,ensure,pageRows}
