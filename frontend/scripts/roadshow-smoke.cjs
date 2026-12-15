const {chromium}=require('playwright')
const fs=require('fs'),assert=require('assert')
const pathUtil=require('node:path')
process.chdir(pathUtil.resolve(__dirname,'..'))
const dir=pathUtil.resolve(process.env.ROADSHOW_OUTPUT || 'roadshow-results')+pathUtil.sep
fs.mkdirSync(dir,{recursive:true})
const log=console.log; fs.writeFileSync(dir+'checks.log','')
console.log=(...args)=>{fs.appendFileSync(dir+'checks.log',args.join(' ')+'\n');log(...args)}
;(async()=>{
const b=await chromium.launch({headless:true})
const p=await b.newPage({viewport:{width:1600,height:960},reducedMotion:'no-preference'})
p.on('pageerror',e=>console.log('PageError',e.message.slice(0,160)))
p.setDefaultTimeout(8000)
await p.route('**/*',async r=>{
 const url=new URL(r.request().url())
 if(url.host!=='localhost:4173')return r.abort()
 const path='dist'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname))
 if(fs.existsSync(path))return r.fulfill({path})
 errors.push(url.pathname);return r.fulfill({status:404,body:''})
})
const errors=[];p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});p.on('pageerror',e=>errors.push(e.message));try{
await p.clock.install()
await p.goto('http://localhost:4173/#/tool/analytics')
const wait=ms=>p.waitForTimeout(ms||350)
const shot=name=>p.screenshot({path:dir+name+'.png'})
const click=async s=>{await p.locator(s).first().click();await wait()}
const tid=id=>'[data-testid="'+id+'"]'
const snap=async(n,el)=>{
 if(el)await el.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}))
 await wait(450);await shot(n)
 const over=await p.evaluate(()=>[...document.querySelectorAll('.hk-shell,.final-dock,.hk-whiteboard-shell,.pm-layout,.ex-entry,.kb-citation,body,.ppt-duration,.ppt-cinema,.lesson-timeline,.review-strip,.an-drawer,.pane-stage')].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.className+'+'+(e.scrollWidth-e.clientWidth)))
 console.log(n,'overflow',JSON.stringify(over));assert.deepEqual(over,[])
}

const btn=async name=>{await p.getByRole('button',{name,exact:true}).first().click();await wait()}
const act=async n=>{await click('[data-act="'+n+'"]');await wait(500);assert.equal(await p.getAttribute('html','data-role'),n===4?'student':'teacher');console.log('act',n,p.url())}
await p.waitForSelector('.an-top-grid');await p.keyboard.press('Alt+d')
await btn('投影大屏高对比度');await btn('▶ 开始计时')
await act(1);await snap('p10_director_act1',p.locator('.an-top-grid'))
await btn('⏸ 暂停');await btn('↺ 重置');assert.equal(await p.innerText('.final-dock strong'),'04:00')
await btn('▶ 开始计时');await btn('提词');await btn('暗黑 / 亮色')
const q=p.locator('[aria-label=题目四象限诊断矩阵]')
await snap('p10_quadrant_clean',q)
assert(await q.evaluate(el=>[...el.querySelectorAll('g text')].length===6&&[...el.querySelectorAll('g text')].every(t=>[...el.querySelectorAll('circle,g text')].every(c=>{
 if(c.parentNode===t.parentNode)return true
 let a=t.getBoundingClientRect(),b=c.getBoundingClientRect()
 return a.bottom<b.top||a.top>b.bottom||a.right<b.left||a.left>b.right
}))))
await btn('提词');await btn('暗黑 / 亮色')
await click(tid('btn-analytics-to-lesson'))
await p.waitForSelector('.lesson-timeline');await snap('p10_context_banner')
assert((await p.innerText('.final-context')).includes('63.3%'));await btn('关闭学情提示')
await act(1);await q.locator('g').nth(1).click();await p.waitForSelector('.ppt-duration')
assert((await p.innerText('.final-context')).includes('83.1%'));await snap('p10_ppt_context')
await act(2);await click(tid('btn-ppt-cinema'));await p.waitForSelector('.ppt-cinema');await p.keyboard.press('Escape')
await btn('时间轴教案');await p.waitForSelector('.lesson-timeline')
await btn('自修复对比');await p.waitForSelector('.vr-diff article');await snap('p10_repair');await p.keyboard.press('Escape')
await act(3);await p.waitForSelector('.pm-play');await btn('收起');await click('.pm-play')
assert((await p.innerText('.pm-play')).includes('暂停'))
await snap('p10_director_act3_whiteboard')
assert(await p.evaluate(()=>document.querySelector('.hk-whiteboard-shell').getBoundingClientRect().bottom<=document.querySelector('.final-dock').getBoundingClientRect().top+1))
await p.keyboard.press('Alt+d');await act(4)
const field=p.locator(tid('take-q4-input'))
await field.fill("定义域x>0，f'(x)=\\frac{1-ax}{x}")
await snap('p10_director_act4_student',field)
await click(tid('btn-submit-exam'))
if(await p.locator(tid('btn-submit-exam-confirm')).count())await click(tid('btn-submit-exam-confirm'))
const report=p.locator('.ex-report').last()
await report.getByRole('button',{name:/苏格拉底/}).click();await p.waitForURL('**/tool/tutor');await wait(800)
assert((await p.locator('textarea').evaluateAll(es=>es.map(e=>e.value).join(' '))).includes('1-ax'))
await p.waitForSelector('.pm-lab');assert((await p.innerText('.pm-heading')).includes('ln'));await snap('p10_socratic')
await btn('双栏溯源知识库');await p.waitForSelector('.kb-citation');await snap('p10_kb');await p.keyboard.press('Escape');await wait()
const course=async()=>{await btn('艾宾浩斯复习');await p.waitForSelector('.review-strip')}
for(const i of [0,1,3]){
 await course();await p.locator('.review-nodes button').nth(i).click();await wait(800)
 console.log('review',i,p.url());if(i===0)await p.waitForSelector('.hk-whiteboard-shell')
 if(i===1)assert(p.url().includes('calendar'))
 if(i===3){assert((await p.innerText('body')).includes('请先选择答案'));await p.keyboard.press('Escape')}
}
for(const [i,label] of ['为该生生成个体靶向练习 →','进入错题苏格拉底辅导 →'].entries()){
 await act(1);await click('.an-student-chip');await btn(label);await p.waitForURL('**/tool/'+(i?'tutor':'exam'))
}
for(const sub of ['时间轴教案','影院 PPT']){
 await act(2);await btn(sub);await click(tid('teach-live'));await p.waitForSelector('.pm-play');console.log('live',sub)
}
await btn('↺ 重置');await btn('▶ 开始计时');await p.clock.fastForward(211000);await wait();assert.equal(await p.getAttribute('.final-dock strong','data-warn'),'true');await p.clock.fastForward(31000);await wait();assert.equal(await p.innerText('.final-dock strong'),'00:00');console.log('timer 30s warning + end OK');console.log('errors',JSON.stringify(errors));assert.deepEqual(errors,[])
} catch(e){await p.screenshot({path:dir+'failed.png'});console.log(e.stack,p.url(),JSON.stringify(errors));process.exitCode=1}finally{await b.close()}
})()
