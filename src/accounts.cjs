'use strict'
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const {ensure,Site}=require('./site.cjs')
const {target}=require('./continuous.cjs')
function validateProfile(info){
 const handle=String(info.handle||'').trim()
 ensure(/^[\w.-]{2,40}$/.test(handle),'未能识别账号，请重新登录。')
 return Object.freeze({handle,author:''})
}
class Accounts{
 constructor(root,Engine,notify,makeSite=dir=>new Site(dir)){
  this.root=root;this.Engine=Engine;this.notify=notify;this.makeSite=makeSite
  this.items=new Map();this.current='main';this.models=[]
  this.file=path.join(root,'profiles.json')
  const settingsFile=path.join(root,'settings.json')
  const config=fs.existsSync(settingsFile)?JSON.parse(fs.readFileSync(settingsFile,'utf8')):null
  const main=config?.handle===''?{handle:'',author:''}:config?.handle?validateProfile(config):target
  if(!main.handle&&fs.existsSync(path.join(root,'tasks.json'))){
   const old=JSON.parse(fs.readFileSync(path.join(root,'tasks.json'),'utf8'))
   ensure(!old.continuous?.handle&&!old.jobs?.length,'检测到旧账号记录，请恢复原设置文件。')
  }
  this.mount('main',main)
  const extra=fs.existsSync(this.file)?JSON.parse(fs.readFileSync(this.file,'utf8')):[]
  for(const item of extra){
   ensure(/^[a-f0-9-]{36}$/.test(item.key)&&!this.items.has(item.key),'账号目录异常。')
   const binding=validateProfile(item);this.unique(binding)
   this.mount(item.key,binding)
  }
 }
 unique(binding,except){
  for(const entry of this.items.values()){
   if(entry===except)continue
   ensure(![entry.binding.handle,entry.continuous.data.displayHandle].some(h=>h&&h.toLowerCase()===binding.handle.toLowerCase()),'这个账号已在列表中。')
  }
 }
 mount(key,binding,existing){
  const dir=key==='main'?this.root:path.join(this.root,'profiles',key)
  fs.mkdirSync(dir,{mode:0o700,recursive:true})
  const site=existing||this.makeSite(path.join(dir,'Chrome'))
  let previous=''
  const engine=new this.Engine(dir,site,()=>{
   if(!this.items.has(key))return
   const status=this.status(this.items.get(key))
   if(key===this.current||status!==previous)this.emit()
   previous=status
  },binding)
  site.identity=engine.continuous.data
  site.persistIdentity=()=>engine.save()
  site.checkUnique=handle=>this.unique({handle},engine)
  engine.models=this.models
  this.items.set(key,engine)
  return engine
 }
 status(e){
  const a=e.continuous.data
  return e.state.paused||a.hold?'暂停':a.mode==='off'?'关':a.errors?'重查':!a.ownerAt?'核验':a.mode==='auto'?'自动':'草稿'
 }
 menu(){
  return Array.from(this.items,([key,e])=>({key,handle:e.continuous.data.displayHandle||e.binding.handle,status:this.status(e),active:e.continuous.data.mode==='auto'&&!e.state.paused&&!e.continuous.data.hold}))
 }
 get active(){return this.items.get(this.current)}
 state(){return {...this.active.public(),needsLogin:!this.items.get("main").binding.handle,profile:this.current,accounts:this.menu()}}
 emit(){this.notify(this.state())}
 async loginMain(){
  ensure(!this.pending,'请先完成已打开的登录窗口。')
  const e=this.items.get('main'),site=this.pending=e.site
  try{
   await site.open('user')
   const b=validateProfile(await site.readLogin())
   ensure(this.pending===site,'登录已结束。')
   this.unique(b,e)
   const file=path.join(this.root,'settings.json')
   const cfg=JSON.parse(fs.readFileSync(file,'utf8'))
   ensure(cfg.handle==='','配置已更新，请重新启动。')
   fs.writeFileSync(file+'.tmp',JSON.stringify({...cfg,handle:b.handle},null,2),{mode:0o600})
   fs.renameSync(file+'.tmp',file)
   e.binding=e.continuous.binding=b
   e.continuous.data.handle=b.handle
   e.save()
   return this.state()
  }catch(err){await site.close();throw err}
  finally{this.pending=null}
 }
 async loginProfile(current){
  ensure(!this.pending,'请先完成已打开的登录窗口。')
  const key=crypto.randomUUID(),dir=path.join(this.root,'profiles',key)
  const site=this.pending=this.makeSite(path.join(dir,'Chrome'))
  try{
   await site.open('user')
   const identity=await site.readLogin()
   ensure(this.pending===site,'登录已结束。')
   const dest=this.add(identity,key,site)
   this.pending=null
   if(this.current===current)this.current=dest
   this.emit()
   return this.state()
  }finally{
   if(this.pending===site){this.pending=null;await site.close()}
  }
 }
 add(d,key=crypto.randomUUID(),existing){
  const binding=validateProfile(d);this.unique(binding)
  const tmp=this.file+'.tmp'
  const entries=Array.from(this.items,([key,e])=>({key,handle:e.binding.handle})).slice(1)
  fs.writeFileSync(tmp,JSON.stringify([...entries,{key,handle:binding.handle}]),{mode:0o600})
  fs.renameSync(tmp,this.file);this.mount(key,binding,existing)
  return key
 }
 async request(a,d={},key){
  if(a==='state')return this.state()
  ensure((key||'main')===this.current,'当前账号已变化，请在当前账号重新操作。')
  if(!this.items.get('main').binding.handle){
   ensure(a==='loginMain','请先登录抖音。')
   return this.loginMain()
  }
  if(a==='profileAdd'&&!d.handle)return this.loginProfile(this.current)
  if(a==='profile'||a==='profileAdd'){
   const dest=a==='profileAdd'?this.add(d):d.key
   ensure(this.items.has(dest),'账号不存在。')
   this.current=dest;this.emit();return this.state()
  }
  return this.active.action(a,d)
 }
 tick(){
  if(!this.items.get("main").binding.handle)return
  for(const e of this.items.values()){
   e.tick().catch(()=>e.pause('队列异常，已暂停。'))
  }
 }
 async close(){
  if(this.pending){const s=this.pending;this.pending=null;await s.close()}
  for(const e of this.items.values())e.abort?.abort()
  await Promise.allSettled([...this.items.values()].map(e=>e.site.close()))
 }
}
module.exports={Accounts,validateProfile}
