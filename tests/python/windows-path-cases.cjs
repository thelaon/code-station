'use strict';
const {file}=require('./file-cases.cjs');
const seed=[file('素材/数据.txt','2 3'),file('KS/seed.txt','seed')];
const cases=[];
function add(id,code,stdout='ok\n',extra={}){cases.push({id,code,stdin:'',stdout,status:'completed',exitCode:0,kind:'pass',fileProtocol:3,windowsPaths:true,inputFiles:seed,...extra});}
add('open-both-separators',String.raw`assert open('C:/素材/数据.txt').read()=='2 3'
assert open(r'c:\素材\数据.txt').read()=='2 3'
assert open(r'C:\ks\seed.txt').read()=='seed'
print('ok')`);
add('io-and-pathlib',String.raw`import io
from pathlib import Path
assert io.open('C:/素材/数据.txt').read()=='2 3'
assert Path(r'C:\KS\seed.txt').read_text()=='seed'
Path('C:/KS/result.txt').write_text('done')
print('ok')`,undefined,{outputFiles:[file('KS/result.txt','done')]});
add('os-file-descriptor',String.raw`import os
fd=os.open(r'C:\KS\seed.txt',os.O_RDONLY)
assert os.read(fd,4)==b'seed'
os.close(fd)
assert os.stat('C:/素材/数据.txt').st_size==3
assert os.path.isfile(r'C:\KS\seed.txt')
print('ok')`);
add('scandir-access-truncate',String.raw`import os
assert os.access('C:/KS/seed.txt',os.R_OK)
assert {entry.name for entry in os.scandir(r'C:\KS')}=={'seed.txt'}
with open('C:/KS/result.txt','w') as f: f.write('abcdef')
os.truncate(r'C:\KS\result.txt',4)
print('ok')`,undefined,{outputFiles:[file('KS/result.txt','abcd')]});
add('bytes-path',String.raw`import os
assert open(os.fsencode('C:/素材/数据.txt'),'rb').read()==b'2 3'
os.mkdir(r'C:\KS\child')
assert os.path.isdir('C:/KS/child')
os.rmdir('C:/KS/child')
print('ok')`);
add('chdir-absolute-stays-absolute',String.raw`import os
os.chdir('C:/KS')
assert open('seed.txt').read()=='seed'
assert open(r'C:\素材\数据.txt').read()=='2 3'
os.chdir(r'c:\素材')
assert open('C:/KS/seed.txt').read()=='seed'
assert open('数据.txt').read()=='2 3'
print('ok')`);
add('mkdir-rename-replace-remove',String.raw`import os
os.makedirs('C:/KS/new/nested')
open(r'C:\KS\new\nested\a.txt','w').write('done')
os.rename(r'C:\KS\new\nested\a.txt','C:/KS/new/b.txt')
os.replace('C:/KS/new/b.txt',r'c:\ks\result.txt')
os.rmdir(r'C:\KS\new\nested')
os.rmdir('C:/KS/new')
assert 'result.txt' in os.listdir(r'C:\KS')
os.unlink(r'C:\KS\seed.txt')
print('ok')`,undefined,{outputFiles:[file('KS/result.txt','done')]});
add('copy-glob-walk',String.raw`import shutil,glob,os
shutil.copyfile(r'C:\KS\seed.txt','C:/KS/result.txt')
assert {os.path.basename(p) for p in glob.glob('C:/KS/*.txt')}=={'seed.txt','result.txt'}
assert sorted(next(os.walk('C:/KS'))[2])==['result.txt','seed.txt']
print('ok')`,undefined,{outputFiles:[file('KS/result.txt','seed')]});
add('gbk-csv-and-same-file',String.raw`import csv,io
with open(r'C:\素材\编码.txt','rb') as f: assert f.read().decode('gbk')=='中文'
with open('C:/KS/result.csv','w',encoding='gbk',newline='') as f:
 csv.writer(f).writerow(['中文','5'])
open(r'C:\KS\seed.txt','w').write('updated')
print('ok')`,undefined,{inputFiles:[...seed,{name:'素材/编码.txt',data:Buffer.from([0xd6,0xd0,0xce,0xc4]).toString('base64')}],outputFiles:[file('KS/seed.txt','updated'),{name:'KS/result.csv',data:Buffer.from([0xd6,0xd0,0xce,0xc4,0x2c,0x35,13,10]).toString('base64')}]});
add('dot-segments',String.raw`assert open('C:/KS/./child/../seed.txt').read()=='seed'
print('ok')`);
add('unsupported-roots-and-escape',String.raw`for p in ['D:/KS/x','C:/Other/x','C:/KS/../../x',r'C:\素材\..\KS\seed.txt','C:seed.txt','//server/share/x']:
 try: open(p).read()
 except OSError: pass
 else: raise AssertionError(p)
print('ok')`,undefined,{browserOnly:true});
add('case-sensitive-filename',String.raw`assert open('c:/ks/seed.txt').read()=='seed'
try: open('C:/KS/SEED.txt')
except FileNotFoundError: pass
else: raise AssertionError('case')
print('ok')`,undefined,{browserOnly:true});
add('virtual-os-semantics',String.raw`import os
from pathlib import Path,PureWindowsPath
assert os.name=='posix'
assert str(Path(r'C:\KS\seed.txt').parent)=='.'
assert str(PureWindowsPath(r'C:\KS\seed.txt').parent)=='C:\\KS'
try: os.makedirs(r'C:\KS\missing\nested')
except FileNotFoundError: pass
else: raise AssertionError('POSIX makedirs path splitting changed')
print('ok')`,undefined,{browserOnly:true});
add('relative-and-tempfile-unaffected',String.raw`import tempfile
assert open('KS/seed.txt').read()=='seed'
with tempfile.TemporaryFile() as f:
 f.write(b'temp');f.seek(0);assert f.read()==b'temp'
print('ok')`);
add('inplace-isolated',String.raw`assert open('C:/KS/seed.txt').read()=='seed'
open('C:/KS/seed.txt','w').write('updated')
print('ok')`,undefined,{outputFiles:[file('KS/seed.txt','updated')]});
add('missing-output','print("ok")',undefined,{outputFiles:[file('KS/missing.txt','x')],kind:'wrong_output',states:['missing']});
add('wrong-stdout',String.raw`open('C:/KS/result.txt','w').write('done')
print('wrong')`,'wrong\n',{outputFiles:[file('KS/result.txt','done')],checkStdout:true,expectedStdout:'ok\n',kind:'wrong_output'});
add('combined',String.raw`open(r'C:\KS\result.txt','w').write('done')
print('ok')`,undefined,{outputFiles:[file('KS/result.txt','done')],checkStdout:true});
add('symlink-file-not-collected',String.raw`import os
os.symlink(r'C:\KS\seed.txt','C:/KS/result.txt')
assert open('C:/KS/result.txt').read()=='seed'
print('ok')`,undefined,{outputFiles:[file('KS/result.txt','seed')],kind:'wrong_output',states:['missing'],browserOnly:true});
add('symlink-parent-not-collected',String.raw`import os
os.rmdir('C:/KS/output')
os.symlink('C:/素材','C:/KS/output')
open('C:/KS/output/result.txt','w').write('done')
print('ok')`,undefined,{outputFiles:[file('KS/output/result.txt','done')],kind:'wrong_output',states:['missing'],browserOnly:true});
add('run-error','raise ValueError("expected")','',{status:'runtime_error',exitCode:1,kind:'runtime_error'});
module.exports={cases,file};
