'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{pathToFileURL}=require('node:url');
const {chromium}=require('./browser-tools.cjs'),{cases,file}=require('../tests/python/windows-path-cases.cjs');
const root=path.resolve(__dirname,'..'),channel=process.argv[2]||'msedge',app=path.resolve(process.env.CQUIZ_APP||path.join(root,'代码航站.html'));
const base=path.resolve(process.env.CQUIZ_REPORT_DIR||path.join(root,'dist/python-checks'));fs.mkdirSync(base,{recursive:true});
const dir=fs.mkdtempSync(path.join(base,channel+'-windows-paths-'));
const uiOnly=process.argv.includes('--ui-only');
const report={channel,htmlSha256:crypto.createHash('sha256').update(fs.readFileSync(app)).digest('hex'),runtimePaths:uiOnly?[]:['snapshot','public'],cases:[],checks:[],requests:[],errors:[]};
report.suiteSha256=crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'tests/python/windows-path-cases.cjs'))).digest('hex');
let browser,context,p,seq=0;
function save(){fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2)+'\n');}
function check(id,passed,detail){report.checks.push({id,passed:!!passed,detail});save();assert.ok(passed,id+' '+JSON.stringify(detail||''));}
function asTest(t){const v={id:t.id,stdin:t.stdin,expected:t.checkStdout?(t.expectedStdout??t.stdout):t.outputFiles?'':t.stdout,inputFiles:t.inputFiles,expectedFiles:t.outputFiles,fileProtocol:3,windowsPaths:true};if(t.checkStdout!==undefined)v.checkStdout=t.checkStdout;if(t.stdoutAlternatives)v.expectedAlternatives=t.stdoutAlternatives;return v;}
async function execute(code,tests,kind='submit'){
 return p.evaluate(async({code,tests,kind,id})=>{const request={protocol:1,requestId:id,language:'python',kind,code,tests};const response=await __pythonIntegration.execute(request);return {response,checked:CQuizProgramming.inspectResponse(request,response)};},{code,tests,kind,id:'windows-'+(++seq)});
}
const correct='from pathlib import Path\np=Path("C:/素材/数据.txt")\ns=str(sum(map(int,p.read_text().split())))\np.write_text(s+"\\n")\nPath("C:/KS/统计.txt").write_text(s+"\\n")\nprint("合计："+s)';
const second='p="C:/KS/seed.txt"\nassert open(p).read()=="seed"\nopen(p,"w").write("updated")\nprint("diagnostic")';
const question=(num,title,tests)=>({num,type:'program',language:'python',stem:title,title,topic:'文件',tags:['独立验证'],analysis:'独立编写的测试。',starter:'',input:'题包素材',output:'声明的输出',examples:[],tests});
const pack={format:'cquiz-study-pack',version:3,id:'python-windows-paths',revision:1,title:'Python 路径验证',source:'独立编写的测试，不含第三方题目',papers:[{id:'p',title:'考试素材路径',year:null,code:'PYWIN',pointsPerQuestion:5,questions:[
 question(1,'同名文件与双重判分',[{id:'sum',stdin:'',stdout:'合计：5\n',checkStdout:true,windowsPaths:true,inputFiles:[file('素材/数据.txt','2 3')],outputFiles:[file('素材/数据.txt','5\n'),file('KS/统计.txt','5\n')]}]),
 question(2,'文件判分保留诊断输出',[{id:'update',stdin:'',stdout:'',windowsPaths:true,inputFiles:[file('KS/seed.txt','seed')],outputFiles:[file('KS/seed.txt','updated')]}])
]}]};
const pid='pack:python-windows-paths:p';
(async()=>{try{
 browser=await chromium.launch({channel,headless:true});context=await browser.newContext({offline:true,viewport:{width:1440,height:1000}});await context.addInitScript(()=>window.__CQUIZ_TEST__=true);
 context.on('request',r=>{if(/^https?:/.test(r.url()))report.requests.push(r.url());});p=await context.newPage();p.on('pageerror',e=>report.errors.push(e.message));p.on('dialog',d=>d.accept());
 await p.goto(pathToFileURL(app).href);await p.waitForFunction(()=>window.__cquiz&&window.__pythonIntegration);
 const schema=await p.evaluate(pack=>{const r=__cquiz.questionPacks.schema.check(pack);const again=r.ok?__cquiz.questionPacks.schema.check(r.pack):null;return {ok:r.ok,errors:r.errors,version:r.pack?.version,again:again?.ok};},pack);
 check('windows-schema-and-normalized-roundtrip',schema.ok&&schema.version===3&&schema.again,schema);
 for(const mode of (uiOnly?[]:['snapshot','public'])){
  await p.reload();await p.waitForFunction(()=>window.__pythonIntegration);
  if(mode==='public')await p.evaluate(()=>{const s=document.getElementById('res-py-worker');s.textContent=s.textContent.replace('const snapshot = pyodide.makeMemorySnapshot();','throw Error("windows public path"); const snapshot = null;');});
  for(const t of cases){
   const {response,checked}=await execute(t.code,[asTest(t)]),r=response.cases[0],c=checked.items[0];
   const good=!!r&&r.status===t.status&&r.exitCode===t.exitCode&&r.stdout===t.stdout&&r.fileProtocol===3&&r.windowsPaths===true&&c.kind===t.kind&&(!t.states||JSON.stringify(r.outputFiles.map(f=>f.state))===JSON.stringify(t.states));
   report.cases.push({mode,id:t.id,passed:good,status:r?.status,kind:c?.kind,stdout:r?.stdout,stderr:r?.stderr,files:r?.outputFiles?.map(f=>({name:f.name,state:f.state,bytes:f.bytes}))});save();assert.ok(good,mode+' '+t.id+' '+JSON.stringify(response).slice(0,800));
   if(t.kind!=='pass'){const r=await execute('print("recovered")',[{id:'r',stdin:'',expected:'recovered\n'}]);check(mode+'-'+t.id+'-recovery',r.checked.passed===1);}
  }
  const mutation=cases.find(t=>t.id==='inplace-isolated');const batch=await execute(mutation.code,Array.from({length:8},(_,i)=>({...asTest(mutation),id:String(i)})));
  check(mode+'-eight-same-path-inputs-isolated',batch.checked.passed===8);
  const timeout=await execute('open("C:/KS/result.txt","w").write("partial")\nwhile True:pass',[asTest(cases.find(t=>t.id==='combined'))]);check(mode+'-nested-timeout',timeout.checked.items[0].kind==='timeout');
  const recovered=cases.find(t=>t.id==='inplace-isolated');check(mode+'-nested-after-timeout',(await execute(recovered.code,[asTest(recovered)])).checked.passed===1);
  for(const profile of [undefined,false]){
   const t={id:'optin',stdin:'',expected:'ok\n',fileProtocol:3,inputFiles:[file('KS/seed.txt','seed')],windowsPaths:profile};
   const r=await execute('assert open("KS/seed.txt").read()=="seed"\ntry: open("C:/KS/seed.txt")\nexcept FileNotFoundError: print("ok")\nelse: raise AssertionError("unexpected alias")',[t]);
   check(mode+'-explicit-optin-'+String(profile),r.checked.passed===1);
  }
 }
 const bads=[{fileProtocol:2},{fileProtocol:1},{fileProtocol:4},{windowsPaths:'true'},{windowsPaths:1},
  {inputFiles:[file('ks/seed.txt','x')]},{inputFiles:[file('KS','x')]},{inputFiles:[file('素材','x')]},
  {inputFiles:[file('C:/KS/x','x')]},{inputFiles:[file('KS/../x','x')]},
  {inputFiles:undefined,expectedFiles:undefined},
  {inputFiles:Array.from({length:8},(_,i)=>file('i'+i+'/f','x')),expectedFiles:Array.from({length:7},(_,i)=>file('o'+i+'/f','x'))}];
 const validation=await p.evaluate(async bads=>{const before=__pythonIntegration.runtime.state().stats.executions,statuses=[];for(const bad of bads){const r=await __pythonIntegration.execute({protocol:1,requestId:'bad',kind:'submit',language:'python',code:'pass',tests:[{id:'a',stdin:'',fileProtocol:3,windowsPaths:true,inputFiles:[{name:'KS/x',data:'eA=='}],expected:'',...bad}]});statuses.push(r.status);}return {statuses,unchanged:before===__pythonIntegration.runtime.state().stats.executions};},bads);
 check('invalid-windows-profile-before-running',validation.unchanged&&validation.statuses.every(x=>x==='tool_error'),validation);
 const gating=await p.evaluate(pack=>{function valid(version,language,change){const v=JSON.parse(JSON.stringify(pack));v.version=version;v.papers[0].questions=[v.papers[0].questions[0]];const q=v.papers[0].questions[0];q.language=language;Object.assign(q.tests[0],change);return __cquiz.questionPacks.schema.check(v).ok;}
 return {v1:!valid(1,'python'),v2:!valid(2,'python'),c:!valid(3,'c'),future:!valid(9,'python'),badType:!valid(3,'python',{windowsPaths:'true'}),lowercase:!valid(3,'python',{inputFiles:[{name:'ks/x',data:'eA=='}]}),flatC:valid(3,'c',{windowsPaths:undefined,checkStdout:undefined,inputFiles:[{name:'x',data:'eA=='}],outputFiles:undefined,stdout:''})};},pack);
 check('windows-format-and-c-gates',Object.values(gating).every(Boolean),gating);
 const ack=await p.evaluate(()=>{const req={protocol:1,requestId:'ack',kind:'submit',tests:[{id:'a',stdin:'',expected:'',fileProtocol:3,windowsPaths:true}]};const response={protocol:1,requestId:'ack',status:'completed',cases:[{id:'a',status:'completed',exitCode:0,stdout:'',stderr:'',fileProtocol:3}]};let rejected=false;try{CQuizProgramming.inspectResponse(req,response);}catch(e){rejected=e.message.includes('未确认 Windows 路径映射');}response.cases[0].windowsPaths=true;return rejected&&CQuizProgramming.inspectResponse(req,response).passed===1;});check('windows-ack-required',ack);
 await p.reload();await p.waitForFunction(()=>window.__cquiz);await p.evaluate(()=>__cquiz.questionPacks.open());await p.getByRole('button',{name:'导入 / 更新题包',exact:true}).click();await p.getByRole('button',{name:'粘贴JSON',exact:true}).click();await p.getByRole('textbox',{name:'粘贴题包JSON',exact:true}).fill(JSON.stringify(pack));await p.getByRole('button',{name:'检查题包',exact:true}).click();await p.getByRole('button',{name:'确认导入',exact:true}).click();await p.getByRole('button',{name:'进入题库',exact:true}).click();
 const backup=await p.evaluate(()=>{const b=__cquiz.questionPacks.backup();const checked=__cquiz.questionPacks.inspectBackup(b);__cquiz.questionPacks.restore(b);return {version:b.packs[0].version,check:!!checked,fp:__cquiz.findP('pack:python-windows-paths:p','p1').tests[0].fileProtocol};});check('windows-backup-and-restore-keeps-protocol',backup.version===3&&backup.check&&backup.fp===3,backup);
 await p.evaluate(pid=>__cquiz.startProgramPaper(pid),pid);await p.waitForSelector('textarea[aria-label="Python程序代码"]');await p.locator('textarea[aria-label="Python程序代码"]').fill(correct.replace('合计：','错误：'));await p.getByRole('button',{name:'提交',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.program-result')?.textContent.includes('0 / 1 通过'));
 await p.locator('.program-case summary').first().click();check('file-correct-stdout-wrong-is-not-passed',(await p.locator('.program-result').innerText()).includes('预期输出'));
 await p.locator('textarea[aria-label="Python程序代码"]').fill(correct);await p.getByRole('button',{name:'运行输入',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.program-result')?.textContent.includes('实际输出文件'));check('windows-selftest-loads-nested-materials',(await p.locator('.program-result').innerText()).includes('合计：5'));
 await p.getByRole('button',{name:'提交',exact:true}).click();await p.waitForFunction(()=>Object.values(__cquiz.getSESSION().programs||{}).some(r=>r.passed===1));check('windows-practice-combined-pass',(await p.locator('.program-result').innerText()).includes('1 / 1 通过'));
 await p.reload();await p.waitForFunction(()=>window.__cquiz);check('windows-reload-keeps-grades-and-semantics',await p.evaluate(pid=>__cquiz.findP(pid,'p1').tests[0].checkStdout===true&&__cquiz.findP(pid,'p1').tests[0].fileProtocol===3&&Object.values(__cquiz.getSESSION().programs||{}).some(r=>r.passed===1),pid));
 await p.evaluate(pid=>__cquiz.startExam(pid,60),pid);await p.waitForFunction(()=>__cquiz.getSESSION()?.kind==='exam');await p.locator('.deferred-code').fill(correct);await p.getByRole('button',{name:'下一题 ›',exact:true}).click();await p.locator('.deferred-code').fill(second);await p.getByRole('button',{name:'交卷',exact:true}).click();await p.waitForFunction(()=>__cquiz.getSESSION().done,null,{timeout:30000});check('windows-exam-combined-and-file-only',await p.evaluate(()=>__cquiz.sessionStat(__cquiz.getSESSION()).score===10&&__cquiz.getEXAMS().length===1));
 await p.reload();await p.waitForFunction(()=>window.__cquiz);check('windows-exam-reload-single-archive',await p.evaluate(()=>__cquiz.sessionStat(__cquiz.getSESSION()).score===10&&__cquiz.getEXAMS().length===1));
 check('offline-and-no-page-errors',!report.requests.length&&!report.errors.length,{requests:report.requests,errors:report.errors});report.ok=true;
}catch(e){report.ok=false;report.failure=e.stack;console.error(e.stack);}finally{save();if(context)await context.close();if(browser)await browser.close();}
console.log(JSON.stringify({dir,ok:report.ok,cases:report.cases.length,checks:report.checks.length}));if(!report.ok)process.exitCode=1;
})();
