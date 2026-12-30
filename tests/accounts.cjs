'use strict'
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
const lib=process.env.DY_LIB||'../src'
const {Accounts}=require(lib+'/accounts.cjs')
const {Engine}=require(lib+'/engine.cjs')
const {target,policy}=require(lib+'/continuous.cjs')
const root=fs.mkdtempSync(path.join(process.env.DY_TEST_ROOT||os.tmpdir(),'account-test-'))
const stats=[],rows=[],makeSite=dir=>({dir,valid:{user:true},async close(){},async scanOwn(t){stats.push(t.handle);return []}})
async function run(){
 const accounts=new Accounts(root,Engine,s=>rows.push(s),makeSite)
 const main=accounts.active
 assert.deepEqual(accounts.menu().map(i=>i.key),['main'])
 await accounts.request('continuous',{mode:'auto'})
 const out=await accounts.request('profileAdd',{handle:'demo_2'})
 const other=accounts.active,id=out.profile
 assert.notEqual(main.site.dir,other.site.dir);assert.notEqual(main.file,other.file)
 assert.equal(other.binding.handle,'demo_2');assert.equal(other.continuous.data.mode,'off');assert.equal(main.continuous.data.mode,'auto')
 await assert.rejects(accounts.request('continuous',{mode:'auto'},'main'))
 assert.equal(other.binding.url,undefined)
 await assert.rejects(accounts.request('profileAdd',{handle:'../path'},id))
 await assert.rejects(accounts.request('profileAdd',{handle:'demo_2',url:'7925000000000000003'},id))
 const was=policy.available
 policy.available=async()=>policy.menu.map(m=>m.value)
 try{
  for(const model of policy.menu)await accounts.request('replyModel',{model:model.value},id)
  assert.equal(other.continuous.data.model,'llama3:latest')
  await assert.rejects(accounts.request('replyModel',{model:'cloud'},id))
  assert.equal(main.continuous.data.model,policy.defaultReplyModel)
 }finally{policy.available=was}
 await accounts.request('continuous',{mode:'auto'},id)
 main.continuous.reader=other.continuous.reader={async scan(s,b){stats.push(b.handle);return {cards:[],checked:Date.now()}}}
 other.continuous.count=async()=>{throw Error('Other profile must never use main CLI')}
 await Promise.all([main.tick(),other.tick()])
 assert.deepEqual(stats.sort(),[target.handle,'demo_2'].sort())
 assert(!other.continuous.data.hold)
 await accounts.request('profile',{key:'main'},id)
 assert.equal(accounts.active,main)
 const restored=new Accounts(root,Engine,()=>{},makeSite)
 assert.equal(restored.menu().length,2);assert(restored.menu().every(e=>e.active))
 assert.equal(restored.items.get(id).continuous.data.model,'llama3:latest')
 await restored.request('continuous',{mode:'off'},'main')
 assert.equal(restored.items.get(id).continuous.data.mode,'auto')
 console.log('PASS per-account profiles, session guard, parallel isolated polling, model choice persistence, fail closed')
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(root,{recursive:true,force:true}))
