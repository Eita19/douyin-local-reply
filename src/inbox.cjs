'use strict'
// Only notifications of direct comments or direct replies to the verified creator.
// Never derive a destination from viewer text, a pasted link or a global CLI login.
const {createHash}=require('node:crypto')
const {ensure,pageRows,normal}=require('./site.cjs')
const digest=s=>createHash('sha256').update(s).digest('hex')
const self='https://www.douyin.com/user/self'
const minute=60000
function when(raw,now){
 const s=String(raw||'').trim(),d=new Date(now)
 if(/^(昨天|前天)$/.test(s)){d.setHours(0,0,0,0);d.setDate(d.getDate()-(s==='昨天'?1:2));return +d}
 if(/刚刚|刚才/.test(s))return now
 let m=s.match(/^(\d+)\s*(分钟|小时|秒)前$/)
 if(m)return now-Number(m[1])*({分钟:minute,小时:60*minute,秒:1000})[m[2]]
 m=s.match(/^(今天|昨天|前天)?\s*(\d{1,2}):(\d{2})$/)
 if(m&&+m[2]<24&&+m[3]<60){
  d.setHours(+m[2],+m[3],0,0)
  if(m[1]==='昨天'||m[1]==='前天')d.setDate(d.getDate()-(m[1]==='昨天'?1:2))
  if(+d>now+minute)d.setDate(d.getDate()-1)
  return +d
 }
 m=s.match(/^(?:(\d{4})[-/.年])?(\d{1,2})[-/.月](\d{1,2})日?(?:\s+(\d{1,2}):(\d{2}))?$/)
 if(!m)return 0
 const t=new Date(+(m[1]||d.getFullYear()),+m[2]-1,+m[3],+(m[4]||0),+(m[5]||0))
 if(!m[1]&&+t>now+minute)t.setFullYear(t.getFullYear()-1)
 return t.getMonth()===+m[2]-1&&t.getDate()===+m[3]?+t:0
}
function key(row,handle,now){
 const ts=when(row.stamp,now),date=new Date(ts)
 // Timestamps switch from hour:minute to month-day at midnight.
 const uid=digest(row.viewer)
 const parts=[handle,uid,normal(row.parent),row.cover,date.getFullYear(),date.getMonth(),date.getDate()]
 if(row.nested)parts.push('thread')
 const id=digest(JSON.stringify(parts))
 return {key:id,uid,ts,nested:!!row.nested,author:row.author,parent:row.parent,stamp:row.stamp,index:row.index}
}
function isSelf(p){
 const u=new URL(p.url())
 return u.origin==='https://www.douyin.com'&&u.pathname==='/user/self'&&!u.searchParams.has('modal_id')
}
const panel=p=>p.locator('[data-e2e="listDlgTest-container"]:visible').filter({hasText:'互动消息'})
const entries=box=>box.getByText(/^(评论了你的作品|回复了你的评论|回复了你的回复)$/).filter({visible:true})
const sleep=n=>new Promise(resolve=>setTimeout(resolve,n))
async function readCards(box,binding,now){
 const list=await entries(box).evaluateAll(labels=>labels.map((el,index)=>{
  const line=el.parentElement?.parentElement
  const name=line?.querySelector('[data-e2e="user-name-card"]')
  const link=name?.closest('a[href*="/user/"]')
  const text=line?.querySelector('pre')
  const stamp=el.nextElementSibling?.innerText?.trim()
  if(!link||!text||!stamp||!name.innerText.trim())return null
  const href=new URL(link.href)
  if(href.hostname!=='www.douyin.com'||!/^\/user\/[^/]+$/.test(href.pathname)||href.pathname==='/user/self')return null
  const copy=text.cloneNode(true)
  copy.querySelectorAll('img,[role=img],video,canvas').forEach(e=>{
   const alt=(e.getAttribute('alt')||e.getAttribute('aria-label')||'').trim()
   e.replaceWith(document.createTextNode(alt&&alt.length<=24&&!/[<>{}\\/]/.test(alt)?alt:'[表情]'))
  })
  const image=line.parentElement?.parentElement?.querySelector(':scope > img')
  const cover=image?.src?.startsWith('https://')?new URL(image.src).pathname.split('~')[0]:''
  return {index,nested:el.innerText.trim()!=='评论了你的作品',author:name.innerText.trim(),viewer:href.pathname,parent:copy.textContent.trim(),stamp,cover}
 }))
 // Repeated stickers have the same notification text and cover. Give each visible
 // notification its own occurrence, but the resolved comment ID remains authoritative.
 const counts=new Map()
 return list.filter(Boolean).reverse().map(r=>{
  const card=key(r,binding.handle,now)
  const n=counts.get(card.key)||0
  counts.set(card.key,n+1)
  if(n)card.key=digest(card.key+'#'+n)
  return card
 }).reverse()
}
async function ensureProfile(site,binding,sig){
 await site.start()
 if(!site.pages.user||site.pages.user.isClosed())await site.open('user',true)
 const base=site.pages.user
 await site.guard(base,'user',sig)
 let p=site.feed
 if(!p||p.isClosed()||!isSelf(p)){
  if(!site.feed&&isSelf(base))p=base
  else{
   p=await site.ctx.newPage()
   try{await p.goto(self,{waitUntil:'domcontentloaded',timeout:35000})}
   catch(e){await p.close().catch(()=>{});throw e}
  }
  site.feed=p;site.feedUrl=self
 }
 await site.checkHandle(p,binding,sig)
 ensure(isSelf(p),'未确认账号主页，已停止。')
 if(base===p||!site.valid.user)await site.verify('user')
 return p
}
async function showComments(site,p,sig,refresh){
 const box=panel(p)
 const chosen=box.getByText('评论',{exact:true}).filter({visible:true})
 if(!refresh&&await chosen.count()===1)return box
 const notice=p.getByText('通知',{exact:true}).filter({visible:true})
 await notice.first().waitFor({timeout:10000})
 ensure(await notice.count()===1,'无法唯一确认通知入口。')
 for(let attempt=0;attempt<2;attempt++){
  await p.mouse.move(10,390)
  await sleep(site.test?40:520)
  try{await notice.first().hover({timeout:9000})}
  catch(e){await site.guard(p,'user',sig);if(!attempt)continue;throw e}
  await box.first().waitFor({timeout:site.test?1000:5300}).catch(()=>{})
  await site.guard(p,'user',sig)
  if(await box.count()===1)break
 }
 ensure(await box.count()===1,'互动消息加载超时。')
 if(await chosen.count()!==1){
  const all=box.getByText('全部消息',{exact:true}).filter({visible:true})
  await all.first().click({timeout:5000})
  const selector=p.getByText('评论',{exact:true}).filter({visible:true})
  await selector.first().waitFor({timeout:3500})
  ensure(await selector.count()===1,'无法唯一确认评论筛选。')
  await selector.click({timeout:3500})
 }
 await chosen.first().waitFor({timeout:5800})
 await sleep(site.test?55:900)
 await site.guard(p,'user',sig)
 return box
}
// Check for rendered notification changes without polling the network.
async function signature(p){
 return p.evaluate(()=>{
  const box=[...document.querySelectorAll('[data-e2e="listDlgTest-container"]')].find(e=>e.getClientRects().length&&e.innerText.includes('互动消息'))
  if(!box)return null
  return [box.innerText,...[...box.querySelectorAll('pre img')].map(x=>x.alt)].join('|')
 })
}
async function changed(site){
 const p=site.feed
 if(!p||p.isClosed()||!isSelf(p))return true
 const current=await signature(p)
 return current!==null&&current!==site.lastNotification
}
async function scan(site,binding,state,sig,refresh){
 const p=await ensureProfile(site,binding,sig)
 const box=await showComments(site,p,sig,refresh)
 const now=Date.now(),seen=new Set(state.notices)
 const since=state.from
 let cards=[],prior=-1,depth=0
 for(;;){
  await site.guard(p,'user',sig)
  ensure(isSelf(p)&&await box.count()===1,'互动消息加载超时。')
  site.lastNotification=await signature(p)
  cards=await readCards(box,binding,now)
  const count=await box.locator('pre').count()
  const next=box.getByText('点击加载更多',{exact:true}).filter({visible:true})
  const newestKnownBoundary=cards.some(r=>r.ts&&r.ts<since-minute)
  if(newestKnownBoundary||!await next.count()||count===prior||depth>=15)break
  if(cards.length&&cards.slice(-5).every(r=>seen.has(r.key))&&!state.backlog)break
  prior=count
  await next.first().click({timeout:4000})
  for(let n=0;n<12&&await box.locator('pre').count()<=count;n++)await sleep(site.test?40:240)
  depth++
 }
 await site.checkHandle(p,binding,sig)
 ensure(isSelf(p)&&await box.count()===1,'互动消息加载超时。')
 return {cards,checked:now,pages:depth+1}
}
function modalId(p){
 const u=new URL(p.url())
 if(u.origin!=='https://www.douyin.com')return ''
 const id=u.pathname==='/user/self'&&u.searchParams.getAll('modal_id').length===1?u.searchParams.get('modal_id'):u.pathname.match(/^\/(?:video|note)\/(\d{15,21})\/?$/)?.[1]
 return /^\d{15,21}$/.test(id||'')?id:''
}
async function verifyThread(site,p,work,sig){
 await site.guard(p,'user',sig)
 ensure(modalId(p)===work.id,'作品链接与授权通知不符。')
 const active=p.locator('[data-e2e="feed-active-video"]:visible')
 if(new URL(p.url()).pathname==='/user/self'||await active.count()){
  ensure(await active.count()===1&&await active.getAttribute('data-e2e-vid')===work.id,'作品编号与当前播放内容不符。')
 }
}
// A reply notification alone is insufficient: it may refer to a comment on someone else's work.
function sameContent(row,card){
 return normal(row.parent)===normal(card.parent)||!!row.mediaOnly&&/^\[(表情|图片|动图|贴纸|表情包)\]$/.test(normal(card.parent))
}
function uniqueUnsent(rows,work,history){
 if(rows.length<2)return rows
 const ids=new Set(history.filter(j=>j.url===work.url&&!j.resumeUnsent&&j.cid).map(j=>j.cid))
 return rows.filter(r=>!ids.has(r.id))
}
function threadTarget(rows,card,work,history,owned){
 const matches=uniqueUnsent(rows.filter(r=>r.parentId&&sameContent(r,card)&&r.viewer===card.uid&&!r.own&&!!r.author&&/^\d{15,21}$/.test(r.id)),work,history)
 if(matches.length!==1)return null
 const row=matches[0],root=rows.find(r=>r.id===row.parentId&&!r.parentId)
 if(!root)return null
 const all=rows.filter(r=>r.id===root.id||r.parentId===root.id)
 const recipients=all.filter(r=>r.own&&r.viewer&&r.viewer!==row.viewer&&
  (row.replyTo?r.viewer===row.replyTo:r.id===root.id))
 const userProof=history.find(t=>t.status==='done'&&!t.echoOnly&&t.url===work.url&&(!t.account||t.account===work.handle)&&
  recipients.some(r=>r.id===(t.echoId||t.note?.match(/\d{15,21}/)?.[0])&&normal(r.parent)===normal(t.text)))
 if(!recipients.length||(!userProof&&!owned))return {ignore:true}
 const owner=recipients[0].viewer
 if(recipients.some(r=>r.viewer!==owner))return {ignore:true}
 // A reply already posted to this viewer after the inbound message must not be repeated.
 const answered=all.some(r=>r.own&&r.viewer===owner&&r.replyTo===row.viewer&&BigInt(r.id)>BigInt(row.id))
 // The source is the visible, verified thread. No job transcript, profile identifiers or
 // model history is passed. Only this speaker's exchange with the work owner can qualify.
 const turns=all.filter(r=>!!r.parent&&/^\d{15,21}$/.test(r.id)&&BigInt(r.id)<BigInt(row.id)&&(
  (r.viewer===row.viewer&&!r.own&&(r.id===root.id||r.replyTo===owner||!r.replyTo&&root.viewer===owner))||
  (r.viewer===owner&&r.own&&(r.id===root.id||r.replyTo===row.viewer||!r.replyTo&&root.viewer===row.viewer))
 )).sort((a,b)=>BigInt(a.id)<BigInt(b.id)?-1:1).slice(-4)
 const detail={turns:turns.map(r=>({role:r.own?'作者':'观众',text:r.own?r.parent.replace(/^阿柒[：:]\s*/,''):r.parent}))}
 return {row:{...row,skip:answered},work:{...work,thread:root.id,owner,recipient:row.replyTo,detail,cid:row.id}}
}
async function resolve(site,binding,card,sig,history=[]){
 const p=site.feed
 ensure(p&&!p.isClosed()&&isSelf(p),'通知页已变化，未发送。')
 await site.checkHandle(p,binding,sig)
 const box=panel(p)
 const matches=(await readCards(box,binding,Date.now())).filter(r=>r.key===card.key)
 if(matches.length!==1)return null
 const ownPaths=card.nested?await p.locator('[data-e2e=user-post-list] a[href]').evaluateAll(els=>els.filter(e=>e.getClientRects().length).map(e=>new URL(e.href).pathname)):[]
 const exact=entries(box).nth(matches[0].index)
 await exact.click({timeout:5000})
 await p.waitForURL(url=>/^\d{15,21}$/.test(url.searchParams.get('modal_id')||'')||/^\/(video|note)\/\d{15,21}/.test(url.pathname),{timeout:site.test?1600:18000,waitUntil:'commit'})
 await site.guard(p,'user',sig)
 const id=modalId(p)
 ensure(id,'无法核实通知所属作品。')
 const work={id,handle:binding.handle,url:'https://www.douyin.com/'+(new URL(p.url()).pathname.startsWith('/note/')?'note':'video')+'/'+id,author:binding.author,inbox:true,uid:card.uid,notice:card.key}
 if(new URL(p.url()).pathname==='/user/self')await p.locator('[data-e2e="feed-active-video"][data-e2e-vid="'+id+'"]:visible').first().waitFor({timeout:18000})
 await verifyThread(site,p,work,sig)
 await p.locator('video').evaluateAll(els=>els.forEach(m=>m.pause())).catch(()=>{})
 let list=[],thread=null
 for(let n=0;n<(site.test?3:18);n++){
  const rows=await pageRows(p)
  if(card.nested){
   thread=threadTarget(rows,card,work,history,ownPaths.includes('/video/'+id)||ownPaths.includes('/note/'+id))
   if(thread&&!thread.ignore){list=[thread.row];break}
   await sleep(site.test?50:400);continue
  }
  list=uniqueUnsent(rows.filter(r=>!r.parentId&&sameContent(r,card)&&r.viewer===card.uid&&!!r.author&&/^\d{15,21}$/.test(r.id)),work,history)
  if(list.length)break
  await sleep(site.test?60:450)
 }
 await verifyThread(site,p,work,sig)
 if(thread?.ignore)return thread
 if(list.length!==1)return null
 const desc=await p.locator('[data-e2e=feed-active-video] [data-e2e=video-desc], [data-e2e=detail-video-info] h1').first().innerText({timeout:850}).catch(()=>'')
 work.title=normal(desc).slice(0,64)||'作品 '+id
 work.cid=list[0].id
 work.detail={title:work.title,turns:[]}
 return thread?{...thread,work:{...thread.work,title:work.title,detail:{...thread.work.detail,title:work.title}}}:{row:list[0],work}
}
async function reset(site){
 const p=site.feed
 if(!p||p.isClosed()||isSelf(p))return
 const clean=await p.evaluate(()=>![...document.querySelectorAll('[contenteditable=true],textarea')].some(e=>(e.innerText||e.value||'').replace(/[\s\u200b\ufeff]/g,''))).catch(()=>false)
 if(!clean||!modalId(p))return
 if(p===site.pages.user){
  await p.goto(self,{waitUntil:'domcontentloaded',timeout:35000})
 }else{
  site.feed=null
  await p.close().catch(()=>{})
 }
}
module.exports={sameContent,threadTarget,changed,scan,resolve,verifyThread,reset,when,key,modalId,readCards}
