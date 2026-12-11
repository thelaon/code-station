"""Independent Decimal reference for deterministic tolerance boundaries."""
from decimal import Decimal, localcontext
from pathlib import Path
import argparse, json, random, subprocess

parser=argparse.ArgumentParser();parser.add_argument('--node',default='node');parser.add_argument('--output',type=Path);args=parser.parse_args()
rng=random.Random(20261203);cases=[]
with localcontext() as ctx:
    ctx.prec=6000
    for i in range(2000):
        expected=f'{rng.randrange(-10**35,10**35)}e{rng.randrange(-500,501)}'
        actual=expected if i%7==0 else f'{rng.randrange(-10**35,10**35)}e{rng.randrange(-500,501)}'
        absolute=rng.choice([0,1e-9,1e-300,1,1000000]);relative=rng.choice([0,1e-9,1e-300,0.01,1])
        a,b=Decimal(actual),Decimal(expected)
        if i%4==0:
            # Exact boundary and just beyond it, independent of binary float arithmetic.
            delta=max(Decimal(str(absolute)),Decimal(str(relative))*abs(b))
            a=b+delta+(Decimal('1e-1500') if i%8==0 else 0);actual=str(a)
            if len(actual)>256:actual=expected;a=b
        good=abs(a-b)<=max(Decimal(str(absolute)),Decimal(str(relative))*abs(b))
        cases.append({'actual':actual,'expected':expected,'rule':{'mode':'numeric','absTolerance':absolute,'relTolerance':relative},'good':good})
module=Path(__file__).resolve().parents[1]/'src/js/_output_comparisons.js'
program='const fs=require("node:fs"),c=require(process.argv[1]);let rows=JSON.parse(fs.readFileSync(0,"utf8"));process.stdout.write(JSON.stringify(rows.map(r=>c.compare(r.actual,r.expected,r.rule))));'
result=subprocess.run([args.node,'-e',program,str(module)],input=json.dumps(cases),text=True,encoding='utf-8',capture_output=True,check=True)
actual=json.loads(result.stdout);failures=[{'index':i,**c,'actualVerdict':actual[i]} for i,c in enumerate(cases) if actual[i]!=c['good']]
report={'ok':not failures,'cases':len(cases),'reference':'Python decimal.Decimal with precision 6000; fixed seed 20261203','failures':failures}
if args.output:args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n','utf-8')
print(json.dumps(report));assert not failures
