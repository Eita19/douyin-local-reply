const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict')
const base=process.env.DY_LIB||'../src'
const {Site,address}=require(base+'/site.cjs')
const {Engine}=require(base+'/engine.cjs')
const {target}=require(base+'/continuous.cjs')
const temp=fs.mkdtempSync(path.join(process.env.DY_TEST_ROOT||os.tmpdir(),'dy-mock-'))
let clicks=[],risk=false,unknown=false,dupe=false
const item=(who,body,id)=>'<article data-e2e="comment-item" data-cid="'+id+'"><div class="comment-item-info-wrap"><a href="/user/a">'+who+'</a></div><p>'+body+'</p><button onclick="respond(this)">回复</button></article>'
const html=()=>'<meta charset="UTF-8"><p>抖音号：'+target.handle+'</p><h1>海边落日</h1><header><img width=32 height=32 data-e2e="user-avatar"></header>'+(risk?'<b>安全验证</b>':'')+
 '<div data-e2e="comment-list">'+item('甲','哪里拍的？',2001)+item('乙','哪里拍的？',2002)+(dupe?item('甲','哪里拍的？',2003):'')+'</div><div data-e2e="comment-input"><div contenteditable="true"></div><button data-e2e="comment-send" onclick="send(this)">发送</button></div>'+
 '<script>function respond(b){b.parentElement.append(document.querySelector("[data-e2e=comment-input]").cloneNode(true))}function send(b){let v=b.previousElementSibling.innerText;window.record({kind:b.closest("article")?.dataset.cid||"comment",v});'+(unknown?'return;':'')+'let el=document.querySelector("article").cloneNode(true);el.dataset.cid="999";el.querySelector("p").innerText=v;el.querySelector("a").innerText="我";document.body.append(el)}</script>'
