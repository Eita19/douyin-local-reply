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
const sent=[],parent='哪天有呀',prior='你最想看哪类干货呀？'
function block(id,user,to,body,child=''){
 const badge=user==='owner'?'<span class="comment-item-tag-text">作者</span>':''
 const recipient=to?'<a href="/user/'+to+'">同名</a>':''
 const edit=id===follow?'<button onclick="this.textContent=\'回复中\';this.nextElementSibling.hidden=false">回复</button><aside hidden><div class="comment-input-inner-container"><div class="public-DraftEditor-content" contenteditable="true"></div><div class="commentInput-right-ct"><div><span><svg></svg></span><span><svg></svg></span><span class="arrow" onclick="send(this)"><svg></svg></span></div></div></div></aside>':''
 return '<article data-e2e="comment-item" data-cid="'+id+'"><div class="comment-item-info-wrap"><a href="/user/'+user+'">'+(user==='owner'?'作者甲':'同名')+'</a>'+recipient+badge+'</div><div>'+body+'</div>'+edit+child+'</article>'
}
function html(page){
 const reply=block(answer,'owner','guest','REPLACE')
 const tree=block(base,'guest','','多分享干货',block(previous,'owner','',prior)+block(follow,'guest','owner',parent)+(sent.length?reply.replace('REPLACE',sent[0].body):''))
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
 assert.equal(test(cards).work.detail,'update')
 assert.equal(policy.classify('哪天能看到呀','update'),'schedule')
 assert.equal(policy.classify('你什么时候住这里','update')==='schedule',false)
 assert.equal(policy.safeReply('schedule','本周就发，下期时间还没公布。'),false)
 assert.equal(policy.classify('哪天能看到呀'),'social')
 assert(test([root,creator,{...row,replyTo:'other'}]).ignore)
 assert(test(cards,[]).ignore)
 assert(!test([root,creator,{...row,viewer:'someoneelse'}]))
 assert(!test([root,creator,{...row,own:true}]))
 assert(!test([...cards,{...row,id:answer}]))
 assert(test([...cards,{...creator,id:answer,replyTo:'guest'}]).row.skip)
 assert.notEqual(key({...card,viewer:'A',stamp:'刚刚'},target.handle,Date.now()).key,key({...card,viewer:'A',stamp:'刚刚',nested:true},target.handle,Date.now()).key)
 app.state.jobs.push({...history[0],kind:'reply',id:'prior',created:1,updated:1,continuous:true})
 app.continuous.generate=async(input,exclude,sig,model,generic,detail)=>{
  assert.equal(detail,'update');assert.equal(input,parent)
  return {verified:policy.version,intent:policy.classify(input,detail),text:policy.marker+'暂时还没定好时间呢。'}
 }
 await app.action('continuous',{mode:'auto'})
 await app.tick()
 const job=app.state.jobs[0]
 assert.equal(job.status,'planned',app.continuous.data.note)
 assert.equal(job.thread,base);assert.equal(job.cid,follow)
 assert(allowJob(job))
 const original=job.threadViewer;job.threadViewer='changed';assert(!allowJob(job));job.threadViewer=original
 await app.tick()
 assert.equal(job.status,'done',job.note);assert(job.reopenedAt);assert.equal(job.echoId,answer)
 assert.equal(sent.length,1);assert.equal(sent[0].id,follow)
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
