'use strict'
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict')
const lib=process.env.DY_LIB||'../src'
const {Accounts}=require(lib+'/accounts.cjs'),{Engine}=require(lib+'/engine.cjs'),{Site}=require(lib+'/site.cjs')
const root=fs.mkdtempSync(path.join(process.env.DY_TEST_ROOT||os.tmpdir(),'login-id-'))
let handle='abc_123',post='7000000000000000001'
const a=new Accounts(root,Engine,()=>{},dir=>new Site(dir,{simulate:r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<header><a href="/user/self">我</a></header><div>抖音号：'+handle+'</div><div data-e2e="user-post-list"><a href="/video/'+post+'">作品</a></div>'})}))
;(async()=>{
 await a.request('profileAdd',{},'main')
 const e=a.active,s=e.site,sig=new AbortController().signal
 assert.equal(e.binding.handle,handle)
 async function check(){
  const p=await s.navigate('user','https://www.douyin.com/user/self',sig)
  try{await s.checkHandle(p,e.binding,sig)}finally{await p.close()}
 }
 await check()
 handle='new.123'
 await check()
 assert.equal(e.continuous.info().handle,handle)
 assert.equal(JSON.parse(fs.readFileSync(path.join(root,'profiles',a.current,'tasks.json'))).continuous.displayHandle,handle)
 await assert.rejects(a.request('profileAdd',{},a.current),/已在列表/)
 handle='other';post='7000000000000000002'
 await assert.rejects(check(),/账号不一致/)
 assert.equal(a.items.size,2)
 console.log('PASS login detection, rename, persistence, duplicate and wrong account')
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await a.close();fs.rmSync(root,{recursive:true,force:true})})
