'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{pathToFileURL}=require('node:url');
const {chromium}=require('./browser-tools.cjs'),{cases,file}=require('../tests/python/file-v2-cases.cjs');
const root=path.resolve(__dirname,'..'),channel=process.argv[2]||'msedge',app=path.resolve(process.env.CQUIZ_APP||path.join(root,'代码航站.html'));
const base=path.resolve(process.env.CQUIZ_REPORT_DIR||path.join(root,'dist/python-checks'));fs.mkdirSync(base,{recursive:true});
const dir=fs.mkdtempSync(path.join(base,channel+'-file-v2-'));
const uiOnly=process.argv.includes('--ui-only');
const report={channel,htmlSha256:crypto.createHash('sha256').update(fs.readFileSync(app)).digest('hex'),runtimePaths:uiOnly?[]:['snapshot','public'],cases:[],checks:[],requests:[],errors:[]};
let browser,context,p,seq=0;
function save(){fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2)+'\n');}
function check(id,passed,detail){report.checks.push({id,passed:!!passed,detail});save();assert.ok(passed,id+' '+JSON.stringify(detail||''));}
function asTest(t){const v={id:t.id,stdin:t.stdin,expected:t.checkStdout?(t.expectedStdout??t.stdout):t.outputFiles?'':t.stdout,inputFiles:t.inputFiles,expectedFiles:t.outputFiles,fileProtocol:2};if(t.checkStdout!==undefined)v.checkStdout=t.checkStdout;if(t.stdoutAlternatives)v.expectedAlternatives=t.stdoutAlternatives;return v;}
async function execute(code,tests,kind='submit'){
 return p.evaluate(async({code,tests,kind,id})=>{const request={protocol:1,requestId:id,language:'python',kind,code,tests};const response=await __pythonIntegration.execute(request);return {response,checked:CQuizProgramming.inspectResponse(request,response)};},{code,tests,kind,id:'v2-'+(++seq)});
}
const correct='from pathlib import Path\np=Path("素材/数据.txt")\ns=str(sum(map(int,p.read_text().split())))\np.write_text(s+"\\n")\nPath("结果/统计.txt").write_text(s+"\\n")\nprint("合计："+s)';
const second='p="data/seed.txt"\nassert open(p).read()=="seed"\nopen(p,"w").write("updated")\nprint("diagnostic")';
const question=(num,title,tests)=>({num,type:'program',language:'python',stem:title,title,topic:'文件',tags:['独立验证'],analysis:'独立编写的测试。',starter:'',input:'题包素材',output:'声明的输出',examples:[],tests});
const pack={format:'cquiz-study-pack',version:2,id:'python-file-v2',revision:1,title:'Python 目录验证',source:'独立编写的测试，不含第三方题目',papers:[{id:'p',title:'文件协议2',year:null,code:'PYV2',pointsPerQuestion:5,questions:[
 question(1,'同名文件与双重判分',[{id:'sum',stdin:'',stdout:'合计：5\n',checkStdout:true,inputFiles:[file('素材/数据.txt','2 3')],outputFiles:[file('素材/数据.txt','5\n'),file('结果/统计.txt','5\n')]}]),
 question(2,'文件判分保留诊断输出',[{id:'update',stdin:'',stdout:'',inputFiles:[file('data/seed.txt','seed')],outputFiles:[file('data/seed.txt','updated')]}])
]}]};
const pid='pack:python-file-v2:p';
(async()=>{try{
 browser=await chromium.launch({channel,headless:true});context=await browser.newContext({offline:true,viewport:{width:1440,height:1000}});await context.addInitScript(()=>window.__CQUIZ_TEST__=true);
 context.on('request',r=>{if(/^https?:/.test(r.url()))report.requests.push(r.url());});p=await context.newPage();p.on('pageerror',e=>report.errors.push(e.message));p.on('dialog',d=>d.accept());
 await p.goto(pathToFileURL(app).href);await p.waitForFunction(()=>window.__cquiz&&window.__pythonIntegration);
 const schema=await p.evaluate(pack=>{const r=__cquiz.questionPacks.schema.check(pack);const again=r.ok?__cquiz.questionPacks.schema.check(r.pack):null;return {ok:r.ok,errors:r.errors,version:r.pack?.version,again:again?.ok};},pack);
 check('v2-schema-and-normalized-roundtrip',schema.ok&&schema.version===2&&schema.again,schema);
 for(const mode of (uiOnly?[]:['snapshot','public'])){
  await p.reload();await p.waitForFunction(()=>window.__pythonIntegration);
  if(mode==='public')await p.evaluate(()=>{const s=document.getElementById('res-py-worker');s.textContent=s.textContent.replace('const snapshot = pyodide.makeMemorySnapshot();','throw Error("v2 public path"); const snapshot = null;');});
  for(const t of cases){
   const {response,checked}=await execute(t.code,[asTest(t)]),r=response.cases[0],c=checked.items[0];
   const good=!!r&&r.status===t.status&&r.exitCode===t.exitCode&&r.stdout===t.stdout&&r.fileProtocol===2&&c.kind===t.kind&&(!t.states||JSON.stringify(r.outputFiles.map(f=>f.state))===JSON.stringify(t.states));
   report.cases.push({mode,id:t.id,passed:good,status:r?.status,kind:c?.kind,stdout:r?.stdout,stderr:r?.stderr,files:r?.outputFiles?.map(f=>({name:f.name,state:f.state,bytes:f.bytes}))});save();assert.ok(good,mode+' '+t.id+' '+JSON.stringify(response).slice(0,800));
   if(t.kind!=='pass'){const r=await execute('print("recovered")',[{id:'r',stdin:'',expected:'recovered\n'}]);check(mode+'-'+t.id+'-recovery',r.checked.passed===1);}
  }
  const mutation=cases.find(t=>t.id==='nested-mutation-isolated');const batch=await execute(mutation.code,Array.from({length:8},(_,i)=>({...asTest(mutation),id:String(i)})));
  check(mode+'-eight-same-path-inputs-isolated',batch.checked.passed===8);
  const timeout=await execute('open("out/result.txt","w").write("partial")\nwhile True:pass',[asTest(cases.find(t=>t.id==='combined-pass'))]);check(mode+'-nested-timeout',timeout.checked.items[0].kind==='timeout');
  const recovered=cases.find(t=>t.id==='same-input-output');check(mode+'-nested-after-timeout',(await execute(recovered.code,[asTest(recovered)])).checked.passed===1);
 }
 const bads=[{inputFiles:[file('../x','x')]},{inputFiles:[file('a/../x','x')]},{inputFiles:[file('a//x','x')]},{inputFiles:[file('/a','x')]},{inputFiles:[file('a\\b','x')]},{inputFiles:[file('C:/素材/x','x')]},
  {inputFiles:[file('a/b/c/d/e','x')]},{inputFiles:[file('a','x'),file('a/b','x')]},{inputFiles:[file('a','x')],expectedFiles:[file('a/b','x')]},
  {inputFiles:[file('x','x')],fileProtocol:1,expectedFiles:[file('x','x')]},{inputFiles:[file('a/b','x')],fileProtocol:1},
  {inputFiles:[file('x','x')],fileProtocol:4},{inputFiles:[file('x','x')],checkStdout:true},{expectedFiles:[file('x','x')],checkStdout:'true'},
  {expectedFiles:[file('x','x')],checkStdout:true,expected:undefined},
  {expectedFiles:[file('x','x')],checkStdout:true,expectedAlternatives:[]},
  {expectedFiles:[file('x','x')],checkStdout:true,expectedAlternatives:['x',7]},
  {inputFiles:[file('a'.repeat(64)+'/'+ 'b'.repeat(64)+'/'+ 'c'.repeat(64)+'/'+'d'.repeat(46),'x')]},
  {inputFiles:Array.from({length:8},(_,i)=>file('i'+i+'/f','x')),expectedFiles:Array.from({length:8},(_,i)=>file('o'+i+(i===0?'/deep':'')+'/f','x'))}];
 const validation=await p.evaluate(async bads=>{const before=__pythonIntegration.runtime.state().stats.executions,statuses=[];for(const bad of bads){const r=await __pythonIntegration.execute({protocol:1,requestId:'bad',kind:'submit',language:'python',code:'pass',tests:[{id:'a',stdin:'',fileProtocol:2,expected:'',...bad}]});statuses.push(r.status);}return {statuses,unchanged:before===__pythonIntegration.runtime.state().stats.executions};},bads);
 check('malformed-v2-rejected-before-running',validation.unchanged&&validation.statuses.every(x=>x==='tool_error'),validation);
 const bounds=await p.evaluate(pack=>{
  function valid(name,language,version,extra){const p=JSON.parse(JSON.stringify(pack));p.version=version;p.papers[0].questions=[p.papers[0].questions[0]];const q=p.papers[0].questions[0];q.language=language;q.tests=[{id:'boundary',stdin:'',stdout:'',inputFiles:[{name,data:'eA=='}],...extra}];return __cquiz.questionPacks.schema.check(p).ok;}
  const name='a'.repeat(64)+'/'+'b'.repeat(64)+'/'+'c'.repeat(64)+'/'+'d'.repeat(45);
  return {accepted:valid(name,'python',2),rejectV1:!valid('a/b','python',1),rejectC:!valid('a/b','c',2),rejectCMarker:!valid('x','c',2,{fileProtocol:2}),cFlatAccepted:valid('x','c',1)};
 },pack);check('path-boundary-and-legacy-c-unchanged',Object.values(bounds).every(Boolean),bounds);
 const gating=await p.evaluate(pack=>{const v1=JSON.parse(JSON.stringify(pack));v1.version=1;const c=JSON.parse(JSON.stringify(pack));c.papers[0].questions[0].language='c';const later=JSON.parse(JSON.stringify(pack));later.version=9;return [v1,c,later].map(p=>__cquiz.questionPacks.schema.check(p).ok);},pack);check('v2-features-not-silently-accepted-as-v1-c-or-future',gating.every(x=>!x),gating);
 const ack=await p.evaluate(()=>{const req={protocol:1,requestId:'ack',kind:'submit',tests:[{id:'a',stdin:'',expected:'',fileProtocol:2,expectedFiles:[{name:'out/x',data:'eA=='}]}]};const response={protocol:1,requestId:'ack',status:'completed',cases:[{id:'a',status:'completed',exitCode:0,stdout:'',stderr:'',outputFiles:[{name:'out/x',state:'present',bytes:1,data:'eA=='}]}]};try{CQuizProgramming.inspectResponse(req,response);return false;}catch(e){return true;}});check('older-worker-cannot-pass-v2-without-ack',ack);
 await p.reload();await p.waitForFunction(()=>window.__cquiz);await p.evaluate(()=>__cquiz.questionPacks.open());await p.getByRole('button',{name:'导入 / 更新题包',exact:true}).click();await p.getByRole('button',{name:'粘贴JSON',exact:true}).click();await p.getByRole('textbox',{name:'粘贴题包JSON',exact:true}).fill(JSON.stringify(pack));await p.getByRole('button',{name:'检查题包',exact:true}).click();await p.getByRole('button',{name:'确认导入',exact:true}).click();await p.getByRole('button',{name:'进入题库',exact:true}).click();
 const backup=await p.evaluate(()=>{const b=__cquiz.questionPacks.backup();const checked=__cquiz.questionPacks.inspectBackup(b);__cquiz.questionPacks.restore(b);return {version:b.packs[0].version,check:!!checked,fp:__cquiz.findP('pack:python-file-v2:p','p1').tests[0].fileProtocol};});check('v2-backup-and-restore-keeps-protocol',backup.version===2&&backup.check&&backup.fp===2,backup);
 await p.evaluate(pid=>__cquiz.startProgramPaper(pid),pid);await p.waitForSelector('textarea[aria-label="Python程序代码"]');await p.locator('textarea[aria-label="Python程序代码"]').fill(correct.replace('合计：','错误：'));await p.getByRole('button',{name:'提交',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.program-result')?.textContent.includes('0 / 1 通过'));
 await p.locator('.program-case summary').first().click();check('file-correct-stdout-wrong-is-not-passed',(await p.locator('.program-result').innerText()).includes('预期输出'));
 await p.locator('textarea[aria-label="Python程序代码"]').fill(correct);await p.getByRole('button',{name:'运行输入',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.program-result')?.textContent.includes('实际输出文件'));check('v2-selftest-loads-nested-materials',(await p.locator('.program-result').innerText()).includes('合计：5'));
 await p.getByRole('button',{name:'提交',exact:true}).click();await p.waitForFunction(()=>Object.values(__cquiz.getSESSION().programs||{}).some(r=>r.passed===1));check('v2-practice-combined-pass',(await p.locator('.program-result').innerText()).includes('1 / 1 通过'));
 await p.reload();await p.waitForFunction(()=>window.__cquiz);check('v2-reload-keeps-grades-and-semantics',await p.evaluate(pid=>__cquiz.findP(pid,'p1').tests[0].checkStdout===true&&__cquiz.findP(pid,'p1').tests[0].fileProtocol===2&&Object.values(__cquiz.getSESSION().programs||{}).some(r=>r.passed===1),pid));
 await p.evaluate(pid=>__cquiz.startExam(pid,60),pid);await p.waitForFunction(()=>__cquiz.getSESSION()?.kind==='exam');await p.locator('.deferred-code').fill(correct);await p.getByRole('button',{name:'下一题 ›',exact:true}).click();await p.locator('.deferred-code').fill(second);await p.getByRole('button',{name:'交卷',exact:true}).click();await p.waitForFunction(()=>__cquiz.getSESSION().done,null,{timeout:30000});check('v2-exam-combined-and-file-only',await p.evaluate(()=>__cquiz.sessionStat(__cquiz.getSESSION()).score===10&&__cquiz.getEXAMS().length===1));
 await p.reload();await p.waitForFunction(()=>window.__cquiz);check('v2-exam-reload-single-archive',await p.evaluate(()=>__cquiz.sessionStat(__cquiz.getSESSION()).score===10&&__cquiz.getEXAMS().length===1));
 check('offline-and-no-page-errors',!report.requests.length&&!report.errors.length,{requests:report.requests,errors:report.errors});report.ok=true;
}catch(e){report.ok=false;report.failure=e.stack;console.error(e.stack);}finally{save();if(context)await context.close();if(browser)await browser.close();}
console.log(JSON.stringify({dir,ok:report.ok,cases:report.cases.length,checks:report.checks.length}));if(!report.ok)process.exitCode=1;
})();
