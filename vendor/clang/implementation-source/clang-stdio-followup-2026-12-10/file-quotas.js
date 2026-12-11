'use strict';
// Application-host policy; compiler sysroot and compiler memory are outside this mount.
const CQuizFileQuotas=(()=>{
 const limits=Object.freeze({fileBytes:32*1048576,bufferBytes:128*1048576,openFiles:32,entries:256,pathBytes:1024});
 const E={BADF:8,FAULT:21,FBIG:22,INVAL:28,MFILE:33,NAMETOOLONG:37,NOSPC:51};
 function create(host){
  let wasi,firstLimit=0,peakBytes=0,renameDepth=0;const wrapped=new WeakSet(),knownPaths=new WeakMap(),append=new WeakMap(),initial=new WeakSet(host.fds.filter(Boolean));
  const isFile=x=>x?.data instanceof Uint8Array,isDir=x=>x?.contents instanceof Map;
  const tmpDirectory=host.fds.find(fd=>fd?.prestat_name==='/tmp')?.dir;
  const mounts=[{dir:host.rootDirectory,base:''},...(tmpDirectory?[{dir:tmpDirectory,base:'tmp'}]:[])];
  host.quotaTmpDirectory=tmpDirectory;
  const hit=(reason,error)=>{if(!firstLimit)firstLimit=reason;return error;};
  function roots(){return [...new Set([host.rootDirectory,...(wasi?.fds||host.fds).filter(x=>x?.dir).map(x=>x.dir)])];}
  function scan(){
   const dirs=new Set(),directoryMaps=new Set(),inodes=new Set(),buffers=new Set();let entries=0,total=0;
   function visit(node,base){if(isFile(node)){inodes.add(node);return;}if(!isDir(node)||dirs.has(node))return;dirs.add(node);knownPaths.set(node,base);if(directoryMaps.has(node.contents))return;directoryMaps.add(node.contents);for(const [name,child] of node.contents){entries++;visit(child,base?base+'/'+name:name);}}
   for(const mount of mounts)visit(mount.dir,mount.base);
   for(const fd of (wasi?.fds||host.fds)){if(fd?.dir)visit(fd.dir,knownPaths.get(fd.dir)??(fd.prestat_name==='/tmp'?'tmp':''));if(isFile(fd?.file))inodes.add(fd.file);}
   for(const file of inodes)if(!buffers.has(file.data.buffer)){buffers.add(file.data.buffer);total+=file.data.buffer.byteLength;}
   peakBytes=Math.max(peakBytes,total);return {entries,total,inodes,dirs};
  }
  function normalized(path){if(typeof path!=='string'||path.startsWith('/')||path.includes('\0'))return null;const parts=[];for(const s of path.split('/')){if(!s||s==='.')continue;if(s==='..'){if(!parts.length)return null;parts.pop();}else parts.push(s);}return parts;}
  function pathCheck(dir,path){
   if(new TextEncoder().encode(path).length>limits.pathBytes)return hit(5,E.NAMETOOLONG);
   const p=normalized(path);if(!p)return 0;scan();const base=knownPaths.get(dir)||'';
   if(new TextEncoder().encode([base,...p].filter(Boolean).join('/')).length>limits.pathBytes)return hit(5,E.NAMETOOLONG);return 0;
  }
  function target(dir,path){const p=normalized(path);if(!p?.length)return null;let parent=dir;for(const s of p.slice(0,-1)){parent=parent?.contents?.get(s);if(!isDir(parent))return null;}return {parent,name:p.at(-1),entry:parent.contents.get(p.at(-1))};}
  function subtreeCheck(node,base,seen=new Set()){
   if(new TextEncoder().encode(base).length>limits.pathBytes)return hit(5,E.NAMETOOLONG);
   if(!isDir(node)||seen.has(node))return 0;seen.add(node);for(const [name,child] of node.contents){const e=subtreeCheck(child,base+'/'+name,seen);if(e)return e;}return 0;
  }
  function contains(root,wanted,seen=new Set()){if(root===wanted)return true;if(!isDir(root)||seen.has(root))return false;seen.add(root);return [...root.contents.values()].some(x=>isDir(x)&&contains(x,wanted,seen));}
  function capacity(file){return file.data.buffer.byteLength-file.data.byteOffset;}
  function resize(file,size){
   if(typeof size!=='bigint'||size<0n)return E.INVAL;
   if(size>BigInt(limits.fileBytes))return hit(1,E.FBIG);
   const n=Number(size),old=file.data;if(n===old.length)return 0;
   if(!n){file.data=new Uint8Array(0);return 0;}
   if(n<=capacity(file)){const next=new Uint8Array(old.buffer,old.byteOffset,n);if(n>old.length)next.fill(0,old.length);file.data=next;return 0;}
   const used=scan().total;let cap=Math.max(64,capacity(file));while(cap<n)cap=Math.min(limits.fileBytes,cap*2);
   if(cap>limits.bufferBytes-used)cap=n;
   if(cap>limits.bufferBytes-used)return hit(2,E.NOSPC);
   try{const buffer=new Uint8Array(cap);buffer.set(old);peakBytes=Math.max(peakBytes,used+cap);file.data=buffer.subarray(0,n);return 0;}catch(e){if(e instanceof RangeError)return hit(2,E.NOSPC);throw e;}
  }
  function wrapFd(fd){
   if(!fd||wrapped.has(fd))return;wrapped.add(fd);
   if(isFile(fd.file)){
    const original=fd.fd_fdstat_get.bind(fd);
    fd.fd_fdstat_get=()=>{const r=original();if(r.fdstat)r.fdstat.fs_flags=(r.fdstat.fs_flags&~1)|(append.get(fd)?1:0);return r;};
   }
   if(isFile(fd.file))for(const name of ['fd_read','fd_pread']){const original=fd[name].bind(fd);fd[name]=function(size,offset){const pos=name==='fd_read'?this.file_pos:offset;if(typeof pos!=='bigint'||pos<0n)return {ret:E.INVAL,data:new Uint8Array(0)};const available=BigInt(this.file.data.length)>pos?BigInt(this.file.data.length)-pos:0n,bytes=Number(available<BigInt(size)?available:BigInt(size)),used=scan().total;if(bytes>limits.bufferBytes-used)return {ret:hit(2,E.NOSPC),data:new Uint8Array(0)};peakBytes=Math.max(peakBytes,used+bytes);return original(size,offset);};}
   if(!isDir(fd.dir))return;
   for(const method of ['path_open','path_link','path_create_directory','path_unlink_file','path_remove_directory','path_unlink','path_lookup','path_filestat_get']){
    const original=fd[method].bind(fd),pathIndex=method==='path_open'||method==='path_filestat_get'?1:0;
    fd[method]=function(...args){
     const path=args[pathIndex],fail=pathCheck(this.dir,path);
     const error=ret=>method==='path_open'?{ret,fd_obj:null}:method==='path_lookup'||method==='path_unlink'?{ret,inode_obj:null}:method==='path_filestat_get'?{ret,filestat:null}:ret;
     if(fail)return error(fail);
     if(method==='path_open'||method==='path_link'){
      const t=target(this.dir,path),willCreate=method==='path_link'||(args[2]&1);
      if(t&&!t.entry&&willCreate&&!renameDepth&&scan().entries>=limits.entries)return error(hit(4,E.NOSPC));
      if(method==='path_link'){
       const node=args[1],parts=normalized(path),base=[knownPaths.get(this.dir)||'',...(parts||[])].filter(Boolean).join('/');
       const e=subtreeCheck(node,base);if(e)return error(e);
       if(isDir(node)&&t&&contains(node,t.parent))return error(E.INVAL);
      }
     }
     const result=original(...args);if(method==='path_open'&&result?.fd_obj)wrapFd(result.fd_obj);return result;
    };
   }
  }
  function validateInputs(files){
   const names=new Set();let total=0;for(const f of files){
    const name=String(f.name||'').replaceAll('\\','/').replace(/^\/+/,''),parts=normalized(name);
    if(!parts?.length)throw Error('Invalid input file path');
    if(pathCheck(host.rootDirectory,name))return {fileLimit:firstLimit,message:'Input file path exceeds 1024 bytes'};
    const canonical=parts.join('/');if(names.has(canonical))throw Error('Duplicate input file path');names.add(canonical);
    const data=f.data;if(typeof data!=='string'||data.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(data))throw Error('Invalid Base64 input file');
    const bytes=data.length/4*3-(data.endsWith('==')?2:data.endsWith('=')?1:0);
    if(bytes>limits.fileBytes){hit(1,E.FBIG);return {fileLimit:firstLimit,message:'Input file exceeds 32 MiB'};}
    total+=bytes;if(total>limits.bufferBytes){hit(2,E.NOSPC);return {fileLimit:firstLimit,message:'Input files exceed 128 MiB'};}
   }return null;
  }
  function loadInputs(files,FileClass){
   const failure=validateInputs(files);if(failure)return failure;
   for(const f of files){const parts=normalized(String(f.name).replaceAll('\\','/').replace(/^\/+/,''));let dir=host.rootDirectory;
    if(parts[0]==='tmp'&&tmpDirectory){parts.shift();dir=tmpDirectory;if(!parts.length)throw Error('Input file conflicts with /tmp mount');}
    for(const name of parts.slice(0,-1)){let child=dir.contents.get(name);if(child&&!isDir(child))throw Error('Input path conflicts with file');if(!child){if(scan().entries>=limits.entries){hit(4,E.NOSPC);return {fileLimit:firstLimit,message:'Input entries exceed 256'};}child=new host.rootDirectory.constructor(new Map());dir.contents.set(name,child);}dir=child;}
    if(dir.contents.has(parts.at(-1)))throw Error('Input file collides with a directory');
    if(scan().entries>=limits.entries){hit(4,E.NOSPC);return {fileLimit:firstLimit,message:'Input entries exceed 256'};}
    const bytes=Uint8Array.from(atob(f.data),c=>c.charCodeAt(0)),file=new FileClass(new Uint8Array(0));file.data=bytes;dir.contents.set(parts.at(-1),file);
   }scan();return null;
  }
  function install(instance){
   wasi=instance;for(const fd of wasi.fds)wrapFd(fd);
   const imports=wasi.wasiImport,view=()=>new DataView(wasi.inst.exports.memory.buffer),range=(p,n)=>(p>>>0)===p&&(n>>>0)===n&&p<=view().byteLength&&n<=view().byteLength-p;
   const pathArgs={path_open:[[2,3]],path_create_directory:[[1,2]],path_filestat_get:[[2,3]],path_filestat_set_times:[[2,3]],path_unlink_file:[[1,2]],path_remove_directory:[[1,2]],path_readlink:[[1,2]],path_link:[[2,3],[5,6]],path_rename:[[1,2],[4,5]],path_symlink:[[0,1],[3,4]]};
   for(const [name,pairs] of Object.entries(pathArgs)){const original=imports[name];if(typeof original!=='function')continue;imports[name]=(...args)=>{for(const [pi,ni] of pairs){if(args[ni]>limits.pathBytes)return hit(5,E.NAMETOOLONG);if(!range(args[pi],args[ni]))return E.FAULT;}return original(...args);};}
   const open=imports.path_open;imports.path_open=(...args)=>{
    if(wasi.fds[args[0]]?.dir&&wasi.fds.filter(fd=>fd&&!initial.has(fd)).length>=limits.openFiles)return hit(3,E.MFILE);
    const ret=open(...args);if(ret)return ret;const mem=view(),index=mem.getUint32(args[8],true),fd=wasi.fds[index];append.set(fd,!!(args[7]&1));
    let free=0;while(free<index&&wasi.fds[free]!==undefined)free++;if(free<index){wasi.fds[free]=fd;wasi.fds[index]=undefined;while(wasi.fds.length&&wasi.fds.at(-1)===undefined)wasi.fds.pop();mem.setUint32(args[8],free,true);}return 0;
   };
   const rename=imports.path_rename;imports.path_rename=(...args)=>{
    if(!range(args[1],args[2])||!range(args[4],args[5]))return E.FAULT;
    if(args[2]>limits.pathBytes||args[5]>limits.pathBytes)return hit(5,E.NAMETOOLONG);
    const bytes=new Uint8Array(view().buffer),decode=(p,n)=>new TextDecoder().decode(bytes.subarray(p,p+n)),a=wasi.fds[args[0]],b=wasi.fds[args[3]],old=decode(args[1],args[2]),next=decode(args[4],args[5]);
    const source=a?.dir?target(a.dir,old):null,dest=b?.dir?target(b.dir,next):null;
    if(source?.entry&&b?.dir){const error=pathCheck(b.dir,next)||subtreeCheck(source.entry,[knownPaths.get(b.dir)||'',...(normalized(next)||[])].filter(Boolean).join('/'));if(error)return error;if(isDir(source.entry)&&dest&&contains(source.entry,dest.parent))return E.INVAL;}
    renameDepth++;try{return rename(...args);}finally{renameDepth--;}
   };
   for(const name of ['fd_write','fd_pwrite']){const original=imports[name];imports[name]=(...args)=>{
    const fd=wasi.fds[args[0]];if(!isFile(fd?.file))return original(...args);
    const mem=view(),p=args[1],count=args[2],out=args[name==='fd_write'?3:4];if(!range(p,count*8)||!range(out,4))return E.FAULT;
    let length=0n;for(let i=0;i<count;i++){const start=mem.getUint32(p+i*8,true),size=mem.getUint32(p+i*8+4,true);if(!range(start,size))return E.FAULT;length+=BigInt(size);if(length>BigInt(limits.fileBytes)){mem.setUint32(out,0,true);return hit(1,E.FBIG);}}
    if(fd.file.readonly){mem.setUint32(out,0,true);return E.BADF;}
    if(!length){mem.setUint32(out,0,true);return 0;}
    const position=name==='fd_pwrite'?args[3]:append.get(fd)?BigInt(fd.file.data.length):fd.file_pos;if(typeof position!=='bigint'||position<0n)return E.INVAL;
    const end=position+length;if(end>BigInt(limits.fileBytes))return hit(1,E.FBIG);
    const ret=resize(fd.file,end>BigInt(fd.file.data.length)?end:BigInt(fd.file.data.length));if(ret){mem.setUint32(out,0,true);return ret;}
    let cursor=Number(position);const source=new Uint8Array(mem.buffer);for(let i=0;i<count;i++){const start=mem.getUint32(p+i*8,true),size=mem.getUint32(p+i*8+4,true);fd.file.data.set(source.subarray(start,start+size),cursor);cursor+=size;}
    if(name==='fd_write')fd.file_pos=end;mem.setUint32(out,Number(length),true);return 0;
   };}
   for(const name of ['fd_allocate','fd_filestat_set_size']){const original=imports[name];imports[name]=(fd,...args)=>{const f=wasi.fds[fd];if(!isFile(f?.file))return original(fd,...args);if(f.file.readonly)return E.BADF;if(name==='fd_allocate'){if(args.some(x=>typeof x!=='bigint'||x<0n))return E.INVAL;if(args[1]===0n)return 0;const end=args[0]+args[1];return end>BigInt(f.file.data.length)?resize(f.file,end):0;}return resize(f.file,args[0]);};}
   const setFlags=imports.fd_fdstat_set_flags;
   imports.fd_fdstat_set_flags=(index,flags)=>{
    const fd=wasi.fds[index];if(!fd)return E.BADF;
    if(!isFile(fd.file))return setFlags(index,flags);
    if(flags&~1)return 58; // NOTSUP: no nonblocking or durability flags are advertised.
    append.set(fd,!!(flags&1));return 0;
   };
   const renumber=imports.fd_renumber;imports.fd_renumber=(fd,to)=>fd===to?(wasi.fds[fd]?0:E.BADF):renumber(fd,to);
   return api;
  }
  const api={limits,loadInputs,validateInputs,install,stats(){const x=scan();return {fileLimit:firstLimit,bufferBytes:x.total,peakBufferBytes:peakBytes,entries:x.entries,openFiles:(wasi?.fds||host.fds).filter(fd=>fd&&!initial.has(fd)).length,descriptorSlots:(wasi?.fds||host.fds).length};}};return api;
 }
 return {limits,create};
})();
