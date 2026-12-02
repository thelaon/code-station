'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{pathToFileURL}=require('node:url');
const {chromium}=require('./browser-tools.cjs'),root=path.resolve(__dirname,'..'),channel=process.argv[2]||'msedge';
const app=path.resolve(process.env.CQUIZ_APP||path.join(root,'代码航站.html')),out=path.resolve(process.env.CQUIZ_REPORT_DIR||path.join(root,'dist/python-checks'));fs.mkdirSync(out,{recursive:true});
const dir=fs.mkdtempSync(path.join(out,channel+'-workflows-')),report={channel,htmlSha256:crypto.createHash('sha256').update(fs.readFileSync(app)).digest('hex'),checks:[],errors:[],requests:[],layouts:[]};
const codes=['print("ok")','print("wrong")','if :','1/0','print("ok")\nraise SystemExit(7)','while True:pass','print("x"*70000)'];
const q=num=>({num,type:'program',language:'python',stem:'输出 ok',title:'Python 功能 '+num,topic:'Python',tags:['功能测试'],analysis:'按题目要求输出。',starter:'# Python\n',input:'无输入',output:'ok',examples:[{stdin:'',stdout:'ok\n'}],tests:[{id:'one',stdin:'',stdout:'ok\n'}]});
const pack={format:'cquiz-study-pack',version:1,id:'python-workflows',title:'Python 功能验收',source:'本项目独立编写的外部测试夹具',revision:1,papers:[{id:'p',title:'单语言功能卷',year:null,code:'PY',pointsPerQuestion:2,questions:codes.map((_,i)=>q(i+1))}]};
const pid='pack:python-workflows:p';let browser,context,p;
function save(){fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));}
function check(id,ok,detail){report.checks.push({id,passed:!!ok,detail});save();assert.ok(ok,id+' '+JSON.stringify(detail||''));}
async function newContext(){const c=await browser.newContext({offline:true,acceptDownloads:true,viewport:{width:1440,height:1000}});await c.addInitScript(()=>window.__CQUIZ_TEST__=true);c.on('request',r=>{if(/^https?:/.test(r.url()))report.requests.push(r.url());});return c;}
async function page(c){const x=await c.newPage();x.on('pageerror',e=>report.errors.push(e.message));x.on('dialog',d=>d.accept());await x.goto(pathToFileURL(app).href);await x.waitForFunction(()=>window.__cquiz&&window.__pythonIntegration);return x;}
async function result(){await p.waitForFunction(()=>{const n=document.querySelector('.program-result');return n&&!n.hidden&&!n.classList.contains('program-stale');});}
(async()=>{try{
 browser=await chromium.launch({channel,headless:true});report.browserVersion=browser.version();context=await newContext();p=await page(context);
 await p.evaluate(pack=>__cquiz.questionPacks.install(pack),pack);await p.evaluate(pid=>__cquiz.startProgramPaper(pid),pid);
 const editor=p.locator('.program-code');
 const source='# 中文代码文件\nprint("ok")\n';await p.getByLabel('导入代码文件',{exact:true}).setInputFiles({name:'solution.py',mimeType:'text/plain',buffer:Buffer.from(source)});
 await p.waitForFunction(source=>document.querySelector('.program-code')?.value===source,source);check('py-file-import-utf8',await editor.inputValue()===source);
 await editor.fill('print(1)');await editor.evaluate(e=>e.setSelectionRange(0,0));await editor.press('Tab');check('tab-four-spaces',(await editor.inputValue()).startsWith('    '));await editor.evaluate(e=>e.setSelectionRange(0,e.value.length));await editor.press('Shift+Tab');check('shift-tab-unindent',await editor.inputValue()==='print(1)');
 await editor.fill(source);let download=p.waitForEvent('download');await p.getByRole('button',{name:'导出代码',exact:true}).click();let file=await download;check('py-export-exact-bytes',file.suggestedFilename().endsWith('.py')&&fs.readFileSync(await file.path()).equals(Buffer.from(source)));
 await p.getByRole('button',{name:'运行输入',exact:true}).click();await result();check('self-test-no-grade',(await p.locator('.program-result').innerText()).includes('ok')&&await p.evaluate(()=>!__cquiz.getSESSION().programs));
 await editor.fill('print("new")');check('edit-invalidates-old-result',await p.locator('.program-result').evaluate(e=>e.classList.contains('program-stale')));
 const wait=await p.evaluate(()=>__pythonIntegration.runtime.state().stats.executions);await editor.fill('while True:pass');await p.getByRole('button',{name:'运行输入',exact:true}).click();await p.waitForFunction(n=>__pythonIntegration.runtime.state().stats.executions>n,wait);await p.getByRole('button',{name:'停止',exact:true}).click();
 await editor.fill(source);await p.getByRole('button',{name:'运行输入',exact:true}).click();await result();check('real-stop-button-and-recovery',(await p.locator('.program-result').innerText()).includes('ok'));
 await p.reload();await p.waitForFunction(()=>window.__cquiz);check('draft-reloads-exactly',await p.locator('.program-code').inputValue()===source);
 await p.locator('.program-backup > summary').click();download=p.waitForEvent('download');await p.getByRole('button',{name:'导出编程草稿',exact:true}).click();file=await download;const workspace=fs.readFileSync(await file.path());check('workspace-backup-has-python-code',Object.values(JSON.parse(workspace).drafts).some(d=>d.code===source));
 await p.getByRole('button',{name:'恢复初始代码',exact:true}).click();check('reset-starter',await p.locator('.program-code').inputValue()===pack.papers[0].questions[0].starter);
 await p.getByLabel('导入编程草稿备份',{exact:true}).setInputFiles({name:'workspace.json',mimeType:'application/json',buffer:workspace});await p.waitForFunction(source=>document.querySelector('.program-code')?.value===source,source);check('workspace-backup-real-import',true);
 await p.locator('.program-code').fill('print("wrong")');await p.getByRole('button',{name:'提交',exact:true}).click();await p.waitForFunction(()=>Object.values(__cquiz.getSESSION().programs||{}).some(r=>r.good===false));check('wrong-submit-enters-review-pool',await p.evaluate(()=>Object.values(__cquiz.getREC()).some(r=>r.wrong>0)));
 await p.evaluate(()=>__cquiz.startReview('all',10));check('review-opens-python-question',await p.locator('textarea[aria-label="Python程序代码"]').count()===1);await p.locator('.program-code').fill(source);await p.getByRole('button',{name:'提交',exact:true}).click();await p.waitForFunction(()=>Object.values(__cquiz.getSESSION().programs||{}).some(r=>r.good));check('review-correct-submit',true);
 // Both styles, themes and narrow desktop viewports must retain working controls.
 for(const style of ['classic','nasa'])for(const theme of ['light','dark'])for(const width of [1440,390,320]){
  await p.setViewportSize({width,height:1000});await p.evaluate(({style,theme})=>{__cquiz.setPREF({...__cquiz.getPREF(),uiStyle:style,theme,motion:false});__cquiz.applyPref();__cquiz.renderPractice();},{style,theme});
  const size=await p.evaluate(()=>({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}));assert.ok(size.scroll<=size.client+1,JSON.stringify({style,theme,width,size}));assert.equal(await p.locator('textarea[aria-label="Python程序代码"]').count(),1);report.layouts.push({style,theme,width});
 }check('python-editor-12-layouts',report.layouts.length===12);
 await p.setViewportSize({width:1440,height:1000});await p.evaluate(()=>{__cquiz.setPREF({...__cquiz.getPREF(),uiStyle:'classic',theme:'light'});__cquiz.applyPref();});
 await p.evaluate(pid=>__cquiz.startExam(pid,60),pid);
 for(let i=0;i<codes.length;i++){await p.locator('.deferred-code').fill(codes[i]);if(i+1<codes.length)await p.getByRole('button',{name:'下一题 ›',exact:true}).click();}
 await p.evaluate(()=>Promise.all([__cquiz.finishExam('manual'),__cquiz.finishExam('manual')]));await p.waitForFunction(()=>__cquiz.getSESSION().done);
 const grade=await p.evaluate(()=>({s:__cquiz.getSESSION(),score:__cquiz.sessionStat(__cquiz.getSESSION()).score,count:__cquiz.getEXAMS().length}));
 const verdicts=Object.values(grade.s.programs);check('seven-verdicts-scored-correctly',grade.score===2&&verdicts.length===7&&verdicts[0].good&&verdicts.slice(1).every(r=>!r.good)&&verdicts[2].compileError===true&&verdicts[5].timeoutCount===1,verdicts.map(r=>({passed:r.passed,compileError:r.compileError,timeoutCount:r.timeoutCount})));
 check('concurrent-submit-archives-once',grade.count===1);
 await p.evaluate(()=>__cquiz.reviewQuestion(0));check('submitted-code-readonly',await p.locator('.deferred-code').getAttribute('readonly')!==null);await p.screenshot({path:path.join(dir,'python-exam-readonly.png'),fullPage:true});
 const backup=await p.evaluate(()=>({version:2,review:__cquiz.getREC(),marks:__cquiz.getMARKS(),session:__cquiz.getSESSION(),exams:__cquiz.getEXAMS()}));
 const libraries=await p.evaluate(()=>__cquiz.questionPacks.backup());
 await context.close();context=await newContext();p=await page(context);
 await p.evaluate(libraries=>__cquiz.questionPacks.restore(libraries),libraries);await p.evaluate(backup=>__cquiz.applyRecordBackup(backup),backup);await p.reload();await p.waitForFunction(()=>window.__cquiz);
 check('fresh-context-library-and-record-backup-restores-python-history',await p.evaluate(()=>__cquiz.getEXAMS().length===1&&__cquiz.sessionStat(__cquiz.getEXAMS()[0]).score===2&&Object.values(__cquiz.getEXAMS()[0].programs).every(r=>r.language==='python'&&r.runtime.includes('0.29.3'))));
 // A language-changing update must require explicit clearing of the related data.
 const changed=JSON.parse(JSON.stringify(pack));changed.revision=2;changed.papers[0].questions.forEach(q=>q.language='c');
 const guarded=await p.evaluate(changed=>{const info=__cquiz.questionPacks.inspectUpdate(changed);let blocked=false;try{__cquiz.questionPacks.update(changed,false);}catch(e){blocked=true;}return {requiresReset:info.requiresReset,blocked,archives:__cquiz.getEXAMS().length};},changed);
 check('language-change-update-preserves-records-until-confirmed',guarded.requiresReset&&guarded.blocked&&guarded.archives===1);
 // Real wall-clock, close/reopen a one-minute exam: no clock mocking.
 await p.evaluate(pid=>__cquiz.startExam(pid,1),pid);await p.locator('.deferred-code').fill('print("ok")');
 const exam=await p.evaluate(()=>({deadline:__cquiz.getSESSION().exam.deadline,start:__cquiz.getSESSION().startAt}));await p.close();
 console.log(channel+' waiting for real one-minute closed-page exam');
 while(Date.now()<=exam.deadline+300)await new Promise(r=>setTimeout(r,Math.min(1000,exam.deadline+301-Date.now())));
 p=await page(context);await p.waitForFunction(()=>__cquiz.getSESSION()?.done,null,{timeout:30000});
 const expired=await p.evaluate(()=>({s:__cquiz.getSESSION(),score:__cquiz.sessionStat(__cquiz.getSESSION()).score,count:__cquiz.getEXAMS().length}));
 check('real-one-minute-close-expiry-reopens-and-grades',expired.s.exam.deadline===exam.deadline&&expired.s.exam.reason==='timeout'&&expired.score===2&&expired.count===2,{deadline:exam.deadline,reopened:Date.now(),score:expired.score,count:expired.count});
 await p.reload();await p.waitForFunction(()=>window.__cquiz);check('expired-reload-does-not-duplicate-history',await p.evaluate(()=>__cquiz.getEXAMS().length===2));
 check('zero-page-errors-and-network',report.errors.length===0&&report.requests.length===0,{errors:report.errors,requests:report.requests});report.ok=true;
}catch(e){report.ok=false;report.failure=e.stack;console.error(e.stack);}finally{save();if(context)await context.close();if(browser)await browser.close();}
console.log(JSON.stringify({dir,ok:report.ok,checks:report.checks.length,layouts:report.layouts.length,failure:report.failure}));if(!report.ok)process.exitCode=1;
})();
