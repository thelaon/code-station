'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {pathToFileURL}=require('node:url'),{chromium}=require('./browser-tools.cjs');
const root=path.resolve(__dirname,'..'),base=path.resolve(process.env.CQUIZ_REPORT_DIR||path.join(root,'dist/python-checks'));fs.mkdirSync(base,{recursive:true});
const app=path.resolve(process.env.CQUIZ_APP||path.join(root,'代码航站.html')),channel=process.argv[2]||'msedge';
const out=fs.mkdtempSync(path.join(base,channel+'-'));
const suite=JSON.parse(fs.readFileSync(path.join(root,'tests/python/runtime-cases.json'))).cases.slice(0,31);
const pack={format:'cquiz-study-pack',version:1,id:'python-integration',revision:1,title:'Python 接入测试题库',source:'本项目独立编写的测试数据，不随应用内嵌。',papers:[{id:'p',title:'Python 测试卷',year:null,code:'PY',pointsPerQuestion:5,questions:[1,2].map(num=>({num,type:'program',language:'python',stem:'读取两个整数并输出和。',title:'Python 加法 '+num,topic:'测试',tags:['Python'],analysis:'用整数加法求和。',starter:'# 请在此编写 Python 程序\n',input:'两个整数',output:'和',examples:[{stdin:'1 2\n',stdout:'3\n'}],tests:[{id:'positive',stdin:'1 2\n',stdout:'3\n'},{id:'negative',stdin:'-9 4\n',stdout:'-5\n'},{id:'big',stdin:'100000000000000000000 1\n',stdout:'100000000000000000001\n'}]}))}]};
fs.writeFileSync(path.join(base,'Python接入测试题包.json'),JSON.stringify(pack,null,2));
const pid='pack:python-integration:p',solution='a,b=map(int,input().split())\nprint(a+b)';
const report={channel,htmlSha256:crypto.createHash('sha256').update(fs.readFileSync(app)).digest('hex'),checks:[],core:[],errors:[],requests:[],timings:{}};
let context,browser;
const check=(id,actual)=>{assert.ok(actual,id);report.checks.push(id);fs.writeFileSync(path.join(out,'progress.json'),JSON.stringify({checks:report.checks,core:report.core.length}));};
async function page(){const p=await context.newPage();p.on('pageerror',e=>report.errors.push(e.message));p.on('dialog',d=>d.accept());await p.goto(pathToFileURL(app).href);await p.waitForFunction(()=>window.__cquiz&&window.__pythonIntegration);return p;}
async function request(p,code,tests=[{id:'a',stdin:'',expected:''}]){return p.evaluate(async({code,tests})=>{let request={protocol:1,requestId:'integration-'+Math.random(),kind:'submit',language:'python',code,tests};let response=await __pythonIntegration.execute(request);return {response,checked:CQuizProgramming.inspectResponse(request,response)};},{code,tests});}
async function reload(p){await p.reload();await p.waitForFunction(()=>window.__pythonIntegration);}
async function inject(p,kind){await p.evaluate(kind=>{
  if(kind==='seed')document.getElementById('res-py-worker').textContent=document.getElementById('res-py-worker').textContent.replace('const snapshot = pyodide.makeMemorySnapshot();','throw new Error("injected missing snapshot API"); const snapshot = null;');
  else {const post=Worker.prototype.postMessage;let fired=false;Worker.prototype.postMessage=function(data,...args){if(!fired&&data.snapshot){fired=true;data.snapshot.fill(255);}return post.call(this,data,...args);};}
},kind);}
(async()=>{try{
  browser=await chromium.launch({channel,headless:true});report.browserVersion=browser.version();
  context=await browser.newContext({offline:true,acceptDownloads:true,viewport:{width:1440,height:1000}});
  await context.addInitScript(()=>window.__CQUIZ_TEST__=true);
  context.on('request',r=>{if(/^https?:/.test(r.url()))report.requests.push(r.url());});
  const p=await page();
  check('lazy-load-no-python-workers-before-paper',await p.evaluate(()=>__pythonIntegration.runtime.state().workers===0&&__pythonIntegration.runtime.state().stats.seeds===0));
  // Use the real import UI, including preview and persistence.
  await p.evaluate(()=>__cquiz.questionPacks.open());
  await p.getByRole('button',{name:'导入 / 更新题包',exact:true}).click();await p.getByRole('button',{name:'粘贴JSON',exact:true}).click();
  await p.getByRole('textbox',{name:'粘贴题包JSON',exact:true}).fill(JSON.stringify(pack));await p.getByRole('button',{name:'检查题包',exact:true}).click();await p.getByRole('button',{name:'确认导入',exact:true}).click();await p.getByRole('button',{name:'进入题库',exact:true}).click();
  check('real-import-keeps-python-language',await p.evaluate(pid=>__cquiz.findP(pid,'p1').language==='python',pid));
  const invalid=await p.evaluate(pack=>{let bad=JSON.parse(JSON.stringify(pack));bad.papers[0].questions[0].language='ruby';let unknown=__cquiz.questionPacks.schema.check(bad);bad.papers[0].questions[0].language='python';bad.papers[0].questions[0].tests[0].inputFiles=[{name:'a.txt',data:'YQ=='}];let files=__cquiz.questionPacks.schema.check(bad);return {unknown,files};},pack);
  check('unsupported-language-rejected-and-python-file-tests-accepted',!invalid.unknown.ok&&invalid.files.ok);
  await p.evaluate(pid=>{__cquiz.startProgramPaper(pid);},pid);
  await p.getByRole('dialog',{name:'准备 Python 试卷'}).waitFor();await p.getByRole('button',{name:'取消打开',exact:true}).click();
  await p.waitForTimeout(100);check('cancel-opening-creates-no-session-and-stops-workers',await p.evaluate(()=>!__cquiz.getSESSION()&&__pythonIntegration.runtime.state().workers===0));
  const opened=Date.now();await p.evaluate(pid=>{window.openedAt=Date.now();__cquiz.startExam(pid,60);},pid);
  check('exam-not-created-while-preparing',await p.evaluate(()=>!__cquiz.getSESSION()));
  await p.waitForFunction(()=>__cquiz.getSESSION()?.kind==='exam');
  report.timings.paperOpenMs=Date.now()-opened;
  const clock=await p.evaluate(()=>({start:__cquiz.getSESSION().startAt,opened:window.openedAt,remaining:__cquiz.examRemaining(),state:__pythonIntegration.runtime.state()}));
  check('exam-clock-starts-after-preparation',clock.start>=clock.opened+100&&clock.remaining>3599000&&clock.state.stats.executions===0);
  await p.locator('.deferred-code').fill(solution);await p.getByRole('button',{name:'运行输入',exact:true}).click();
  await p.waitForFunction(()=>document.querySelector('.deferred-program')?.lastElementChild?.textContent==='3\n',null,{timeout:15000});
  check('exam-preview-does-not-grade',await p.evaluate(()=>!__cquiz.getSESSION().programs));
  await p.getByRole('button',{name:'下一题 ›',exact:true}).click();await p.locator('.deferred-code').fill(solution);
  await p.evaluate(()=>{CQuizProgrammingRuntime.execute=async function(request){return {protocol:1,requestId:request.requestId,status:'tool_error',diagnostics:'injected grading environment failure',cases:[]};};});
  await p.getByRole('button',{name:'交卷',exact:true}).click();await p.getByRole('button',{name:'重试批改',exact:true}).waitFor();
  const locked=await p.evaluate(()=>({at:__cquiz.getSESSION().exam.submittedAt,deadline:__cquiz.getSESSION().exam.deadline,done:__cquiz.getSESSION().done,archives:__cquiz.getEXAMS().length,codes:__cquiz.getSESSION().exam.codes}));
  check('grading-failure-locks-answers-without-wrong-score',!locked.done&&locked.archives===0&&Number.isFinite(locked.at)&&Object.values(locked.codes).every(c=>c===solution)&&await p.locator('.deferred-code').getAttribute('readonly')!==null);
  await reload(p);check('pending-grade-reloads-with-original-submit-time-and-deadline',await p.evaluate(locked=>{const s=__cquiz.getSESSION();return s.exam.submittedAt===locked.at&&s.exam.deadline===locked.deadline&&!s.done;},locked));
  await p.getByRole('button',{name:'重试批改',exact:true}).click();await p.waitForFunction(()=>__cquiz.getSESSION().done,null,{timeout:45000});
  const grade=await p.evaluate(()=>({score:__cquiz.sessionStat(__cquiz.getSESSION()).score,results:__cquiz.getSESSION().programs,archives:__cquiz.getEXAMS().length}));
  check('real-timed-exam-grades-six-cases-and-records-runtime',grade.score===10&&Object.values(grade.results).every(r=>r.passed===3&&r.language==='python'&&r.runtime.includes('0.29.3'))&&grade.archives===1);
  await reload(p);check('reload-preserves-one-exam-and-python-paper',await p.evaluate(pid=>__cquiz.getEXAMS().length===1&&__cquiz.findP(pid,'p1').language==='python',pid));
  await p.evaluate(pid=>{__cquiz.setPICK({...__cquiz.getPICK(),feedback:'immediate'});return __cquiz.startProgramPaper(pid);},pid);
  await p.locator('textarea[aria-label="Python程序代码"]').fill(solution);await p.getByRole('button',{name:'提交',exact:true}).click();
  await p.waitForFunction(()=>Object.values(__cquiz.getSESSION().programs||{}).some(r=>r.passed===3),null,{timeout:15000});
  check('real-practice-submit-and-python-editor',/3 \/ 3 通过/.test(await p.locator('.program-result').innerText()));
  const download=p.waitForEvent('download');await p.getByRole('button',{name:'导出代码',exact:true}).click();check('python-code-export-uses-py-extension',(await download).suggestedFilename().endsWith('.py'));
  await p.screenshot({path:path.join(out,'python-practice.png'),fullPage:true});
  // Whole-paper practice with deferred feedback uses the same Python routing.
  await p.evaluate(pid=>{__cquiz.setPICK({...__cquiz.getPICK(),feedback:'deferred'});return __cquiz.startFullPaper(pid);},pid);
  await p.locator('.deferred-code').fill(solution);await p.getByRole('button',{name:'下一题 ›',exact:true}).click();await p.locator('.deferred-code').fill(solution);
  await p.getByRole('button',{name:'交卷',exact:true}).click();await p.waitForFunction(()=>__cquiz.getSESSION().done,null,{timeout:30000});
  check('untimed-python-whole-paper-grades-correctly',await p.evaluate(()=>__cquiz.getSESSION().exam.untimed===true&&__cquiz.sessionStat(__cquiz.getSESSION()).score===10));
  // Existing 31 canonical runtime cases through the application adapter and validator.
  for(const test of suite){
    const actual=await p.evaluate(async test=>{
      const req={protocol:1,requestId:'core-'+test.id,kind:'run',language:'python',code:test.code,tests:[{id:'a',stdin:test.stdin}]};
      let interval;if(test.expected.status==='cancelled')interval=setInterval(()=>{if(__pythonIntegration.runtime.state().stats.executions>window.executionBefore){clearInterval(interval);setTimeout(()=>__pythonIntegration.cancel(req.requestId),60);}},10);
      window.executionBefore=__pythonIntegration.runtime.state().stats.executions;
      try{let r=await __pythonIntegration.execute(req);CQuizProgramming.inspectResponse(req,r);return r.status==='compile_error'?{status:'syntax_error',exitCode:1,stdout:'',stderr:r.diagnostics}:r.cases[0]||r;}
      catch(e){if(e.name==='AbortError')return {status:'cancelled',exitCode:null,stdout:'',stderr:''};throw e;}
      finally{clearInterval(interval);}
    },test);
    let e=test.expected;const passed=e.status==='cancelled'?actual.status==='cancelled':actual.status===e.status&&actual.exitCode===e.exitCode&&actual.stdout===e.stdout&&(e.stderrIncludes?actual.stderr.includes(e.stderrIncludes):actual.stderr===e.stderr);
    report.core.push({id:test.id,passed,actual});assert.ok(passed,test.id+' '+JSON.stringify(actual).slice(0,500));
  }
  check('canonical-runtime-31-cases-through-app-protocol',report.core.length===31);
  const wrong=await request(p,'print(4)',[{id:'a',stdin:'',expected:'3\n'}]);const nonzero=await request(p,'print("ok")\nraise SystemExit(7)',[{id:'a',stdin:'',expected:'ok\n'}]);
  check('wrong-output-and-correct-output-nonzero-rejected',wrong.checked.passed===0&&nonzero.checked.items[0].kind==='runtime_error');
  await request(p,'import builtins,sys,math\nfrom pathlib import Path\nbuiltins.leaked=1\nmath.sqrt=lambda x:99\nsys.path.append("dirty")\nPath("dirty.txt").write_text("x")');
  const clean=await request(p,'import builtins,sys,math\nfrom pathlib import Path\nprint(hasattr(builtins,"leaked"),math.sqrt(4),"dirty" in sys.path,Path("dirty.txt").exists())');
  check('snapshot-isolates-modules-builtins-path-and-files',clean.response.cases[0].stdout==='False 2.0 False False\n');
  const tests=Array.from({length:32},(_,i)=>({id:String(i),stdin:i+' '+(i+1)+'\n',expected:(2*i+1)+'\n'}));
  let start=Date.now();const batch=await request(p,solution,tests);report.timings.snapshotBatch32Ms=Date.now()-start;
  check('32-test-submit-through-existing-comparator',batch.checked.passed===32&&batch.response.cases.every(c=>c.mode==='snapshot-isolated'));
  for(let round=0;round<8;round++){
    const repeated=await request(p,solution,tests.slice(0,8));assert.equal(repeated.checked.passed,8);
    const s=await p.evaluate(()=>__pythonIntegration.runtime.state());assert.equal(s.workers,0);assert.equal(s.snapshotBytes,20971664);
  }
  check('eight-rounds-64-case-stability-with-no-worker-growth',true);
  // A quick run during preparation must join it, rather than cancelling the seed.
  await reload(p);const joined=await p.evaluate(async()=>{const prep=__pythonIntegration.runtime.prepare();let r=await __pythonIntegration.execute({protocol:1,requestId:'early',kind:'run',language:'python',code:'print("early")',tests:[{id:'a',stdin:''}]});await prep;return {r,state:__pythonIntegration.runtime.state()};});
  check('early-run-shares-single-preparation',joined.r.cases[0].stdout==='early\n'&&joined.state.stats.seeds===1);
  // Fault the private API itself, leaving the ordinary loader untouched.
  await reload(p);await inject(p,'seed');start=Date.now();await p.evaluate(()=>__pythonIntegration.runtime.prepare());report.timings.publicPrepareMs=Date.now()-start;
  check('missing-private-api-prepares-public-path',await p.evaluate(()=>__pythonIntegration.runtime.state().mode==='public-isolated'));
  await request(p,'import builtins\nfrom pathlib import Path\nbuiltins.public_leak=1\nPath("public-dirty.txt").write_text("x")');
  const publicClean=await request(p,'import builtins\nfrom pathlib import Path\nprint(hasattr(builtins,"public_leak"),Path("public-dirty.txt").exists())');
  check('public-fallback-keeps-per-case-isolation',publicClean.response.cases[0].stdout==='False False\n');
  start=Date.now();const fallbackBatch=await request(p,solution,tests.slice(0,8));report.timings.publicBatch8Ms=Date.now()-start;
  check('public-fallback-eight-cases-no-snapshot-restore',fallbackBatch.checked.passed===8&&await p.evaluate(()=>__pythonIntegration.runtime.state().stats.restores===0));
  // Broken restore falls back only before the student's program has executed.
  await reload(p);await inject(p,'restore');const restored=await request(p,'print("once")');const restoreState=await p.evaluate(()=>__pythonIntegration.runtime.state());
  check('broken-restore-falls-back-without-double-execution',restored.response.cases[0].stdout==='once\n'&&restoreState.stats.executions===1&&restoreState.stats.fallbacks===1&&restoreState.mode==='public-isolated');
  // Lifecycle: a running request is superseded; leaving terminates its worker.
  const lifecycle=await p.evaluate(async()=>{
    let old=__pythonIntegration.execute({protocol:1,requestId:'old',language:'python',kind:'run',code:'while True:pass',tests:[{id:'a',stdin:''}]}).catch(e=>e.name);
    await new Promise(r=>setTimeout(r,1400));
    const next=await __pythonIntegration.execute({protocol:1,requestId:'new',language:'python',kind:'run',code:'print("new")',tests:[{id:'a',stdin:''}]});return {old:await old,next};
  });check('replacement-cancels-old-and-delivers-new',lifecycle.old==='AbortError'&&lifecycle.next.cases[0].stdout==='new\n');
  await p.evaluate(()=>__cquiz.go('home'));check('leaving-paper-releases-workers-and-snapshot',await p.evaluate(()=>{const s=__pythonIntegration.runtime.state();return s.workers===0&&s.snapshotBytes===0;}));
  check('no-browser-errors-or-network-requests',report.errors.length===0&&report.requests.length===0);
  report.ok=true;
}catch(e){report.ok=false;report.failure=e.stack;console.error(e.stack);}
finally{fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));if(context)await context.close();if(browser)await browser.close();}
console.log(JSON.stringify({out,ok:report.ok,checks:report.checks.length,core:report.core.length,timings:report.timings}));if(!report.ok)process.exitCode=1;
})();
