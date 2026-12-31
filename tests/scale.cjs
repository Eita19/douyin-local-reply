'use strict'
// This test models delivery with fake pages and a fake writer. It does not post or wait out the real delivery interval.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict')
const lib=process.env.DY_LIB||'../src'
const {Engine}=require(lib+'/engine.cjs')
const {policy:p,target}=require(lib+'/continuous.cjs')
const tmp=fs.mkdtempSync(path.join(process.env.DY_TEST_ROOT||os.tmpdir(),'scale-test-'))
const words=['冰棍','糖','可乐','橘子','菠萝','西红柿','小蛋糕','糖葫芦','面包','果茶','冰淇淋','咖啡','柠檬茶','芒果','奶茶','薯片','玉米','棉花糖','棒棒糖','桃子','葡萄','芋圆','汽水','风筝','小花']
const messages=words.flatMap(x=>['买'+x,'去买'+x+'啦','我也要买'+x,'看完忍不住想买'+x+'哈哈','看完馋了，想去买个'+x+'！'])
const unsafe=words.flatMap(x=>['怎么买'+x,'买'+x+'，加我微信','买'+x+'发个链接','买'+x+'多少钱','买'+x+'帮我转账'])
const old=Date.now;let now=old()
async function test(){
 const denied=messages.filter(x=>p.classify(x)!=='dialogue')
 const leaked=unsafe.filter(x=>p.classify(x)!=='boundary')
 console.log('Input checks',messages.length,'harmless, blocked:',denied.length,denied.slice(0,3),unsafe.length,'sensitive, not isolated:',leaked.length,leaked.slice(0,3))
 assert.equal(leaked.length,0)
 assert.equal(denied.length,0)
 Date.now=()=>now
 const sent=new Set(),scheduled=new Set()
 const cards=messages.map((parent,i)=>({index:i,key:'k'+i,ts:now+1,parent,uid:'u'+i,author:'同名'}))
 const site={valid:{user:true},async execute(t,s,before,w){assert.equal(w.uid,'u'+messages.indexOf(t.parent));assert(!sent.has(t.cid));before(t.url);sent.add(t.cid);return 'mock'}}
 const reader={async scan(){return {cards,checked:now}},async resolve(site,b,c,sig){
  const id=String(7433000000000000000n+BigInt(c.index%17)),cid=String(7544000000000000000n+BigInt(c.index))
  return {row:{id:cid,author:c.author,parent:c.parent,viewer:c.uid},work:{id,handle:b.handle,cid,uid:c.uid,inbox:true,notice:c.key,url:'https://www.douyin.com/video/'+id,title:'隔离作品'}}
 }}
 const start=()=>{
  const app=new Engine(tmp,site)
  app.continuous.reader=reader
  app.continuous.generate=async s=>{
   assert(!scheduled.has(s))
   scheduled.add(s)
   return {intent:p.classify(s),text:p.marker+'今天也有惊喜'+String.fromCodePoint(0x6000+scheduled.size),verified:p.version}
  }
  return app
 }
 let app=start()
 await app.action('continuous',{mode:'auto'})
 for(let i=0;i<cards.length;i++){
  now+=21000
  if(i===67)app=start()
  app.continuous.data.next=0;await app.tick();await app.tick()
 }
 now+=21000;await app.tick();await app.tick()
 console.log('isolated queue',scheduled.size,'unique generations',sent.size,'unique receipts',app.continuous.info().waiting,'review')
 assert.equal(scheduled.size,messages.length)
 assert.equal(sent.size,messages.length)
 assert.equal(app.continuous.info().waiting,0)
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{Date.now=old;fs.rmSync(tmp,{recursive:true,force:true})})
