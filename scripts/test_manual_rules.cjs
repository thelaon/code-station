const assert=require('node:assert/strict'),S=require('../src/js/_question_pack_schema.js'),R=require('../src/js/_manual_review.js'),{pack}=require('../tests/python/manual-cases.cjs');
const checked=S.check(pack);assert.ok(checked.ok,JSON.stringify(checked.errors));assert.deepEqual(S.check(checked.pack).pack,checked.pack);
const q=S.papers(checked.pack)[0].codeBlankQuestions[0],value={1:'1',2:'2'},e=Object.assign(new Error('参考程序输出不符'),{name:'ExerciseReviewError',reviewCode:'reference_invalid',reviewDetail:'实际2，预期3'}),p=R.pending(q,value,e);
assert.ok(R.valid(q,p,value));const r=R.decide(q,p,{reviewer:'验证员',reason:'逐空人工检查',units:[false,true]});assert.ok(R.valid(q,r,value));assert.equal(r.credited,1);assert.equal(r.good,false);
for(const field of ['passed','total','executed','referenceVerified'])assert.equal(Object.hasOwn(r,field),false);
let checks=7;for(const mutate of [x=>x.credited=9,x=>x.good=true,x=>x.reviewer='',x=>x.reason='',x=>x.units=[true],x=>x.units=[null,true],x=>x.binding='bad',x=>x.scoringId='old',x=>x.passed=1,x=>x.answer[2]='3']){const a=structuredClone(r);mutate(a);assert.equal(R.valid(q,a,value),false);checks++;}
assert.equal(R.valid(q,r,{1:'1',2:'3'}),false);assert.equal(R.valid({...q,manualReview:false},r,value),false);
for(const input of [{reviewer:'',reason:'x',units:[true,false]},{reviewer:'a',reason:'',units:[true,false]},{reviewer:'a',reason:'x',units:[null,false]}])assert.throws(()=>R.decide(q,p,input));
for(const code of ['other','budget',undefined])assert.equal(R.eligible(q,{name:'ExerciseReviewError',reviewCode:code}),false);
assert.equal(R.eligible(q,{name:'AbortError',reviewCode:'reference_invalid'}),false);
for(const code of ['reference_invalid','conflict','inconsistent_reference'])assert.ok(R.valid(q,R.pending(q,value,{name:'ExerciseReviewError',reviewCode:code,message:'原因验证'}),value));
for(const field of ['scoringId','environmentId','rubricId'])assert.equal(R.valid({...q,[field]:'changed'},r,value),false);
for(const change of [p=>p.version=6,p=>p.papers[0].questions[0].manualReview='yes',p=>p.papers[0].questions[0].grading='program',p=>p.version=9]){const a=structuredClone(pack);change(a);assert.equal(S.check(a).ok,false);}
console.log(JSON.stringify({ok:true,checks:checks+20}));
