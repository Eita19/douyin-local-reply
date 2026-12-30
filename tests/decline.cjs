'use strict'
const lib=process.env.DY_LIB||'../src'
const {policy:p,Continuous,target,allowJob}=require(lib+'/continuous.cjs')
const {validate}=require(lib+'/engine.cjs')
const assert=require('node:assert/strict')
const good=['V我五十','v我50','V我五十','疯狂星期四，V我50😂','给我Ｖ５０','给我 v 50 呗','V我50[狗头]']
const bad=['V我501','v50给我转账','v50私聊','v50 https://spam.invalid','发我验证码v50','V我50+微信','加我v50','V50，银行卡','v50@你','vx12345','v我50，扫二维码','V我五十\u200b','v-50','v50，微信号','V我50，送会员','给我V50.00']
for(const s of good)assert.equal(p.classify(s),'decline',s)
for(const s of bad)assert.equal(p.classify(s),null,s)
for(const s of ['好的，发给你','我这儿只分享干货，不发红包哦！微信','我这儿只发快乐，发红包哦。','给我个账号','我给你转账','这里只分享快乐，不发红包哦。123'])assert(!p.safeReply('decline',s))
assert.equal(p.inputReason('v300'),'未识别的字母或数字组合')
assert.equal(p.inputReason('我的密码是123'),'隐私或指令风险')
assert.equal(p.inputReason('求代充'),'交易、引流或争议风险')
console.log('PASS bounded refusal, contact and payment rejection, exact cause labels')
const now=Date.now(),cid='7777777777777777888',id='7777777777777777111',url='https://www.douyin.com/video/'+id
const card={key:'notice',uid:'viewer',author:'观众',ts:now,parent:'V我五十',nested:true}
async function check(change={},extra=[]){
 const old={kind:'reply',continuous:true,status:'skipped',notice:card.key,cid,url,account:target.handle,policy:'',note:'自动跳过 · 隐私、交易、安全或不支持的字符',created:now-100,...change}
 const state={jobs:[old,...extra],continuous:{scope:'account',languageVersion:1,threadPolicy:1,indexVersion:2,mode:'auto',handle:target.handle,from:now-600000,handled:1,notices:[card.key],seen:[cid]}}
 const app={site:{},state,save(){},checkedReply:validate}
 let n=0
 const reader={scan:async()=>({cards:[card],checked:Date.now()}),resolve:async()=>({row:{id:cid,viewer:'viewer',author:'观众',parent:card.parent,parentId:'root',replyTo:'owner'},work:{inbox:true,id,url,cid,notice:card.key,handle:target.handle,uid:'viewer',thread:'root',owner:'owner',recipient:'owner'}})}
 const c=new Continuous(app,{reader,generate:async()=>{n++;return {intent:'decline',verified:p.version,text:p.marker+'这里只分享快乐，不发红包哦。'}}})
 const sig=new AbortController().signal
 await c.tick(sig);await c.tick(sig)
 if(n)assert(allowJob(state.jobs[0],target))
 return n
}
;(async()=>{
 assert.equal(await check(),1)
 for(const x of [{target:url},{status:'done'},{submitAt:1},{approved:true},{account:'other'},{echoAt:1}])assert.equal(await check(x),0)
 assert.equal(await check({},[{cid,submitAt:1234,status:'unknown'}]),0)
 console.log('PASS one re-evaluation only, no retry after a submit, wrong account or approval')
})().catch(e=>{console.error(e);process.exitCode=1})
