'use strict'
// User-private Unix socket. The signed-in user's launch agent owns the browser and the queue.
const fs=require('node:fs'),path=require('node:path'),net=require('node:net'),readline=require('node:readline')
function service(root){
 const file=path.join(root,'studio.sock'),clients=new Set()
 if(fs.existsSync(file)){
  if(!fs.lstatSync(file).isSocket())throw Error('Invalid local socket')
  fs.unlinkSync(file)
 }
 const send=(s,x)=>{if(s.writable&&!s.destroyed)s.write(JSON.stringify(x)+'\n')}
 const server=net.createServer(s=>{
  s.on('error',()=>s.destroy())
  clients.add(s)
  s.once('close',()=>clients.delete(s))
  const reader=readline.createInterface({input:s})
  reader.on('line',line=>{
   if(line.length>131072){s.destroy();return}
   api.onRequest?.(line,x=>send(s,x))
  })
  if(api.state)send(s,{state:api.state()})
 })
 const api={emit(x){for(const s of clients)send(s,x)},close(){
  for(const s of clients)s.destroy()
  server.close()
 }}
 server.listen(file,()=>fs.chmodSync(file,0o600))
 return api
}
function bridge(root){
 let socket,ended=false,connected=false
 const pending=new Set()
 const out=x=>process.stdout.write(JSON.stringify(x)+'\n')
 const fail=id=>out({id,error:'后台连接中断，请先核对记录，未自动重发操作。'})
 const request=line=>{
  let q
  try{q=JSON.parse(line)}catch{return}
  if(!connected){fail(q.id);return}
  pending.add(q.id);socket.write(line+'\n')
 }
 const connect=()=>{
  const s=socket=net.createConnection(path.join(root,'studio.sock'))
  s.on('error',()=>{})
  s.once('connect',()=>{connected=true;process.stdin.resume()})
  readline.createInterface({input:s}).on('line',line=>{
   try{const r=JSON.parse(line);if(r.id!=null)pending.delete(r.id);out(r)}catch{}
  })
  s.once('close',()=>{
   connected=false
   for(const id of pending)fail(id)
   pending.clear()
   if(!ended){out({fatal:'正在重新连接本机后台服务…'});setTimeout(connect,1600)}
  })
 }
 const input=readline.createInterface({input:process.stdin})
 process.stdin.pause()
 input.on('line',request)
 input.once('close',()=>{ended=true;socket?.destroy();process.exit()})
 connect()
}
module.exports={service,bridge}
