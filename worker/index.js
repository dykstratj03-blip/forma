export default {async fetch(req,{DB}){
let url=new URL(req.url),headers={'cache-control':'no-store'}
if(url.pathname==='/version')return Response.json({version:'BUILD_TAG'},{headers})
if(url.pathname=='/news'){
await DB.prepare('CREATE TABLE IF NOT EXISTS news_cache (id INTEGER PRIMARY KEY,stamp INTEGER,body TEXT)').run()
const now=Date.now(),formatter=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}),local=v=>formatter.format(new Date(v))
let sunday=new Date(local(now)+'T00:00Z')
sunday.setUTCDate(sunday.getUTCDate()-sunday.getUTCDay())
async function weekData(offset){
let start=new Date(+sunday+offset*604800000),id=Number(start.toISOString().slice(0,10).replaceAll('-',''))
let row=await DB.prepare('SELECT * FROM news_cache WHERE id=?').bind(-id).first()
if(row&&now-row.stamp<600000)return JSON.parse(row.body)
const valid=e=>e&&e.title&&e.country&&e.impact&&Number.isFinite(Date.parse(e.date))&&Math.floor((Date.parse(local(e.date)) - +start)/604800000)===0
let data=[]
try{
let r=await fetch('https://nfs.faireconomy.media/ff_calendar_'+(offset?'next':'this')+'week.json',{headers:{Accept:'application/json'},signal:AbortSignal.timeout(6500)})
if(r.ok)data=(await r.json()).filter(valid)
}catch{}
if(!data.length&&!offset){
try{
let r=await fetch('https://nfs.faireconomy.media/ff_calendar_thisweek.xml',{signal:AbortSignal.timeout(5000)})
if(r.ok)for(let [,event] of (await r.text()).matchAll(/<event>([\s\S]*?)<\/event>/gi)){
let read=name=>(event.split('<'+name+'>')[1]||'').split('</'+name+'>')[0].replace('<![CDATA[','').replace(']]>','').trim()
let time=read('time').match(/^(\d+):(\d+)\s*(am|pm)$/i),[m,d,y]=read('date').split('-')
if(!time||!y)continue
let wall=Date.UTC(+y,+m-1,+d,+time[1]%12+(time[3].toLowerCase()==='pm'?12:0),+time[2])
let stamp=[4,5].map(h=>wall+h*3600000).find(v=>new Date(v).toLocaleTimeString('en-GB',{hourCycle:'h23',timeZone:'America/New_York'})===new Date(wall).toISOString().slice(11,19))
if(!stamp)continue
let e={title:read('title').replaceAll('&amp;','&'),country:read('country'),impact:read('impact'),date:new Date(stamp).toISOString()}
if(valid(e))data.push(e)
}
}catch{}
}
if(!data.length){
try{
let slug=start.toLocaleDateString('en-US',{month:'short',timeZone:'UTC'}).toLowerCase()+start.getUTCDate()+'.'+start.getUTCFullYear()
let r=await fetch('https://www.forexfactory.com/calendar?week='+slug,{signal:AbortSignal.timeout(6500)})
if(r.ok){
let html=await r.text()
for(let m of html.matchAll(/\{[^{}]{0,10000}"currency"\s*:\s*"(?:USD|EUR)"[^{}]{0,10000}\}/g)){
try{
let e=JSON.parse(m[0]),ts=Number(e.dateline||e.timestamp),impact=String(e.impactTitle||e.impactName||e.impact)
if(!ts||!/high|medium/i.test(impact))continue
let event={date:new Date(ts<1e12?ts*1000:ts).toISOString(),title:e.name||e.title,country:e.currency,impact:/high/i.test(impact)?'High':'Medium'}
if(valid(event))data.push(event)
}catch{}
}
}
}catch{}
}
let result=row?JSON.parse(row.body):{events:[],stamp:0}
if(data.length)result={stamp:now,events:data.filter(x=>['USD','EUR'].includes(x.country)&&['High','Medium'].includes(x.impact)).map(({country,impact,title,date})=>({country,impact,title,date}))}
await DB.prepare('INSERT OR REPLACE INTO news_cache VALUES(?,?,?)').bind(-id,now,JSON.stringify(result)).run()
return result
}
let [a,b]=await Promise.all([weekData(0),weekData(1)])
if(!a.stamp&&!b.stamp)return Response.json({error:true},{status:503,headers})
let events=[...new Map([...a.events,...b.events].map(e=>[[e.country,e.title,Date.parse(e.date)].join('|'),e])).values()].sort((x,y)=>Date.parse(x.date)-Date.parse(y.date))
return Response.json({events,stamp:Math.max(a.stamp,b.stamp),weeks:[a.stamp,b.stamp]},{headers})
}
if(url.pathname!='/records')return new Response(page,{headers:{...headers,'content-type':'text/html;charset=utf-8'}})
await DB.prepare('CREATE TABLE IF NOT EXISTS journal(id TEXT PRIMARY KEY, body TEXT)').run()
if(req.method=='POST'){
if(req.headers.get('x-journal')!='1')return new Response(null,{status:403})
let x=await req.json()
if(!/^[a-f0-9-]{36}$/.test(x.id)||JSON.stringify(x).length>30000)return new Response(null,{status:400})
await DB.prepare('INSERT OR REPLACE INTO journal VALUES(?,?)').bind(x.id,JSON.stringify(x)).run()
return Response.json(true)
}
return Response.json((await DB.prepare('SELECT body FROM journal').all()).results.map(r=>JSON.parse(r.body)),{headers})
}}
const page=String.raw`<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width, initial-scale=1"><title>Forma • Trading journal</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#faf8f6;color:#302531;font:14px Arial,sans-serif}header,.row,nav,.flex{display:flex;align-items:center;gap:14px}.row,header{justify-content:space-between}header{background:white;border-bottom:1px solid #ede6e5;padding:17px max(5%,(100% - 1160px)/2)}strong{font:italic bold 33px Georgia;letter-spacing:-2px}strong i{color:#ea7865}button,select,input,textarea{font:inherit;color:inherit;border:1px solid #e7dfe0;background:white;border-radius:11px;padding:11px 15px;max-width:100%}button,select{cursor:pointer;font-weight:600}button:hover{filter:brightness(.95)}nav button{background:none;border:none;color:#867b82;font-size:14px}nav .on{background:#faeeea;color:#a34340}#status,small,label,p{color:#847780;font-size:13px}#status:before{content:'●';color:#56ac90;margin-right:7px}main{width:90%;max-width:1160px;margin:32px auto 70px}h1{font:normal 40px Georgia;letter-spacing:-1.6px;margin:0}h2{font-size:18px;letter-spacing:-.5px;margin:0}section,.card{background:white;border:1px solid #eee6e4;border-radius:21px;padding:24px;min-width:0;margin-top:18px}.dark{background:#352535;color:white;border-color:transparent}.hero{position:relative;overflow:hidden;background:linear-gradient(110deg,#f9e3dd,#ffb4a1 65%,#b67795);border:none;padding:30px 34px}.hero svg{position:absolute;inset:0;width:100%;height:100%}.hero div{position:relative}.balance{font-size:45px;letter-spacing:-2px;font-weight:600;margin:10px 0}.pill{display:inline-block;padding:6px 10px;border-radius:30px;font-size:12px;background:#ffffff99;font-weight:bold}.up{color:#198369}.down{color:#c44d55}.grid{display:grid;grid-template-columns:1.6fr 1fr;gap:18px}.stats{grid-template-columns:repeat(4,1fr)}.stats b{display:block;font-size:26px;margin-top:9px;letter-spacing:-1px}.track{height:8px;background:#f5efee;border-radius:10px;margin-top:9px;overflow:hidden}.track div{height:100%;border-radius:10px}.rule{margin-top:21px;font-size:13px}.rule b{font-size:12px}p{line-height:1.55;margin-bottom:0}.chart{display:block;width:100%;height:218px;margin-top:16px}.item{display:grid;grid-template-columns:1fr 1fr 1fr 1fr;align-items:center;width:100%;text-align:left;border:none;border-top:1px solid #f1ebea;border-radius:0;margin-top:13px;padding:16px 0 3px;gap:6px;overflow-wrap:anywhere}.item span:last-child{text-align:right}.item small{font-weight:400}.item em{grid-column:1/-1;font-weight:400;color:#796d78}.link{border:0;padding:5px;color:#aa514b}dialog{width:min(92%,490px);border:none;border-radius:22px;padding:25px;color:inherit}dialog::backdrop{background:#2b182c66}form{display:grid;grid-template-columns:1fr 1fr;gap:16px}form>*{min-width:0}form .row,.wide{grid-column:1/-1}label>*{display:block;width:100%;color:#302531;margin-top:6px;font-size:16px}select{max-width:240px}.avatar{border-radius:50%;background:#f6d8cd;padding:12px;font-weight:bold}.tools{display:flex;gap:8px;align-items:center}
@media(max-width:800px){header,.top{flex-wrap:wrap}nav{order:3;width:100%;justify-content:space-between;gap:0}nav button{padding:10px;font-size:13px}main{margin-top:22px}.grid{grid-template-columns:1fr;gap:0}.stats{grid-template-columns:1fr 1fr;column-gap:10px}.card,section{padding:17px;margin-top:12px}.balance{font-size:34px}.hero{padding:22px 15px}.hero svg{width:139%;left:-39%;opacity:.72}.stats b{font-size:21px}.tools{width:100%;justify-content:space-between}.tools select{max-width:56%}h1{font-size:34px}.item{grid-template-columns:1fr 1fr 1fr;font-size:13px}.item .setup{display:none}.item small{font-size:11px}.chart{height:180px}.rule{font-size:12px}}
body{font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;color:#262724;background:radial-gradient(ellipse at 85% 0%,#fffcf4 0%,transparent 48%),radial-gradient(ellipse at 15% 85%,#d5d8d2,transparent 55%),linear-gradient(125deg,#d4cec3,#f3f1eb 50%,#d2cec6);background-attachment:fixed;font-variant-numeric:tabular-nums}
section,.card,header,dialog{background:linear-gradient(123deg,#ffffffad,#ffffff55);border:1px solid #ffffffcf;box-shadow:inset 0 1px #fff9,0 9px 30px #39362909,0 1px 2px #3936290c;backdrop-filter:blur(24px);-webkit-backdrop-filter:blur(24px)}
header{position:fixed;top:14px;left:14px;bottom:14px;width:218px;border-radius:24px;flex-direction:column;padding:22px 14px;overflow:auto;justify-content:flex-start;align-items:stretch}strong{padding:0 12px;letter-spacing:-2px;font:600 30px Arial}strong i{color:#89867e}nav{flex-direction:column;align-items:stretch;gap:4px}nav button{text-align:left;color:#545550;font-weight:500;font-size:13px;display:flex;gap:11px;align-items:center;padding:11px}nav .on,.avatar,.pill{background:#ffffffbd!important;color:#242520;box-shadow:0 1px 4px #0001}nav small,.stats small,.day small{font-size:10px;font-weight:600;letter-spacing:1.1px;text-transform:uppercase}nav small{margin:15px 10px 5px}header .flex{margin-top:auto;justify-content:space-between;padding:10px}main{width:auto;margin:30px 3% 60px 260px;max-width:1500px}h1{font:550 31px Arial;letter-spacing:-1.2px}h2{font-size:16px}button,input,select,textarea{background:#ffffff82;border:1px solid #fff9}button:hover{background:#fff}.dark,.dark:hover{background:linear-gradient(#40413e,#232420);color:white;box-shadow:0 3px 6px #0002}.item,.link,nav button{background:transparent}.link,.up{color:#336551}.down{color:#994e45}small,p,label,#status{color:#62645e}.item{border-color:#0001}.track{background:#34362d12}.grid{gap:14px;grid-template-columns:minmax(0,1.5fr) minmax(335px,1fr)}.stats{grid-template-columns:repeat(4,1fr)}.stats b{font-weight:500}.card,section{padding:20px;margin-top:14px}.day{position:relative;overflow:hidden;background:linear-gradient(108deg,#303230,#585951);color:white}.day small,.day p{color:#eeeee8}.day b{display:block;font-size:23px;margin-top:7px;font-weight:500}.day>div{position:relative}.day .values{display:grid;grid-template-columns:1.2fr 1fr 1fr 1fr;gap:16px;margin-top:19px}.day>svg{position:absolute;right:0;top:0;height:100%;width:65%;opacity:.35}.day button{color:white;background:#ffffff18;border-color:#fff4;font-size:12px;padding:8px 13px}.top,.tools{flex-wrap:wrap}.tools select{max-width:170px;font-size:13px}.cal{display:grid;grid-template-columns:repeat(7,1fr);gap:5px;margin-top:20px}.cal div{min-width:0;padding:10px 5px;background:#fff5;border-radius:9px;min-height:72px;overflow-wrap:anywhere}.cal b{display:block;margin-top:9px;font-size:12px}.cal .up{background:#87b29a44}.cal .down{background:#d8938344}dialog{background:#f5f4f0f5}.memo{white-space:pre-wrap;overflow-wrap:anywhere}.mobile{display:none}
@media(max-width:1100px){.grid:not(.stats){grid-template-columns:1fr;gap:0}.stats{grid-template-columns:1fr 1fr;row-gap:0}.top{gap:10px}}
@media(max-width:850px){header{position:relative;inset:auto;width:94%;margin:10px auto;flex-direction:row;align-items:center;justify-content:space-between;padding:10px;gap:5px;border-radius:17px}header .flex{margin:0;padding:0}strong{padding:0 4px;font-size:24px}.avatar,header>.dark{display:none}.mobile{display:block}nav{display:none;order:5}header.open nav{display:grid;grid-template-columns:1fr 1fr;width:100%}nav small{display:none}nav button{font-size:12px;padding:10px 5px;gap:6px}main{margin:20px auto;width:94%}.day .values{grid-template-columns:1fr 1fr}.day b,.stats b{font-size:20px}.tools select{flex:1;min-width:0;padding:10px 4px}.card,section{padding:14px}.cal{gap:2px}.cal div{padding:6px 2px}.cal b{font-size:10px}.day>svg{width:100%}.top .tools select{max-width:38%}.stats{column-gap:10px}.day small,.stats small{font-size:9px}.tools{justify-content:flex-start}.tools button{padding:10px 7px;font-size:12px}}
:root{--line:#2529251c;--ink:#202421;--muted:#666a64}
body{background:linear-gradient(115deg,#e6e5df,#f6f5f1 52%,#eaece7) fixed;color:var(--ink);font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;font-variant-numeric:tabular-nums}
header{inset:0 auto 0 0;width:215px;border:0;border-right:1px solid var(--line);padding:27px 17px 16px;background:#ffffff45;box-shadow:none;border-radius:0}
strong{display:flex;align-items:center;gap:9px;padding:0 10px 19px;font-size:23px;letter-spacing:-1.2px}
nav{gap:2px}nav button{font-size:13px;font-weight:450;color:#555952;padding:10px;border:0;border-radius:7px}nav button.on{box-shadow:0 1px 3px #1518130c;color:#141915;font-weight:600}nav small{margin:25px 10px 7px}nav svg{flex:none}header .flex{border-top:1px solid var(--line);padding:16px 5px 0}.avatar{font-size:11px;padding:9px;background:#d9dcd4!important}#status:before{color:#899087}#status[data-ok]:before{color:#388561}
main{margin:0 0 0 215px;padding:32px clamp(24px,3.4vw,64px) 60px;max-width:1660px}h1{font-size:27px;letter-spacing:-1px}h2{font-size:16px;font-weight:600;letter-spacing:-.35px}
button,select,input,textarea{font:inherit;font-size:13px;padding:9px 12px;border:1px solid var(--line);border-radius:7px;background:#ffffff66}button{font-weight:550}button:hover{filter:none;background:#ffffffaa}.dark{background:#252a26;box-shadow:none}.dark:hover{background:#40463f}.top{padding-bottom:21px;border-bottom:1px solid var(--line)}.tools{gap:7px}
section{border-radius:13px;box-shadow:0 2px 6px #30322604;background:#ffffff8c;border:1px solid #ffffffdb;padding:21px;margin-top:16px}
.summary{display:grid;grid-template-columns:1.65fr repeat(4,1fr);gap:18px;align-items:end;padding:25px 0 10px}.summary small,.session small{display:block;font-size:12px;letter-spacing:.1px}.summary b{display:block;font-size:clamp(20px,1.8vw,29px);font-weight:500;letter-spacing:-.9px;margin-top:5px;line-height:1.22}.summary>div:first-child b{font-size:clamp(29px,2.65vw,42px);letter-spacing:-1.5px}.summary>div+div{padding-left:18px;border-left:1px solid var(--line)}.up,.link{color:#22684e}.down{color:#a04c3d}
.grid{gap:16px;grid-template-columns:minmax(0,1.68fr) minmax(335px,1fr)}.grid section{margin-top:12px}.chart{height:212px;margin-top:14px;touch-action:pan-y}.curve select{padding:5px 8px;font-size:12px}.curve{position:relative}.curve output{position:absolute;top:52px;right:20px;background:#202720;color:white;padding:5px 9px;font-size:12px;border-radius:5px;pointer-events:none}.curve output:empty{display:none}
.rule{margin-top:17px}.rule b{font-weight:500}.track{height:5px;margin-top:8px}.pill{background:transparent!important;color:#59655b;box-shadow:none;font-weight:500;padding:0}.session{display:flex;align-items:center;justify-content:space-between;padding:17px 0;gap:12px;border-bottom:1px solid var(--line)}.session b{font-weight:550}.session .link,.link{border:0;box-shadow:none;font-size:13px}.session small{margin-bottom:3px}
.ledger{padding:0;overflow:hidden}.ledger>.row{padding:16px 21px 12px}.item{margin:0;padding:13px 21px;border:0;border-top:1px solid var(--line);grid-template-columns:1fr 1fr 1fr 1.2fr 1fr;font-weight:400;gap:10px}.item span:first-child,.item span:last-child{font-weight:600}.item small{font-size:13px}.labels{font-size:11px;color:var(--muted);padding-block:9px;background:#292d2805}.labels span:last-child{text-align:right}.ledger p{padding:0 21px 20px}.item em{font-style:normal;color:#5e625e}.ledger .setup{display:block}.ledger .item span:last-of-type{text-align:right}dialog{border-radius:14px}.mobile{display:none}
@media(max-width:1130px){.grid:not(.stats){grid-template-columns:1fr 1fr;gap:12px}.summary{gap:9px}.summary>div+div{padding-left:10px}.grid section{padding:16px}.session{font-size:12px}}
@media(max-width:980px){.grid:not(.stats){grid-template-columns:1fr;gap:0}.session{flex-wrap:wrap}}
@media(max-width:850px){header{width:100%;padding:12px 5%;margin:0;border:0;border-bottom:1px solid var(--line)}strong{padding:0;font-size:21px}.mobile{display:block;border:0;background:none;order:-1}header .flex{padding:0;border:0}main{margin:0;width:100%;padding:20px 4% 48px}.top{padding-bottom:15px}.tools{width:auto}.tools select{flex:auto}.top .tools select{max-width:150px}.grid:not(.stats){grid-template-columns:1fr}.item,.ledger>.row{padding-inline:15px}}
@media(max-width:650px){.tools{width:100%;display:grid;grid-template-columns:1fr 1fr}.tools:has(select+select){grid-template-columns:1fr 1.1fr auto}.top .tools select{max-width:100%;width:100%;font-size:12px}.summary{grid-template-columns:1fr 1fr;gap:15px;padding:17px 2px 6px}.summary>div:first-child{grid-column:1/-1}.summary>div:first-child b{font-size:34px}.summary>div+div{padding:0;border:0}.summary b{margin-top:2px}.session{display:grid;grid-template-columns:1fr 1fr;gap:12px}.session .link{text-align:left;padding:0}.session b{font-size:14px}.chart{height:174px}.ledger .setup{display:none}.item{grid-template-columns:1.15fr .9fr .8fr 1fr;gap:5px;font-size:12px}.item small{font-size:11px}.grid h2{font-size:15px}.rule{font-size:12px}.rule b{font-size:11px}.labels{font-size:11px}nav button{font-size:12px;padding:10px 4px}.top h1{font-size:23px}.ledger>.row{padding:13px}.item{padding:12px}.labels{padding-block:7px}}
#refresh{display:grid;place-items:center;width:42px;height:42px;padding:0;flex:none;border:0;background:transparent}#refresh:hover{background:#fff8}#refresh:disabled svg{animation:spin 1s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}header .flex{gap:4px}#status{max-width:114px}@media(max-width:420px){#status{max-width:77px;font-size:11px}header{padding-inline:2%}}@media(prefers-reduced-motion:reduce){#refresh:disabled svg{animation:none}}.flags{display:flex;align-items:center;justify-content:center;gap:3px;border:0;background:transparent;padding:6px 0;width:100%}.news a{color:#385649;font-size:13px}.news h3{margin:21px 0 6px;font-size:14px}.news svg{vertical-align:middle}.event{display:grid;grid-template-columns:82px 16px 42px 1fr;gap:10px;align-items:center;padding:13px 0;border-top:1px solid var(--line)}.event time{color:#585e57}.news button{margin-top:12px}@media(max-width:550px){.event{grid-template-columns:64px 15px 32px 1fr;gap:6px;font-size:12px}.flags svg{width:12px}.cal div{min-height:82px}}html,body{overscroll-behavior-y:contain}#pull{position:fixed;pointer-events:none;z-index:100;top:env(safe-area-inset-top,0px);left:50%;background:#282c29;color:white;border-radius:28px;padding:10px 17px;font-size:13px;white-space:nowrap;box-shadow:0 4px 18px #0002}header>strong{touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;padding-block:10px}header>strong svg{pointer-events:none}
@media(max-width:850px){header:not(.open){position:sticky;top:0;z-index:50;background:#f5f5f1ef;padding-block:5px}#refresh{display:flex;width:auto;gap:4px;padding:0 6px;font-size:12px}#refresh:after{content:"Refresh"}#status{max-width:66px;font-size:11px}header>strong{font-size:18px;gap:5px}header>strong svg{width:20px}.mobile{padding-inline:5px}}
@media(max-width:370px){#refresh:after{content:none}#refresh{width:40px}}html,body,main,button,a,summary,select,input,textarea,dialog{touch-action:manipulation}
.cal{gap:5px;margin-top:15px}.cal>small{text-align:center;padding:3px 0}
.dayCell{display:flex;flex-direction:column;align-items:flex-start;gap:5px;padding:9px 7px;min-height:82px;background:#ffffff6b;border:1px solid #0000000b;border-radius:9px;min-width:0;font-weight:500;color:#2a302e;transition:background-color .14s,border-color .14s}
.dayCell[aria-current=date]{border-color:#426453;background:#e0ece4}
.dayCell:active{background:#dce3dd}.dayCell .marks,.marks span,.legend{display:flex;flex-wrap:wrap;align-items:center;gap:4px}.marks span{font-size:11px;gap:2px}.marks svg{width:12px}.dayCell b{font-size:12px;overflow-wrap:anywhere;max-width:100%;margin-top:auto}
.legend{margin-top:13px;gap:6px;font-size:12px;color:#535954}.legend small{margin-left:auto;font-size:12px}
#schedule{max-height:80dvh;overscroll-behavior:contain}#schedule button{float:right;width:40px;height:40px;padding:0;font-size:20px}#details h2{margin:6px 0 18px;font-size:20px}#details p{margin-top:10px}.event time{white-space:nowrap}.news details{margin-top:14px;font-size:13px}.news summary{cursor:pointer}
@media(max-width:550px){section.monthView{padding:12px}.cal{gap:3px}.dayCell{min-height:69px;padding:5px 3px;gap:3px;border-radius:6px}.marks span{font-size:10px;gap:1px}.marks svg{width:10px}.dayCell .marks{gap:2px}.dayCell b{font-size:10px}.legend{font-size:11px}.event{font-size:12px;grid-template-columns:64px 14px 30px 1fr}.event time{font-size:11px}#schedule{padding:17px}section,.card{backdrop-filter:none;-webkit-backdrop-filter:none}input,textarea,form select{font-size:16px}}
@media(prefers-reduced-motion:no-preference){dialog[open]{animation:rise .17s ease-out}dialog[open]::backdrop{animation:shade .16s ease-out}@keyframes rise{from{transform:translateY(10px);opacity:0}}@keyframes shade{from{opacity:0}}}
@media(prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
</style>
<div id=pull hidden role=status></div><header><strong><svg width="25" height="25" viewBox="0 0 24 24" fill="currentColor"><path d="M1 22 11 2h5L6 22zm8 0L19 2h5L14 22z"/></svg>Forma</strong><button class=mobile onclick="this.parentNode.classList.toggle('open')">☰ Menu</button><nav id=nav></nav><div class=flex><span id=status role=status>Connecting</span><button id=refresh aria-label="Refresh journal" title="Refresh journal" onclick="refreshJournal()"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10a8 8 0 1 0 0 5M20 4v6h-6"/></svg></button></div></header><div id=updateNote hidden role=status style="position:fixed;bottom:12px;left:50%;transform:translateX(-50%);background:#282c29;color:white;padding:10px 18px;border-radius:12px;z-index:101">Update ready. Finish editing to refresh.</div><main id=main></main><dialog id=schedule aria-label="Daily news" onclick="if(event.target===this)this.close()"><button aria-label="Close" onclick="this.closest('dialog').close()">×</button><div id=details></div></dialog><dialog id=modal><form id=form></form></dialog>
<script>
const $=id=>document.getElementById(id),esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;').replaceAll('>','&gt;'),nyDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}),nyTime=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'}),day=(n=0)=>new Date(Date.parse(nyDay.format(Date.now()))+n*86400000).toISOString().slice(0,10),date=d=>new Date(d+'T12:00Z').toLocaleDateString('en-AU',{timeZone:'America/New_York',day:'numeric',month:'short'}),demo={id:'demo',name:'No challenge',phase:'Not started',base:0,target:0,daily:0,max:0,min:0,currency:'USD'},samples=[]
let records=JSON.parse(localStorage.records||'[]'),queue=JSON.parse(localStorage.pending||'[]'),selected=localStorage.selected,tab=0,busy=false,account,trades,range=0
const money=n=>(n<0?'−':'')+({EUR:'€',GBP:'£',AUD:'A$',USD:'$'}[account.currency])+Math.abs(n).toLocaleString('en-US',{maximumFractionDigits:2}),tone=n=>n<0?'down':'up',sum=a=>Math.round(a.reduce((s,t)=>s+Number(t.p),0)*100)/100
function merge(arr,x){return [...arr.filter(t=>t.id!==x.id),x]}
async function sync(){
if(busy)return;busy=true;$('refresh').disabled=true
try{while(queue.length){$('status').textContent='Saving…';let r=await fetch('/records',{method:'POST',headers:{'x-journal':'1','Content-Type':'application/json'},body:JSON.stringify(queue[0])});if(!r.ok||await r.json()!==true)throw Error();queue.shift();localStorage.pending=JSON.stringify(queue)}
let r=await fetch('/records',{cache:'no-store'});if(!r.ok)throw Error();let data=await r.json();if(!Array.isArray(data))throw Error()
if(!queue.length){if(JSON.stringify(data)!=JSON.stringify(records)){records=data;localStorage.records=JSON.stringify(records);render()}$('status').textContent='Synced'}
}catch{$('status').textContent=queue.length?'Saved locally • retrying':'Offline • retrying'}finally{$('status').toggleAttribute('data-ok',$('status').textContent=='Synced');$('refresh').disabled=false;busy=false;if(queue.length&&$('status').textContent=='Synced')sync()}}
function save(x){queue.push(x);localStorage.pending=JSON.stringify(queue);records=merge(records,x);localStorage.records=JSON.stringify(records);$('modal').close();render();sync()}
function choose(id){market="";localStorage.selected=selected=id;render()}
function go(i){$('nav').parentNode.classList.remove('open');tab=i;render();if(tab==2)fetchNews()}
let market='',month=0,focusDate=day(),full=[]
function sidebar(names,sample){
let icons=['M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z','M5 3h15v18H5zM9 3v18M12 8h5','M3 5h18v16H3zM3 10h18M8 3v5M16 3v5','M3 19h18M6 15v-4M12 15V4M18 15V8','M3 8h18v13H3zM8 8V4h8v4M3 13h18','M4 4h16v16H4zM8 9h8M8 14h5','M3 17l6-7 5 4 7-10M15 4h6v6','M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14','M5 2h14v20H5zM8 6h8M8 11h2m4 0h2M8 16h2m4 0h2','M4 12l5 5L20 5']
$('nav').innerHTML=names.map((n,i)=>(i==5?'<small>Plan</small>':i==9?'<small>Review</small>':'')+'<button class="'+(tab==i?'on':'')+'" onclick="go('+i+')"><svg width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" fill="none" stroke-width="1.6"><path d="'+icons[i]+'"/></svg>'+n+'</button>').join('')

}
const markets=['EUR/USD','NQ','MNQ'],steps=['HTF bias, liquidity and FVGs mapped','Liquidity swept','Displacement confirmed','FVG inverted','Entry confirmed']
function plan(){
return '<section><h2>ICT · Inversion Fair Value Gap</h2><p>EUR/USD · NQ · MNQ &nbsp; / &nbsp; 1:1 reward to risk</p><ol>'+steps.map(v=>'<li>'+v+'</li>').join('')+'</ol><p>Backtesting window · 7–10 am New York time. Use the technical stop to size each position.</p><p>USD plan · $100 risk per trade, reduced to $50 at $500 or less remaining drawdown. Two attempts per session. Stop after two losses or $200 daily loss.</p></section>'}
function riskLine(a,all,d){
let t=all.filter(x=>x.date==d),losses=t.filter(x=>x.p<0).length,remaining=a.base*a.max/100+sum(all.filter(x=>x.date<=d)),usd=a.currency=='USD',stop=losses>=2||t.length>=2||remaining<=0||(usd&&sum(t)<=-200)
return '<p>IFVG · '+t.length+'/2 attempts · '+losses+'/2 losses'+(stop?' · Plan limit reached':usd?' · Planned risk '+money(remaining<=500?50:100):' · USD risk rules inactive')+' · One session per trade date</p>'}
function today(a,days,daily){
let t=full.filter(t=>t.date==day()),n=0;for(let x of t.reverse()){if(x.p>=0)break;n++}
return '<div class=session><div><small>Today · '+date(day())+'</small><b>'+money(sum(t))+' P&L</b></div><div><small>Closed trades</small><b>'+t.length+'</b></div><div><small>Daily loss room</small><b>'+money(Math.max(0,daily+Math.min(sum(t),0)))+'</b></div><div><small>Consecutive losses</small><b>'+n+'</b></div><button class=link onclick="go(5)">Daily plan →</button></div>'+(a.id=='demo'?'':riskLine(a,full,day()))}
let news=JSON.parse(localStorage.ffNews||'null'),loadingNews=false,newsError=false,picked=''
function folder(impact){return '<svg aria-label="'+impact+' impact" role="img" width="15" height="13" viewBox="0 0 20 16"><path fill="'+(impact=='High'?'#d33535':'#ea851d')+'" d="M0 2Q0 0 2 0H7L10 3H18Q20 3 20 5V14Q20 16 18 16H2Q0 16 0 14Z"/></svg>'}
function nyWeek(k){
let ms=Date.parse(k)
return new Date(ms-new Date(ms).getUTCDay()*86400000).toISOString().slice(0,10)
}
let byDate=new Map(),coverage={},calendarMonth
function indexNews(){
byDate.clear()
for(let e of news?.events||[]){
if(!['USD','EUR'].includes(e.country)||!['High','Medium'].includes(e.impact)||!Number.isFinite(Date.parse(e.date)))continue
let k=nyDay.format(new Date(e.date))
if(!byDate.has(k))byDate.set(k,[])
byDate.get(k).push(e)
}
coverage=news?.coverage||{}
}
indexNews()
function mergeWeek(k,events,stamp){
if(!stamp||stamp<(coverage[k]||0))return
let old=(news?.events||[]).filter(e=>nyWeek(nyDay.format(new Date(e.date)))!==k)
let unique=new Map([...old,...events].map(e=>[[e.country,e.title,Date.parse(e.date)].join('|'),e]))
news={coverage:{...coverage,[k]:stamp},events:[...unique.values()].sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)),stamp:Math.max(news?.stamp||0,stamp)}
indexNews()
localStorage.ffNews=JSON.stringify(news)
}
function loadExport(data,k){
if(!Array.isArray(data))throw Error()
let valid=data.filter(e=>e?.title&&e.impact&&e.country&&Number.isFinite(Date.parse(e.date))&&nyWeek(nyDay.format(new Date(e.date)))===k)
if(!valid.length)throw Error()
mergeWeek(k,valid.filter(e=>['EUR','USD'].includes(e.country)&&['High','Medium'].includes(e.impact)).map(({country,title,date,impact})=>({country,title,date,impact})),Date.now())
}
async function fetchNews(){
if(loadingNews)return
loadingNews=true
let keys=[nyWeek(day()),nyWeek(day(7))]
try{
let r=await fetch('/news',{cache:'no-store'}),data=await r.json()
if(r.ok&&Array.isArray(data.events))keys.forEach((k,i)=>mergeWeek(k,data.events.filter(e=>nyWeek(nyDay.format(new Date(e.date)))===k),data.weeks?.[i]))
}catch{}
try{
await Promise.allSettled(keys.map(async(k,i)=>{
if(Date.now()-(coverage[k]||0)<1200000||Date.now()-Number(localStorage['attempt'+k]||0)<600000)return
localStorage['attempt'+k]=Date.now()
let r=await fetch('https://nfs.faireconomy.media/ff_calendar_'+(i?'next':'this')+'week.json',{referrerPolicy:'no-referrer',credentials:'omit',signal:AbortSignal.timeout(8000)})
if(r.ok)loadExport(await r.json(),k)
}))
}finally{
loadingNews=false
if(tab===2){
for(let cell of document.querySelectorAll('.dayCell'))cell.querySelector('.marks').innerHTML=flags(cell.dataset.day)
if($('agenda')&&!$('agenda').querySelector('details[open]'))$('agenda').innerHTML=headlines(calendarMonth)
if($('schedule').open)fillDay(picked)
}
}
}
function flags(k){
let events=byDate.get(k)||[]
return ['High','Medium'].map(i=>{let n=events.filter(e=>e.impact===i).length;return n?'<span>'+folder(i)+n+'</span>':''}).join('')
}
function rows(k){
return (byDate.get(k)||[]).map(e=>'<div class=event><time>'+nyTime.format(new Date(e.date))+'</time>'+folder(e.impact)+'<b>'+e.country+'</b><span>'+esc(e.title)+'</span></div>').join('')
}
function statusLine(k){
let stamp=coverage[nyWeek(k)]
if(!stamp)return loadingNews?'Checking news…':'News unavailable for this week.'
return (Date.now()-stamp>1200000?'Cached · ':'Updated ')+date(nyDay.format(stamp))+' · '+nyTime.format(stamp)+' ET'
}
function fillDay(k){
let t=trades.filter(x=>x.date===k)
$('details').innerHTML='<p>New York time · USD & EUR</p><h2>'+new Date(k+'T12:00Z').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',timeZone:'America/New_York'})+'</h2>'+(t.length?'<p>'+t.length+' closed · '+money(sum(t))+'</p>':'')+(rows(k)||(coverage[nyWeek(k)]?'<p>No matching events in the loaded data.</p>':''))+'<p>'+statusLine(k)+'</p>'
}
function showDay(k){
picked=k;fillDay(k)
$('schedule').showModal()
}
function headlines(d){
let keys=month===0?Array.from({length:8},(_,i)=>day(i)):[...byDate.keys()].filter(k=>k.startsWith(d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')))
let list=keys.filter(k=>byDate.has(k)).map(k=>'<h3>'+date(k)+'</h3>'+rows(k)).join('')
return '<div class=row><h2>'+(month===0?'Week ahead':'Monthly news')+'</h2><a href="https://www.forexfactory.com/calendar" target="_blank" rel="noopener">Forex Factory ↗</a></div><p>New York time · USD & EUR</p>'+list+'<p>'+statusLine(month===0?day():keys[0]||day())+'</p>'+(month===0&&!coverage[nyWeek(day(7))]&&!loadingNews?'<p>Next week’s feed is unavailable.</p>':'')+'<details><summary>Import weekly news</summary><p>Save the <a href="https://nfs.faireconomy.media/ff_calendar_thisweek.json" target="_blank" rel="noopener">Forex Factory JSON export</a> and select it here. Imports stay on this device.</p><input type=file accept=".json,application/json" onchange="importNews(this)"><p id=importStatus></p></details>'
}
async function importNews(el){
if(!el.files[0])return
try{
let data=JSON.parse(await el.files[0].text())
if(!Array.isArray(data)||!data.length)throw Error()
loadExport(data,nyWeek(nyDay.format(new Date(data[0].date))))
render()
}catch{$('importStatus').textContent='Choose a valid Forex Factory weekly JSON file.'}
}
function view(a,names){
if(tab==2){
let d=new Date(day().slice(0,7)+'-01T12:00');d.setMonth(d.getMonth()+month);calendarMonth=d;let todayNY=day();let cells='<i></i>'.repeat((d.getDay()+6)%7)
for(let i=1;i<=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();i++){d.setDate(i);let k=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(i).padStart(2,'0')].join('-'),t=trades.filter(x=>x.date==k);cells+='<button class=dayCell data-day="'+k+'" '+(k===todayNY?'aria-current="date"':'')+' onclick="showDay(this.dataset.day)">'+i+'<span class=marks>'+flags(k)+'</span>'+(t.length?'<b class="'+tone(sum(t))+'">'+money(sum(t))+'</b>':'')+'</button>'}
return '<section class=monthView><div class=row><button aria-label="Previous month" onclick="month--;render()">‹</button><h2>'+d.toLocaleDateString('en-AU',{month:'long',year:'numeric'})+'</h2><button aria-label="Next month" onclick="month++;render()">›</button></div><div class=legend>'+folder('High')+' High &nbsp; '+folder('Medium')+' Medium <small>New York · ET</small></div><div class=cal>'+['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(n=>'<small>'+n+'</small>').join('')+cells+'</div></section><section class=news id=agenda>'+headlines(d)+'</section>'}
if(tab==3)return ['symbol','side','setup'].map((k,i)=>'<section><h2>By '+['instrument','direction','setup'][i]+'</h2>'+[...new Set(trades.map(x=>x[k]))].map(v=>{let ts=trades.filter(x=>x[k]==v);return '<div class="row rule"><b>'+esc(v||'Unspecified')+'</b><small>'+ts.length+' trades · '+Math.round(ts.filter(x=>x.p>0).length/ts.length*100)+'% wins</small><b class="'+tone(sum(ts))+'">'+money(sum(ts))+'</b></div>'}).join('')+'<p>Net P&L · '+trades.length+' closed trades</p></section>').join('')
if(tab==8)return '<section><h2>Position size · '+a.currency+'</h2><p>Enter your cash risk, stop distance and value per point per unit in account currency.</p><form style="margin-top:20px" oninput="calc()"><label>Cash risk<input type=number placeholder=0 id=risk min=0></label><label>Stop in points<input type=number placeholder=0 id=stopPts min=0></label><label>Value per point<input type=number placeholder=0 id=point min=0></label><label>Units<h2 id=units>0</h2></label></form></section>'
let key=tab==7?'book':tab==6?week(focusDate):focusDate,id='note-'+tab+'-'+a.id+'-'+key,note=records.find(x=>x.key==id)
return ([5,7].includes(tab)?plan():'')+'<section><div class="row top"><h2>'+names[tab]+'</h2>'+(tab==7?'':'<input type=date value="'+focusDate+'" onchange="if(this.value){focusDate=this.value;render()}">')+'</div><p>'+({5:'Session goals, key levels and conditions to avoid.',6:'Week of '+key+' · EUR/USD, NQ and MNQ · Bias, liquidity targets and invalidation.',7:'Add your exact confirmation, technical stop and exit criteria.',9:'What worked, what changed and what to improve next time.'})[tab]+'</p><p class=memo>'+esc(note?.text)+'</p>'+(a.id=='demo'?'<p>Create a challenge to save notes.</p>':'<button class=dark onclick="memo(this.dataset.key)" data-key="'+id+'">'+(note?'Edit':'Add')+' notes</button>')+'</section>'
}
function week(k){let d=new Date(k+'T12:00Z');d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10)}
function calc(){let n=$('risk').value/($('stopPts').value*$('point').value);$('units').textContent=n>0&&isFinite(n)?Math.floor(n*10000)/10000:'0'}
function memo(key){let f=$('form'),old=records.find(x=>x.key==key),acc=account.id;f.innerHTML='<label class=wide>Notes<textarea name=text maxlength=5000 rows=10>'+esc(localStorage.getItem(key)??old?.text)+'</textarea></label><div class=row><button type=button onclick="this.closest(&quot;dialog&quot;).close()">Close</button><button class=dark>Save notes</button></div>';f.oninput=()=>localStorage.setItem(key,f.elements.text.value);f.onsubmit=e=>{e.preventDefault();localStorage.removeItem(key);save({key,account:acc,id:old?.id||crypto.randomUUID(),text:f.elements.text.value})};$('modal').showModal()}
let readings=[]
function inspectPoint(e){
let svg=e.currentTarget,r=svg.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*svg.viewBox.baseVal.width
let point=readings.reduce((a,b)=>Math.abs(b.x-x)<Math.abs(a.x-x)?b:a)
if(!point.label)return
$('readout').textContent=point.label
$('marker').setAttribute('transform','translate('+point.x+' '+point.y+')')
$('marker').style.display='block'
}
function chart(){
if(!trades.length)return '<div class=chart style="display:grid;place-items:center;background:repeating-linear-gradient(transparent 0 41px,#8882 41px 42px)"><small>No closed trades</small></div>'
let ts=trades.filter(t=>!range||t.date>=day(1-range)),v=[(market?0:+account.base)+sum(trades)-sum(ts)]
ts.forEach(t=>v.push(v.at(-1)+Number(t.p)))
if(v.length==1)v.push(v[0])
let hi=Math.max(...v),lo=Math.min(...v),pad=(hi-lo)*.12||100;hi+=pad;lo-=pad
let w=Math.max(235,Math.min(820,innerWidth>1130?(innerWidth-215)*.55-60:innerWidth>980?(innerWidth-215)*.45-45:innerWidth>850?innerWidth-325:innerWidth*.92-36)),left=Math.min(110,money(hi).length*7+12),pts=v.map((n,i)=>[left+i*(w-left-10)/(v.length-1),10+166*(hi-n)/(hi-lo)]),end=pts.at(-1)
readings=pts.map(([x,y],i)=>({x,y,label:ts.length?((i?date(ts[i-1].date):'Start')+' · '+money(v[i])):''}))
return '<output id=readout></output><svg class=chart onpointermove="inspectPoint(event)" onpointerdown="inspectPoint(event)" onpointerleave="document.getElementById(&quot;readout&quot;).textContent=&quot;&quot;;document.getElementById(&quot;marker&quot;).style.display=&quot;none&quot;"  viewBox="0 0 '+w+' 210" preserveAspectRatio="none"><defs><linearGradient id=g x2="0" y2="1"><stop stop-color="#64776d" stop-opacity=".19"/><stop offset="1" stop-color="#64776d" stop-opacity="0"/></linearGradient></defs><g font-size="11" fill="#656660">'+[0,1,2,3,4].map(i=>'<text y="'+(14+i*41.5)+'">'+money(Math.round(hi-i*(hi-lo)/4))+'</text><path stroke="#d1d0c9" stroke-dasharray="4 4" d="M'+left+' '+(10+i*41.5)+'H'+w+'"/>').join('')+'<text x="'+left+'" y="204">'+(ts.length?date(ts[0].date):'No trades in period')+'</text><text text-anchor="end" x="'+(w-5)+'" y="204">'+(ts.length>1?date(ts.at(-1).date):'')+'</text></g><path fill="url(#g)" d="M'+pts.join(' L')+'V180H'+left+'Z"/><polyline points="'+pts.join(' ')+'" fill="none" stroke="#395749" stroke-width="2.25" stroke-linejoin="round"/><circle cx="'+end[0]+'" cy="'+end[1]+'" r="5" fill="#395749" stroke="white" stroke-width="2"/><g id="marker" style="display:none"><circle r="6" fill="#202721" stroke="white" stroke-width="2"/></g></svg>'}
function rule(label,n,m,c,fmt=money){return '<div class=rule><div class=row>'+label+'<b>'+fmt(n)+' / '+fmt(m)+'</b></div><div class=track><div style="background:'+c+';width:'+Math.min(100,Math.max(0,m?n/m*100:0))+'%"></div></div></div>'}
function render(){
let accounts=records.filter(t=>!t.account&&!t.deleted);if(!accounts.length)accounts=[demo]
account=accounts.find(a=>a.id==selected)||accounts[0]
let a=account,sample=a.id=='demo'
trades=sample?samples:records.filter(t=>t.account==a.id&&!t.deleted&&!t.key).sort((a,b)=>(a.date+a.time+a.id).localeCompare(b.date+b.time+b.id))
full=trades;let names=['Dashboard','Trade journal','Trading calendar','Analytics','Prop firms','Daily preparation','Weekly bias','Playbook','Risk calculator','Performance review'],net=sum(trades),wins=trades.filter(t=>t.p>0),loss=-sum(trades.filter(t=>t.p<0)),days={},bal=0,worst=0,dailyWorst=0
for(let t of trades){bal+=+t.p;days[t.date]=(days[t.date]||0)+Number(t.p);worst=Math.max(worst,-bal);dailyWorst=Math.max(dailyWorst,-days[t.date])}
let count=Object.keys(days).length,target=a.base*a.target/100,max=a.base*a.max/100,daily=a.base*a.daily/100,state=sample?'Not started':worst>=max-1e-7||dailyWorst>=daily-1e-7?'Limit reached':net>=target-1e-7&&count>=a.min?'Goals met':'In progress'
sidebar(names,sample)
if(!markets.includes(market)&&!full.some(x=>x.symbol==market))market=''
if(market&&tab<4)trades=full.filter(t=>t.symbol==market)
let filter=tab<4?'<select aria-label="Market" onchange="market=this.value;render()"><option value="">All markets</option>'+[...new Set([...markets,...full.map(x=>x.symbol)])].map(v=>'<option '+(market==v?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select>':''
let progress='<section><div class=row><h2>Challenge progress</h2><span class=pill style="background:#f8eee9">'+state+'</span></div>'+rule('Profit target',net,target,'#516858')+rule('Daily loss today',Math.max(0,-(days[day()]||0)),daily,'#937d6e')+rule('Peak loss from start',worst,max,'#756f66')+(sample||+a.min?rule('Trading days',count,+a.min,'#617071',String):'')+'<p>'+esc(a.phase)+' · '+money(+a.base)+' '+a.currency+('')+'</p></section>'
let list='<section class=ledger><div class=row><h2>'+(tab?'Trade history':'Recent trades')+'</h2>'+(tab?'<small>'+trades.length+' trades</small>':'<button class=link onclick="go(1)">View all →</button>')+'</div><div class="item labels"><span>Instrument</span><span>Date</span><span>Side</span><span class=setup>Setup</span><span>Net P&L</span></div>'+([...trades].reverse().slice(0,tab?undefined:4).map(t=>'<button class=item onclick="edit(true,\''+t.id+'\')"><span>'+esc(t.symbol)+'</span><small>'+date(t.date)+'</small><span>'+esc(t.side)+'</span><small class=setup>'+esc(t.setup)+'</small><span class="'+tone(t.p)+'">'+(t.p>0?'+':'')+money(+t.p)+'</span>'+(tab&&t.rr!==undefined?'<em>Checklist '+steps.filter((_,i)=>t['check'+i]).length+'/5 · Target '+esc(t.rr||1)+'R'+(+t.risk?' · Result '+(t.p/t.risk).toFixed(2)+'R':'')+'</em>':'')+(tab&&t.notes?'<em>'+esc(t.notes)+'</em>':'')+'</button>').join('')||'<p>Log your first closed trade to start tracking results.</p>')+'</section>'
$('main').innerHTML='<div class="row top"><h1>'+names[tab]+'</h1><div class=tools>'+filter+'<select aria-label="Challenge" onchange="this.value?choose(this.value):edit(false);render()">'+accounts.map(x=>'<option value="'+x.id+'" '+(x.id==a.id?'selected':'')+'>'+esc(x.name)+'</option>').join('')+'<option value="">＋ New challenge</option></select><button class=dark onclick="edit('+(!sample&&tab!=4)+')">＋ '+(sample||tab==4?'Challenge':'Log trade')+'</button></div></div>'+
(tab==1?list:tab!=0&&tab!=4?view(a,names):tab==4?progress+'<section><div class=row><h2>'+esc(a.name)+'</h2>'+(sample?'':'<button onclick="edit(false,account.id)">Edit rules</button>')+'</div><p>Static limits from starting balance. Worst intraday realised loss '+money(dailyWorst)+'. Daily totals reset by trade date. Open positions, trailing drawdown and firm-specific rules are excluded. Check your firm’s dashboard for official status.</p><p>Create a separate challenge for each phase. Switch using the menu above.</p></section>':
'<div class=summary><div><small>Account balance · '+a.currency+'</small><b>'+money(+a.base+net)+'</b></div>'+[['Net P&L',(sum(trades)>0?'+':'')+money(sum(trades))],['Win rate',trades.length?(trades.filter(t=>t.p>0).length/trades.length*100).toFixed(1)+'%':'0%'],['Profit factor',sum(trades.filter(t=>t.p<0))?(sum(trades.filter(t=>t.p>0))/-sum(trades.filter(t=>t.p<0))).toFixed(2):trades.length?'—':'0'],['Total trades',trades.length]].map(([k,v],i)=>'<div><small>'+k+'</small><b class="'+(i?'':tone(sum(trades)))+'">'+v+'</b></div>').join('')+'</div><div class=grid><section class=curve><div class=row><h2>'+(market?esc(market)+' P&L':'Balance history')+'</h2><select aria-label="Period" onchange="range=+this.value;render()">'+[0,7,30,90].map(n=>'<option value="'+n+'" '+(range==n?'selected':'')+'>'+(n?n+' days':'All time')+'</option>').join('')+'</select></div>'+chart()+'</section>'+progress+'</div>'+today(a,days,daily)+list)
}
function edit(trade,id){
let x=id?[...records,...samples].find(r=>r.id==id):{},acc=account.id,readonly=trade&&acc=='demo',key='draft'+(id|| (trade?acc:'new')),f=$('form')
x={...x,...JSON.parse(localStorage.getItem(key)||'{}')}
function field(k,l,d='',type='text',attr='required'){if(type=='number')attr+=' placeholder=0';let v=esc(x[k]??d);return '<label>'+l+(Array.isArray(type)?'<select name="'+k+'">'+type.map(o=>'<option '+(o==v?'selected':'')+'>'+o+'</option>').join('')+'</select>':'<input maxlength=55 '+attr+' name="'+k+'" type="'+type+'" value="'+v+'">')+'</label>'}
let num=(k,l,min=.01)=>field(k,l,'','number','required step=.01 min='+min)
f.innerHTML='<div class=row><h2>'+(readonly?'Sample':id?'Edit':'New')+(trade?' trade':' challenge')+'</h2><button type=button onclick="document.querySelector(\'dialog\').close()">×</button></div>'+(trade?field('symbol','Instrument',market||markets[0],[...new Set([...markets,x.symbol].filter(Boolean))])+field('side','Direction','Long',['Long','Short'])+field('date','Trade date (ET)',day(),'date')+field('time','Close time (ET)',new Date().toLocaleTimeString('en-GB',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}),'time')+field('p','Net P&L (+ / −)','','number','step=.01 required')+field('setup','Setup','ICT IFVG','text','')+field('risk','Actual risk ('+account.currency+')','','number','step=.01 min=0')+field('rr','Target R · plan 1:1','','number','step=.01 min=0')+'<div class=wide><b>IFVG checklist</b>'+steps.map((step,i)=>'<label style="display:block;margin-top:8px"><input style="display:inline;width:auto;margin:0 8px 0 0" type=checkbox name=check'+i+' '+(x['check'+i]?'checked':'')+'>'+step+'</label>').join('')+'</div>'+'<label class=wide>Notes & lessons<textarea name=notes maxlength=3000 rows=4>'+esc(x.notes)+'</textarea></label>':field('name','Firm / account name')+field('phase','Stage','')+num('base','Starting balance')+field('currency','Currency','USD',['USD','AUD','EUR','GBP'])+num('target','Profit target %')+num('daily','Daily loss limit %')+num('max','Static loss limit %')+field('min','Minimum days',0,'number','required min=0 step=1')+'<small class=wide>Enter the rules for your phase.</small>')+(readonly?'<small class=wide>Create a challenge to log your own trades.</small>':'<div class=row><button type=button id=discard>Discard draft</button>'+(id&&trade?'<button type=button class=down id=del>Delete</button>':'')+'<button class=dark>Save '+(trade?'trade':'challenge')+'</button></div>')
let data=()=>Object.fromEntries(new FormData(f))
f.oninput=()=>{if(!readonly)localStorage.setItem(key,JSON.stringify(data()))}
if($('discard'))$('discard').onclick=()=>{localStorage.removeItem(key);$('modal').close()}
if($('del'))$('del').onclick=()=>{if(confirm('Delete this trade?')){localStorage.removeItem(key);save({id,deleted:true})}}
f.onsubmit=e=>{e.preventDefault();if(readonly)return;let obj={...data(),id:id||crypto.randomUUID()};if(trade)obj.account=acc;else{market='';localStorage.selected=selected=obj.id;tab=0}localStorage.removeItem(key);save(obj)}
$('modal').showModal()
}
let checking=false,lastCheck=0
async function checkBuild(force=false){
if(checking||document.hidden||reloading||(!force&&Date.now()-lastCheck<3000))return
checking=true;lastCheck=Date.now()
try{
let r=await fetch('/version?t='+lastCheck,{cache:'no-store',signal:AbortSignal.timeout(8000)})
if(!r.ok)return
let {version}=await r.json()
if(!version||version==='BUILD_TAG'||document.hidden||reloading)return
if($('schedule').open||$('modal').open||gesture||queue.length||document.activeElement?.matches('input,textarea,select')||(tab===8&&[...document.querySelectorAll('main input')].some(i=>i.value))){
$('updateNote').hidden=false
return
}
sessionStorage.setItem('formaView',JSON.stringify({tab,month,market,range,picked,focusDate}))
let u=new URL(location.href)
if(u.searchParams.get('build')===version)return
u.searchParams.set('build',version)
reloading=true
location.replace(u.href)
}catch{}finally{checking=false}
}
function resumeApp(){if(document.hidden)return;checkBuild();sync();if(tab===2)fetchNews()}
document.addEventListener('dblclick',e=>{if(!e.target.closest('input,textarea,select,[contenteditable]'))e.preventDefault()})
let gesture=null,reloading=false
function cancelPull(){
gesture=null
if(!reloading)$('pull').hidden=true
}
document.addEventListener('touchstart',e=>{
cancelPull()
if(reloading||window.scrollY>2||e.touches.length!==1||$('schedule').open||$('modal').open||e.target.closest('input,textarea,select,[contenteditable]'))return
let t=e.touches[0]
gesture={x:t.clientX,y:t.clientY,ready:false}
},{passive:true})
document.addEventListener('touchmove',e=>{
if(!gesture)return
if(e.touches.length!==1||window.scrollY>2)return cancelPull()
let t=e.touches[0],dy=t.clientY-gesture.y,dx=Math.abs(t.clientX-gesture.x)
if(dy< -10||dx>Math.max(18,dy*1.3))return cancelPull()
if(e.cancelable&&dy>0)e.preventDefault()
gesture.ready=dy>=52
let el=$('pull')
el.hidden=dy<8
el.style.transform='translate(-50%,'+Math.min(52,dy*.65)+'px)'
el.textContent=gesture.ready?'↻ Release to refresh':'↓ Pull to refresh'
},{passive:false})
document.addEventListener('touchcancel',cancelPull)
document.addEventListener('touchend',e=>{
if(!gesture?.ready||e.touches.length||window.scrollY>2)return cancelPull()
if(e.cancelable)e.preventDefault()
refreshJournal()
},{passive:false})
async function refreshJournal(){
if(reloading||$('modal').open)return
if(tab===8&&[...document.querySelectorAll('main input')].some(i=>i.value)){
cancelPull()
await sync()
await checkBuild(true)
return
}
gesture=null
reloading=true
$('pull').hidden=false
$('pull').style.transform='translate(-50%,18px)'
$('pull').textContent='Refreshing…'
try{
if(navigator.onLine===false)throw Error()
if(busy)await new Promise((resolve,reject)=>{
let tries=0,timer=setInterval(()=>{if(!busy||++tries>100){clearInterval(timer);busy?reject():resolve()}},100)
})
await sync()
if(queue.length||$('status').textContent!=='Synced')throw Error()
sessionStorage.setItem('formaView',JSON.stringify({tab,month,market,range,picked,focusDate}))
let fresh=new URL(location.href)
fresh.searchParams.set('refresh',Date.now())
location.replace(fresh.href)
}catch{
$('pull').textContent='Couldn’t refresh. Try again.'
setTimeout(()=>{reloading=false;cancelPull()},1900)
}
}
try{
let last=sessionStorage.getItem('formaView')
if(last){
sessionStorage.removeItem('formaView')
;({tab,month,market,range,picked,focusDate}=JSON.parse(last))
if(tab===2)fetchNews()
}
}catch{}
render();sync();setInterval(sync,15000);setInterval(()=>{if(tab==2)fetchNews()},600000);onfocus=ononline=onpageshow=resumeApp;document.addEventListener('visibilitychange',resumeApp);setInterval(checkBuild,30000);$('modal').addEventListener('close',()=>checkBuild(true));checkBuild();let oldWidth=innerWidth,frame
onresize=()=>{if(innerWidth===oldWidth)return;oldWidth=innerWidth;cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{if(tab===0)render()})}
let lastNyDate=day()
setInterval(()=>{if(lastNyDate!==day()){lastNyDate=day();render();if(tab===2)fetchNews()}},30000)
</script></html>`
