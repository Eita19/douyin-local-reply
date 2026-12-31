'use strict'
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),assert=require('node:assert/strict')
const lib=process.env.DY_LIB||'../src'
const {Site,pageRows}=require(lib+'/site.cjs')
const {Engine}=require(lib+'/engine.cjs')
const {policy,target,allowJob}=require(lib+'/continuous.cjs')
const {threadTarget,key}=require(lib+'/inbox.cjs')
const dir=fs.mkdtempSync(path.join(process.env.DY_TEST_ROOT||os.tmpdir(),'threads-'))
const video='7000000000000000001',url='https://www.douyin.com/video/'+video
const base='7815000000000000001',previous='7815000000000000002',follow='7815000000000000003',answer='7815000000000000004'
const real=process.env.DY_LOCAL_MODEL==='1',privateTest=process.env.DY_PRIVATE==='1'
const sticker=process.env.DY_STICKER==='1'
const prompts=[]
if(real){
 const fetchLocal=global.fetch
 global.fetch=async(url,options)=>{
  if(options.body&&url==='http://127.0.0.1:11434/api/generate')prompts.push(JSON.parse(JSON.parse(options.body).prompt))
  return fetchLocal(url,options)
 }
}
const sent=[],parent=sticker?'[表情]':privateTest?'你家在哪里？':'哪天有呀',prior='下期干货还没公布时间，你想看什么？'
function block(id,user,to,body,child=''){
 const badge=user==='owner'?'<span class="comment-item-tag-text">作者</span>':''
 const recipient=to?'<a href="/user/'+to+'">同名</a>':''
 const edit=id===follow?'<button onclick="this.textContent=\'回复中\';this.nextElementSibling.hidden=false">回复</button><aside hidden><div class="comment-input-inner-container"><div class="public-DraftEditor-content" contenteditable="true"></div><div class="commentInput-right-ct"><div><span><svg></svg></span><span><svg></svg></span><span class="arrow" onclick="send(this)"><svg></svg></span></div></div></div></aside>':''
 return '<article data-e2e="comment-item" data-cid="'+id+'"><div class="comment-item-info-wrap"><a href="/user/'+user+'">'+(user==='owner'?'作者甲':'同名')+'</a>'+recipient+badge+'</div><div>'+body+'</div>'+edit+child+'</article>'
}
function html(page){
 const reply=block(answer,'owner','guest','REPLACE')
 const tree=block(base,'guest','','多分享干货',block(previous,'owner','',prior)+block(follow,'guest','owner',sticker?'<div><img src="data:,"></div>':parent)+(sent.length?reply.replace('REPLACE',sent[0].body):''))
 return '<!doctype html><meta charset="utf-8"><header><img width=25 height=25 data-e2e="user-avatar"></header><div>抖音号：'+target.handle+'</div>'+
 '<button>通知</button><section data-e2e="listDlgTest-container"><div>互动消息</div><button>评论</button><div><div><div><a href="/user/guest"><span data-e2e="user-name-card">同名</span></a><pre>'+parent+'</pre><div><span onclick="show()">回复了你的评论</span><span>刚刚</span></div></div></div></div></section>'+
 '<style>.comment-input-inner-container{display:flex;width:650px}.public-DraftEditor-content{width:537px}.commentInput-right-ct span,.commentInput-right-ct svg{display:inline-block;width:36px;height:36px;cursor:pointer}</style>'+
 '<main '+(page.includes('/video/')?'':'hidden')+'><div data-e2e="feed-active-video" data-e2e-vid="'+video+'">作品</div><h1>隔离测试</h1>'+tree+'</main>'+
 '<script>function show(){history.replaceState({},"","/user/self?modal_id='+video+'");document.querySelector("main").hidden=false}function send(x){let a=x.closest("article"),body=a.querySelector("[contenteditable]").innerText;window.save({id:a.dataset.cid,body});a.insertAdjacentHTML("afterend",'+JSON.stringify(reply)+'.replace("REPLACE",body))}</script>'
}
const site=new Site(dir+'/chrome',{simulate:async r=>r.request().resourceType()==='document'?r.fulfill({body:html(r.request().url()),contentType:'text/html; charset=utf-8'}):r.abort()})
async function run(){
 const app=new Engine(dir,site)
 await site.start()
 await site.ctx.exposeFunction('save',x=>sent.push(x))
 const row={id:follow,viewer:'guest',parentId:base,author:'同名',replyTo:'owner',parent}
 const root={id:base,viewer:'guest',own:false}
 const creator={id:previous,viewer:'owner',own:true,parentId:base,parent:prior}
 const history=[{status:'done',cid:base,echoId:previous,url,text:prior,account:target.handle}]
 const cards=[root,creator,row],card={parent,uid:'guest'},work={url,handle:target.handle}
 const test=(r,h=history)=>threadTarget(r,card,work,h,false)
 assert.deepEqual(test(cards).work.detail.turns,[{role:'作者',text:prior}])
 const extra={id:'7815000000000000000',parentId:base,viewer:'outsider',parent:'其他观众',replyTo:'owner'}
 assert.deepEqual(test([...cards,extra]).work.detail.turns,[{role:'作者',text:prior}])
 assert.equal(policy.classify('哪天能看到呀','update'),'dialogue')
 assert.equal(policy.classify('你什么时候住这里','update')==='dialogue',false)
 assert.equal(policy.safeReply('dialogue','本周就发，下期时间还没公布。'),false)
 assert.equal(policy.classify('哪天能看到呀'),'dialogue')
 assert(test([root,creator,{...row,replyTo:'other'}]).ignore)
 assert(test(cards,[]).ignore)
 assert(!test([root,creator,{...row,viewer:'someoneelse'}]))
 assert(!test([root,creator,{...row,own:true}]))
 assert(!test([...cards,{...row,id:answer}]))
 assert(test([...cards,{...creator,id:answer,replyTo:'guest'}]).row.skip)
 assert.notEqual(key({...card,viewer:'A',stamp:'刚刚'},target.handle,Date.now()).key,key({...card,viewer:'A',stamp:'刚刚',nested:true},target.handle,Date.now()).key)
 app.state.jobs.push({...history[0],kind:'reply',id:'prior',created:1,updated:1,continuous:true})
 app.continuous.generate=async(input,exclude,sig,model,generic,detail)=>{
  assert.deepEqual(detail.turns,[{role:'观众',text:'多分享干货'},{role:'作者',text:prior}]);assert.equal(input,parent)
  if(real)return policy.generate(input,exclude,sig,model,generic,detail)
  return {verified:policy.version,intent:policy.classify(input,detail),text:policy.marker+(privateTest?'谢谢关心，这个不方便公开啦！':'暂时还没定好时间呢。')}
 }
 await app.action('continuous',{mode:'auto'})
 await app.tick()
 const job=app.state.jobs[0]
 assert.equal(job.status,'planned',app.continuous.data.note)
 assert.equal(job.parent,parent);assert.equal(job.thread,base);assert.equal(job.cid,follow)
 assert(allowJob(job))
 const original=job.threadViewer;job.threadViewer='changed';assert(!allowJob(job));job.threadViewer=original
 await app.tick()
 assert.equal(job.status,'done',job.note);assert(job.reopenedAt);assert.equal(job.echoId,answer)
 assert.equal(sent.length,1);assert.equal(sent[0].id,follow)
 if(privateTest){
  assert(job.isolated&&job.policy==='boundary')
  assert(!fs.readFileSync(app.file,'utf8').includes(parent))
  assert(!JSON.stringify(app.public()).includes(parent))
 }
 if(real){
  if(privateTest){
   assert.equal(job.contextTurns,0);assert(!JSON.stringify(prompts).includes(parent))
  }else{
   assert.equal(prompts[0].同一串前文.length,2)
   assert.equal(prompts[0].当前留言,parent)
   assert.equal(job.policy,'dialogue')
   if(sticker){
    assert(!/保密|不方便|不便|隐私|透露|拒绝/.test(job.text))
    if(!job.contextTurns)assert(prompts.some(x=>x.留言?.includes('表情包')))
    else assert.equal(job.contextTurns,2)
   }else assert.equal(job.contextTurns,2)
  }
  console.log('local model',job.model,job.action,job.contextTurns,job.text,job.elapsedMs)
 }
 const p=await site.navigate('user',url,new AbortController().signal)
 assert.equal((await pageRows(p)).filter(r=>r.id===answer).length,1)
 assert(await site.receipt(p,job,new Set()))
 for(const k of ['threadViewer','threadOwner','thread'])assert.equal(await site.receipt(p,{...job,[k]:'different'},new Set()),'')
 app.continuous.data.next=0;await app.tick();await app.tick()
 assert.equal(sent.length,1)
 console.log('PASS nested notification, author context, exact inline target, sibling receipt, reload, once only')
 console.log('PASS wrong recipient, wrong account, self, ambiguity, already answered, wrong author and thread rejected')
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await site.close();fs.rmSync(dir,{recursive:true,force:true})})
