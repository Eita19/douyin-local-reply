'use strict'
const $=q=>document.querySelector(q), main=$('#main'), dialog=$('dialog')
const icons={
 mark:'<path fill="currentColor" stroke="none" d="M7 4.5Q7 2 9.4 3.4L21 10Q23 12 21 14L9.4 20.6Q7 22 7 19.5Z"/><path stroke="#72efe4" stroke-width="2.6" d="M3 8v8"/>',
 video:'<rect x="3" y="4" width="18" height="16" rx="4"/><path d="M10 9l5 3-5 3Z"/>',
 reply:'<path d="M20 13v4a3 3 0 0 1-3 3H9l-5 2V7a3 3 0 0 1 3-3h6"/><path d="m18 3-3 3 3 3m-3-3h3q4 0 4 5M8 13h7"/>',
 comment:'<path d="M12 4H6a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3h3l3 3 3-3h3a3 3 0 0 0 3-3v-5M10 14l1-4 8-8 3 3-8 8Z"/>',
 queue:'<rect x="4" y="4" width="16" height="18" rx="3"/><path d="M9 2h6v4H9zm-1 9h1m3 0h4m-8 5h1m3 0h4"/>',
 account:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-9 16-9 16 0"/>',
 pause:'<circle cx="12" cy="12" r="9"/><path d="M10 9v6m4-6v6"/>',
 upload:'<path d="M12 16V3M7 8l5-5 5 5M4 14v5q0 2 2 2h12q2 0 2-2v-5"/>',
 magic:'<path d="m9 4 2.7 6 6 2.5-6 2.5L9 21l-2.5-6-5.7-2.5L6.5 10zM19 2v6m-3-3h6"/>'
}
const icon=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">'+icons[k]+'</svg>'
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const labels={video:'发布视频',reply:'回复留言',comment:'主动评论',queue:'任务队列',account:'账号连接'}
const form=k=>({kind:k,visibility:'private',ai:false,voice:'自然简洁，结合具体内容，少用套话'})
let forms={video:form('video'),reply:form('reply'),comment:form('comment')},view='video',filter='all',state,seq=0,toastTimer,painted=false
let pending=new Map(),sessionForms=new Map()
function toast(s){clearTimeout(toastTimer);$('#toast').textContent=s;$('#toast').hidden=false;toastTimer=setTimeout(()=>$('#toast').hidden=true,5100)}
function request(a,d={}){
 return new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject,profile:state?.profile,action:a});window.webkit.messageHandlers.desk.postMessage({a,d:{...d,profileKey:state?.profile||"main"},id})})
}
window.receive=m=>{
 if(m.fatal){$('#alert').hidden=false;$('#alert').textContent=m.fatal;return}
 if(m.state){
  const swapped=state?.profile&&m.state.profile&&state.profile!==m.state.profile
  if(swapped){
   sessionForms.set(state.profile,forms)
   forms=sessionForms.get(m.state.profile)||{video:form('video'),reply:form('reply'),comment:form('comment')}
   if(dialog.open)dialog.close()
   clearTimeout(toastTimer);$('#toast').hidden=true
   filter='all';view=m.state.continuous?.mode==='off'?'account':'reply'
  }
  if(state?.needsLogin&&!m.state.needsLogin){state=m.state;view='reply';if(painted)render();return}
  state=m.state;if(painted){if(swapped)render();else refresh()}return
 }
 const q=pending.get(m.id);if(!q)return;pending.delete(m.id)
 if(q.profile&&q.profile!==state?.profile&&!['profile','profileAdd'].includes(q.action)){
  if(q.action==='thumbnail')return q.resolve('')
  return q.reject(Error('账号已切换，请到原账号查看结果。'))
 }
 if(m.error)q.reject(Error(m.error));else q.resolve(m.result)
}
function ask(title,body,label,run){
 $('dialog h2').textContent=title;$('#modalBody').innerHTML=body
 $('#modalActions').innerHTML='<button id="cancelModal">返回</button><button class="primary" id="confirmModal">'+esc(label)+'</button>'
 $('#cancelModal').onclick=()=>dialog.close()
 $('#confirmModal').onclick=()=>{dialog.close();Promise.resolve().then(run).catch(e=>toast(e.message))}
 dialog.showModal()
}
const tag=(k,s,cls='')=>'<button class="'+cls+'" data-act="'+k+'">'+s+'</button>'
const field=(name,title,ph='',area=false,attrs='')=>'<label class="field"><span class="line"><b>'+title+'</b></span>'+(area?'<textarea rows="3"':'<input')+' id="'+name+'" placeholder="'+esc(ph)+'" '+attrs+'>'+(area?'</textarea>':'')+'</label>'
const badge=t=>'<span class="badge '+t.status+'">'+state.statuses[t.status]+'</span>'
const formatTime=x=>new Date(x).toLocaleString('zh-CN',{hour12:false,month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})
const basename=f=>f?.split(/[\\/]/).pop()||''
const nav=v=>{view=v;render();$('main').scrollTop=0}
function origin(t){
 if(!t.continuous)return ''
 if(t.policy==='direct-authorized')return 'Codex 补写'
 if(t.approved)return '手动确认'
 const label=state.continuous.models.find(m=>m.value===t.model)?.label
 return label||''
}
function continuousPanel(){
 const el=$('#monitor'),c=state.continuous
 if(!el||!c)return
 if(el.contains(document.activeElement)&&document.activeElement.tagName==='SELECT')return
 const select='<div class="replyPicker"><label for="localChoice">本地回复模型</label><select id="localChoice" aria-label="本地回复模型">'+c.models.map(m=>'<option '+(m.value===c.model?'selected ':'')+'value="'+esc(m.value)+'">'+esc(m.label)+'</option>').join('')+'</select><small>用于自动回复和手动起草</small></div>'
 const enabled=c.mode!=='off',active=enabled&&!c.hold&&!state.paused
 const status=!enabled?'已关闭':c.hold||state.paused?'已暂停':c.errors?'等候重查':!c.ownerAt?'正在核验':c.mode==='auto'?'自动回复中':'仅留草稿'
 const recent=state.jobs.filter(t=>t.continuous&&t.status==='done').sort((a,b)=>b.updated-a.updated).slice(0,4)
 const log='<div class="replyRows">'+(recent.length?'<h3>最近回复</h3>'+recent.map(t=>'<section><div class="autoLine"><small>'+(t.thread?'楼中楼 · ':'')+esc(t.parent)+'</small><span class="match">'+esc([origin(t),t.action,t.contextTurns?'参考 '+t.contextTurns+' 条前文':'',t.elapsedMs?'发现后 '+(t.elapsedMs/1000).toFixed(1)+' 秒':'',formatTime(t.updated)].filter(Boolean).join(' · '))+' · '+(t.echoOnly?'发送页显示，重开未核实':t.reopenedAt?'重开已核实':'发送页已显示')+'</span></div><p>'+esc(t.text)+'</p><small>'+esc(t.context?t.context.slice(0,45):'作品 '+t.url.split('/').pop())+'</small></section>').join(''):'')+'</div>'
 const next=active&&c.next?formatTime(c.next):'—'
 const last=c.checked?formatTime(c.checked):'尚未检查'
 const controls=(enabled&&!c.hold?tag('continuous:'+(c.mode==='auto'?'draft':'auto'),c.mode==='auto'?'改为逐条审核':'开启自动回复','mini')+tag('continuous:off','停止监听','mini'):(enabled?tag('continuous:off','停止监听','mini'):'')+tag('continuous:auto',enabled?'重新核验':'开启全天回复','mini primary'))
 el.innerHTML='<div class="autoTop"><span class="autoLamp '+(active&&!c.errors&&c.ownerAt?'lit':'')+'"></span><b>评论自动回复</b><span class="autoMode">'+esc(status)+'</span><div class="spacer"></div>'+controls+'</div>'+
  '<div class="autoTitle">'+esc(c.title)+'</div><div class="autoMeta">抖音号 '+esc(c.handle)+'　·　含一级评论和直接回复你的楼中楼</div><div class="signatureRow">当前 AI 署名 <strong>'+esc(c.useSignature===false?'不署名':c.signature)+'</strong><button class="primary" id="renameReply">修改 AI 署名</button></div>'+select+
  '<div class="autoStats"><div><b>'+esc(c.skipped??0)+'</b>已跳过</div><div><b>'+c.sent+'</b>累计已回复</div><div><b>'+c.waiting+'</b>待处理</div></div>'+
  '<div class="autoLine"><span>上次核对 '+esc(last)+'</span><span>下次核对 '+esc(next)+'</span></div>'+
  '<p class="autoNote">'+esc(c.note)+'</p>'+(c.lastSkip?'<p class="autoNote">最近跳过原因　'+esc(c.lastSkip)+'</p>':'')+'<div class="autoLine">'+(c.mode==='auto'?'逐条自动回复。隐私及敏感请求只礼貌婉拒。':c.mode==='draft'?'当前只生成草稿。':'已停止自动回复。')+tag('nav:queue','全部记录','link mini')+'</div>'+log
 $('#renameReply').onclick=()=>{
  ask('修改 AI 署名', '<p>仅影响 '+esc(c.handle)+' 以后的自动回复。</p><div class="signModes"><label><input type="radio" name="signMode" id="signOn">使用署名</label><label><input type="radio" name="signMode" id="signOff">不署名</label></div><p id="signPreview"></p>'+field('replyName','署名','输入称呼',false,'maxlength="12"'),'保存',async()=>{
   await request('signature',{enabled:$('#signOn').checked,name:$('#replyName').value})
   toast('当前账号的回复署名已保存')
  })
  const input=$('#replyName'),on=$('#signOn'),off=$('#signOff')
  input.value=c.signature
  on.checked=c.useSignature!==false;off.checked=!on.checked
  const update=()=>{
   input.disabled=off.checked
   $('#signPreview').textContent='示例　'+(off.checked?'':(input.value.trim()||'称呼')+'：')+'谢谢鼓励！'
  }
  on.onchange=off.onchange=input.oninput=update
  update()
 }
 const change=$('#localChoice')
 change.onchange=async()=>{
  const selected=change.value;change.blur()
  try{await request('replyModel',{model:selected});toast('本机回复模型已切换')}
  catch(e){toast(e.message);continuousPanel()}
 }
}