const publish='<meta charset="UTF-8"><p>抖音号：'+target.handle+'</p><input type="file" accept="video/mp4"><input placeholder="填写作品标题"><div class="zone-container" contenteditable="true"></div><label><input type="radio" name="v" value="public" checked>公开</label><label><input type="radio" name="v" value="private">仅自己可见</label><button onclick="document.querySelector(\'aside\').hidden=false">自主声明</button><aside hidden><button onclick="this.dataset.a=1">内容由AI生成</button></aside><button onclick="record({kind:\'video\',v:document.querySelector(\'input:checked\').value,ai:document.querySelector(\'aside button\').dataset.a});this.innerText=\'发布成功\'">发布</button>'
async function main(){
 const site=new Site(path.join(temp,'chrome'),{simulate:async r=>{
  if(r.request().resourceType()!=='document')return r.abort()
  return r.fulfill({contentType:'text/html; charset=utf-8',body:r.request().url().includes('creator.douyin.com')?publish:html()})}})
 try{
  const app=new Engine(temp,site)
  const call=(a,d)=>app.action(a,d)
  await site.start();await site.ctx.exposeFunction('record',v=>clicks.push(v))
  for(const kind of ['comment','video']){await call('open',{kind});await call('verify',{kind})}
  const url='https://www.douyin.com/video/1234567890123456789'
  const c={kind:'comment',url,text:'金色的波纹很美'}
  const r={kind:'reply',url,text:'海边',author:'甲',parent:'哪里拍的？'}
  assert.throws(()=>address('https://not-douyin.example/abc'))
  assert.equal(address('分享 '+url+'?x=1'),url)
  assert.equal((await call('inspect',r)).list.length,2)
  const rc=await call('add',r)
  await app.tick();assert.equal(clicks.length,0)
  await call('approve',rc);await app.tick()
  assert.equal(app.state.jobs[0].status,'done',app.state.jobs[0].note)
  assert.equal(clicks[0].kind,'2001')
  console.log('PASS manual gate, URL validation, read, reply target & receipt')
  await assert.rejects(call('add',r))
  await call('review',{value:false})
  await call('add',c);await app.tick()
  assert.equal(app.state.jobs[0].status,'done',app.state.jobs[0].note)
  assert.equal(clicks[1].kind,'comment')
  console.log('PASS automatic top-level comment, duplicate guard')
  const file=path.join(temp,'local.mp4');fs.writeFileSync(file,'test fixture')
  const v={kind:'video',title:'原创测试',text:'仅供模拟',file,ai:true,visibility:'private'}
  await call('add',v);await app.tick()
  assert.equal(app.state.jobs[0].status,'done',app.state.jobs[0].note)
  assert.deepEqual(clicks[2],{kind:'video',v:'private',ai:'1'})
  console.log('PASS automatic video, private visibility, AI declaration')
  dupe=true
  await call('add',{...r,url:url.slice(0,-1)+'8',text:'另一条'})
  await app.tick();assert.equal(app.state.jobs[0].status,'hold')
  assert.equal(clicks.length,3);dupe=false
  console.log('PASS ambiguous target stopped')
  await call('resume');await call('review',{value:false})
  risk=true;await call('add',{...c,text:'检测验证'});await app.tick()
  assert.equal(app.state.paused,true);assert.equal(clicks.length,3);risk=false
  console.log('PASS challenge halts queue before submission')
  await call('resume');await call('verify',c);await call('review',{value:false})
  unknown=true;const u=await call('add',{...c,text:'消息回执丢失'});await app.tick();await app.tick()
  assert.equal(app.state.jobs[0].status,'unknown',app.state.jobs[0].note);assert.equal(clicks.length,4)
  await assert.rejects(call('resume'));await call('resolve',{...u,sent:true});await call('resume')
  unknown=false;console.log('PASS no retry after missing receipt & human reconciliation')
  await call('review',{value:false});const future=await call('add',{...c,text:'稍后发送',due:Date.now()+65000})
  await app.tick();assert.equal(clicks.length,4)
  const restarted=new Engine(temp,site);assert.equal(restarted.state.jobs[0].status,'hold');assert.equal(restarted.state.review,true)
  await call('cancel',future)
  const late=await call('add',{...c,text:'错过发送',due:Date.now()+70000})
  app.state.jobs[0].due=Date.now()-400000;await app.tick()
  assert.equal(app.state.jobs[0].status,'hold')
  assert.equal(clicks.length,4)
  console.log('PASS schedule, cancel, restart, late task guard')
  await call('review',{value:true})
  const injected=require(base+'/ai.cjs')
  const generate=injected.generate
  injected.generate=async item=>({title:'短标题',text:'只做本机起草 '+item.kind})
  try{
   await call('watch',{kind:'reply',url,context:'落日'})
   await app.tick();assert(app.watch)
   const fresh=item('丙','第二个镜头怎么拍的？',2011).replace('<button','<span>刚刚</span><button')
   await app.watch.p.evaluate(text=>document.querySelector('[data-e2e=comment-list]').insertAdjacentHTML('beforeend',text),fresh)
   app.lastWatch=0;await app.tick()
   assert.equal(app.watch,null)
   assert.equal(app.state.jobs[0].author,'丙')
   assert.equal(app.state.jobs[0].status,'review')
   assert.equal(clicks.length,4)
   console.log('PASS one new visible message -> one AI reply in review; existing comments skipped')
   await call('smart',{kind:'comment',url})
   assert.equal(app.state.jobs[0].text,'只做本机起草 comment')
   assert.equal(app.state.jobs[0].status,'review')
   await call('cancel',{id:app.state.jobs[0].id})
   await call('review',{value:false})
   await call('smart',{kind:'comment',url,context:'请加微信'})
   assert.equal(app.state.jobs[0].status,'review')
   console.log('PASS one-click workflow, risky content forced to review')
   await call("verify",{kind:"video"})
   const signed={...v,file:path.join(temp,'new.mp4')}
   fs.writeFileSync(signed.file,'second specimen')
   await call('add',signed)
   fs.writeFileSync(signed.file,'modified specimen')
   await app.tick()
   assert.equal(app.state.jobs[0].status,'hold');assert.equal(clicks.length,4)
   console.log('PASS changed source stopped before upload')
  }finally{injected.generate=generate}
 }finally{await site.close();fs.rmSync(temp,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e);process.exitCode=1})
