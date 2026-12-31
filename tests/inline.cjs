'use strict'
// All browser requests are served by fixtures. No external account actions.
const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const lib=process.env.DY_LIB||'../src'
const {Engine}=require(lib+'/engine.cjs')
const {Site}=require(lib+'/site.cjs')
const {target:owner,policy}=require(lib+'/continuous.cjs')
const target={...owner,id:'7000000000000000001',title:'测试通知',url:'https://www.douyin.com/video/7000000000000000001'}
const dir=fs.mkdtempSync(path.join(process.env.DY_TEST_ROOT||os.tmpdir(),'inline-local-'))
const useModel=process.env.DY_LOCAL_MODEL==='1'
const sticker=process.env.DY_STICKER==='1'
const comment=sticker?'[表情]':process.env.DY_VARIANT==='short'?'什么时候再更新干货？🤔':'还能再来点干货吗？'
const rowId='7825000000000000494'
const thread='<article data-e2e="comment-item"><div class="comment-item-info-wrap"><a href="/user/sample">观众甲</a><div data-e2e="video-comment-more"><span id="tooltip_'+rowId+'"></span></div></div><div>'+(sticker?'<div><img src="data:," alt=""></div>':comment)+'</div><button onclick="this.innerText=\'回复中\';this.nextElementSibling.hidden=false">回复</button><aside hidden><div class="comment-input-inner-container"><div class="public-DraftEditor-content" contenteditable="true"></div><div class="commentInput-right-ct"><div><span><svg></svg></span><span><svg></svg></span><span class="arrow" onclick="publish(this)"><svg></svg></span></div></div></div></aside></article>'
let incoming=false
function publish(button){
 const root=button.closest('article')
 const text=root.querySelector('[contenteditable]').innerText
 window.sent(text)
 const reply=document.createElement('article')
 reply.dataset.e2e='comment-item';reply.dataset.cid='7825011111111111111'
 reply.innerHTML='<div class="comment-item-info-wrap"><a href="/user/self">原作者</a><span class="comment-item-tag-text">作者</span></div><div></div>'
 reply.lastElementChild.textContent=text
 root.append(reply)
}
const card='<div><div><div><a href="/user/sample"><span data-e2e="user-name-card">观众甲（通知昵称）</span></a><pre>'+comment+'</pre><div><span onclick="show()">评论了你的作品</span><span>刚刚</span></div></div></div></div>'
function page(url){return `<!doctype html><meta charset="UTF-8"><title>${target.title}</title><header><img width=30 height=30 data-e2e="user-avatar"></header><div>抖音号：${target.handle}</div>
<button onmouseenter="document.querySelector('aside').hidden=false">通知</button>
<aside data-e2e="listDlgTest-container" hidden><div>互动消息</div><button onclick="this.nextElementSibling.hidden=false">全部消息</button><button hidden>评论</button><section>${incoming?card:''}</section></aside>
<style>.comment-input-inner-container{display:flex;width:650px}.public-DraftEditor-content{width:537px}.commentInput-right-ct span,.commentInput-right-ct svg{display:inline-block;width:36px;height:36px;cursor:pointer}</style><main><h1>测试作品</h1>${url.includes('/video/')?thread:''}</main><script>${publish.toString()}
function show(){history.replaceState({},'', '/user/self?modal_id=${target.id}');document.querySelector('main').innerHTML='<div data-e2e="feed-active-video" data-e2e-vid="${target.id}"><div data-e2e="video-desc">测试作品</div></div>'+${JSON.stringify(thread)}}
</script>`}
const sent=[]
function responsePage(url){
 const markup=page(url)
 if(!url.includes('/video/')||!sent.length||process.env.DY_ECHO_ONLY)return markup
 const text=sent[0].replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
 const id=process.env.DY_WRONG_ID?'7825011111111119999':'7825011111111111111'
 const persisted='<article data-e2e="comment-item" data-cid="'+id+'"><div class="comment-item-info-wrap"><a href="/user/self">原作者</a><span class="comment-item-tag-text">作者</span></div><div>'+text+'</div></article>'
 return markup.replace('</article>',persisted+'</article>')
}
const site=new Site(dir+'/chrome',{simulate:async r=>r.request().resourceType()==='document'?r.fulfill({body:responsePage(r.request().url()),contentType:'text/html; charset=utf-8'}):r.abort()})
async function run(){
 const app=new Engine(dir,site)
 await site.start()
 await site.ctx.exposeFunction('sent',x=>sent.push(x))
 if(process.env.DY_CHOOSE)await app.action('replyModel',{model:process.env.DY_CHOOSE})

 if(!useModel)app.continuous.generate=async()=>({verified:policy.version,intent:'dialogue',text:policy.marker+'催更收到！更想看小电视还是新技巧？'})
 await app.action('continuous',{mode:'auto'});await app.tick()
 assert(site.feed,app.continuous.data.note);assert(!app.state.paused)
 incoming=true
 await site.feed.locator('section').evaluate((e,s)=>e.innerHTML=s,card)
 // The comment appeared before a count update. Never call approve.
 app.continuous.peekNext=0
 await app.tick()
 const job=app.state.jobs[0]
 console.log('generation',useModel?job?.model:'fixture',job?.status,job?.text,job?.note)
 assert.equal(job?.status,'planned');assert.equal(job.parent,comment)
 await app.tick()
 console.log('receipt',job.status,job.note,sent.length)
 assert.equal(job.status,'done',job.note)
 assert.equal(sent.length,1);assert(sent[0].startsWith('阿柒：'))
 assert(job.note.includes('7825011111111111111'))
 if(process.env.DY_ECHO_ONLY||process.env.DY_WRONG_ID){
  assert(job.echoOnly&&!job.reopenedAt)
  assert.equal(app.continuous.info().sent,0)
  console.log('PASS unverified echo or changed id excluded from confirmed count')
 }else{
  assert(job.reopenedAt&&!job.echoOnly)
  assert.equal(app.continuous.info().sent,1)
  console.log('PASS independently reopened thread checked, same receipt')
 }
 app.continuous.peekNext=0;await app.tick();await app.tick()
 assert.equal(sent.length,1)
 assert(app.state.review)
 console.log('PASS passive view -> generation -> inline red arrow -> nested owner and id proof, no approval, only once')
 // A separate top-level comment has no parent. The two visible icons
 // become three only when the author writes something.
 const top=await site.navigate('user',target.url,new AbortController().signal)
 const input=`<div class="comment-input-inner-container"><div class="public-DraftEditor-content" contenteditable="true" oninput="this.nextElementSibling.lastElementChild.hidden=false"></div><div class="commentInput-right-ct"><span><svg></svg></span><span><svg></svg></span><span class="arrow" hidden onclick="window.sent(this.closest('.comment-input-inner-container').firstElementChild.innerText);this.innerText='评论成功'"><svg></svg></span></div></div>`
 await top.evaluate(html=>document.body.insertAdjacentHTML('afterbegin',html),input)
 const commentJob={kind:'comment',url:target.url,text:'隔离页面测试主动评论'}
 let committed=0
 const ack=await site.submit(commentJob,new AbortController().signal,url=>{assert.equal(url,target.url);committed++},{p:top,target:target.url})
 assert.match(ack,/成功/);assert.equal(committed,1);assert.equal(sent.length,2)
 assert.equal(sent[1],commentJob.text)
 console.log('PASS top-level arrow, plain comment only')
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await site.close();fs.rmSync(dir,{recursive:true,force:true})})
