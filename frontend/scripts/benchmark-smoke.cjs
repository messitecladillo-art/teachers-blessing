const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const output=path.resolve(process.env.BENCHMARK_UI_OUTPUT||'/private/tmp/zx16/browser');fs.mkdirSync(output,{recursive:true});
const base=process.env.BENCHMARK_UI_BASE||'http://127.0.0.1:4173';
let activeBrowser;
(async()=>{
 const browser=activeBrowser=await chromium.launch({headless:true});const errors=[],checks=[];
 const context=await browser.newContext({viewport:{width:1600,height:1040},permissions:['clipboard-read','clipboard-write']});
 const p=await context.newPage();p.setDefaultTimeout(10000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 const open=async()=>{await p.locator('.eh-home-entry').first().click();await p.locator('.eh-dialog[open]').waitFor();await p.waitForTimeout(650)};
 const close=async()=>{await p.getByRole('button',{name:'关闭评测与抗压基准台',exact:true}).click();await p.waitForTimeout(250)};
 const overflow=async(label)=>{
  const data=await p.evaluate(()=>({window:innerWidth,document:document.documentElement.scrollWidth,dialog:[document.querySelector('.eh-dialog').clientWidth,document.querySelector('.eh-dialog').scrollWidth],body:[document.querySelector('.eh-body').clientWidth,document.querySelector('.eh-body').scrollWidth],clipped:[...document.querySelectorAll('.eh-stat p,.eh-stat>strong,.eh-group h4,.eh-group p,.eh-bar-row>span,.eh-bar-row>b')].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.textContent)}));
  assert(data.document<=data.window+1,JSON.stringify(data));assert(data.dialog[1]<=data.dialog[0]+1,JSON.stringify(data));assert(data.body[1]<=data.body[0]+1,JSON.stringify(data));assert.equal(data.clipped.length,0,JSON.stringify(data));checks.push({label,...data});
 };
 await p.goto(base+'/#/home');await open();
 assert.equal(await p.locator('[data-testid=eh-comparison]').count(),0);
 assert(await p.locator('.eh-stats').innerText().then(t=>t.includes('30/30')&&t.includes('4/4')&&t.includes('8/8')&&t.includes('0.038s')));
 await overflow('light1600');await p.screenshot({path:output+'/p16_light.png'});
 for(const group of ['normal_student','college_learner','teacher_student_collab']){
  const button=p.getByTestId('eh-group-'+group);await button.click();assert.equal(await p.locator('.eh-samples article').count(),2);
  await p.locator('.eh-samples details summary').first().click();assert((await p.locator('.eh-samples pre').first().innerText()).length>80);
  if(group==='teacher_student_collab')await p.screenshot({path:output+'/p16_samples.png'});
  await button.click();
 }
 await p.getByRole('button',{name:'复制本地在线复跑命令',exact:true}).click();
 await p.getByRole('button',{name:'命令已复制 ✓',exact:true}).waitFor();
 assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),'bash backend/benchmarks/run_live_eval.sh');checks.push({label:'clipboard',passed:true});
 await p.getByRole('button',{name:'查看 Mock 管线演练预览',exact:true}).click();assert.equal(await p.getByTestId('eh-comparison').getAttribute('data-kind'),'mock');
 assert((await p.locator('.eh-mock-banner').innerText()).includes('非真实模型分'));
 await p.locator('.eh-mock-banner').scrollIntoViewIfNeeded();await p.screenshot({path:output+'/p16_mock_preview.png'});await p.locator('.eh-chart-group').last().scrollIntoViewIfNeeded();const banner=await p.locator('.eh-mock-banner').boundingBox(),body=await p.locator('.eh-body').boundingBox();assert(banner.y>=body.y-1&&banner.y+banner.height<=body.y+body.height);checks.push({label:'Mock disclaimer stays visible while scrolling',passed:true});await close();
 await p.keyboard.press('Alt+d');await p.locator('.final-dock').waitFor();
 await p.locator('.final-dock').getByRole('button',{name:'Harness 评测与压测基准',exact:true}).click();await p.locator('.eh-dialog[open]').waitFor();assert.equal(await p.locator('.final-dock').count(),0);checks.push({label:'Alt+D entry',passed:true});await close();
 await p.keyboard.press('Control+k');await p.waitForTimeout(300);
 await p.getByRole('dialog',{name:'全局搜索与快速跳转',exact:true}).getByRole('button',{name:/Harness 评测与压测基准/}).first().click();await p.locator('.eh-dialog[open]').waitFor();checks.push({label:'Ctrl+K entry',passed:true});await close();
 // Switch through real UI controls so persisted theme/presentation state is tested.
 await p.keyboard.press('Alt+d');await p.locator('.final-dock').waitFor();
 await p.getByRole('button',{name:'暗黑 / 亮色',exact:true}).click();await p.getByRole('button',{name:'投影大屏高对比度',exact:true}).click();
 await p.locator('.final-dock').getByRole('button',{name:'Harness 评测与压测基准',exact:true}).click();await p.waitForTimeout(700);
 assert.equal(await p.locator('html').getAttribute('data-theme'),'dark');assert.equal(await p.locator('html').getAttribute('data-presentation'),'on');await overflow('dark projection');await p.screenshot({path:output+'/p16_dark_projection.png'});
 await close();await p.keyboard.press('Alt+d');await p.getByRole('button',{name:'投影大屏高对比度',exact:true}).click();await p.getByRole('button',{name:'暗黑 / 亮色',exact:true}).click();await p.getByRole('button',{name:'关闭导演台',exact:true}).click();
 await p.setViewportSize({width:390,height:844});await open();await overflow('mobile390');await p.screenshot({path:output+'/p16_mobile.png'});
 await p.getByRole('button',{name:'查看 Mock 管线演练预览',exact:true}).click();await p.getByTestId('eh-comparison').scrollIntoViewIfNeeded();await overflow('mobile390 mock');await p.screenshot({path:output+'/p16_mobile_mock.png'});
 await p.emulateMedia({reducedMotion:'reduce'});assert.equal(await p.locator('.eh-load-value').first().evaluate(e=>getComputedStyle(e).animationName),'none');checks.push({label:'reduced motion',passed:true});
 // Real local API connection; the isolated server skips showcase bootstrap only.
 const onlineContext=await browser.newContext({viewport:{width:1440,height:1000}});const online=await onlineContext.newPage();online.setDefaultTimeout(10000);const onlineErrors=[];
 online.on('pageerror',e=>onlineErrors.push(e.message));online.on('console',m=>{if(m.type()==='error')onlineErrors.push(m.text())});
 await online.addInitScript(()=>localStorage.setItem('eduforge_api_base','http://127.0.0.1:8008'));
 await online.goto(base+'/#/home');await online.locator('.eh-home-entry').first().click();await online.locator('.eh-source').filter({hasText:'本地报告 · 已刷新'}).waitFor();
 assert.equal(await online.locator('.eh-awaiting').innerText(),'待在线实跑');
 checks.push({label:'actual local API',passed:true,consoleErrors:onlineErrors});assert.deepEqual(onlineErrors,[]);
 await online.screenshot({path:output+'/p16_local_api.png'});
 // Live report rendering is exercised with an explicitly labeled UI fixture.
 const api=await (await online.request.get('http://127.0.0.1:8008/api/system/benchmarks')).json();
 const fixture={...api,live_available:true,live:{...api.mock,kind:'live',partial:true},live_state:'真实在线实测 · UI测试夹具（非真实在线模型成绩）'};
 await online.route('**/api/system/benchmarks',route=>route.fulfill({json:fixture}));
 await online.getByRole('button',{name:'刷新评测报告',exact:true}).click();await online.locator('.eh-live-banner').waitFor();
 assert.equal(await online.getByTestId('eh-comparison').getAttribute('data-kind'),'live');assert.equal(await online.locator('.eh-compare svg').count(),15);
 checks.push({label:'live-format UI fixture, not real model results',passed:true});
 await online.unroute('**/api/system/benchmarks');await online.getByRole('button',{name:'刷新评测报告',exact:true}).click();await online.locator('.eh-awaiting').waitFor();
 assert.deepEqual(errors,[]);fs.writeFileSync(output+'/checks.json',JSON.stringify({checks,consoleErrors:errors,onlineConsoleErrors:onlineErrors},null,2));
 await browser.close();console.log('PASS',checks.length,'checks; console errors 0');
})().catch(async e=>{console.error(e);if(activeBrowser)await activeBrowser.close();process.exitCode=1});
