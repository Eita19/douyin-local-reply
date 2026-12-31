'use strict'
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const root=(process.argv.includes('--self-test')&&process.argv.includes('--desktop')&&process.env.DY_SELF_TEST_ROOT)||defaultRoot()
function defaultRoot(){return process.platform==='win32'?path.join(process.env.LOCALAPPDATA||path.join(os.homedir(),'AppData','Local'),'DouyinLocalReply'):path.join(os.homedir(),'Library','Application Support','DouyinLocalReply')}
const file=path.join(root,'settings.json')
const fixture=process.env.DY_TEST_FIXTURE==='1'||!fs.existsSync(file)
const cfg=fixture?{handle:'demo_owner'}:JSON.parse(fs.readFileSync(file,'utf8'))
if(cfg.handle!==''&&!/^[\w.-]{2,40}$/.test(cfg.handle))throw Error('无效的抖音号')
const pins=Object.fromEntries(Object.entries(cfg.pins||{}).filter(([,d])=>/^[a-f0-9]{64}$/.test(d)))
module.exports={root,fixture,handle:cfg.handle,model:cfg.model,ollama:cfg.ollama||'/usr/local/bin/ollama',pins}