function refresh(){
 if(state.needsLogin)return
 const picker=$('#profile')
 if(document.activeElement!==picker){
  const data=state.accounts||[{key:'main',handle:state.continuous?.handle||'主账号'}]
  picker.innerHTML=data.map(p=>'<option value="'+esc(p.key)+'" '+(state.profile===p.key?'selected':'')+'>'+esc(p.handle)+(data.length>1&&p.key!==state.profile?' · '+esc(p.status):'')+'</option>').join('')
 }
 continuousPanel()
 const count=state.jobs.filter(t=>['review','hold','unknown'].includes(t.status)).length
 $('#nav').innerHTML=Object.keys(labels).map(k=>(k==='queue'?'<hr>':'')+tag('nav:'+k,icon(k)+labels[k]+(k==='queue'&&count?'<em>'+count+'</em>':''),view===k?'active':'')).join('')
 const monitor=state.continuous
 const on=monitor?.mode==='auto'
 $('#autoReply').setAttribute('aria-checked',String(on))
 $('#autoHint').textContent=!on?(monitor?.mode==='draft'?'逐条审核':'已关闭'):monitor.hold||state.paused?'已暂停':monitor.errors?'等候重查':!monitor.ownerAt?'正在核验账号':(monitor.useSignature===false?'不署名':monitor.signature)+' · 无需审核'
 $('#review').setAttribute('aria-checked',String(state.review))
 $('#reviewHint').textContent=state.review?'发视频及手动任务需确认':'不影响上方的评论开关'
 $('#stop').innerHTML=icon(state.paused?'video':'pause')+(state.paused?'恢复运行':state.accounts?.length>1?'暂停当前账号':'全部暂停')
 $('#stop').className='stop'+(state.paused?' paused':'')
 const ok=!!state.connections[view==='video'?'video':'user']
 const conn=Object.values(state.connections).filter(Boolean).length
 $('#connection').innerHTML='<i class="'+((forms[view]?ok:conn)?'online':'')+'"></i>'+(state.busy?'正在处理…':forms[view]?(ok?'网页已连接':'连接抖音账号'):conn+' / 2 已连接')+'<span class="chev">›</span>'
 $('#alert').hidden=!state.paused;$('#alert').textContent='队列已暂停 · '+state.reason
 const follow=$('#watchInfo')
 if(follow){
  const c=state.continuous
  const brief=c&&c.mode!=='off'&&view!=='reply'
  follow.hidden=!state.watch&&!brief
  follow.innerHTML=state.watch?'正在等候 1 条新留言 · '+esc(formatTime(state.watch.expires))+' 结束 '+tag('unwatch','结束监听','mini'):brief?'<span class="autoLine"><span>全天回复 · '+(c.hold||state.paused?'已暂停':c.errors?'等候重查':!c.ownerAt?'正在核验':c.mode==='auto'?'运行中':'逐条审核')+'　'+esc(c.note)+'</span>'+tag('nav:reply','查看设置','mini')+'</span>':''
 }
 if(view==='queue')queue()
 if(view==='account')account()
 if(forms[view]){
  const go=$('#go')
  if(go){go.disabled=state.busy;go.textContent=!state.review&&ok&&!state.paused?($('#time')?.value?'加入定时执行':view==='video'?'立即发布':'立即发送'):'加入审核'}
  if($('#gate'))$('#gate').textContent=state.review?'先保存在本机，审核通过后才提交':!ok||state.paused?'未连接或已暂停，将转入人工审核':'审核已关闭，点击即授权本条任务'
  if($('#model'))$('#model').textContent=state.model?'本地 AI 起草':'使用本机模型'
 }
}
function render(){
 document.body.classList.toggle('firstLogin',!!state.needsLogin)
 if(state.needsLogin){
  $('h1').textContent='连接抖音账号'
  main.innerHTML='<section class="card welcome"><h2>登录后自动识别账号</h2><p>在专用 Chrome 窗口完成抖音登录，无需填写抖音号。</p><button class="primary" id="loginMain">登录抖音</button><p class="hint">自动回复默认关闭，登录后可设置 AI 署名。</p></section>'
  const btn=$('#loginMain')
  btn.onclick=async()=>{
   btn.disabled=true;btn.textContent='等待登录…'
   try{const next=await request('loginMain');if(state.needsLogin){state=next;view='reply';render()}}
   catch(err){toast(err.message);btn.disabled=false;btn.textContent='重新登录'}
  }
  return
 }
 $('h1').textContent=labels[view]
 if(forms[view])compose()
 refresh()
}
const wave='<svg class="pattern" viewBox="0 0 250 400" preserveAspectRatio="xMidYMid slice" fill="none">'+Array.from({length:34},(_,i)=>'<path d="M-12 '+(210+i*4)+' C 50 '+(200-i*3)+' 90 '+(55+i*6)+' 145 '+(165+i*3)+' S 220 '+(230-i*4)+' 276 '+(110+i*5)+'" stroke="'+(i<17?'#83cfd7':'#fa8c9e')+'" opacity=".49" stroke-width="1.1"/>').join('')+'<circle cx="126" cy="180" r="28" fill="#ffffff19" stroke="#ffffff90"/><path d="m120 168 18 12-18 12z" fill="white"/></svg>'
function compose(){
 const d=forms[view],v=view==='video',r=view==='reply'
 const upload='<button data-act="file" class="file"><span class="upload">'+icon('upload')+'</span><div><b id="filename">'+esc(basename(d.file)||'选择要发布的视频')+'</b><small>MP4、MOV 或 M4V · 读取本机文件</small></div></button>'
 const address=field('url',r?'我的作品链接':'目标视频链接','粘贴抖音分享内容、链接或作品 ID')+'<div class="line tall"><small>'+(r?'只读取当前页可见的评论':'只处理你指定的这一条视频')+'</small>'+tag('inspect',r?'读取评论':'读取作品标题','mini')+(r&&state.continuous?.mode==='off'?tag('watch','等候一条新留言','mini'):'')+'</div><div id="messages"></div>'
 const prompt='<div class="field"><div class="line"><b>'+(v?'视频要点':r?'作品背景':'作品细节')+' <span class="hint">· 选填</span></b>'+tag('generate',icon('magic')+'<span id="model">本地 AI 起草</span>','soft')+'</div><input id="context" maxlength="750" placeholder="'+(v?'描述画面或主题，生成标题和简介':'提供具体内容，帮助本地模型起草')+'"></div>'
 const preview='<div class="card preview"><div class="poster">'+wave+'<img id="thumb" alt="" hidden><span id="pLabel" class="pLabel"></span><div class="caption" id="pvTitle"></div><div class="desc" id="pvText"></div></div><div class="line tall">'+tag('cover','选择封面','mini')+'<button data-act="uncover" id="uncover" class="link mini">移除</button></div><small class="hint cut" id="coverName"></small><div class="notice">预览仅供排版参考。未选封面时由抖音生成。</div></div>'
 const voice='<details class="tall"><summary class="sub">起草风格与隐私</summary>'+field('voice','表达风格','简洁、友好')+'<p class="hint tall">Ollama 只在本机处理你填入的文字，不会把视频、账号或评论发送给外部模型。请核对起草内容。</p></details>'
 const timing='<div class="field grow"><div class="line"><b>执行时间</b><button class="link mini" data-act="now" id="timing">'+(d.time?'改为立即':'设置时间')+'</button></div><button class="reset" id="timeMode" data-act="now" '+(d.time?'hidden':'')+'>立即执行</button><input '+(d.time?'':'hidden')+' type="datetime-local" aria-label="执行时间" id="time"></div>'
 const vis='<div class="field grow"><div class="line"><b style="line-height:23px">谁可以看</b></div><select id="visibility" aria-label="谁可以看"><option value="private">仅自己可见</option><option value="public">公开</option></select></div>'
 main.innerHTML='<div class="'+(v?'publish':'wide')+'">'+(r?'<section id="monitor" class="card"></section><details class="manual card" '+(d.url||d.parent||d.text?'open':'')+'><summary>手动回复一条留言</summary>':'')+'<div class="card">'+(v?upload:address)+(r?'<div class="line"><div class="grow">'+field('author','留言人昵称','完整昵称')+'</div></div>'+field('parent','原评论','粘贴原评论全文，或从上方选择'):'')+prompt+
 (v?field('title','作品标题','最多 30 字',false,'maxlength="30"'):'')+field('text',v?'视频简介与话题':r?'回复内容':'评论内容',v?'写下作品简介，添加 #话题':'输入要发送的文字',true,'maxlength="'+(v?1000:200)+'"')+
 (v?'<label class="check"><input type="checkbox" id="ai">声明「内容由 AI 生成」</label>':'')+'<div class="line" style="align-items:end">'+(v?vis:'')+timing+'</div><small id="timeHint" class="hint">定时任务需要 Mac 保持唤醒，应用保持运行。</small>'+voice+
 '<div class="footer"><div class="hint grow" id="gate"></div>'+tag('smart','AI 起草并入队','mini')+'<button id="go"  data-act="enqueue" class="primary"></button></div></div>'+(v?preview:r?'</details>':'')+'</div>'
 for(const el of main.querySelectorAll('input,textarea,select')){
  if(el.type==='checkbox')el.checked=!!d[el.id];else el.value=d[el.id]||''
  el.oninput=()=>{
   d[el.id]=el.type==='checkbox'?el.checked:el.value
   if(el.id==='time')d.due=el.value?new Date(el.value).valueOf():0
   if(['parent','author','url'].includes(el.id))d.cid=''
   if(el.id==='url'){$('#messages').innerHTML='';d.list=[]}
   if(v)previewUpdate()
   if(el.id==='time')refresh()
  }
 }
 if(v){previewUpdate();thumbnail(d)}
 if(r&&d.list)comments(d)
}
async function thumbnail(d){
 const file=d.cover||d.file
 if(!file){$('#thumb').hidden=true;return}
 const im=await request('thumbnail',{file})
 if(view!=='video'||forms.video!==d||file!==(d.cover||d.file)||!$('#thumb'))return
 $('#thumb').hidden=!im;if(im)$('#thumb').src='data:image/jpeg;base64,'+im
}
function previewUpdate(){
 const d=forms.video
 $('#pvTitle').textContent=d.title||'标题预览';$('#pvText').textContent=d.text||'在左侧填写视频简介'
 $('#pLabel').textContent=d.visibility==='public'?'公开':'仅自己可见'
 $('#filename').textContent=basename(d.file)||'选择要发布的视频'
 $('#coverName').textContent=basename(d.cover);$('#uncover').hidden=!d.cover
}
function comments(d){
 $('#messages').innerHTML=d.list.map((x,i)=>tag('select:'+i,'<b>'+esc(x.author)+'</b>　'+esc(x.parent))).join('')||'<p class="hint">当前没有可识别的留言。</p>'
}
function detail(t){return '<div class="detail">'+(t.kind==='video'?'<small>视频</small>'+esc(t.file)+'<small>标题</small>'+esc(t.title)+'<small>封面 / 可见范围 / AI 声明</small>'+esc(basename(t.cover)||'自动')+' · '+(t.visibility==='public'?'公开':'仅自己可见')+' · '+(t.ai?'声明 AI 生成':'不添加声明'):'<small>目标视频</small>'+esc(t.url)+(t.kind==='reply'?'<small>回复 '+esc(t.author)+'</small>'+esc(t.parent):''))+'<small>正文</small>'+esc(t.text||'无')+'<small>执行时间</small>'+(t.due?esc(new Date(t.due).toLocaleString()):'立即')+'</div>'}
function queue(){
 const jobs=state.jobs.filter(t=>filter==='all'||(filter==='todo'?['review','hold','unknown','planned','busy','sending'].includes(t.status):['done','manual','cancel','skipped'].includes(t.status)))
 main.innerHTML='<div class="sections">'+[['all','全部'],['todo','待处理'],['history','记录']].map(([k,t])=>tag('filter:'+k,t,filter===k?'active':'')).join('')+'</div>'+
 (jobs.length?jobs.map(t=>{
 const editable=['review','hold'].includes(t.status)
 return '<div class="listItem"><div class="line left">'+badge(t)+'<b>'+(t.continuous?esc(['全天回复',origin(t)].filter(Boolean).join(' · ')):labels[t.kind])+'</b><span class="meta">'+formatTime(t.created)+'</span><div class="spacer"></div>'+tag('read:'+t.id,'详情','link')+'</div><p class="detail">'+esc(t.status==='skipped'?'已自动跳过':t.needsEdit?'回复 '+t.author+' · '+t.parent:t.title||t.text)+'</p><p class="hint">'+(t.due?'计划 '+formatTime(t.due)+' · ':'')+esc(t.note)+'</p><div class="buttons right">'+(editable?tag('edit:'+t.id,'编辑','mini'):'')+(editable||t.status==='planned'?tag('cancel:'+t.id,'撤销','mini'):'')+(editable&&!t.needsEdit?tag('approve:'+t.id,'审核任务','primary mini'):'')+(t.status==='unknown'?tag('resolve:'+t.id,'核对结果','primary mini'):'')+(t.status==='cancel'?tag('delete:'+t.id,'删除记录','link mini'):'')+'</div></div>'
 }).join(''):'<div class="card empty tall">'+icon('queue')+'<h2>这里还没有任务</h2><p class="sub">新建视频、回复或评论后，在这里查看进度。</p></div>')
}
function account(){
 main.innerHTML='<div class="wide"><div class="card"><h2>抖音网页</h2><p class="sub tall">使用独立的 Chrome 窗口。打开后请在官方页面登录，核对账号，再回到这里点「核验」。两个网页可能共享登录状态，需要分别核验。</p>'+
 [['video','创作者中心','上传视频、设置封面和发布'],['user','抖音网页','读取作品、回复留言和主动评论']].map(([k,l,info])=>'<div class="acc"><span class="dot '+(state.connections[k]?'online':'')+'"></span><div class="grow"><h3>'+l+'</h3><p class="hint">'+info+'</p></div>'+tag('open:'+k,'打开网页')+tag('verify:'+k,state.connections[k]?'已连接':'核验',state.connections[k]?'':'primary')+'</div>').join('')+
 '</div><div class="card"><h2>运行设置</h2><div class="acc"><span class="dot '+(state.model?'online':'')+'"></span><div><b>本地文案模型</b><p class="sub">'+esc(state.model||'点击起草时尝试启动 Ollama')+'</p></div></div><div class="notice">关闭窗口只会隐藏应用。退出窗口后，本机后台仍会处理已授权任务。停止回复请关闭评论自动回复；暂停全部任务请点暂停当前账号。网页验证失败、发送结果不明时当前账号的队列会暂停。<br><br>本应用独立开发，网页自动化可能受到平台限制。只处理你指定的作品，不采集登录凭据。建议保留人工审核，不批量发布重复内容。需要退出账号时请在专用网页操作。</div></div></div>'
}
async function act(action){
 const [a,id]=action.split(':'),d=forms[view],t=state.jobs.find(j=>j.id===id)
 if(a==='continuous'){
  const set=async()=>{await request('continuous',{mode:id});if(view==='reply')render()}
  if(id==='auto')ask('为整个账号开启全天回复？','<strong>'+esc(state.continuous.title)+'</strong><p>仅限抖音号 '+esc(state.continuous.handle)+'。在互动通知中查找所有作品的新增评论。只回复本人作品下能确认的一级评论和直接回复你的楼中楼，不补发历史评论。本地模型按留言写回复，再独立复核。使用作品信息和同一观众在本串最近四条安全对话。'+(state.continuous.useSignature===false?'不署名':'以'+esc(state.continuous.signature)+'署名')+'，直接发到原评论下。敏感请求隔离原文，只礼貌婉拒。</p><p class="notice">此开关独立于人工审核。重开应用后继续监听，退出窗口后后台继续运行，睡眠时停止。网页自动操作仍有账号风险，遇验证即暂停。</p>','开启全天回复',set)
  else await set()
  return
 }
 if(a==='nav'){nav(id);return}
 if(a==='filter'){filter=id;queue();return}
 if(a==='file'||a==='cover'){
  const file=await request('pick',{type:a})
  if(file){d[a]=file;previewUpdate();await thumbnail(d)}return
 }
 if(a==='uncover'){d.cover='';previewUpdate();await thumbnail(d);return}
 if(a==='now'){
   const elem=$('#time')
   elem.hidden=!elem.hidden;$('#timeMode').hidden=!elem.hidden
   if(elem.hidden){elem.value='';elem.oninput()}
   else elem.focus()
   $('#timing').textContent=elem.hidden?'设置时间':'改为立即';return
 }
 if(a==='generate'){
  const snap={...d,list:undefined}
  toast('正在用本机模型起草，首次载入可能稍慢。')
  const out=await request('ai',snap)
  if(d.text!==snap.text||d.title!==snap.title||d.url!==snap.url||d.parent!==snap.parent||d.context!==snap.context){toast('内容已变化，保留你的修改。');return}
  d.text=out.text;if(out.title)d.title=out.title
  if(view===d.kind){$('#text').value=d.text;if(out.title){$('#title').value=d.title;previewUpdate()}}
  toast('已生成草稿，请核对事实和语气。');return
 }
 if(a==='inspect'){
  const url=d.url, res=await request('inspect',{...d,list:undefined})
  if(url!==d.url)return
  d.url=res.url;d.context=res.title;d.list=res.list
  if(view===d.kind)render()
  toast(d.kind==='reply'?'读取到 '+res.list.length+' 条可见留言。':'已读取作品标题。');return
 }
 if(a==='select'){
  const x=d.list[Number(id)];d.parent=x.parent;d.author=x.author;d.cid=x.id;d.text=''
  $('#author').value=x.author;$('#parent').value=x.parent;$('#text').value='';$('#messages').innerHTML='';return
 }
 if(a==='unwatch'){await request('unwatch');return}
 if(a==='watch'){
  ask('等候一条新留言','仅用于你自己的作品。保持这条作品的评论页打开，助手只观察网页自然加载的留言，不刷新网页。30 分钟内遇到第一条能确认编号、时间且没有回复标记的新留言，就用本地模型起草，然后停止。<p class="notice">'+(state.review?'草稿会进入人工审核。':'审核已关闭。新回复将直接提交，敏感内容转交审核。')+'</p>',state.review?'开始等候':'授权回复一条',async()=>{await request('watch',{...d,list:undefined});toast('已开始等候，保留专用评论页。')});return
 }
 if(a==='smart'){
  if(!$('#time').hidden&&!d.due)throw Error('请设置执行时间。')
  if(d.kind==='video'&&!d.file)throw Error('请先选择视频。')
  if(d.kind!=='video'&&!d.url)throw Error('请填写目标链接。')
  ask('本地 AI 起草并入队',esc(d.kind==='video'?basename(d.file):d.url)+'<div class="notice">'+(state.review?'根据作品信息重新起草，结果将加入待审核列表。':'审核已关闭。将重新生成文案并按指定时间直接提交，敏感内容会转入审核。')+'</div>'+detail(d),state.review?'生成待审任务':'授权生成并执行',async()=>{
   toast('正在本机起草，生成后自动加入队列。')
   const item=await request('smart',{...d,list:undefined})
   forms[d.kind]=form(d.kind);filter='todo';nav('queue');toast(item.status==='review'?'已起草，等待审核。':'任务已安排。')
  });return
 }
 if(a==='enqueue'){
  if(d.kind==='video'&&!d.file)throw Error('请先选择视频。')
  if(!$('#time').hidden&&!d.due)throw Error('请选择定时日期和时间，或改为立即。')
  const item=await request('add',{...d,list:undefined})
  forms[d.kind]=form(d.kind);filter='todo';nav('queue');toast(item.status==='review'?'已保存，等待审核。':'任务已安排。');return
 }
 if(a==='open'||a==='verify'){toast(await request(a,{kind:id}));return}
 if(a==='read'){ask(labels[t.kind],detail(t),'知道了',()=>{});return}
 if(a==='approve'){
  ask('确认'+labels[t.kind]+'？',detail(t)+'<div class="notice">将使用专用网页中已登录的抖音账号。请确认账号、内容和时间。</div>',t.due?'确认定时执行':'确认并提交',()=>request('approve',{id}));return
 }
 if(a==='resolve'){
  ask('核对这条任务',detail(t)+'<p class="notice">请先在抖音中检查结果。核实未提交后，才可以重新建任务。</p>','已提交',()=>request('resolve',{id,sent:true}))
  $('#modalActions').insertAdjacentHTML('afterbegin','<button id="missed">确认未提交</button>')
  $('#missed').onclick=async()=>{dialog.close();await request('resolve',{id,sent:false})};return
 }
 if(a==='edit'){
  ask('将任务退回编辑？','原任务将撤销，并替换当前同类编辑区中的内容。','退回编辑',async()=>{
   await request('cancel',{id})
   const d=form(t.kind)
   for(const k of ['cover','file','title','visibility','ai','url','parent','author','text','context','voice','cid'])d[k]=t[k]
   if(t.needsEdit)d.text=''
   forms[t.kind]=d;nav(t.kind)
  });return
 }
 if(['cancel','delete'].includes(a))await request(a,{id})
}
document.addEventListener('click',e=>{
 const target=e.target.closest('button[data-act]')
 if(!target||!state)return
 const key=target.dataset.act
 if(state.busy&&!/^(nav|read|filter|cancel|delete|continuous):/.test(key)){toast('正在处理，请稍候。');return}
 act(key).catch(e=>toast(e.message))
})
$('#mark').innerHTML=icon('mark')
$('#connection').onclick=()=>nav('account')
$('#review').onclick=()=>{
 if(!state)return
 if(state.review)ask('关闭人工审核？','<p>网页已连接时，点击「立即发布」「立即发送」或「加入定时执行」后，新任务无需再次确认。已加入审核的任务不会自动执行。</p><p class="notice">网页自动化有账号风险。遇到验证或回执不明会停止。重开应用时将恢复审核。</p>','关闭审核',()=>request('review',{value:false}))
 else request('review',{value:true}).catch(e=>toast(e.message))
}
$('#profile').onchange=async ev=>{
 const key=ev.target.value;ev.target.blur()
 try{await request('profile',{key})}catch(e){toast(e.message);refresh()}
}
$('#addProfile').onclick=async()=>{
 const btn=$('#addProfile')
 btn.disabled=true
 toast('请在专用窗口登录，登录后自动识别账号')
 try{
  await request('profileAdd')
  toast('账号已识别，按需开启评论自动回复')
 }catch(e){toast(e.message)}
 finally{btn.disabled=false}
}
$('#autoReply').onclick=async()=>{
 if(!state?.continuous)return
 const mode=state.continuous.mode==='auto'?'off':'auto'
 try{await request('continuous',{mode});if(view==='reply')render();toast(mode==='auto'?'已开启全账号评论自动回复':'已停止全账号评论自动回复')}
 catch(e){toast(e.message)}
}
$('#stop').onclick=()=>state&&request(state.paused?'resume':'pause').catch(e=>toast(e.message))
request('state').then(s=>{state=s;painted=true;if(location.hash==='#connect')view='account';else if(s.continuous?.mode!=='off'&&s.continuous)view='reply';render()}).catch(e=>toast(e.message))
