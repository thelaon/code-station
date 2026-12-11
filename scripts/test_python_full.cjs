// Run the supported Python feature matrix and all application regression gates.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),channel=process.argv[2]||'msedge',app=path.resolve(process.env.CQUIZ_APP||path.join(root,'代码航站.html'));
const output=path.resolve(process.env.CQUIZ_REPORT_DIR||path.join(root,'dist/python-checks'));fs.mkdirSync(output,{recursive:true});
const dir=fs.mkdtempSync(path.join(output,channel+'-full-'));
const env={...process.env,CQUIZ_APP:app,CQUIZ_REPORT_DIR:dir,CQUIZ_BROWSER:channel,CQUIZ_PLAYWRIGHT:process.env.CQUIZ_PLAYWRIGHT||path.join(require('os').homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')};
const previous=process.env.CQUIZ_PREVIOUS;if(!previous||!fs.existsSync(previous))throw Error('CQUIZ_PREVIOUS must point to the actual previous release HTML');
const report={channel,htmlSha256:crypto.createHash('sha256').update(fs.readFileSync(app)).digest('hex'),previousSha256:crypto.createHash('sha256').update(fs.readFileSync(previous)).digest('hex'),tests:[]};
const groups=['test_python_structure','test_python_manual_review','test_python_text_conditions','test_python_text_conditions_ui','test_python_comparisons','test_python_libraries','test_python_parts','test_python_exercises','test_python_runtime','test_python_files','test_python_file_v2','test_python_windows_paths','test_python_app','test_python_workflows','test_python_delivery','test_demo_bank','test_python_demo','test_full_feedback','regression','test_upgrade','test_public_release','test_licenses','test_ui','test_pack_preview','test_c_symbols'];
const start=process.env.CQUIZ_TESTS_FROM||groups[0];if(!groups.includes(start))throw Error('Unknown CQUIZ_TESTS_FROM');
const selected=groups.slice(groups.indexOf(start));report.selectedGroups=selected;
for(const name of selected){
 const args=[path.join(root,'scripts/'+name+'.cjs'),name.startsWith('test_python_')||name==='test_c_symbols'?channel:name==='test_upgrade'?previous:app];
 const result=spawnSync(process.execPath,args,{cwd:root,env,encoding:'utf8',timeout:name==='test_python_runtime'?600000:420000,maxBuffer:4*1024*1024});
 const entry={name,ok:result.status===0,exitCode:result.status,stdout:result.stdout,stderr:result.stderr,error:result.error?.message};report.tests.push(entry);fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));console.log(channel+' '+name+' '+(entry.ok?'PASS':'FAIL'));if(!entry.ok){console.error(entry.stderr||entry.stdout||entry.error);break;}
}
report.ok=report.tests.length===selected.length&&report.tests.every(t=>t.ok);fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({dir,ok:report.ok,groups:report.tests.length}));if(!report.ok)process.exitCode=1;
