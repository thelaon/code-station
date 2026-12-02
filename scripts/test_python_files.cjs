'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{pathToFileURL}=require('node:url');
const {chromium}=require('./browser-tools.cjs'),{cases,file}=require('../tests/python/file-cases.cjs');
const root=path.resolve(__dirname,'..'),channel=process.argv[2]||'msedge';
const app=path.resolve(process.env.CQUIZ_APP||path.join(root,'代码航站.html'));
const base=path.resolve(process.env.CQUIZ_REPORT_DIR||path.join(root,'dist/python-checks'));fs.mkdirSync(base,{recursive:true});
const dir=fs.mkdtempSync(path.join(base,channel+'-files-'));
const report={channel,htmlSha256:crypto.createHash('sha256').update(fs.readFileSync(app)).digest('hex'),suiteSha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'tests/python/file-cases.cjs'))).digest('hex'),cases:[],checks:[],requests:[],errors:[]};
let browser,context,p,seq=0;
function save(){fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));}
function check(id,passed,detail){report.checks.push({id,passed:!!passed,detail});save();assert.ok(passed,id+' '+JSON.stringify(detail||''));}
async function request(code,tests,kind='submit'){
 return p.evaluate(async({code,tests,kind,id})=>{
  const req={protocol:1,requestId:id,language:'python',kind,code,tests};
  const response=await __pythonIntegration.execute(req);
  return {response,checked:CQuizProgramming.inspectResponse(req,response)};
 },{code,tests,kind,id:'files-'+(++seq)});
}
function asTest(t){return {id:t.id,stdin:t.stdin,expected:t.outputFiles?'':t.stdout,inputFiles:t.inputFiles,expectedFiles:t.outputFiles};}
const pack={format:'cquiz-study-pack',version:1,id:'python-files',revision:1,title:'Python 文件测试',source:'独立编写的回归数据',papers:[{id:'p',title:'文件卷',year:null,code:'PYFILE',pointsPerQuestion:5,questions:[
 {num:1,type:'program',language:'python',stem:'从 input.txt 读取整数，并写入 result.txt。',title:'文件求和',topic:'文件',tags:['文件'],analysis:'读取后计算并写出。',starter:'',input:'input.txt 中的整数',output:'result.txt 中的和',examples:[],tests:[{id:'sum',stdin:'',stdout:'',inputFiles:[file('input.txt','2 3')],outputFiles:[file('result.txt','5\n')]}]},
 {num:2,type:'program',language:'python',stem:'从 input.txt 读取整数，输出它。',title:'读取素材',topic:'文件',tags:['文件'],analysis:'读取后输出。',starter:'',input:'input.txt',output:'整数',examples:[],tests:[{id:'read',stdin:'',stdout:'7\n',inputFiles:[file('input.txt','7')]}]}
]}]};
const pid='pack:python-files:p';
(async()=>{try{
 browser=await chromium.launch({channel,headless:true});report.browserVersion=browser.version();
 context=await browser.newContext({offline:true,viewport:{width:1440,height:1000}});await context.addInitScript(()=>window.__CQUIZ_TEST__=true);
 context.on('request',r=>{if(/^https?:/.test(r.url()))report.requests.push(r.url());});
 p=await context.newPage();p.on('pageerror',e=>report.errors.push(e.message));p.on('dialog',d=>d.accept());
 await p.goto(pathToFileURL(app).href);await p.waitForFunction(()=>window.__pythonIntegration&&window.__cquiz);
 const schema=await p.evaluate(pack=>__cquiz.questionPacks.schema.check(pack),pack);check('file-fixture-schema',schema.ok,schema.errors);
 if(process.argv.includes('--schema-only')){report.ok=true;return;}
 for(const mode of (process.argv.includes('--ui-only')||process.argv.includes('--validation-only')?[]:['snapshot','public'])){
  await p.reload();await p.waitForFunction(()=>window.__pythonIntegration);
  if(mode==='public')await p.evaluate(()=>{const s=document.getElementById('res-py-worker');s.textContent=s.textContent.replace('const snapshot = pyodide.makeMemorySnapshot();','throw Error("files test public fallback"); const snapshot = null;');});
  for(const t of cases){
   const {response,checked}=await request(t.code,[asTest(t)]),r=response.cases[0],c=checked.items[0];
   const good=!!r&&r.status===t.status&&r.exitCode===t.exitCode&&r.stdout===t.stdout&&c.kind===t.kind&&(!t.states||JSON.stringify(r.outputFiles.map(f=>f.state))===JSON.stringify(t.states));
   report.cases.push({mode,id:t.id,passed:good,status:r?.status,kind:c?.kind,exitCode:r?.exitCode,stdout:r?.stdout,stderr:r?.stderr,diagnostics:response.diagnostics,files:r?.outputFiles?.map(f=>({name:f.name,state:f.state,bytes:f.bytes}))});save();assert.ok(good,mode+' '+t.id+' '+JSON.stringify(response).slice(0,600));
   if(t.kind!=='pass'){const recovered=await request('print("recovered")',[{id:'a',stdin:'',expected:'recovered\n'}]);check(mode+'-'+t.id+'-recover',recovered.checked.passed===1);}
  }
  const mutation=cases.find(t=>t.id==='input-mutation-stays-local');
  const batch=await request(mutation.code,Array.from({length:8},(_,i)=>({...asTest(mutation),id:String(i)})));
  check(mode+'-eight-cases-restore-input-files',batch.checked.passed===8);
  const clean=await request('from pathlib import Path\nprint(Path("/station-files/input.txt").exists())',[{id:'a',stdin:'',expected:'False\n'}]);check(mode+'-file-state-not-in-clean-snapshot',clean.checked.passed===1);
  const timeout=await request('open("result.txt","w").write("partial")\nwhile True: pass',[asTest(cases.find(t=>t.id==='missing-output'))]);check(mode+'-file-timeout',timeout.checked.items[0].kind==='timeout');
  const recoveredCase=cases.find(t=>t.id==='utf8-output');const recovery=await request(recoveredCase.code,[asTest(recoveredCase)]);check(mode+'-file-after-timeout',recovery.checked.passed===1);
  check(mode+'-no-live-workers',await p.evaluate(()=>__pythonIntegration.runtime.state().workers===0));
 }
 const bads=[
  {inputFiles:[file('../escape','x')]},{inputFiles:[file('/abs','x')]},{inputFiles:[file('中/文.txt','x')]},
  {inputFiles:[file('same','x'),file('same','y')]},{inputFiles:[{name:'x',data:'eA='}]},
  {inputFiles:[file('x','x'.repeat(1048577))]},{inputFiles:Array.from({length:9},(_,i)=>file(i+'.txt',''))},
  {inputFiles:[file('a','a'.repeat(524288)),file('b','b'.repeat(524289))]},
  {inputFiles:[file('x','a')],expectedFiles:[file('x','b')]},{expectedFiles:[file('result','x'.repeat(65537))]}
 ];
 const validation=await p.evaluate(async bads=>{
  const before=__pythonIntegration.runtime.state().stats.executions,results=[];
  for(const fields of bads){const r=await __pythonIntegration.execute({protocol:1,requestId:'invalid',language:'python',kind:'submit',code:'pass',tests:[{id:'a',stdin:'',...fields}]});results.push(r.status);}
  return {results,unchanged:before===__pythonIntegration.runtime.state().stats.executions};
 },bads);check('invalid-file-requests-rejected-before-execution',validation.results.every(s=>s==='tool_error')&&validation.unchanged,validation);
 const cLimits=await p.evaluate(pack=>{
  function valid(files){const p=JSON.parse(JSON.stringify(pack));p.papers[0].questions=[p.papers[0].questions[0]];p.papers[0].questions[0].language='c';p.papers[0].questions[0].tests=[{id:'c-limit',stdin:'',stdout:'',inputFiles:files}];return __cquiz.questionPacks.schema.check(p).ok;}
  return valid([{name:'x',data:'eA=='}])&&!valid([{name:'x',data:btoa('x'.repeat(65537))}])&&!valid([{name:'中文.txt',data:'eA=='}]);
 },pack);check('c-file-limits-remain-unchanged',cLimits);
 const previews=await p.evaluate(()=>{
  const unicodeRaw=new TextEncoder().encode('中'.repeat(22000));let raw='';for(const byte of unicodeRaw)raw+=String.fromCharCode(byte);
  const unicode=CQuizProgramming.fileText({data:btoa(raw)}),binary=CQuizProgramming.fileText({data:btoa('\xff'.repeat(100000))});
  return {unicodeOk:unicode.includes('仅显示前 64 KiB')&&!unicode.includes('\ufffd')&&unicode.length<23000,binaryOk:binary.startsWith('Base64 ')&&binary.length<90000&&binary.includes('仅显示前 64 KiB')};
 });check('large-file-preview-bounds-and-utf8-boundary',previews.unicodeOk&&previews.binaryOk,previews);
 if(process.argv.includes('--validation-only')){report.ok=true;console.log(JSON.stringify({dir,ok:true,checks:report.checks.length}));return;}
 await p.reload();await p.waitForFunction(()=>window.__cquiz&&window.__pythonIntegration);
 await p.evaluate(()=>__cquiz.questionPacks.open());await p.getByRole('button',{name:'导入 / 更新题包',exact:true}).click();await p.getByRole('button',{name:'粘贴JSON',exact:true}).click();
 await p.getByRole('textbox',{name:'粘贴题包JSON',exact:true}).fill(JSON.stringify(pack));await p.getByRole('button',{name:'检查题包',exact:true}).click();await p.getByRole('button',{name:'确认导入',exact:true}).click();await p.getByRole('button',{name:'进入题库',exact:true}).click();
 check('real-ui-imports-python-files',await p.evaluate(pid=>__cquiz.findP(pid,'p1').tests[0].inputFiles.length===1,pid));
 await p.evaluate(pid=>__cquiz.startProgramPaper(pid),pid);await p.waitForSelector('textarea[aria-label="Python程序代码"]');
 await p.locator('textarea[aria-label="Python程序代码"]').fill('from pathlib import Path\nPath("result.txt").write_text(str(sum(map(int,Path("input.txt").read_text().split())))+"\\n")');
 await p.getByRole('button',{name:'运行输入',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.program-result')?.textContent.includes('实际输出文件'));
 check('preview-loads-fixtures-and-displays-file',/5/.test(await p.locator('.program-result').innerText()));
 await p.getByRole('button',{name:'提交',exact:true}).click();await p.waitForFunction(()=>Object.values(__cquiz.getSESSION().programs||{}).some(r=>r.passed===1));
 check('practice-file-submit-passes',/1 \/ 1 通过/.test(await p.locator('.program-result').innerText()));
 await p.reload();await p.waitForFunction(()=>window.__cquiz);check('reload-keeps-file-result',await p.evaluate(()=>Object.values(__cquiz.getSESSION().programs||{}).some(r=>r.passed===1)));
 await p.evaluate(pid=>__cquiz.startExam(pid,60),pid);await p.waitForFunction(()=>__cquiz.getSESSION()?.kind==='exam');
 await p.locator('.deferred-code').fill('open("result.txt","w").write(str(sum(map(int,open("input.txt").read().split())))+"\\n")');
 await p.getByRole('button',{name:'下一题 ›',exact:true}).click();await p.locator('.deferred-code').fill('print(open("input.txt").read())');
 await p.getByRole('button',{name:'交卷',exact:true}).click();await p.waitForFunction(()=>__cquiz.getSESSION().done,null,{timeout:30000});
 check('timed-exam-file-and-stdout-grade',await p.evaluate(()=>__cquiz.sessionStat(__cquiz.getSESSION()).score===10&&__cquiz.getEXAMS().length===1));
 await p.reload();await p.waitForFunction(()=>window.__cquiz);check('file-exam-archive-survives-reload-once',await p.evaluate(()=>__cquiz.sessionStat(__cquiz.getSESSION()).score===10&&__cquiz.getEXAMS().length===1));
 check('offline-no-browser-errors',report.requests.length===0&&report.errors.length===0,{requests:report.requests,errors:report.errors});report.ok=true;
}catch(error){report.ok=false;report.failure=error.stack;console.error(error.stack);}
finally{save();if(context)await context.close();if(browser)await browser.close();}
console.log(JSON.stringify({dir,ok:report.ok,cases:report.cases.length,checks:report.checks.length}));if(!report.ok)process.exitCode=1;
})();
