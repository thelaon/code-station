'use strict';
const {file}=require('./file-cases.cjs');
const cases=[];
function add(id,code,inputFiles,outputFiles,stdout='',extra={}){
 cases.push({id,code,stdin:'',inputFiles,outputFiles,stdout,fileProtocol:2,kind:'pass',status:'completed',exitCode:0,...extra});
}
add('nested-unicode','from pathlib import Path\ns=Path("素材/中文/输入.txt").read_text(encoding="utf-8")\nPath("结果/统计.txt").write_text(s+"结果",encoding="utf-8")',
 [file('素材/中文/输入.txt','中文')],[file('结果/统计.txt','中文结果')]);
add('output-parents-created','open("a/b/c/result.txt","w").write("ok")',undefined,[file('a/b/c/result.txt','ok')]);
add('same-input-output','from pathlib import Path\np=Path("data/value.txt")\np.write_text(str(int(p.read_text())+1))',
 [file('data/value.txt','4')],[file('data/value.txt','5')]);
add('same-empty-file','p=open("data/empty.txt","a");p.close()',
 [file('data/empty.txt','')],[file('data/empty.txt','')]);
add('combined-pass','open("out/result.txt","w").write("file")\nprint("ok")',undefined,[file('out/result.txt','file')],'ok\n',{checkStdout:true});
add('combined-wrong-stdout','open("out/result.txt","w").write("file")\nprint("wrong")',undefined,[file('out/result.txt','file')],'wrong\n',
 {checkStdout:true,expectedStdout:'ok\n',kind:'wrong_output'});
add('combined-wrong-file','open("out/result.txt","w").write("wrong")\nprint("ok")',undefined,[file('out/result.txt','file')],'ok\n',
 {checkStdout:true,kind:'wrong_output'});
add('combined-both-wrong','open("out/result.txt","w").write("wrong")\nprint("wrong")',undefined,[file('out/result.txt','file')],'wrong\n',
 {checkStdout:true,expectedStdout:'ok\n',kind:'wrong_output'});
add('combined-empty-stdout','open("out/result.txt","w").write("file")\nprint("unexpected")',undefined,[file('out/result.txt','file')],'unexpected\n',
 {checkStdout:true,expectedStdout:'',kind:'wrong_output'});
add('combined-alternative','open("out/result.txt","w").write("file")\nprint("B")',undefined,[file('out/result.txt','file')],'B\n',
 {checkStdout:true,expectedStdout:'A\n',stdoutAlternatives:['B\n']});
add('file-only-keeps-diagnostic','open("out/result.txt","w").write("file")\nprint("diagnostic")',undefined,[file('out/result.txt','file')],'diagnostic\n');
add('same-input-deleted','import os\nos.remove("data/input.txt")',[file('data/input.txt','seed')],[file('data/input.txt','seed')],'',
 {kind:'wrong_output',states:['missing']});
add('nested-mutation-isolated','from pathlib import Path\np=Path("data/seed.txt")\nassert p.read_text()=="seed"\np.write_text("dirty")\nprint("ok")',
 [file('data/seed.txt','seed')],[file('data/seed.txt','dirty')],'ok\n',{checkStdout:true});
add('nested-renamed-output','import os\nopen("out/tmp.txt","w").write("ok")\nos.rename("out/tmp.txt","out/final.txt")',undefined,[file('out/final.txt','ok')]);
add('sixteen-directories','from pathlib import Path\nfor i in range(8): Path("o"+str(i)+"/result.txt").write_bytes(Path("i"+str(i)+"/seed.txt").read_bytes())',
 Array.from({length:8},(_,i)=>file('i'+i+'/seed.txt',String(i))),Array.from({length:8},(_,i)=>file('o'+i+'/result.txt',String(i))));
add('parent-replaced-by-file','import os\nos.rmdir("out")\nopen("out","w").write("not a directory")',undefined,[file('out/result.txt','ok')],'',
 {kind:'wrong_output',states:['missing']});
add('parent-symlink-not-followed','import os\nos.rmdir("out")\nos.makedirs("/tmp/other")\nopen("/tmp/other/result.txt","w").write("ok")\nos.symlink("/tmp/other","out")',undefined,[file('out/result.txt','ok')],'',
 {kind:'wrong_output',states:['missing'],browserOnly:true});
add('deep-parent-symlink-not-followed','import os\nos.rmdir("out/sub")\nos.makedirs("/tmp/other")\nopen("/tmp/other/result.txt","w").write("ok")\nos.symlink("/tmp/other","out/sub")',undefined,[file('out/sub/result.txt','ok')],'',
 {kind:'wrong_output',states:['missing'],browserOnly:true});
add('nested-file-symlink-not-followed','import os\nopen("/tmp/target.txt","w").write("ok")\nos.symlink("/tmp/target.txt","out/result.txt")',undefined,[file('out/result.txt','ok')],'',
 {kind:'wrong_output',states:['missing'],browserOnly:true});
module.exports={cases,file};
