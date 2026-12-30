'use strict'
// Fully local app page, isolated profile storage and fake login sites.
const {chromium}=require('playwright-core')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const base=process.env.DY_LIB||path.resolve(__dirname,'../src')
const {Accounts}=require(base+'/accounts.cjs')
const {Engine}=require(base+'/engine.cjs')
const {policy,target}=require(base+'/continuous.cjs')
const temp=fs.mkdtempSync(path.join(process.env.DY_TEST_ROOT||os.tmpdir(),'accounts-ui-'))
const real=policy.available
async function run(){
 const visits=[],errors=[]
 const a=new Accounts(temp,Engine,()=>{},dir=>({dir,valid:{},open:async k=>visits.push([dir,k]),close:async()=>{}}))
 policy.available=async()=>policy.menu.map(m=>m.value)
 await a.request('continuous',{mode:'auto'},'main')
 const main=a.active
 main.state.continuous.ownerAt=Date.now()
 main.state.jobs.push({continuous:true,kind:'reply',text:'阿柒：催更收到！',parent:'啥时候更新呀',status:'done',url:'https://www.douyin.com/video/7000000000000000001',policy:'direct-authorized',updated:Date.now()})
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
  const page=await browser.newPage({viewport:{width:1000,height:730}})
  page.setDefaultTimeout(10000)
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('https://**/*',route=>route.abort())
  await page.exposeFunction('localOnly',async q=>{
   const result=await a.request(q.a,q.d,q.d?.profileKey)
   return {state:a.state(),reply:{id:q.id,result:result??null}}
  })
  await page.addInitScript(()=>{
   window.webkit={messageHandlers:{desk:{postMessage:async q=>{
    const x=await window.localOnly(q)
    window.receive({state:x.state});window.receive(x.reply)
   }}}}
  })
  await page.goto(pathToFileURL(path.join(base,'ui','index.html')).href)
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  await page.getByText(/Codex 补写/).waitFor()
  const choice=page.locator('#localChoice'),switcher=page.locator('#profile')
  assert.equal(await choice.inputValue(),'gemma4:latest')
  await click('发布视频')
  await page.locator('#title').fill('账号一未发草稿')
  await page.locator('#addProfile').click()
  await page.locator('#newHandle').fill('test.channel')
  assert.equal(await page.locator('#newURL').count(),0)
  await page.locator('#confirmModal').click()
  await page.getByRole('heading',{name:'账号连接',exact:true}).waitFor()
  assert.equal(visits.length,1);assert.equal(visits[0][0],a.active.site.dir)
  assert.equal(visits[0][1],'user');assert.notEqual(a.active,main)
  assert.equal(a.active.continuous.data.mode,'off')
  await click('发布视频')
  assert.equal(await page.locator('#title').inputValue(),'')
  await page.locator('#title').fill('账号二未发草稿')
  await click('回复留言')
  await choice.selectOption('qwen2.5:latest')
  await page.getByText('本机回复模型已切换').waitFor()
  await page.locator('#autoReply').click()
  await page.locator('#autoReply[aria-checked=true]').waitFor()
  assert.equal(a.active.continuous.data.mode,'auto')
  assert.equal(a.active.continuous.data.model,'qwen2.5:latest')
  assert.equal(main.continuous.data.mode,'auto')
  assert.equal(await page.getByText(/Codex 补写/).count(),0)
  const other=a.current
  await switcher.selectOption('main')
  await page.getByText(/Codex 补写/).waitFor()
  assert.equal(await choice.inputValue(),'gemma4:latest')
  if(process.env.DY_MULTI_SCREEN)await page.screenshot({path:process.env.DY_MULTI_SCREEN})
  await click('发布视频')
  assert.equal(await page.locator('#title').inputValue(),'账号一未发草稿')
  await switcher.selectOption(other)
  await page.getByText(/抖音号 test.channel/).waitFor()
  assert.equal(await choice.inputValue(),'qwen2.5:latest')
  await click('发布视频')
  assert.equal(await page.locator('#title').inputValue(),'账号二未发草稿')
  assert.deepEqual(errors,[])
  console.log('PASS + profile, isolated login, model choice, switch twice, independent drafts/history, both listening')
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{policy.available=real;fs.rmSync(temp,{recursive:true,force:true})})
