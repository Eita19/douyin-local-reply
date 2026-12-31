'use strict'
// Two real, disconnected Chromium sessions. All Douyin URLs are intercepted
// before any network request. DY_LOCAL_MODEL=1 enables on-device inference.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
const lib=process.env.DY_LIB||'../src'
const {Accounts}=require(lib+'/accounts.cjs')
const {Engine}=require(lib+'/engine.cjs')
const {Site}=require(lib+'/site.cjs')
const {target,policy}=require(lib+'/continuous.cjs')
const temp=fs.mkdtempSync(path.join(process.env.DY_TEST_ROOT||os.tmpdir(),'dual-test-'))
const real=process.env.DY_LOCAL_MODEL==='1'
const people=[{handle:target.handle,id:'7000000000000000001',title:'测试甲',text:'什么时候再更新干货？🤔',model:'gemma4:latest'},{handle:'mock_B',id:'7845555555555555555',title:'测试作品乙',text:'真棒，谢谢分享！',model:'qwen2.5:latest'}]
const sent=[],attempts=[]
let wrong=false,missing=false
function response(i,route){
 if(route.request().resourceType()!=='document')return route.abort()
 const p=people[i],url=new URL(route.request().url()),self=url.pathname==='/user/self'
 const handle=(i===1&&wrong&&self)?people[0].handle:p.handle
 const owner='<header><img width=30 height=30 data-e2e="user-avatar"></header><div>抖音号：'+handle+'</div>'
 const link='<button onmouseenter="document.querySelector(&quot;aside&quot;).hidden=false">通知</button><aside hidden data-e2e="listDlgTest-container"><div>互动消息</div><button>评论</button><div><div><div><a href="/user/mock"><div data-e2e="user-name-card">同名用户</div></a><pre>'+p.text+'</pre><div><span onclick="show()">评论了你的作品</span><span>刚刚</span></div></div></div></div></aside>'
 const thread='<article data-e2e="comment-item" data-cid="789500000000000050'+i+'"><div class="comment-item-info-wrap"><a href="/user/mock">同名用户</a></div><div>'+p.text+'<span class="comment-item-tag-text">作者赞过</span></div><button onclick="this.innerText=\'回复中\';this.nextElementSibling.hidden=false">回复</button><div data-e2e="comment-input" hidden><div contenteditable="true"></div><button data-e2e="comment-send" onclick="sent(this)">发送</button></div></article>'
 const script='<script>function sent(b){const txt=b.previousElementSibling.innerText;window.onSend({href:location.href,txt});const x=document.createElement("article");x.dataset.e2e="comment-item";x.dataset.cid="789500000000000060'+i+'";x.innerHTML=\'<div class="comment-item-info-wrap"><a href="/user/self">本人</a><span class="comment-item-tag-text">作者</span></div><div></div>\';x.lastElementChild.textContent=txt;b.closest("article").appendChild(x)}</script>'
 let body='<meta charset="utf-8"><title>'+p.title+'</title>'+owner+link+'<div hidden id="tray"><div data-e2e="feed-active-video" data-e2e-vid="'+p.id+'">视频</div><div data-e2e="comment-list">'+thread+'</div></div>'+script+'<script>function show(){history.replaceState({},"","/user/self?modal_id='+p.id+'");document.querySelector("#tray").hidden=false}</script>'
 if(!self)body=body.replace('<div hidden id="tray">','<div id="tray">')
 return route.fulfill({body,contentType:'text/html; charset=utf-8'})
}
let n=0
const accounts=new Accounts(temp,Engine,()=>{},dir=>{
 const i=n++
 const s=new Site(dir,{simulate:route=>response(i,route)})
 return s
})
const original=policy.available
async function run(){
 if(!real)policy.available=async()=>people.map(p=>p.model)
 const main=accounts.active
 main.continuous.count=async()=>1
 await accounts.request('replyModel',{model:people[0].model},'main')
 await accounts.request('continuous',{mode:'auto'},'main')
 await accounts.request('profileAdd',{handle:people[1].handle,url:people[1].id},'main')
 const other=accounts.active
 if(!real)await accounts.request('signature',{enabled:false},accounts.current)
 await accounts.request('replyModel',{model:people[1].model},accounts.current)
 await accounts.request('continuous',{mode:'auto'},accounts.current)
 const engines=[main,other]
 await Promise.all(engines.map(async(e,i)=>{
  await e.site.start()
  const reader=e.continuous.reader
  const debug=k=>async (...args)=>{try{return await reader[k](...args)}catch(error){console.error(k,error.message.slice(0,650)); throw error}}
  e.continuous.reader={...reader,scan:debug('scan'),resolve:debug('resolve')}
  e.site.ctx.on('page',p=>p.on('pageerror',e=>console.error('error',e.message)))
  await e.site.ctx.exposeFunction('onSend',item=>sent.push({i,...item}))
  if(!real)e.continuous.generate=async (text,...args)=>({verified:policy.version,intent:policy.classify(text),text:args.at(-1)+(i?'谢谢鼓励！':'催更收到，想看哪类干货呢？')})
 }))
 assert.notEqual(main.site.ctx,other.site.ctx)
 const loop=async e=>{await e.tick();const job=e.state.jobs[0];assert.equal(job?.status,'planned',job?.note||e.continuous.data.note);await e.tick();assert.equal(job.status,'done',job.note)}
 const results=await Promise.allSettled(engines.map(loop))
 for(const x of results)if(x.status!=='fulfilled')throw x.reason
 assert.equal(sent.length,2)
 for(const [i,e] of engines.entries()){
  const x=sent.find(s=>s.i===i),job=e.state.jobs[0]
  assert.equal(job.model,people[i].model);assert(!job.approved)
  assert.equal(x.href,'https://www.douyin.com/video/'+people[i].id);assert.equal(job.url,'https://www.douyin.com/video/'+people[i].id);assert.equal(x.txt,job.text)
  if(!real)assert.equal(x.txt,i?'谢谢鼓励！':policy.marker+'催更收到，想看哪类干货呢？')
  assert(job.note.includes('789500000000000060'+i));assert.equal(job.cid,'789500000000000050'+i)
  console.log('PASS',real?job.model:'fixture',job.policy,x.txt,'same isolated profile and parent confirmed')
  e.continuous.peekNext=0
  await e.tick()
 }
 assert.equal(sent.length,2)
 const inbox=require(lib+'/inbox.cjs')
 const sig=new AbortController().signal
 const c=await inbox.scan(other.site,other.binding,other.continuous.data,sig,true)
 const {work}=await inbox.resolve(other.site,other.binding,c.cards[0],sig)
 wrong=true
 await assert.rejects(other.site.execute(other.state.jobs[0],sig,()=>attempts.push(1),work),/账号不一致/)
 wrong=false
 await other.site.feed.locator('[data-e2e=feed-active-video]').evaluate(el=>el.dataset.e2eVid='7801111111111111111')
 await assert.rejects(other.site.execute(other.state.jobs[0],sig,()=>attempts.push(2),work),/作品编号/)
 assert.equal(sent.length,2);assert.deepEqual(attempts,[])
 console.log('PASS concurrent monitoring, two queues and models, two receipts, recheck dedup, wrong account and wrong work rejected before submit')
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{policy.available=original;await accounts.close();fs.rmSync(temp,{recursive:true,force:true})})
