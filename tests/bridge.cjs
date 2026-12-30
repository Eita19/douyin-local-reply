'use strict'
// Read-only integration test of the deployed desktop bridge.
const {spawn}=require('node:child_process')
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),assert=require('node:assert/strict')
const file=path.join(os.homedir(),'Library','Application Support','DouyinLocalReply','app.pid')
const pid=Number(fs.readFileSync(file))
const child=spawn(process.execPath,[path.join(process.env.DY_LIB,'engine.cjs')],{stdio:['pipe','pipe','pipe']})
const timeout=setTimeout(()=>{child.kill();process.exitCode=1},9000)
child.stdout.setEncoding('utf8')
let ok=false
require('node:readline').createInterface({input:child.stdout}).on('line',l=>{
 const msg=JSON.parse(l)
 if(msg.id!==1509)return
 assert(msg.result?.continuous?.scope==='account')
 console.log('Read from worker:',pid,msg.result.continuous.mode,msg.result.continuous.note)
 ok=true;child.stdin.end()
})
child.stdin.write(JSON.stringify({id:1509,a:'state',d:{}})+'\n')
child.on('exit',code=>{
 clearTimeout(timeout)
 assert.equal(code,0);assert(ok)
 assert.equal(Number(fs.readFileSync(file)),pid)
 process.kill(pid,0)
 console.log('PASS bridge exits while worker remains independent')
})
