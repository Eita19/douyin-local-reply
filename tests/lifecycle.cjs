'use strict'
// No production profile, login or messages. Use a short path for macOS Unix sockets.
const os=require('node:os'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {spawn,spawnSync}=require('node:child_process')
const home=fs.mkdtempSync(path.join(process.platform==='darwin'?'/tmp':os.tmpdir(),'dy-check-'))
const env={...process.env,HOME:home,DY_TEST_FIXTURE:'0',DY_LIB:process.env.DY_LIB||path.resolve(__dirname,'../src')}
const root=path.join(home,'Library','Application Support','DouyinLocalReply')
const pause=n=>new Promise(resolve=>setTimeout(resolve,n))
;(async()=>{
 fs.mkdirSync(root,{recursive:true,mode:0o700})
 fs.writeFileSync(path.join(root,'settings.json'),JSON.stringify({handle:'test_owner'}))
 const child=spawn(process.execPath,[path.join(env.DY_LIB,'engine.cjs'),'--worker'],{env,stdio:['ignore','ignore','inherit']})
 const exited=new Promise(resolve=>child.once('exit',resolve))
 try{
  const sock=path.join(root,'studio.sock')
  for(let n=0;n<150&&(!fs.existsSync(sock)||(fs.statSync(sock).mode&0o777)!==0o600);n++)await pause(100)
  assert.equal(fs.statSync(sock).mode&0o777,0o600)
  for(let i=0;i<2;i++){
   const r=spawnSync(process.execPath,[path.join(__dirname,'bridge.cjs')],{env,stdio:'inherit',timeout:20000})
   assert.equal(r.status,0)
   const state=JSON.parse(fs.readFileSync(path.join(root,'tasks.json')))
   assert.equal(state.continuous.handle,'test_owner')
   assert.equal(state.continuous.mode,'off')
   assert(!state.jobs.length)
  }
  console.log('PASS fresh account starts OFF, private IPC, reconnect, no publishing')
 }finally{child.kill('SIGTERM');await exited}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(home,{recursive:true,force:true}))
