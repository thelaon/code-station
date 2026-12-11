/* Parse in a fresh standard-library worker, before running any student source. */
var PythonStructure=(function(){
  var sequence=0;
  function referenceError(message){var e=new Error(message);e.name='ExerciseReviewError';e.reviewCode='reference_invalid';return e;}
  async function inspect(q,student,reference,id,signal){
    if(!q.structureRule)return {kind:'pass'};
    var bytes=new TextEncoder().encode(JSON.stringify({student:student,reference:reference})),chunks=[];
    for(var i=0;i<bytes.length;i+=8192)chunks.push(String.fromCharCode.apply(null,bytes.subarray(i,i+8192)));
    var response=await CQuizPythonRuntime.execute({protocol:1,requestId:id||'structure-'+(++sequence),language:'python',pythonLibraries:[],kind:'run',code:document.getElementById('res-py-structure-checker').textContent,tests:[{id:'structure',stdin:'',fileProtocol:4,inputFiles:[{name:'structure.json',data:btoa(chunks.join(''))}]}]},{signal:signal});
    var item=response.cases&&response.cases[0];
    if(response.status!=='completed'||!item||item.status!=='completed'||item.exitCode!==0)throw Error('AST检查环境未完成，未计分，请重试');
    var r;try{r=JSON.parse(item.stdout);}catch(e){throw Error('AST检查回包无效，未计分');}
    if(!r||r.version!==1||typeof r.message!=='string'||!['pass','rule_fail','syntax_error','reference_invalid','limit'].includes(r.kind))throw Error('AST检查协议无效，未计分');
    if(r.kind==='reference_invalid')throw referenceError(r.message);
    if(r.kind==='limit')throw Error(r.message);
    return r;
  }
  return {inspect:inspect};
})();
if(typeof window==='object'&&window.__CQUIZ_TEST__)window.__pythonStructure=PythonStructure;
