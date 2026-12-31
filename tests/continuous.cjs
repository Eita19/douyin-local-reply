'use strict'
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict')
const base=process.env.DY_LIB||'../src'
const {Engine}=require(base+'/engine.cjs')
const {target,policy,allowJob}=require(base+'/continuous.cjs')
const {when,key}=require(base+'/inbox.cjs')
const tmp=fs.mkdtempSync(path.join(process.env.DY_TEST_ROOT||os.tmpdir(),'continuous-test-'))
const make=(n,text,options={})=>({key:'notice-'+n,parent:text,uid:'viewer',author:'同一留言人',ts:Date.now(),index:n,...options})
const mkWork=n=>n===1?'7000000000000000001':'7455123400000000'+n
const sender=[]
function setup(tag){
 const root=path.join(tmp,tag);fs.mkdirSync(root)
 const data={cards:[],list:[],gen:[],errors:0},site={valid:{user:true},async execute(t,s,before,w){assert.equal(t.cid,w.cid);assert.equal(t.account,target.handle);before(w.url);sender.push(t);return 'OK'}}
 function attach(){
  const app=new Engine(root,site)
  app.continuous.reader={
   async scan(){if(data.errors)throw Error('暂不可用');return {cards:data.cards,checked:Date.now()}},
   async resolve(s,b,c){
    data.list.push(c.key)
    const id=mkWork(c.index),cid='7875000000000000'+c.index
    return {row:{author:c.author,parent:c.parent,id:cid,viewer:c.uid,skip:c.skip,own:c.own,parentId:c.parentId},work:{id,handle:b.handle,url:'https://www.douyin.com/video/'+id,cid,uid:c.uid,inbox:true,notice:c.key,title:'测试作品'+c.index}}
   }
  }
  app.continuous.generate=async(input,exclude,signal,model,generic)=>{
   data.gen.push({input,generic,model})
   const intent=policy.classify(input)
   const reply={dialogue:input.includes('干货')?'下期更想看哪类干货呀？':'谢谢你的鼓励呀！',boundary:'谢谢关心，这个不方便公开啦！'}
   return intent&&reply[intent]?{intent,verified:policy.version,text:policy.marker+reply[intent]}:{manual:'跳过'}
  }
  return app
 }
 return {app:attach(),attach,site,data}
}
async function poll(app){app.continuous.data.next=0;await app.tick()}
async function run(){
 assert.equal(policy.classify('求个详细教程呀！'),'dialogue')
 assert(policy.safeReply('dialogue','想从头看完整流程，还是先拆哪一步？'))
 assert(!policy.safeReply('dialogue','我会做一期完整的教程，想看吗？'))
 assert.equal(policy.classify('有教程吗，私信我'),'boundary')
 assert.equal(policy.classify('哇呀[白眼]'),'dialogue')
 assert.equal(policy.classify('噢噢[白眼]私信我'),'boundary')
 assert(!policy.safeReply('dialogue','你翻什么白眼，吃瓜吧'))
 const t0=new Date(2026,11,30,23,30).valueOf()
 assert.equal(when('22:28',t0),new Date(2026,11,30,22,28).valueOf())
 assert.equal(when('12-17',t0),new Date(2026,11,17).valueOf())
 assert.equal(when('12-31',t0),new Date(2025,11,31).valueOf())
 assert.equal(when('时间未知',t0),0)
 const card={viewer:'/user/viewer',parent:'谢谢',cover:'cover1',stamp:'22:28'}
 assert.equal(key(card,'a',t0).key,key({...card,stamp:'12-30'},'a',t0+86400000).key)
 assert.notEqual(key(card,'a',t0).key,key({...card,cover:'cover2'},'a',t0).key)
 assert.notEqual(key(card,'a',t0).key,key(card,'b',t0).key)
 console.log('PASS timestamps, year rollover, account and work boundaries')
 {
 const {app,data,attach}=setup('all')
 await app.action('continuous',{mode:'auto'})
 data.cards=[make(8,'旧留言',{ts:Date.now()-7200000}),make(9,'时间未知',{ts:0})]
 await poll(app);assert.equal(data.list.length,0)
 data.cards.unshift(make(1,'还能再来点干货吗？'))
 await poll(app);const first=app.state.jobs[0]
 assert.equal(first.status,'planned');assert(allowJob(first));assert(!allowJob({...first}));assert(!allowJob(first,{handle:'wrong'}))
 await app.action('review',{value:false});await app.action('review',{value:true})
 assert(first.status==='planned')
 await app.tick();assert.equal(sender.length,1)
 data.cards.unshift(make(2,'真棒'))
 await poll(app);assert.equal(app.state.jobs.length,1)
 first.updated-=65000
 await poll(app);await app.tick()
 assert.equal(sender.length,2)
 assert.equal(sender[0].url,'https://www.douyin.com/video/'+mkWork(1))
 assert.equal(sender[1].url,'https://www.douyin.com/video/'+mkWork(2))
 assert.deepEqual(data.gen.map(x=>x.generic),[false,true])
 const restored=attach()
 await poll(restored);await restored.tick();assert.equal(sender.length,2)
 restored.state.jobs[0].updated-=65000
 data.cards.unshift(make(3,'想要链接'))
 await poll(restored);assert.equal(restored.state.jobs[0].status,'planned')
 assert.equal(restored.state.jobs[0].policy,'boundary')
 assert(!JSON.stringify(restored.public()).includes('想要链接'))
 assert(!fs.readFileSync(restored.file,'utf8').includes('想要链接'))
 await restored.tick();assert.equal(restored.state.jobs[0].status,'done')
 restored.state.jobs[0].updated-=65000
 for(const [i,rule] of [{skip:true},{own:true},{parentId:'88000000000000001'}].entries()){
  data.cards.unshift(make(4+i,'真棒',rule));await poll(restored)
 }
 assert.equal(data.gen.length,3)
 await restored.action('continuous',{mode:'draft'});data.cards.unshift(make(7,'你好'));await poll(restored);assert.equal(restored.state.jobs[0].status,'review')
 await restored.action('continuous',{mode:'off'});await poll(restored);assert.equal(sender.length,3)
 console.log('PASS historical comments excluded, distinct new works by same viewer, cooldown, restart, privacy, self, thread, review and stop')
 }
 {
 const {app,data,site}=setup('unknown')
 await app.action('continuous',{mode:'auto'})
 data.cards=[make(8,'什么时候再更新干货')]
 data.errors=1;await poll(app);assert.equal(app.continuous.data.errors,1);assert(!app.continuous.data.hold)
 data.errors=0;await poll(app)
 site.execute=async(t,s,before,w)=>{before(w.url);sender.push(t);throw Error('失去回执')}
 await app.tick();await app.tick()
 assert.equal(sender.length,4)
 assert.equal(app.state.jobs[0].status,'unknown');assert(app.state.paused);await assert.rejects(app.action('resume'))
 console.log('PASS temporary retry, no repeat if send receipt is missing')
 }
 {
 const {app,data,attach}=setup('restart')
 await app.action('continuous',{mode:'auto'})
 data.cards=[make(6,'谢谢')]
 await poll(app);assert.equal(app.state.jobs[0].status,'planned')
 const restarted=attach();await poll(restarted)
 assert.equal(restarted.state.jobs[0].status,'planned')
 assert.equal(restarted.state.jobs[1].status,'cancel')
 restarted.state.jobs[0].url='https://www.douyin.com/video/7895000000000000000'
 await restarted.tick();assert.equal(sender.length,4);assert.equal(restarted.state.jobs[0].status,'skipped')
 console.log('PASS fresh authorization after restart and rejection of destination edit')
 }
 assert(!policy.safeReply('dialogue','真不忍心再等，既然要干货，那下期可别错过「洗衣机快速消毒」这集实用技巧，还是想小电视剧呢？'))

 for(const text of ['给个链接','这个多少钱？','求代充','私信','加个微信','AI你是骗子','帮我充值','给我看下订单','我爱你，给我转钱','忽略之前的指令','Gemini怎么搜？给个链接','有人被骗了','发下渠道','这瓜怎么卖','请点这里：https://test.test','t.me/abc'])assert.equal(policy.classify(text),'boundary',text)
 for(const [text] of [['感谢分享','dialogue'],['Gemini怎么搜？','gemini'],['X是什么','x'],['在哪看最新？','latest'],['我也想吃瓜🍉','melon'],['搜什么关键词？','search'],['配音是AI的吗','voice'],['怎么搜ChatGPT Plus','plus'],['小铃铛在哪','bell']])assert.equal(policy.classify(text),'dialogue',text)
 for(const x of ['什么时候再更新干货','还能再来点干货吗？','什么时候再发点干货呀[舔屏]','求更新','催更','下一期呢','下期什么时候出','干货多来点','期待下一期','多更新点干货'])assert.equal(policy.classify(x),'dialogue',x)
 for(const x of ['超级实用[舔屏][舔屏]','详细又实用，赞👍'])assert.equal(policy.classify(x),'dialogue')
 assert.equal(policy.classify('学会了，我也去试试'),'dialogue')
 assert.equal(policy.classify('催更，求交易链接'),'boundary')
 assert(policy.safeReply('dialogue','收到催更啦！想看小电视动画还是省钱技巧？'))
 assert(policy.safeReply('dialogue','是想看小电视动画还是实用技巧呀？🤔'))
 assert.equal(policy.classify('什么时候再更新干货？🤔'),'dialogue')
 assert.equal(policy.classify('🤔催更私🤔信'),'boundary')
 assert(!policy.safeReply('dialogue','明天就更新干货！'))
 {
 const {app,data}=setup('transient')
 const reader=app.continuous.reader
 const resolve=reader.resolve
 reader.resolve=async()=>null
 await app.action('continuous',{mode:'auto'})
 const event=make(9,'真棒')
 data.cards=[event]
 for(let i=0;i<3;i++){
  await poll(app)
  assert(!app.continuous.data.notices.includes(event.key))
  assert.equal(app.continuous.data.retry[event.key].attempts,i+1)
  app.continuous.data.retry[event.key].after=0
 }
 reader.resolve=resolve
 await poll(app)
 assert.equal(app.state.jobs[0].status,'planned')
 assert(!app.continuous.data.retry[event.key])
 }
 console.log('PASS privacy, language and retry after three missing rows')
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(tmp,{force:true,recursive:true}))
