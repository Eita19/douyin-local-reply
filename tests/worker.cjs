'use strict'
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict')
const lib=process.env.DY_LIB||'../src'
const {Engine}=require(lib+'/engine.cjs')
const {policy,target}=require(lib+'/continuous.cjs')
const tmp=fs.mkdtempSync(path.join(process.env.DY_TEST_ROOT||os.tmpdir(),'worker-check-'))
try{
 for (const comment of ['买个大西瓜🍉','买个瓜来吃','有点意思，笑到肚子疼','这个配色太舒服了','动画氛围拿捏住了','你这瓜保熟吗🍉'])assert(policy.classify(comment),comment)
 for(const comment of ['怎么买会员','怎么买西瓜','代充多少钱','买个西瓜给我转账','买瓜，给个链接','买西瓜，私信我','麻烦报个价','求购买方式','这个怎么卖','买西瓜，告诉我你家地址','我想买号'])assert.equal(policy.classify(comment),'boundary',comment)
 assert.equal(policy.classify('配音用哪款软件做的'),'boundary')
 console.log('PASS multiple harmless expressions and independent contact/transaction denials')
 const sample={kind:'reply',continuous:true,account:target.handle,status:'skipped',notice:'event',cid:'7881234567890123456',created:Date.now(),note:'自动跳过 · 隐私、交易、争议或意图不明',policy:''}
 const jobs=[sample,...[{status:'done'},{status:'unknown'},{status:'sending',submitAt:Date.now()},{status:'manual'},{policy:'thanks'},{target:'unsafe'},{approved:true},{created:Date.now()-7200000}].map((attrs,i)=>({...sample,notice:'old'+i,cid:'788123456789012349'+i,...attrs}))]
 const state={jobs,paused:false,continuous:{scope:'account',indexVersion:2,handle:target.handle,mode:'auto',from:Date.now()-10800000,notices:jobs.map(j=>j.notice),seen:jobs.map(j=>j.cid),handled:jobs.length}}
 const file=path.join(tmp,'tasks.json')
 fs.writeFileSync(file,JSON.stringify(state))
 const paused=new Engine(tmp,{valid:{}})
 assert.equal(paused.state.paused,true)
 assert(!paused.state.jobs.some(j=>j.resumeUnsent))
 state.jobs=jobs.filter(j=>j.status!=='sending'&&j.status!=='unknown')
 fs.writeFileSync(file,JSON.stringify(state))
 const fresh=new Engine(tmp,{valid:{}})
 assert.deepEqual(fresh.state.jobs.filter(j=>j.resumeUnsent).map(j=>j.cid),[sample.cid])
 assert.equal(fresh.state.continuous.notices.includes(sample.notice),false)
 const again=new Engine(tmp,{valid:{}})
 assert.equal(again.state.continuous.handled,jobs.length-1)
 console.log('PASS upgrade: recheck recent pre-generation rejects exactly once, exclude all prior submission attempts')
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
