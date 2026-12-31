'use strict'
// Fully local app page, isolated profile storage and fake login sites.
const {chromium}=require('playwright-core')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const base=process.env.DY_LIB||path.resolve(__dirname,'../src')
const {Accounts}=require(base+'/accounts.cjs')
const {Engine}=require(base+'/engine.cjs')
const temp=fs.mkdtempSync(path.join(process.env.DY_TEST_ROOT||os.tmpdir(),'accounts-ui-'))
async function run(){
 const errors=[]
 const file=path.join(temp,'settings.json')
 fs.writeFileSync(file,JSON.stringify({handle:'',model:'gemma4:latest'}))
 const {Site}=require(base+'/site.cjs')
 const make=()=>new Accounts(temp,Engine,()=>{},dir=>new Site(dir,{simulate:r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<a href="/user/self">我</a><div>抖音号：demo.primary</div>'})}))
 const a=make()
 assert(a.state().needsLogin)
 await assert.rejects(a.request('continuous',{mode:'auto'},'main'),/先登录/)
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
  page.setDefaultTimeout(30000)
  await page.locator('#loginMain').waitFor()
  assert.equal(await page.locator('input:visible').count(),0)
  if(process.env.DY_SCREEN)await page.screenshot({path:process.env.DY_SCREEN})
  await click('登录抖音')
  await page.getByRole('button',{name:'修改 AI 署名'}).waitFor()
  assert.equal(await page.locator('#profile option:checked').innerText(),'demo.primary')
  assert.equal(a.active.continuous.data.mode,'off')
  assert.equal(JSON.parse(fs.readFileSync(file)).model,'gemma4:latest')
  await a.close()
  const b=make()
  assert.equal(b.state().needsLogin,false)
  assert.equal(b.active.binding.handle,'demo.primary')
  await b.close()
  assert.deepEqual(errors,[])
  console.log('PASS first login without typing, saved primary, restart and no auto-send')
 }finally{await browser.close();await a.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(temp,{recursive:true,force:true,maxRetries:5}))
