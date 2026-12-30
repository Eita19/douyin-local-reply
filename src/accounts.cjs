'use strict'
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const {ensure,Site}=require('./site.cjs')
const {target}=require('./continuous.cjs')
function validateProfile(info){
 const handle=String(info.handle||'').trim()
 ensure(/^[\w.-]{2,40}$/.test(handle),'请输入个人主页的完整抖音号。')
 return Object.freeze({handle,author:''})
}
class Accounts{
 constructor(root,Engine,notify,makeSite=dir=>new Site(dir)){
  this.root=root;this.Engine=Engine;this.notify=notify;this.makeSite=makeSite
  this.items=new Map();this.current='main';this.models=[]
  this.file=path.join(root,'profiles.json')
  this.mount('main',target)
  const extra=fs.existsSync(this.file)?JSON.parse(fs.readFileSync(this.file,'utf8')):[]
  for(const item of extra){
   ensure(/^[a-f0-9-]{36}$/.test(item.key)&&!this.items.has(item.key),'账号目录异常。')
   const binding=validateProfile(item);this.unique(binding)
   this.mount(item.key,binding)
  }
 }
 unique(binding){
  for(const entry of this.items.values()){
   ensure(entry.binding.handle.toLowerCase()!==binding.handle.toLowerCase(),'这个账号已在列表中。')
  }
 }
 mount(key,binding){
  const dir=key==='main'?this.root:path.join(this.root,'profiles',key)
  fs.mkdirSync(dir,{mode:0o700,recursive:true})
  const site=this.makeSite(path.join(dir,'Chrome'))
  let previous=''
  const engine=new this.Engine(dir,site,()=>{
   if(!this.items.has(key))return
   const status=this.status(this.items.get(key))
   if(key===this.current||status!==previous)this.emit()
   previous=status
  },binding)
  engine.models=this.models
  this.items.set(key,engine)
  return engine
 }
 status(e){
  const a=e.continuous.data
  return e.state.paused||a.hold?'暂停':a.mode==='off'?'关':a.errors?'重查':!a.ownerAt?'核验':a.mode==='auto'?'自动':'草稿'
 }
 menu(){
  return Array.from(this.items,([key,e])=>({key,handle:e.binding.handle,status:this.status(e),active:e.continuous.data.mode==='auto'&&!e.state.paused&&!e.continuous.data.hold}))
 }
 get active(){return this.items.get(this.current)}
 state(){return {...this.active.public(),profile:this.current,accounts:this.menu()}}
 emit(){this.notify(this.state())}
 add(d){
  const binding=validateProfile(d);this.unique(binding)
  const key=crypto.randomUUID(),tmp=this.file+'.tmp'
  const entries=Array.from(this.items,([key,e])=>({key,handle:e.binding.handle})).slice(1)
  fs.writeFileSync(tmp,JSON.stringify([...entries,{key,handle:binding.handle}]),{mode:0o600})
  fs.renameSync(tmp,this.file);this.mount(key,binding)
  return key
 }
 async request(a,d={},key){
  if(a==='state')return this.state()
  ensure((key||'main')===this.current,'当前账号已变化，请在当前账号重新操作。')
  if(a==='profile'||a==='profileAdd'){
   const dest=a==='profileAdd'?this.add(d):d.key
   ensure(this.items.has(dest),'账号不存在。')
   this.current=dest;this.emit();return this.state()
  }
  return this.active.action(a,d)
 }
 tick(){
  for(const e of this.items.values()){
   e.tick().catch(()=>e.pause('队列异常，已暂停。'))
  }
 }
 async close(){
  for(const e of this.items.values())e.abort?.abort()
  await Promise.allSettled([...this.items.values()].map(e=>e.site.close()))
 }
}
module.exports={Accounts,validateProfile}
