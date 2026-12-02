'use strict';
const {file}=require('./file-cases.cjs');
const base={topic:'独立验证',tags:['自编'],analysis:'独立编写的测试，不含第三方试题。',points:6,language:'python',grading:'program'};
const tests=[{id:'zero',stdin:'0\n',stdout:'0\n0\n'},{id:'five',stdin:'5\n',stdout:'15\n15\n'},{id:'ten',stdin:'10\n',stdout:'55\n55\n'}];
const blank={...base,num:1,type:'code_blank',stem:'填写求和表达式，同一空重复使用。',code:'n=int(input())\nprint(___1___)\nprint(___1___)',blanks:[{num:1,answers:['sum(range(n+1))']}],tests};
const fix={...base,num:2,type:'fix',stem:'只修改第4、5行，行末添加 #****，使程序输出1到n的和。',requireMarker:true,code:'n=int(input())\ntotal=0\nfor i in range(1,n+1):\n    total-=i\nprint(total+1)',faults:[{line:4,original:'    total-=i',fixed:'    total+=i',reason:'累加。'},{line:5,original:'print(total+1)',fixed:'print(total)',reason:'输出合计。'}],tests:tests.map(t=>({...t,stdout:t.stdout.split('\n')[0]+'\n'}))};
const files={...base,num:3,type:'code_blank',stem:'反转素材文字，写入目标文件并输出done。',code:'from pathlib import Path\ntext=Path("C:/素材/data.txt").read_text()\nPath("C:/KS/out.txt").write_text(___1___)\nprint("done")',blanks:[{num:1,answers:['text[::-1]']}],tests:['abcdef','123'].map((text,i)=>({id:'file'+i,stdin:'',stdout:'done\n',windowsPaths:true,checkStdout:true,inputFiles:[file('素材/data.txt',text)],outputFiles:[file('KS/out.txt',[...text].reverse().join(''))]}))};
const pack={format:'cquiz-study-pack',version:4,id:'python-exercises',revision:1,title:'Python 填空改错验证',source:'独立编写，不含第三方题目或素材。',papers:[{id:'p',title:'程序题',code:'PYEX',year:null,pointsPerQuestion:6,questions:[blank,fix,files,{num:4,type:'code_blank',stem:'旧C规则',topic:'C',tags:['兼容'],analysis:'兼容验证。',code:'int x=___1___;',blanks:[{num:1,answers:['7']}],points:2}]}]};
const correctFix='n=int(input())\ntotal=0\nfor i in range(1,n+1):\n    total=total+i #****\nprint(+total) #****';
const cases=[
 {id:'blank-reference',q:'b1',value:{1:'sum(range(n+1))'},good:true,passed:3},
 {id:'blank-equivalent',q:'b1',value:{1:'n*(n+1)//2'},good:true,passed:3},
 {id:'blank-hardcode-rejected',q:'b1',value:{1:'15'},good:false,passed:1},
 {id:'blank-case-sensitive',q:'b1',value:{1:'Sum(range(n+1))'},good:false,passed:0},
 {id:'blank-syntax',q:'b1',value:{1:'('},good:false,passed:0},
 {id:'blank-empty',q:'b1',value:{},good:false,executed:false},
 {id:'blank-multiline-rejected',q:'b1',value:{1:'0\nprint(15)'},good:false,executed:false},
 {id:'blank-timeout',q:'b1',value:{1:'sum(iter(int,1))'},good:false,passed:0},
 {id:'fix-equivalent',q:'x2',value:correctFix,good:true,passed:3},
 {id:'fix-no-changes',q:'x2',value:fix.code,good:false,executed:false},
 {id:'fix-marker-only',q:'x2',value:fix.code.replace('total-=i','total-=i #****').replace('print(total+1)','print(total+1) #****'),good:false,executed:false},
 {id:'fix-one-missed',q:'x2',value:correctFix.replace('print(+total) #****','print(total+1)'),good:false,executed:false},
 {id:'fix-wrong-output',q:'x2',value:correctFix.replace('print(+total)','print(-total)'),good:false,passed:1},
 {id:'fix-no-marker',q:'x2',value:correctFix.replaceAll(' #****',''),good:false,executed:false},
 {id:'fix-other-line',q:'x2',value:correctFix.replace('total=0','total=1'),good:false,executed:false},
 {id:'fix-extra-line',q:'x2',value:correctFix+'\npass',good:false,executed:false},
 {id:'fix-indent-error',q:'x2',value:correctFix.replace('    total=','total='),good:false,passed:0},
 {id:'fix-trailing-newline',q:'x2',value:correctFix+'\n',good:true,passed:3},
 {id:'file-equivalent',q:'b3',value:{1:"''.join(reversed(text))"},good:true,passed:2},
 {id:'file-wrong',q:'b3',value:{1:'text'},good:false,passed:0}
];
module.exports={pack,cases,correctFix};
