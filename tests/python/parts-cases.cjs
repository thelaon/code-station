'use strict';
const {file}=require('./file-cases.cjs');const old=require('./exercise-cases.cjs');
const base={type:'code_blank',language:'python',grading:'parts',topic:'部分分',tags:['独立用例'],analysis:'独立编写的验证，不是第三方原题。',points:6};
const q1={...base,num:1,stem:'分别计算a+1、b乘2。',code:'a,b=map(int,input().split())\nx=___1___\ny=___2___\nprint(x,y)',blanks:[{num:1,answers:['a+1']},{num:2,answers:['b*2']}],tests:[{id:'a',stdin:'0 3\n',stdout:'1 6\n'},{id:'b',stdin:'-2 4\n',stdout:'-1 8\n'},{id:'c',stdin:'5 -3\n',stdout:'6 -6\n'}]};
const q2={...old.pack.papers[0].questions[1],grading:'parts'};
const q3={...base,num:3,stem:'函数参数和表达式应配合。',code:'def calc(___1___):\n    return ___2___\nprint(calc(int(input())))',blanks:[{num:1,answers:['n']},{num:2,answers:['n+1']}],tests:[{id:'zero',stdin:'0\n',stdout:'1\n'},{id:'three',stdin:'3\n',stdout:'4\n'}]};
const q4={...base,num:4,stem:'反转文件，同时打印字符数。',code:'from pathlib import Path\ndata=Path("C:/素材/data.txt").read_text()\nPath("C:/KS/out.txt").write_text(___1___)\nprint(___2___)',blanks:[{num:1,answers:['data[::-1]']},{num:2,answers:['len(data)']}],tests:['abc','defg'].map((text,i)=>({id:'f'+i,stdin:'',stdout:text.length+'\n',checkStdout:true,windowsPaths:true,inputFiles:[file('素材/data.txt',text)],outputFiles:[file('KS/out.txt',[...text].reverse().join(''))]}))};
const q5={...base,num:5,stem:'验证结论冲突应转复核。',code:'a=___1___\nb=___2___\nprint(a*b)',blanks:[{num:1,answers:['0']},{num:2,answers:['0']}],tests:[{id:'product',stdin:'',stdout:'0\n'}]};
const q6={...base,num:6,stem:'参考数据有误时不能判学生错。',code:'print(___1___)',blanks:[{num:1,answers:['0']}],tests:[{id:'bad-reference',stdin:'',stdout:'7\n'}]};
const pack={format:'cquiz-study-pack',version:4,id:'python-parts',revision:1,title:'Python 部分分验证',source:'独立编写，不含第三方题目。',papers:[{id:'main',title:'逐项计分',year:null,code:'PARTS',pointsPerQuestion:6,questions:[q1,q2,q3,q4]},{id:'review',title:'复核保护',year:null,code:'REVIEW',pointsPerQuestion:6,questions:[q5,q6]}]};
const correctFix=old.correctFix,oneFix=correctFix.replace('print(+total) #****','print(total+1)');
const cases=[
 {id:'blank-full-reference',q:'b1',value:{1:'a+1',2:'b*2'},credit:2},
 {id:'blank-full-equivalent',q:'b1',value:{1:'1+a',2:'b+b'},credit:2},
 {id:'blank-one-wrong',q:'b1',value:{1:'a+1',2:'b+2'},credit:1},
 {id:'blank-syntax-other-retains-credit',q:'b1',value:{1:'(',2:'b+b'},credit:1},
 {id:'blank-empty-other-retains-credit',q:'b1',value:{2:'b*2'},credit:1},
 {id:'blank-multiline-other-retains-credit',q:'b1',value:{1:'0\npass',2:'b*2'},credit:1},
 {id:'blank-case-sensitive',q:'b1',value:{1:'A+1',2:'b*2'},credit:1},
 {id:'blank-both-wrong',q:'b1',value:{1:'a-1',2:'b+2'},credit:0},
 {id:'fix-all-equivalent',q:'x2',value:correctFix,credit:2},
 {id:'fix-one-unmodified',q:'x2',value:oneFix,credit:1},
 {id:'fix-other-unmodified',q:'x2',value:correctFix.replace('    total=total+i #****','    total-=i'),credit:1},
 {id:'fix-one-marker-missing',q:'x2',value:correctFix.replace('    total=total+i #****','    total=total+i'),credit:1},
 {id:'fix-only-markers-zero',q:'x2',value:q2.code.replace('total-=i','total-=i #****').replace('print(total+1)','print(total+1) #****'),credit:0},
 {id:'fix-wrong-one-other-retains-credit',q:'x2',value:correctFix.replace('print(+total)','print(-total)'),credit:1},
 {id:'fix-indent-other-retains-credit',q:'x2',value:correctFix.replace('    total=','total='),credit:1},
 {id:'fix-other-line-global-zero',q:'x2',value:correctFix.replace('total=0','total=1'),credit:0,noRuns:true},
 {id:'fix-extra-line-global-zero',q:'x2',value:correctFix+'\npass',credit:0,noRuns:true},
 {id:'joint-renaming-full-credit',q:'b3',value:{1:'m',2:'m+1'},credit:2},
 {id:'joint-incomplete-reference-context',q:'b3',value:{1:'m',2:'n+1'},credit:1},
 {id:'files-partial',q:'b4',value:{1:'data',2:'len(data)'},credit:1},
 {id:'files-equivalent-complete',q:'b4',value:{1:"''.join(reversed(data))",2:'len(data)'},credit:2},
 {id:'conflicting-evidence-review',paper:'review',q:'b5',value:{1:'1',2:'1'},review:true},
 {id:'bad-reference-review',paper:'review',q:'b6',value:{1:'7'},review:true}
];
module.exports={pack,cases,correctFix,oneFix};
