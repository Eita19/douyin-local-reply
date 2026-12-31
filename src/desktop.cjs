'use strict'
// Chrome displays only the packaged local UI. The account sessions use separate
// browser contexts. No listening port or public web server is involved.
const path=require('node:path'),{pathToFileURL}=require('node:url')
const {execFile}=require('node:child_process'),{promisify}=require('node:util')
const {chromium}=require('playwright-core')
const dir=path.join(__dirname,'ui')
const resource=name=>pathToFileURL(path.join(dir,name)).href
const ui=resource('index.html')
const trusted=new Set(['index.html','app.js','style.css'].map(resource))
async function choose(type){
 const filter=type==='cover'?'Image|*.png;*.jpg;*.jpeg':'Video|*.mp4;*.m4v;*.mov'
 const code="[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Windows.Forms; $d=New-Object System.Windows.Forms.OpenFileDialog; $d.Filter='"+filter+"'; if($d.ShowDialog() -eq 'OK') { [Console]::Write($d.FileName) }"
 const exe=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
 return (await promisify(execFile)(exe,['-NoProfile','-STA','-Command',code],{windowsHide:true})).stdout.trim()
}
function service(){
 let browser,page,opening=false,closed=false
 const test=process.argv.includes('--self-test')
 async function open(){
  if(closed||opening)return
  if(page&&!page.isClosed())return page.bringToFront()
  opening=true
  try{
   if(!browser?.isConnected())browser=await chromium.launch({channel:'chrome',headless:test})
   const context=await browser.newContext({viewport:null,acceptDownloads:false,serviceWorkers:'block'})
   const p=page=await context.newPage()
   p.once('close',()=>context.close().catch(()=>{}))
   context.on('page',other=>{if(other!==p)other.close().catch(()=>{})})
   await context.route('**/*',r=>trusted.has(r.request().url())?r.continue():r.abort())
   const deliver=packet=>{
    if(p.isClosed()||p.url()!==ui)return
    return p.evaluate(x=>window.receive?.(x),packet).catch(()=>{})
   }
   await p.exposeBinding('deskCommand',async({frame},msg)=>{
    if(frame!==p.mainFrame()||frame.url()!==ui||p!==page||!Number.isSafeInteger(msg?.id))return
    if(msg.a==='pick'){
     try{return deliver({id:msg.id,result:test?'':await choose(msg.d?.type)})}
     catch{return deliver({id:msg.id,error:'无法打开文件选择器'})}
    }
    if(msg.a==='thumbnail')return deliver({id:msg.id,result:''})
    if(test&&!['state','profile'].includes(msg.a))return deliver({id:msg.id,error:'自检禁止写入'})
    return api.onRequest(JSON.stringify(msg),deliver)
   })
   await p.addInitScript(url=>{
    if(location.href===url&&window===top)window.webkit={messageHandlers:{desk:{postMessage:q=>window.deskCommand(q)}}}
   },ui)
   await p.goto(ui)
   await p.locator('#profile option, #loginMain').first().waitFor({state:'attached',timeout:20000})
   if(test){
    const assert=require('node:assert/strict')
    const state=api.state()
    assert.equal(state.jobs.length,0)
    assert.equal(state.continuous.mode,'off')
    assert.equal(await p.locator('#profile option:checked').innerText(),'test_owner')
    await p.getByRole('button',{name:'回复留言',exact:true}).click()
    assert.equal(await p.locator('#autoReply').getAttribute('aria-checked'),'false')
    assert(await p.locator('#localChoice option').count()>=3)
    console.log('PASS desktop shell, isolated worker, model menu, no live login or send')
   }
  }finally{opening=false}
 }
 const api={
  emit(packet){
   if(page&&!page.isClosed()&&page.url()===ui)page.evaluate(x=>window.receive?.(x),packet).catch(()=>{})
  },
  close(){closed=true;browser?.close().catch(()=>{})},
  async start(stop){
   await open()
   if(test){await browser.close();return stop()}
   console.log('后台已启动。保持本窗口打开，回车重新显示控制台，输入 stop 并回车停止。')
   require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
    if(line.trim().toLowerCase()==='stop')stop()
    else open().catch(e=>console.error(e.message))
   })
  }
 }
 return api
}
module.exports={service}
