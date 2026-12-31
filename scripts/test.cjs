'use strict'
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process')
const d=fs.mkdtempSync(path.join(os.tmpdir(),'dy-tests-'))
try{
 for(const t of ['first-login','accounts','login-id','continuous','worker','decline','privacy','scale','threads','inline','dual','receipt-negative','forms','profiles-ui','run','lifecycle']){
  if(process.platform==='win32'&&t==='lifecycle')continue
  console.log('TEST',t)
  const env={...process.env,DY_TEST_FIXTURE:'1',DY_TEST_ROOT:d,DY_LOCAL_MODEL:'0'}
  for(const k of ['DY_STICKER','DY_PRIVATE','DY_CHOOSE','DY_SCREEN','DY_MULTI_SCREEN','DY_WRONG_ID','DY_ECHO_ONLY'])delete env[k]
  const result=spawnSync(process.execPath,[path.join(__dirname,'../tests',t+'.cjs')],{env,stdio:'inherit',timeout:150000})
  if(result.status!==0){process.exitCode=1;break}
 }
}finally{fs.rmSync(d,{recursive:true,force:true})}
