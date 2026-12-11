'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{pathToFileURL}=require('node:url');
const O=require('../src/js/_output_comparisons.js'), S=require('../src/js/_question_pack_schema.js'),{pack:base}=require('../tests/python/comparison-cases.cjs');
const mode={mode:'textCondition',length:8,alphabet:'0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'};
const pass=['A0b1C2d3','AAAAAAAA','a1b2c3d4\n','a1b2c3d4\r\n'];
const fail=['','a1','a1b2c3d4e','a1b2-c3d','a1b2c3d4\n\n','a1b2c3d4\r','prefix: a1b2c3d4',' a1b2c3d4','a1b2c3d4 ','a1b2\nc3d4'];
pass.forEach(x=>assert.equal(O.compare(x,'',mode),true,JSON.stringify(x)));
fail.forEach(x=>assert.equal(O.compare(x,'',mode),false,JSON.stringify(x)));
assert.equal(O.compare('💡猫\n','',{mode:'textCondition',length:2,alphabet:'猫💡'}),true);
assert.equal(O.compare('猫\uD83D\n','',{mode:'textCondition',length:2,alphabet:'猫💡'}),false);
assert.equal(O.compare('AAAAAAAA','',{...mode,requiredClasses:['lower']}),false);
assert.equal(O.compare('ABCdafg8','',{...mode,requiredClasses:['lower','upper','digit']}),true);
for(const bad of [{...mode,length:0},{...mode,alphabet:'AA'},{...mode,alphabet:'x\n'},{...mode,alphabet:'\uD800'},{...mode,requiredClasses:['bogus']},{...mode,requiredClasses:[['upper']]},{...mode,alphabet:'AB',requiredClasses:['digit']},{...mode,regex:'.*'}])assert.throws(()=>O.normalize(bad));
assert.throws(()=>O.compare('AAAAAAAA','AAAAAAAA',mode));assert.throws(()=>O.normalize(mode,true));
function fixture(override, question=0, version=6){
 const obj=structuredClone(base);obj.id='python-text-conditions';obj.version=version;
 const q=obj.papers[0].questions[question];q.tests[0]={id:'conditions',stdin:'',stdout:'',outputCompare:mode,...override};
 obj.papers[0].questions=[q];return obj;
}
const pack=fixture(),checked=S.check(pack);assert.equal(checked.ok,true,JSON.stringify(checked.errors));
for(const bad of [fixture({stdout:'AAAAAAAA'}),fixture({stdoutAlternatives:['AAAAAAAA']}),fixture({},4),fixture({},5),fixture({},0,5)])assert.equal(S.check(bad).ok,false,JSON.stringify(bad));
const fingerprint=x=>S.papers(S.check(x).pack)[0].programQuestions[0].scoringId;
assert.notEqual(fingerprint(pack),fingerprint(fixture({outputCompare:{...mode,length:7}})));
assert.equal(fingerprint(pack),fingerprint(fixture({outputCompare:{...mode,alphabet:[...mode.alphabet].reverse().join('')}})));
console.log('Text condition unit/schema PASS');
if(process.argv.includes('--unit'))process.exit(0);
const channel=process.argv[2]||'msedge',app=path.resolve(__dirname,'../代码航站.html'),{chromium}=require('./browser-tools.cjs');
(async()=>{const browser=await chromium.launch({channel,headless:true});const context=await browser.newContext({offline:true});await context.addInitScript(()=>window.__CQUIZ_TEST__=true);
 const page=await context.newPage();const report={channel,hash:crypto.createHash('sha256').update(fs.readFileSync(app)).digest('hex'),cases:[],errors:[],requests:[]};
 page.on('pageerror',err=>report.errors.push(err.message));page.on('request',r=>{if(/^https?:/.test(r.url()))report.requests.push(r.url());});
 const cases=[{id:'valid-random',code:'import random\nprint("".join(random.choice("aAbB01") for _ in range(8)))',kind:'pass'},{id:'fixed-control',code:'print("AAAAAAAA")',kind:'pass'},{id:'short',code:'print("ABC")',kind:'wrong_output'},{id:'illegal',code:'print("a1b2-c3d")',kind:'wrong_output'},{id:'extra',code:'print("a1b2c3d4\\nextra")',kind:'wrong_output'},{id:'empty',code:'pass',kind:'wrong_output'},{id:'exit',code:'import sys\nprint("a1b2c3d4")\nsys.exit(2)',kind:'runtime_error'},{id:'preview',code:'print("bad")',kind:'run'}];
 try{await page.goto(pathToFileURL(app).href);await page.waitForFunction(()=>window.__cquiz);
 for(const c of cases){
  const result=await page.evaluate(async({pack,c})=>{const s=__cquiz.questionPacks.schema,ck=s.check(pack);if(!ck.ok)throw Error(JSON.stringify(ck.errors));const q=s.papers(ck.pack)[0].programQuestions[0];const request={protocol:1,requestId:c.id,kind:c.kind==='run'?'run':'submit',language:'python',pythonLibraries:[],code:c.code,tests:q.tests.map(CQuizProgramming.makeTest)};return CQuizProgramming.inspectResponse(request,await __pythonIntegration.execute(request));},{pack,c});
  report.cases.push({id:c.id,status:result.status,kind:result.items[0]?.kind,diagnostics:result.diagnostics});assert.equal(result.items[0]?.kind,c.kind,JSON.stringify(result));
 }
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.requests,[]);report.ok=true;
 }catch(e){report.failure=e.stack;process.exitCode=1;}finally{await browser.close();fs.writeFileSync(path.join(__dirname,'..','..',channel+'-random-targeted.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));}
})().catch(e=>{console.error(e);process.exitCode=1;});
