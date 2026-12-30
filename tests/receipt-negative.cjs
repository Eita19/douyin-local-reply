'use strict'
// No network and no simulated messages are written into production records.
const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {Site}=require((process.env.DY_LIB||'../src')+'/site.cjs')
const t={cid:'7555944000000000001',text:'测试回复'}
const id='7555944000000000002'
async function test(){
 const browser=await chromium.launch({channel:'chrome',headless:true})
 try{
 const p=await browser.newPage()
 await p.route('**/*',r=>r.abort())
 const row=(cid,text,own,inner='')=>'<article data-e2e="comment-item" data-cid="'+cid+'"><div class="comment-item-info-wrap"><a href="https://www.douyin.com/user/mock">测试</a>'+(own?'<span class="comment-item-tag-text">作者</span>':'')+'</div><div>'+text+'</div>'+inner+'</article>'
 const receipt=async(parent,body,own,known,copies=1)=>{
  const reply=row(id,body,own).repeat(copies)
  await p.setContent(row(parent,'示例',false,reply))
  return Site.prototype.receipt(p,t,new Set(known))
 }
 const run=async(label,ok,promise)=>{
  const result=await promise
  assert.equal(result.includes(id),ok,label)
  console.log('PASS',label,ok?'accepted':'rejected')
 }
 await run('correct reply',true,receipt(t.cid,t.text,true,[]))
 await run('wrong parent',false,receipt('7555944000000000005',t.text,true,[]))
 await run('no author badge',false,receipt(t.cid,t.text,false,[]))
 await run('different reply body',false,receipt(t.cid,'不同回复',true,[]))
 await run('old reply ID',false,receipt(t.cid,t.text,true,[id]))
 await run('two matches',false,receipt(t.cid,t.text,true,[],2))
 await p.setContent('<p>回复成功</p>')
 assert.equal(await Site.prototype.receipt(p,t,new Set()),'')
 console.log('PASS toast alone rejected')
 }finally{await browser.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
