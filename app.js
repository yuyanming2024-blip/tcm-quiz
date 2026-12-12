/* 知学题库 · 中医综合 · GitHub Pages 纯静态版；题库与配置为公开资源，入口仅为轻量访问提醒。 */
(() => {
'use strict';
const TYPES=['A1','A2','B1','A3','A4','X','简答','论述','病例分析'];
const TYPE_NAMES={A1:'A1 型 · 单句型',A2:'A2 型 · 病例摘要型',B1:'B1 型 · 配伍题',A3:'A3 型 · 病例组型',A4:'A4 型 · 病例串型',X:'X 型 · 多项选择',简答:'简答题',论述:'论述题',病例分析:'病例分析题'};
const VOLUMES=['上篇','中篇','下篇'];
const THEMES=[['mist','雾蓝','#e8f1ff','#5375c9'],['apricot','奶油杏','#fff0da','#ae7146'],['lavender','薰衣草','#f1eaff','#8066b6'],['coral','珊瑚粉','#ffeaf0','#bf6d86'],['midnight','深夜蓝','#26334e','#9bb8ff']];
const NAV=[['home','⌂','首页'],['start','✎','开始刷题'],['resume','↻','继续练习'],['library','▦','题库目录'],['wrong','✕','错题本'],['favorites','☆','收藏夹'],['review','◴','间隔复习'],['stats','▥','学习统计'],['settings','⚙','设置与备份']];
const CONFIG=window.ZHIXUE_CONFIG||{};
const OFFLINE=!!window.ZHIXUE_OFFLINE_BANK;
const PASS_FILE=CONFIG.PASSWORD_FILE||'password.txt';
const NOTICE_FILE=CONFIG.ANNOUNCEMENT_FILE||'announcement.txt';
const BANK_FILE=CONFIG.BANK_FILE||'bank.json';
const TOKEN_KEY='zhixue-tcm-gh-session-v1';
const STORAGE_KEY='zhixue-tcm-v5-progress';
const DB_NAME='zhixue-tcm-2026-storage';
const DB_STORE='items';
let bank=null, all=[], byId=new Map(), db=null, state=null, currentTab='home', navOpen=false;
let token=OFFLINE?'offline':(sessionStorage.getItem(TOKEN_KEY)||'');
let passwordHash='', passwordReady=false, filesReady=false, refreshing=null, lastSettingsError='';
let announcement={title:'题库公告',body:OFFLINE?'离线版已就绪，可直接开始练习。':'正在读取公告…',updatedAt:''};
let lastAnnounce=''; let autoAdvance=null; let draft={};let textFilter='';let toastTimer=null;
const $=(sel,root=document)=>root.querySelector(sel);
const esc=(x)=>String(x??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const nd=(n)=>Number(n||0).toLocaleString('zh-CN');
const pct=(x,n)=>n?`${Math.round(100*x/n)}%`:'—';
const letter=i=>String.fromCharCode(65+i);
const truthy=x=>x===true;
const now=()=>Date.now();
function initialState(){return {version:5,updatedAt:0,theme:'mist',shuffle:true,autoNext:true,favorites:{},notes:{},sessions:[],currentId:null,activeTab:'home'};}
function toast(s){const el=$('#toast');el.textContent=s;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2400);}
function errorMessage(err){return err?.message||'操作未完成，请重试';}
function openDB(){return new Promise(resolve=>{if(!('indexedDB'in window))return resolve(null);const req=indexedDB.open(DB_NAME,1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(DB_STORE))req.result.createObjectStore(DB_STORE);};req.onsuccess=()=>resolve(req.result);req.onerror=()=>resolve(null);});}
function dbGet(){return new Promise(resolve=>{if(!db)return resolve(null);try{let tx=db.transaction(DB_STORE,'readonly');const req=tx.objectStore(DB_STORE).get('state');req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>resolve(null);}catch{resolve(null);}});}
function dbPut(obj){if(!db)return;try{const tx=db.transaction(DB_STORE,'readwrite');tx.objectStore(DB_STORE).put(obj,'state');}catch{}}
function normalizeState(x){if(!x||x.version!==5||!Array.isArray(x.sessions))return initialState();let d={...initialState(),...x};d.favorites=d.favorites||{};d.notes=d.notes||{};return d;}
async function loadProgress(){db=await openDB();let a=null;try{a=JSON.parse(localStorage.getItem(STORAGE_KEY)||'null')}catch{}let b=await dbGet();state=normalizeState((b?.updatedAt||0)>(a?.updatedAt||0)?b:a);applyTheme();}
function persist(){if(!state)return;state.updatedAt=now();try{localStorage.setItem(STORAGE_KEY,JSON.stringify(state));}catch{ /* Browser storage limits; IndexedDB still persists. */ }dbPut(state);}
function applyTheme(){document.documentElement.dataset.theme=state?.theme||'mist';}
function session(){return state?.sessions.find(s=>s.id===state.currentId)||null;}
function qCurrent(){const s=session();return s?byId.get(s.ids[s.index]):null;}
function recordedAnswer(a){return a&&typeof a.correct==='boolean';}
function sessionMetrics(s){const entries=Object.values(s?.answers||{}).filter(recordedAnswer);let c=entries.filter(x=>x.correct).length;return {correct:c,wrong:entries.length-c,answered:entries.length,total:s?.ids?.length||0,rate:pct(c,entries.length)};}
function allRecords(){const list=[];for(const s of state?.sessions||[])for(const [id,a] of Object.entries(s.answers||{}))if(recordedAnswer(a))list.push({id,correct:a.correct,at:a.time||s.createdAt,sessionId:s.id});return list;}
function globalMetrics(){const rec=allRecords();let c=rec.filter(x=>x.correct).length;let by={};for(const r of rec)if(!by[r.id]||by[r.id].at<r.at)by[r.id]=r;const wrong=Object.keys(by).filter(id=>!by[id].correct);return {attempts:rec.length,correct:c,wrong:rec.length-c,rate:pct(c,rec.length),unique:Object.keys(by).length,wrongIds:wrong,latest:by};}
function wrongIds(){return globalMetrics().wrongIds.filter(x=>byId.has(x));}
function reviewIds(){const m=globalMetrics();return all.filter(q=>{const v=m.latest[q.id];if(!v)return false;const age=(now()-v.at)/(86400000);return !v.correct&&age>=0.5 || (v.correct&&age>=7);}).map(q=>q.id);}
function totalType(t,v='all'){return all.filter(q=>(v==='all'||q.volume===v)&&q.type===t).length;}
function setView(tab){cancelAuto();if(tab==='resume'){if(!session()){toast('还没有可继续的练习');tab='start';}else tab='quiz';}currentTab=tab;state.activeTab=tab;persist();render();closeMenu();window.scrollTo({top:0,behavior:'instant'});}
function render(){if($('#app').hidden)return;renderNav();renderMobile();renderToolbar();const main=$('#main-view');const f={home:renderHome,start:renderStart,quiz:renderQuiz,library:renderLibrary,wrong:()=>renderList('wrong'),favorites:()=>renderList('favorites'),review:()=>renderList('review'),stats:renderStats,settings:renderSettings}[currentTab]||renderHome;main.innerHTML=f();}
function renderNav(){const s=session();$('#sidebar').innerHTML=`<div class="sidebar-heading">学习中心</div>${NAV.map(([id,ico,title])=>`<button class="nav-item ${currentTab===id||(currentTab==='quiz'&&id==='resume')?'active':''}" data-action="view" data-view="${id}"><span class="nav-ico">${ico}</span><span>${title}</span>${id==='resume'&&s?'<span class="pill accent">进行中</span>':''}</button>`).join('')}<div class="sidebar-footer">中医综合 · ${nd(all.length)} 道题<br>学习进度保存在当前浏览器。<br>${OFFLINE?'本地离线模式':'GitHub Pages · 静态口令入口'}<div style="margin-top:12px"><button class="btn small" data-action="signout">${OFFLINE?'返回首页':'退出登录'}</button></div></div>`;$('#sidebar').classList.toggle('open',navOpen);$('#backdrop').classList.toggle('open',navOpen);}
function renderMobile(){let tabs=[['home','⌂','首页'],['start','✎','刷题'],['library','▦','题库'],['wrong','✕','错题'],['menu','☰','全部']];$('#mobile-tabs').innerHTML=tabs.map(([id,ico,text])=>`<button class="mobile-tab ${currentTab===id?'active':''}" data-action="${id==='menu'?'toggle-menu':'view'}" ${id==='menu'?'':`data-view="${id}"`}><span>${ico}</span>${text}</button>`).join('');}
function renderToolbar(){const s=session(),m=s?sessionMetrics(s):null;$('#toolbar-live').innerHTML=m&&currentTab==='quiz'?`本次正确率 <b>${m.rate}</b> <span class="hide-sm">· ${m.answered}/${m.total} 已答</span>`:`题库 <b>${nd(all.length)}</b> 题`;}
function titleHTML(title,sub,actions=''){return `<div class="view-header"><div><h1 class="view-title">${title}</h1><p class="view-sub">${sub}</p></div>${actions?`<div class="inline">${actions}</div>`:''}</div>`;}
function statCard(label,value,sub=''){return `<div class="card metric"><div class="label">${label}</div><div class="value num">${value}</div>${sub?`<div class="sub">${sub}</div>`:''}</div>`;}
function renderHome(){const m=globalMetrics(),s=session(),sM=sessionMetrics(s);return `<div class="content-stack">
${titleHTML('学习首页','中医综合 · 上篇 / 中篇 / 下篇')}
<section class="card hero-card"><div><div class="eyebrow">ZHIXUE · TCM</div><h2>今天也继续积累一点点。</h2><p>按题型练习、随机排列选项，答对可自动跳过，答错留下查看解析。</p><div class="action-row"><button class="btn primary" data-action="view" data-view="start">开始新的练习 →</button>${s?'<button class="btn" data-action="view" data-view="resume">继续上次练习</button>':''}</div></div><div class="hero-symbol">📚</div></section>
<section class="stats-grid">${statCard('题目总量',nd(all.length),'上 · 中 · 下三篇')}${statCard('累计练习',nd(m.attempts),'次有效作答')}${statCard('累计正确率',m.rate,'正确 '+nd(m.correct)+' 次')}${statCard('待复习错题',nd(m.wrongIds.length),'以最近作答为准')}</section>
<section class="card panel"><div class="between"><h2 style="margin:0">${esc(announcement.title||'题库公告')}</h2><span class="pill">${OFFLINE?'本地公告':'GitHub 自动读取'}</span></div><div class="notice-box" style="margin-top:14px">${esc(announcement.body||'暂无公告')}</div>${announcement.updatedAt?`<div class="mini muted" style="margin-top:9px">更新于 ${esc(new Date(announcement.updatedAt).toLocaleString('zh-CN'))}</div>`:''}</section>
${s?`<section class="card panel"><div class="between"><div><h2 style="margin:0 0 4px">当前练习</h2><div class="muted small">${esc(s.title)} · 第 ${s.index+1}/${s.ids.length} 题</div></div><span class="pill accent">本次正确率 ${sM.rate}</span></div><div class="progressbar" style="margin:17px 0"><span style="width:${(sM.answered/sM.total*100||0).toFixed(2)}%"></span></div><button class="btn soft" data-action="view" data-view="resume">返回练习 →</button></section>`:''}
<section class="triple-columns">${VOLUMES.map(v=>{const len=all.filter(q=>q.volume===v).length;return `<div class="subject-card"><div class="between"><b>${v}</b><span class="pill">${len} 题</span></div><div class="muted small" style="margin:9px 0">${TYPES.filter(t=>totalType(t,v)).length} 类题型</div><button class="btn small soft" data-action="start-scope" data-volume="${v}" data-type="all">练习此篇 →</button></div>`;}).join('')}</section></div>`;}
function renderStart(pref={}){let subject=pref.volume||'all',typ=pref.type||'all';return `<div class="content-stack">${titleHTML('开始刷题','设置题目范围、数量和练习方式')}<section class="card panel"><form id="start-form"><div class="form-grid">
<div class="form-field"><label for="scope-volume">篇目</label><select id="scope-volume" name="volume"><option value="all">上、中、下三篇</option>${VOLUMES.map(v=>`<option value="${v}" ${subject===v?'selected':''}>${v}（${all.filter(x=>x.volume===v).length} 题）</option>`).join('')}</select></div>
<div class="form-field"><label for="scope-type">题型</label><select id="scope-type" name="type"><option value="all">全部题型</option>${TYPES.map(t=>`<option value="${t}" ${typ===t?'selected':''}>${esc(TYPE_NAMES[t])}</option>`).join('')}</select></div>
<div class="form-field"><label for="scope-source">题目来源</label><select id="scope-source" name="source"><option value="all">全部题目</option><option value="wrong">错题专项</option><option value="favorites">我的收藏</option><option value="review">到期复习</option></select></div>
<div class="form-field"><label for="scope-count">抽题数量</label><select id="scope-count" name="count"><option value="20">20 题</option><option value="30" selected>30 题</option><option value="50">50 题</option><option value="100">100 题</option><option value="all">全部符合条件的题目</option></select></div>
<div class="form-field"><label for="scope-mode">练习模式</label><select id="scope-mode" name="mode"><option value="rapid">⚡ 极速刷题（答对自动下一题）</option><option value="practice">普通练习（逐题看结果）</option><option value="exam">模拟考试（不显示即时解析）</option><option value="study">背题模式（显示参考答案）</option></select></div>
<div class="form-field"><label for="scope-order">题目顺序</label><select id="scope-order" name="order"><option value="random">随机抽题</option><option value="sequence">原题顺序</option></select></div>
<div class="form-field full"><div class="inline"><label class="chip-check"><input type="checkbox" name="shuffle" ${state.shuffle?'checked':''}> 随机调整 A–E 选项顺序</label><label class="chip-check"><input type="checkbox" name="autoNext" ${state.autoNext?'checked':''}> 答对自动进入下一题</label></div><p class="mini muted" style="margin:10px 0 0">每次新练习重新随机排列；继续未完成练习时，选项顺序不变。B1 型同组题目使用相同选项顺序。</p></div>
</div><div class="hr"></div><div class="between"><span class="muted small">关闭网页后可通过「继续练习」恢复进度。</span><button class="btn primary" type="submit">生成练习题目 →</button></div></form></section></div>`;}
function shuffleArray(xs){const a=[...xs];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function startFromIds(ids,config={}){
  if(!ids.length){toast('当前筛选没有符合条件的题目');return;}
  cancelAuto();const mode=config.mode||'rapid';const count=config.count==='all'?ids.length:Math.min(Number(config.count)||30,ids.length);
  const pool=config.order==='sequence'?ids:shuffleArray(ids);
  const chosen=pool.slice(0,count);
  const grouped={};const orders={};
  for(const id of chosen){let q=byId.get(id);if(!q||!q.options.length)continue;
    const optionKey=q.type==='B1'&&q.group?`b1-${q.group}`:`qid-${id}`;
    if(!grouped[optionKey]) grouped[optionKey]=(config.shuffle!==false&&q.shuffleSafe!==false)?shuffleArray(q.options.map((_,i)=>i)):q.options.map((_,i)=>i);
    orders[id]=grouped[optionKey];
  }
  const s={id:`s${now()}-${Math.floor(Math.random()*1e8)}`,title:config.title||`${config.volume&&config.volume!=='all'?config.volume:'三篇综合'} · ${config.type&&config.type!=='all'?config.type:'全部题型'}`,ids:chosen,index:0,mode,shuffle:config.shuffle!==false,autoNext:config.autoNext!==false,orders,answers:{},revealed:{},submitted:false,createdAt:now(),elapsedSeconds:0};
  state.sessions.push(s);state.currentId=s.id;
  if(state.sessions.length>150)state.sessions=state.sessions.slice(-150);
  draft={};setView('quiz');toast(`已抽取 ${chosen.length} 道题`);
}
function startFromForm(form){const d=new FormData(form),volume=d.get('volume'),type=d.get('type'),source=d.get('source');let items=all.filter(q=>(volume==='all'||q.volume===volume)&&(type==='all'||q.type===type));if(source==='wrong'){let ids=new Set(wrongIds());items=items.filter(q=>ids.has(q.id));}if(source==='favorites')items=items.filter(q=>state.favorites[q.id]);if(source==='review'){let ids=new Set(reviewIds());items=items.filter(q=>ids.has(q.id));}state.shuffle=d.get('shuffle')==='on';state.autoNext=d.get('autoNext')==='on';startFromIds(items.map(q=>q.id),{mode:d.get('mode'),count:d.get('count'),order:d.get('order'),shuffle:state.shuffle,autoNext:state.autoNext,volume,type});}
function cancelAuto(){if(autoAdvance){clearTimeout(autoAdvance);autoAdvance=null;}}
function move(delta){const s=session();if(!s)return;cancelAuto();s.index=Math.min(Math.max(s.index+delta,0),s.ids.length-1);persist();render();window.scrollTo({top:0,behavior:'instant'});}
function jumpTo(index){const s=session();if(!s)return;cancelAuto();s.index=Math.min(Math.max(index,0),s.ids.length-1);persist();render();window.scrollTo({top:0,behavior:'instant'});}
function displayOrders(q,s){return s.orders?.[q.id]||q.options.map((_,i)=>i);}
function newAnswerLetters(q,s){const order=displayOrders(q,s);return q.answer.split('').map(ch=>order.indexOf(ch.charCodeAt(0)-65)).filter(i=>i>=0).sort((a,b)=>a-b).map(letter).join('');}
function remapExplanation(q,s){let t=String(q.explanation||'').replace(/\*\*/g,'').replace(/#{2,4}\s*/g,'');if(!q.options.length)return t;let map={};displayOrders(q,s).forEach((orig,newI)=>{map[letter(orig)]=letter(newI)});
  // A single pass prevents substitutions A→C from then turning C→B.
  t=t.replace(/([A-E])(?=[.．、:：]\s)|(?:[A-E])(?=选项|项\b)/g,m=>map[m]||m);
  t=t.replace(/(正确答案(?:是|为|：|:)|答案(?:是|为|：|:)|故选|应选|选择)([A-E]{1,5})/g,(whole,prefix,letters)=>prefix+[...letters].map(c=>map[c]||c).join(''));
  return t;
}
function grade(q,selected){if(!q.options.length)return null;const set=selected.slice().sort().join('');return set===q.answer.split('').sort().join('');}
function chooseAnswer(original){const s=session(),q=qCurrent();if(!s||!q||!q.options.length)return;cancelAuto();if(s.mode!=='exam'&&s.answers[q.id])return;if(s.mode==='study'&&s.answers[q.id])return;
  if(q.type==='X'){
    const set=new Set(draft[q.id]||[]);set.has(original)?set.delete(original):set.add(original);draft[q.id]=[...set];render();return;
  }
  setAnswer([original]);
}
function setAnswer(selected){const s=session(),q=qCurrent();if(!s||!q)return;const correct=grade(q,selected);s.answers[q.id]={selected,correct,time:now()};delete s.revealed[q.id];delete draft[q.id];s.submitted=false;persist();render();if(s.mode==='rapid'&&correct&&s.autoNext&&s.index<s.ids.length-1){const sourceId=q.id;autoAdvance=setTimeout(()=>{if(session()===s&&qCurrent()?.id===sourceId&&s.answers[sourceId]?.correct){move(1);}},460);}}
function submitMulti(){const q=qCurrent();if(!q||q.type!=='X')return;const a=draft[q.id]||[];if(!a.length){toast('请至少选择一项');return;}setAnswer(a);}
function markSubject(correct){const s=session(),q=qCurrent();if(!s||!q||q.options.length)return;s.answers[q.id]={selected:[],correct,time:now(),selfAssessed:true};s.revealed[q.id]=true;persist();render();if(s.mode==='rapid'&&correct&&s.autoNext&&s.index<s.ids.length-1){const id=q.id;autoAdvance=setTimeout(()=>{if(qCurrent()?.id===id)move(1);},460);}}
function resetOne(){const s=session(),q=qCurrent();if(!s||!q)return;cancelAuto();delete s.answers[q.id];delete s.revealed[q.id];delete draft[q.id];s.submitted=false;persist();render();toast('本题已重置，本次正确率已同步更新');}
function revealAnswer(){const s=session(),q=qCurrent();if(!s||!q)return;s.revealed[q.id]=!s.revealed[q.id];persist();render();}
function toggleFavorite(){const q=qCurrent();if(!q)return;if(state.favorites[q.id])delete state.favorites[q.id];else state.favorites[q.id]=true;persist();render();toast(state.favorites[q.id]?'已加入收藏':'已取消收藏');}
function submitExam(){const s=session();if(!s)return;if(!window.confirm('确认结束本次练习并查看全部结果？'))return;s.submitted=true;persist();render();toast(`本次完成，正确率 ${sessionMetrics(s).rate}`);}
function questionLabel(q){return `${q.volume} · 原第 ${q.num} 题`+(q.group?` · ${q.type} 题组`:'');}
function renderJumpCore(s){const m=sessionMetrics(s);return `<div class="live-rate"><div><div class="muted mini">本次考试 / 练习正确率</div><div class="rate num">${m.rate}</div></div><span class="pill accent">${m.answered}/${m.total} 已答</span></div>
<div class="progressbar"><span style="width:${m.total?(m.answered/m.total*100).toFixed(2):0}%"></span></div>
<div style="margin:12px 0" class="stat-line"><span class="good">✓ 正确 ${m.correct}</span><span class="bad">✕ 错误 ${m.wrong}</span><span>未答 ${m.total-m.answered}</span></div>
<div class="hr" style="margin:14px 0"></div><div class="between"><b class="small">题号跳转</b><span class="muted mini">点击题号快速定位</span></div>
<div class="jump-grid">${s.ids.map((id,i)=>{const a=s.answers[id];return `<button class="jump-btn ${i===s.index?'current':''} ${recordedAnswer(a)?(a.correct?'done-good':'done-bad'):''}" data-action="jump" data-index="${i}" title="第 ${i+1} 题">${i+1}</button>`;}).join('')}</div>
<div class="aside-tools"><span class="pill good">绿色：正确</span><span class="pill bad">红色：错误</span><span class="pill">空白：未作答</span></div>`;}
function renderQuiz(){const s=session();if(!s)return renderStart();const q=qCurrent();if(!q)return `<section class="card panel">练习题目未加载，请返回首页并重新进入。</section>`;
const a=s.answers[q.id];const order=displayOrders(q,s);const drafted=draft[q.id]||[];const m=sessionMetrics(s);
const showSolution=!!s.revealed[q.id]||s.submitted||s.mode==='study'||(recordedAnswer(a)&&s.mode!=='exam');
const showOutcome=recordedAnswer(a)&&(s.mode!=='exam'||s.submitted);
const optionsLocked=!!a&&s.mode!=='exam'||s.submitted;
const isX=q.type==='X';let optsHtml='';
if(q.options.length){optsHtml=`<div class="quiz-options">${order.map((orig,i)=>{
 const origLet=letter(orig);const selected=!!a?.selected?.includes(origLet)||(!a&&drafted.includes(origLet));
 const isCorrect=q.answer.includes(origLet),vClass=showSolution&&a?(isCorrect?'correct':selected?'wrong':''):'';
 return `<button type="button" class="option ${selected?'selected':''} ${vClass}" data-action="choice" data-original="${origLet}" aria-pressed="${selected}" ${optionsLocked?'disabled':''}><span class="option-letter">${letter(i)}</span><span class="option-body">${esc(q.options[orig])}</span>${selected&&isX?'<span aria-label="已选择">☑</span>':''}</button>`;}).join('')}</div>`;}
else optsHtml=`<div class="notice-box small" style="margin:19px 0">主观题：请先自行组织答案，再点击「查看参考答案」并自我评定。</div>`;
const optionsSubmit = isX&&!a?`<button class="btn primary" data-action="submit-multi">提交多选答案</button>`:'';
const outcome = showOutcome?`<span class="pill ${a.correct?'good':'bad'}">${a.correct?'✓ 回答正确':'✕ 回答错误'}</span>`:'';
const markBtns = !q.options.length&&showSolution&&!recordedAnswer(a)?`<div class="inline" style="margin-top:15px"><button class="btn small primary" data-action="self-mark-good">自评正确</button><button class="btn small danger" data-action="self-mark-bad">自评需复习</button></div>`:'';
const solution = showSolution?`<div class="feedback"><div class="between"><div class="feedback-title">${q.options.length?'正确答案':'参考答案'}</div>${outcome}</div><div class="answer">${q.options.length?esc(newAnswerLetters(q,s)):esc(q.answer)}</div>${q.explanation?`<div class="explanation"><div class="explanation-label">参考解析</div><div class="explanation-content">${esc(remapExplanation(q,s))}</div></div>`:''}${markBtns}</div>`:'';
const actionReveal=(s.mode!=='exam'||s.submitted)?`<button class="btn small" data-action="reveal">${s.revealed[q.id]?'收起解析':showSolution?'隐藏解析':'查看答案 / 解析'}</button>`:'';
const statPanel=renderJumpCore(s);
return `<div class="content-stack">${titleHTML('正在练习',esc(s.title),`<span class="pill accent">${esc(s.mode==='rapid'?'⚡ 极速刷题':s.mode==='exam'?'模拟考试':s.mode==='study'?'背题模式':'普通练习')}</span>`)}
<div class="quiz-shell"><div class="quiz-main">
<div class="card quiz-card"><div class="quiz-top"><div class="quiz-type"><span class="question-no">第 ${s.index+1} / ${s.ids.length} 题</span><span class="pill">${esc(q.type)} 型${q.options.length?'':' · 主观题'}</span><span class="mini muted">${esc(questionLabel(q))}</span></div><span class="pill">⏱ <span id="exam-timer">${formatDuration(s.elapsedSeconds)}</span></span></div>
<div class="progressbar" style="margin:14px 0 20px"><span style="width:${((s.index+1)/s.ids.length*100).toFixed(2)}%"></span></div>
<div class="question-stem">${esc(q.stem)}</div>${optsHtml}
<div class="question-tools">${optionsSubmit}<button class="btn small danger" data-action="reset-one">↻ 重置本题</button><button class="btn small" data-action="favorite">${state.favorites[q.id]?'★ 取消收藏':'☆ 收藏本题'}</button>${actionReveal}</div>
<div class="question-nav"><button class="btn" data-action="prev" ${s.index===0?'disabled':''}>← 上一题</button><button class="btn primary" data-action="next" ${s.index===s.ids.length-1?'disabled':''}>下一题 →</button></div>
${solution}
${s.index===s.ids.length-1||s.mode==='exam'?`<div style="margin-top:18px"><button class="btn ${s.submitted?'soft':'primary'}" data-action="finish-exam">${s.submitted?'重新查看成绩':'结束本次练习 / 查看成绩'}</button></div>`:''}
</div>
<div class="card note-panel"><div class="between"><b>✎ 我的笔记</b><span class="small muted">自动保存</span></div><textarea data-action="save-note" data-qid="${q.id}" class="notes-box" placeholder="可记录易错点、口诀或复习提醒…">${esc(state.notes[q.id]||'')}</textarea></div>
<div class="card quiz-aside mobile-jump"><details><summary>题号跳转 · 本次正确率 ${m.rate}　<span class="mini muted">点击展开 ▾</span></summary>${statPanel}</details></div>
</div><aside class="quiz-aside card"><div class="between"><strong>本次作答情况</strong><span class="pill">实时</span></div>${statPanel}</aside></div></div>`;}
function renderLibrary(){const groups=VOLUMES.map(v=>{const items=all.filter(q=>q.volume===v);const byType=TYPES.filter(t=>items.some(q=>q.type===t));return `<details class="tree-folder" open><summary><span>${v}</span><span class="pill">${items.length} 道题</span></summary><div class="tree-inner"><div class="tree-line"><strong>全部题型</strong><button class="btn small soft" data-action="start-scope" data-volume="${v}" data-type="all">开始练习</button></div>${byType.map(t=>`<div class="tree-line"><span>${esc(TYPE_NAMES[t])}　<span class="muted">${totalType(t,v)} 题</span></span><button class="btn small" data-action="start-scope" data-volume="${v}" data-type="${t}">抽题 →</button></div>`).join('')}</div></details>`}).join('');return `<div class="content-stack">${titleHTML('中医题库目录','按篇目展开，再按 A1、A2、B1、A3、A4 等题型筛选')}
<section class="card panel"><div class="form-field"><label for="search-library">题干关键词搜索</label><input id="search-library" placeholder="搜索关键字、证型、方剂、病名…" value="${esc(textFilter)}"></div><div id="search-results" class="question-list" style="margin-top:14px">${renderSearchMatches()}</div></section>
<section class="card panel"><h2 style="margin:0">按篇目与题型选择</h2>${groups}</section></div>`;}
function renderSearchMatches(){if(!textFilter.trim())return '<p class="small muted" style="margin:0">输入关键词，可直接定位相应题目。</p>';const key=textFilter.trim().toLowerCase();const found=all.filter(q=>(q.stem+q.options.join('')).toLowerCase().includes(key)).slice(0,50);return `<div class="small muted">找到至少 ${found.length} 道匹配题目（最多展示 50 道）</div>${found.map(q=>`<div class="card question-list-item"><div class="mini muted">${esc(q.volume)} · ${esc(q.type)} · 原第 ${q.num} 题</div><h4>${esc(q.stem)}</h4><div><button class="btn small" data-action="practice-one" data-id="${q.id}">练习此题 →</button></div></div>`).join('')}`;}
function renderList(kind){let ids=kind==='wrong'?wrongIds():kind==='favorites'?Object.keys(state.favorites).filter(id=>byId.has(id)):reviewIds();const title=kind==='wrong'?'错题本':kind==='favorites'?'我的收藏':'间隔复习';const desc=kind==='wrong'?'优先复习最近一次答错的题目':kind==='favorites'?'随时重练收藏的考点':'根据作答时间筛选需要再次复习的题目';return `<div class="content-stack">${titleHTML(title,desc)}<div class="card panel"><div class="between"><span><b>${ids.length}</b> 道待练习题目</span><button class="btn primary" data-action="start-id-list" data-kind="${kind}" ${ids.length?'':'disabled'}>从中随机抽题 →</button></div><div class="hr"></div><div class="question-list">${ids.length?ids.slice(0,100).map(id=>{const q=byId.get(id);return `<div class="question-list-item" style="border-bottom:1px solid var(--line)"><div class="mini muted">${esc(q.volume)} · ${esc(q.type)} · 原第 ${q.num} 题</div><h4>${esc(q.stem)}</h4><div><button class="btn small" data-action="practice-one" data-id="${id}">重练本题</button></div></div>`;}).join(''):'<p class="muted small">目前没有对应题目，可以先开始一组练习。</p>'}</div></div></div>`;}
function renderStats(){const m=globalMetrics(),s=session();return `<div class="content-stack">${titleHTML('学习统计','长期学习概览与当前练习反馈')}
<section class="stats-grid">${statCard('累计作答',nd(m.attempts),'所有有效答题记录')}${statCard('总体正确率',m.rate,'错误率 '+pct(m.wrong,m.attempts))}${statCard('已接触题数',nd(m.unique),'去重统计')}${statCard('当前错题',nd(m.wrongIds.length),'最后一次作答为错')}</section>
${s?`<section class="card panel"><div class="between"><h2 style="margin:0">本次练习</h2><span class="pill accent">${sessionMetrics(s).rate} 正确率</span></div><div style="margin-top:15px">已答 ${sessionMetrics(s).answered} · 正确 ${sessionMetrics(s).correct} · 错误 ${sessionMetrics(s).wrong} · 共 ${s.ids.length} 题</div><div class="progressbar" style="margin:11px 0"><span style="width:${(sessionMetrics(s).answered/s.ids.length*100||0).toFixed(2)}%"></span></div><button class="btn soft small" data-action="view" data-view="resume">回到本次练习</button></section>`:''}
<section class="card panel"><h2>各篇作答正确率</h2><div class="chart-bars">${VOLUMES.map(v=>{const rec=allRecords().filter(x=>byId.get(x.id)?.volume===v),correct=rec.filter(x=>x.correct).length;return `<div class="chart-row"><span>${v}</span><div class="progressbar"><span style="width:${rec.length?100*correct/rec.length:0}%"></span></div><strong>${pct(correct,rec.length)}</strong></div>`;}).join('')}</div></section>
<section class="card panel"><h2>题型专项统计</h2><div class="table-wrap"><table class="stats-table"><thead><tr><th>题型</th><th>题库数量</th><th>作答次数</th><th>正确率</th></tr></thead><tbody>${TYPES.map(t=>{const rec=allRecords().filter(x=>byId.get(x.id)?.type===t);return `<tr><td>${esc(t)}</td><td>${totalType(t)}</td><td>${rec.length}</td><td>${pct(rec.filter(x=>x.correct).length,rec.length)}</td></tr>`;}).join('')}</tbody></table></div></section></div>`;}
function renderSettings(){return `<div class="content-stack">${titleHTML('设置与备份','自定义界面与练习习惯，管理当前设备的学习进度')}
<section class="card panel"><h2>界面主题</h2><div class="color-options">${THEMES.map(([id,name,bg,c])=>`<button class="color-choice ${state.theme===id?'active':''}" data-action="set-theme" data-theme="${id}"><span class="theme-preview" style="background:${bg};box-shadow:inset 0 0 0 7px ${c}"></span>${name}</button>`).join('')}</div><div class="hr"></div><h2>练习偏好</h2><div class="inline"><label class="chip-check"><input id="pref-shuffle" data-action="pref-change" type="checkbox" ${state.shuffle?'checked':''}> 每组练习重新打乱选项</label><label class="chip-check"><input id="pref-autonext" data-action="pref-change" type="checkbox" ${state.autoNext?'checked':''}> 答对自动跳下一题</label></div></section>
<section class="card panel"><h2>学习进度备份</h2><p class="muted small">答题记录、错题、收藏、学习笔记和未完成练习均保存在本浏览器的 IndexedDB，同时保留本地备份。清理浏览器数据或换设备前，建议导出完整记录。</p><div class="action-row"><button class="btn primary" data-action="backup-export">↓ 导出完整记录 JSON</button><label class="btn" for="backup-import">↑ 导入历史记录</label><input type="file" id="backup-import" accept=".json,application/json" hidden></div><p class="mini muted" style="margin-top:11px">已保存练习组：${state.sessions.length} · 收藏：${Object.keys(state.favorites).length} · 笔记：${Object.keys(state.notes).length}</p></section>
<section class="card panel"><h2>访问与数据安全</h2><p class="small muted">${OFFLINE?'本文件为个人离线使用，不需要远程身份验证。':'此站点通过 GitHub Pages 公开发布；密码文件与题库文件可直接访问，口令仅控制网页入口。'}学习进度仅在当前设备中保存，不会自动跨设备同步。不同浏览器之间请使用备份导入/导出。</p>${!OFFLINE?'<button class="btn danger" data-action="signout">退出登录</button>':''}</section></div>`;}
function formatDuration(s){const m=Math.floor((s||0)/60),sec=(s||0)%60;return `${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;}
function closeMenu(){navOpen=false;$('#sidebar')?.classList.remove('open');$('#backdrop')?.classList.remove('open');}
function toggleMenu(){navOpen=!navOpen;$('#sidebar')?.classList.toggle('open',navOpen);$('#backdrop')?.classList.toggle('open',navOpen);}
function exportBackup(){const dump={kind:'zhixue-tcm-progress',schemaVersion:5,exportedAt:new Date().toISOString(),progress:state};const blob=new Blob([JSON.stringify(dump,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`中医题库_学习记录_${new Date().toISOString().slice(0,10)}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);toast('备份文件已生成');}
async function importBackup(file){if(!file)return;try{const txt=await file.text();const obj=JSON.parse(txt);if(obj.kind!=='zhixue-tcm-progress'||obj.schemaVersion!==5||!obj.progress||!Array.isArray(obj.progress.sessions))throw Error('不是本版本的完整备份文件');if(!window.confirm('导入后将替换此浏览器中的现有学习记录。建议先导出当前备份。是否继续？'))return;state=normalizeState(obj.progress);persist();applyTheme();currentTab='home';render();toast('学习记录已恢复');}catch(err){toast('导入失败：'+errorMessage(err));}}
function finishLogin(bankData){if(!bankData?.questions?.length)throw Error('题库数据不存在');bank=bankData;all=bankData.questions;byId=new Map(all.map(x=>[x.id,x]));if(byId.size!==all.length)throw Error('题库中发现重复编号');$('#gate').hidden=true;$('#app').hidden=false;currentTab=(state.activeTab==='quiz'&&session())?'quiz':'home';render();}
// Pure static GitHub Pages configuration: both TXT files are fetched from this site's own origin.
function fileUrl(name){const u=new URL(name,document.baseURI);u.searchParams.set('_r',String(Date.now()));return u.toString();}
async function readText(name){
 const response=await fetch(fileUrl(name),{cache:'no-store',credentials:'same-origin'});
 if(!response.ok)throw Error(`${name} 读取失败（HTTP ${response.status}）`);
 return (await response.text()).replace(/^\uFEFF/,'');
}
async function sha256(value){
 if(!globalThis.crypto?.subtle)throw Error('请通过 HTTPS 的 GitHub Pages 网站打开；此浏览器无法进行密码验证');
 const bytes=new TextEncoder().encode(value);const d=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(d),x=>x.toString(16).padStart(2,'0')).join('');
}
function extractPassword(text){
 const first=text.split(/\r?\n/).map(s=>s.trim()).find(x=>x&&!x.startsWith('#'))||'';
 const configured=!!first&&!first.startsWith('请在GitHub修改此行')&&!first.startsWith('CHANGE_ME');
 return configured?first:'';
}
async function refreshPassword(){
 const raw=extractPassword(await readText(PASS_FILE));
 const newHash=raw?(raw.startsWith('sha256:')&&/^sha256:[0-9a-fA-F]{64}$/.test(raw)?raw.slice(7).toLowerCase():await sha256(raw)):'';
 const changed=filesReady&&(passwordHash!==newHash);
 passwordHash=newHash;passwordReady=!!newHash;filesReady=true;
 if(changed&&token&&token!==passwordHash){signout();$('#login-error').textContent='访问密码已更新，请输入新的密码。';}
 return passwordReady;
}
function decodeAnnouncement(text){
 const lines=text.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').trim().split('\n');
 return {title:lines.shift()?.trim()||'题库公告',body:lines.join('\n').trim()||'暂无公告',updatedAt:''};
}
async function refreshAnnouncement(){
 const next=decodeAnnouncement(await readText(NOTICE_FILE));
 const changed=JSON.stringify({title:announcement.title,body:announcement.body})!==JSON.stringify({title:next.title,body:next.body});
 announcement=next;
 const gateHeader=$('#gate-announcement strong'),gateBody=$('#gate-announcement-text');
 if(gateHeader)gateHeader.textContent=announcement.title;
 if(gateBody)gateBody.textContent=announcement.body;
 if(changed&&!$('#app').hidden&&currentTab==='home'){render();toast('公告内容已更新');}
}
async function updateSettings(){
 if(OFFLINE)return;
 if(refreshing)return refreshing;
 refreshing=(async()=>{
  const [pass,notice]=await Promise.allSettled([refreshPassword(),refreshAnnouncement()]);
  const errors=[];
  if(pass.status==='rejected')errors.push(errorMessage(pass.reason));
  if(notice.status==='rejected')errors.push(errorMessage(notice.reason));
  const msg=errors.length?'配置刷新暂时失败：'+errors.join('；'):
      (passwordReady?'已读取 GitHub 配置 · 中医综合 1,373 题':'请先在 GitHub 的 password.txt 中设置访问密码');
  lastSettingsError=errors.length?msg:'';
  $('#gate-connection-status').textContent=msg;
  if(errors.length&&$('#app').hidden)$('#login-error').textContent=msg;
  if(!errors.length&&$('#app').hidden&&$('#login-error').textContent.startsWith('配置刷新'))$('#login-error').textContent='';
  return !errors.length;
 })();
 try{return await refreshing;}finally{refreshing=null;}
}
async function getBank(){
 const r=await fetch(fileUrl(BANK_FILE),{cache:'no-store',credentials:'same-origin'});
 if(!r.ok)throw Error('题库文件加载失败，请检查 bank.json 是否已发布');
 const data=await r.json();
 if(data?.schema!=='zhixue-tcm-1'||!Array.isArray(data.questions)||data.questions.length!==1373)
   throw Error('题库数据不完整或格式错误');
 return data;
}
async function verifyAndLoad(){
 if(OFFLINE){await loadProgress();finishLogin(window.ZHIXUE_OFFLINE_BANK);return;}
 const ok=await updateSettings();
 if(!ok||!passwordReady||!token||token!==passwordHash){if(token&&token!==passwordHash){sessionStorage.removeItem(TOKEN_KEY);token='';}return;}
 try{const result=await getBank();await loadProgress();finishLogin(result);}
 catch(err){sessionStorage.removeItem(TOKEN_KEY);token='';$('#gate').hidden=false;$('#app').hidden=true;$('#login-error').textContent=errorMessage(err);}
}
async function doLogin(event){
 event.preventDefault();if(OFFLINE)return;
 const b=$('#login-button'),p=$('#entry-password'),e=$('#login-error');e.textContent='';
 b.disabled=true;b.textContent='正在核对…';
 try{
  const ok=await updateSettings();if(!ok)throw Error(lastSettingsError||'无法读取配置文件');
  if(!passwordReady)throw Error('请先在 GitHub 的 password.txt 中设置访问密码');
  const inputHash=await sha256(p.value.trim());
  if(inputHash!==passwordHash)throw Error('访问密码不正确');
  const payload=await getBank();
  token=passwordHash;sessionStorage.setItem(TOKEN_KEY,token);
  await loadProgress();finishLogin(payload);p.value='';
 }catch(err){e.textContent=errorMessage(err);}
 finally{b.disabled=false;b.textContent='验证并进入　→';}
}
function signout(){
 if(OFFLINE){setView('home');return;}
 cancelAuto();persist();token='';sessionStorage.removeItem(TOKEN_KEY);
 bank=null;all=[];byId.clear();$('#app').hidden=true;$('#gate').hidden=false;
 $('#entry-password').value='';$('#login-error').textContent='';
 toast('已退出，学习记录仍保存在当前浏览器');
}
function actionClick(ev){const btn=ev.target.closest('[data-action]');if(!btn||btn.disabled)return;const name=btn.dataset.action;
if(name==='toggle-menu')return toggleMenu();if(name==='close-menu')return closeMenu();if(name==='view')return setView(btn.dataset.view);if(name==='signout')return signout();
if(name==='choice')return chooseAnswer(btn.dataset.original);if(name==='prev')return move(-1);if(name==='next')return move(1);if(name==='jump')return jumpTo(Number(btn.dataset.index));if(name==='reset-one')return resetOne();if(name==='favorite')return toggleFavorite();if(name==='reveal')return revealAnswer();if(name==='submit-multi')return submitMulti();if(name==='self-mark-good')return markSubject(true);if(name==='self-mark-bad')return markSubject(false);if(name==='finish-exam')return submitExam();
if(name==='start-scope'){const v=btn.dataset.volume,t=btn.dataset.type;return startFromIds(all.filter(q=>(v==='all'||q.volume===v)&&(t==='all'||q.type===t)).map(q=>q.id),{volume:v,type:t,mode:'rapid',shuffle:state.shuffle,autoNext:state.autoNext,count:30,order:'random'});}
if(name==='practice-one')return startFromIds([btn.dataset.id],{count:1,order:'sequence',mode:'practice',shuffle:state.shuffle,title:'单题练习'});
if(name==='start-id-list'){let ids=btn.dataset.kind==='wrong'?wrongIds():btn.dataset.kind==='favorites'?Object.keys(state.favorites):reviewIds();return startFromIds(ids.filter(id=>byId.has(id)),{count:30,mode:'rapid',shuffle:state.shuffle,autoNext:state.autoNext,title:btn.dataset.kind==='wrong'?'错题专项':'专项复习'});}
if(name==='set-theme'){state.theme=btn.dataset.theme;applyTheme();persist();render();return;}
if(name==='backup-export')return exportBackup();
}
function keyboard(ev){if($('#app').hidden||currentTab!=='quiz'||ev.ctrlKey||ev.metaKey||ev.altKey)return;if(/input|textarea|select/i.test(document.activeElement?.tagName||''))return;const s=session(),q=qCurrent();if(!s||!q)return;if(ev.key.toLowerCase()==='r'){ev.preventDefault();resetOne();}else if(ev.key==='ArrowLeft'){ev.preventDefault();move(-1);}else if(ev.key==='ArrowRight'){ev.preventDefault();move(1);}else if(ev.key.toLowerCase()==='f'){ev.preventDefault();toggleFavorite();}else if(/^[1-5]$/.test(ev.key)&&q.options.length){const idx=Number(ev.key)-1,orig=displayOrders(q,s)[idx];if(orig!==undefined)chooseAnswer(letter(orig));}}
async function boot(){document.addEventListener('click',actionClick);$('#login-form').addEventListener('submit',doLogin);document.addEventListener('keydown',keyboard);
 document.addEventListener('submit',ev=>{if(ev.target.id==='start-form'){ev.preventDefault();startFromForm(ev.target);}});
 document.addEventListener('input',ev=>{if(ev.target.id==='search-library'){textFilter=ev.target.value;const out=$('#search-results');if(out)out.innerHTML=renderSearchMatches();}else if(ev.target.dataset.action==='save-note'){state.notes[ev.target.dataset.qid]=ev.target.value;persist();}});
 document.addEventListener('change',ev=>{if(ev.target.id==='backup-import'){importBackup(ev.target.files?.[0]);ev.target.value='';}if(ev.target.id==='pref-shuffle'){state.shuffle=ev.target.checked;persist();}if(ev.target.id==='pref-autonext'){state.autoNext=ev.target.checked;persist();}});
 window.addEventListener('pagehide',persist);window.addEventListener('beforeunload',persist);
 await verifyAndLoad();
 // Poll both public GitHub TXT files; run again immediately after returning to the tab.
 const pollSeconds=Math.max(10,Math.min(3600,Number(CONFIG.PASSWORD_REFRESH_SECONDS)||30));
 setInterval(()=>{if(!OFFLINE&&document.visibilityState==='visible')updateSettings();},pollSeconds*1000);
 document.addEventListener('visibilitychange',()=>{if(!OFFLINE&&document.visibilityState==='visible')updateSettings();});
 window.addEventListener('focus',()=>{if(!OFFLINE)updateSettings();});
 setInterval(()=>{const s=session();if($('#app').hidden||currentTab!=='quiz'||!s||s.submitted)return;s.elapsedSeconds=(s.elapsedSeconds||0)+1;const timer=$('#exam-timer');if(timer)timer.textContent=formatDuration(s.elapsedSeconds);if(s.elapsedSeconds%8===0)persist();},1000);
}
boot().catch(err=>{$('#gate-connection-status').textContent='初始化失败：'+errorMessage(err);console.error(err);});
})();
