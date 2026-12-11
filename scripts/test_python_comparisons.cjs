'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{pathToFileURL}=require('node:url'),{chromium}=require('./browser-tools.cjs'),{cases,pack}=require('../tests/python/comparison-cases.cjs');
const root=path.resolve(__dirname,'..'),channel=process.argv[2]||'msedge',app=path.resolve(process.env.CQUIZ_APP||path.join(root,'代码航站.html')),base=path.resolve(process.env.CQUIZ_REPORT_DIR||path.join(root,'dist/comparison-checks'));fs.mkdirSync(base,{recursive:true});const dir=fs.mkdtempSync(path.join(base,channel+'-comparisons-'));
const report={channel,htmlSha256:crypto.createHash('sha256').update(fs.readFileSync(app)).digest('hex'),cases:[],checks:[],requests:[],errors:[]};let browser,p;
function save(){fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));}
function check(id,value){report.checks.push({id,passed:!!value});save();assert.ok(value,id);}
async function reload(mode='snapshot'){
 await p.goto(pathToFileURL(app).href);await p.waitForFunction(()=>window.__pythonIntegration&&window.__cquiz);
 if(mode==='public')await p.evaluate(()=>{const r=document.getElementById('res-py-worker');r.textContent=r.textContent.replace('const snapshot = pyodide.makeMemorySnapshot();','throw new Error("test public fallback");const snapshot=null;');});
}
(async()=>{try{
 browser=await chromium.launch({channel,headless:true});report.browserVersion=browser.version();const context=await browser.newContext({offline:true,acceptDownloads:true,viewport:{width:1280,height:900}});await context.addInitScript(()=>window.__CQUIZ_TEST__=true);context.on('request',r=>{if(/^https?:/.test(r.url()))report.requests.push(r.url());});p=await context.newPage();p.on('pageerror',e=>report.errors.push(e.message));p.on('dialog',d=>d.accept());
 for(const mode of ['snapshot','public']){
  await reload(mode);
  for(const variant of ['code','wrong'])for(let i=0;i<cases.length;i++){
   const c=cases[i],out=await p.evaluate(async({pack,i,code})=>{
    const checked=__cquiz.questionPacks.schema.check(pack);if(!checked.ok)throw Error(JSON.stringify(checked.errors));
    const q=__cquiz.questionPacks.schema.papers(checked.pack)[0].programQuestions[i];
    const request={protocol:1,requestId:'comparison-'+i,kind:'submit',language:'python',pythonLibraries:[],code,tests:q.tests.map(CQuizProgramming.makeTest)},response=await __pythonIntegration.execute(request);return CQuizProgramming.inspectResponse(request,response);
   },{pack,i,code:c[variant]});
   const good=out.status==='completed'&&out.passed===(variant==='code'?1:0);report.cases.push({mode,id:c.id,variant,good,out});save();assert.ok(good,JSON.stringify(out));
  }
  check(mode+'-workers-released',await p.evaluate(()=>__pythonIntegration.runtime.state().workers===0));
  const invalid=await p.evaluate(async()=>{const before=__pythonIntegration.runtime.state().stats.executions,r=await __pythonIntegration.execute({protocol:1,requestId:'bad-rule',kind:'submit',language:'python',pythonLibraries:[],code:'print(1)',tests:[{id:'x',stdin:'',expected:'1',outputCompare:{mode:'numeric'}}]});return r.status==='tool_error'&&__pythonIntegration.runtime.state().stats.executions===before;});check(mode+'-invalid-rule-rejected-before-execution',invalid);
  console.log(channel,mode,'comparison execution PASS');
 }
 await reload();await p.evaluate(()=>__cquiz.questionPacks.open());await p.getByRole('button',{name:'导入 / 更新题包',exact:true}).click();await p.getByRole('button',{name:'粘贴JSON',exact:true}).click();await p.getByRole('textbox',{name:'粘贴题包JSON',exact:true}).fill(JSON.stringify(pack));await p.getByRole('button',{name:'检查题包',exact:true}).click();
 await p.getByRole('button',{name:'审阅题目 '+pack.title,exact:true}).click();const review=p.getByRole('dialog',{name:'审阅题目',exact:true});await review.getByText('公开用例（1）',{exact:true}).click();check('review-shows-declared-comparison',(await review.innerText()).includes('数值比较'));
 for(let i=0;i<5;i++)await review.getByRole('button',{name:'下一题',exact:true}).click();await review.getByText('改错测试（1）',{exact:true}).click();check('python-fix-review-uses-stdout',(await review.getByRole('textbox',{name:'预期输出',exact:true}).inputValue())==='0.3\n');await review.getByRole('button',{name:'应用到待导入题包',exact:true}).click();await review.waitFor({state:'detached'});
 await p.getByRole('button',{name:'确认导入',exact:true}).click();await p.getByRole('button',{name:'进入题库',exact:true}).click();
 check('library-backup-roundtrip-preserves-rules',await p.evaluate(()=>{const b=__cquiz.questionPacks.backup();__cquiz.questionPacks.inspectBackup(b);__cquiz.questionPacks.restore(b);return __cquiz.findP('pack:python-comparisons:main',1).tests[0].outputCompare.absTolerance===1e-9;}));
 await p.evaluate(()=>__cquiz.startProgramPaper('pack:python-comparisons:main'));await p.locator('.program-code').fill(cases[0].code);
 await p.getByRole('button',{name:'运行输入',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.program-result')?.dataset.result==='run');check('preview-has-no-comparison-verdict',!(await p.locator('.program-result').innerText()).includes('数值比较'));
 await p.getByRole('button',{name:'提交',exact:true}).click();await p.waitForFunction(()=>Object.values(__cquiz.getSESSION().programs||{}).some(r=>r.good));await p.locator('.program-result details summary').first().click();check('practice-float-tolerance-and-rule-shown',(await p.locator('.program-result').innerText()).includes('数值比较'));
 await p.evaluate(()=>__cquiz.startExam('pack:python-comparisons:main',60));await p.waitForFunction(()=>__cquiz.getSESSION()?.kind==='exam');
 for(let i=0;i<cases.length;i++){await p.locator('.deferred-code').fill(cases[i].code);if(i<cases.length-1)await p.getByRole('button',{name:'下一题 ›',exact:true}).click();}
 await p.getByRole('button',{name:'下一题 ›',exact:true}).click();await p.getByRole('textbox',{name:'第1空',exact:true}).fill('0.1');await p.getByRole('textbox',{name:'第2空',exact:true}).fill('0.2');await p.getByRole('button',{name:'下一题 ›',exact:true}).click();await p.getByRole('textbox',{name:'Python改错代码',exact:true}).fill('print(0.1 + 0.2) #****');
 await p.getByRole('button',{name:'交卷',exact:true}).click();await p.waitForFunction(()=>__cquiz.getSESSION().done,null,{timeout:90000});
 check('exam-sixty-points-with-partial-exercises',await p.evaluate(()=>__cquiz.sessionStat(__cquiz.getSESSION()).score===60&&__cquiz.getEXAMS().length===1&&Object.values(__cquiz.getSESSION().exerciseResults).every(r=>r.good&&r.grading==='parts')));await p.reload();await p.waitForFunction(()=>window.__cquiz);
 check('reload-preserves-scoring-and-sixty-points',await p.evaluate(()=>__cquiz.sessionStat(__cquiz.getSESSION()).score===60&&Object.values(__cquiz.getSESSION().programs).every(r=>r.scoringId?.startsWith('py-v6:'))&&__cquiz.getEXAMS().length===1));
 check('record-backup-roundtrip',await p.evaluate(()=>__cquiz.applyRecordBackup({version:2,session:JSON.parse(JSON.stringify(__cquiz.getSESSION())),exams:JSON.parse(JSON.stringify(__cquiz.getEXAMS()))})>=0&&__cquiz.sessionStat(__cquiz.getSESSION()).score===60&&__cquiz.getEXAMS().length===1));
 check('record-backup-rejects-changed-rule',await p.evaluate(()=>{const backup={version:2,session:JSON.parse(JSON.stringify(__cquiz.getSESSION()))},before=JSON.stringify(__cquiz.getSESSION()),q=__cquiz.findP('pack:python-comparisons:main',1),old=q.scoringId;try{q.scoringId+='changed';try{__cquiz.applyRecordBackup(backup);return false;}catch(e){return JSON.stringify(__cquiz.getSESSION())===before;}}finally{q.scoringId=old;}}));
 check('offline',!report.requests.length);check('no-page-errors',!report.errors.length);report.ok=true;
 }catch(e){report.failure=e.stack;console.error(e);process.exitCode=1;}finally{await browser?.close();save();console.log(JSON.stringify({dir,ok:report.ok,cases:report.cases.length,checks:report.checks.length}));}})();
