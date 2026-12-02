'use strict';

let pyodide;
let resourceRequests = [];
const workerScriptLoadedEpochMs = performance.timeOrigin + performance.now();

const runnerSource = `
import builtins as _builtins
import gc as _gc
import io as _io
import json as _json
import sys as _sys
import traceback as _traceback

_station_encode = _json.dumps
_station_print = _builtins.print
_station_format_exception = _traceback.format_exception
_station_gc_objects = _gc.get_objects
_station_io_base = _io.IOBase

def _station_report_error(error, result):
    stream = _sys.stderr
    try:
        if stream is None or getattr(stream, "closed", False):
            raise ValueError("standard error is unavailable")
        _traceback.print_exception(error, file=stream)
    except BaseException:
        result["stderrFallback"] = "".join(_station_format_exception(error))

def _station_execute(source, flush_files=False):
    namespace = {"__name__": "__main__", "__file__": "/solution.py", "__builtins__": _builtins}
    _sys.argv = ["/solution.py"]
    entry_streams = [_sys.stdout, _sys.stderr]
    old_files = {id(obj) for obj in _station_gc_objects() if isinstance(obj, _station_io_base)} if flush_files else set()
    try:
        program = compile(source, "/solution.py", "exec")
    except SyntaxError as error:
        result = {"status": "syntax_error", "exitCode": 1, "errorType": type(error).__name__}
        _station_report_error(error, result)
    else:
        try:
            exec(program, namespace)
            result = {"status": "completed", "exitCode": 0}
        except SystemExit as error:
            result = {"status": "completed", "exitCode": 0}
            if error.code is None:
                code = 0
            elif isinstance(error.code, int):
                code = int(error.code)
            else:
                code = 1
                try:
                    if _sys.stderr is None or getattr(_sys.stderr, "closed", False):
                        raise ValueError("standard error is unavailable")
                    _station_print(error.code, file=_sys.stderr)
                except BaseException:
                    result["stderrFallback"] = str(error.code) + "\\n"
            result["exitCode"] = code
        except BaseException as error:
            result = {"status": "runtime_error", "exitCode": 1, "errorType": type(error).__name__}
            _station_report_error(error, result)
    seen = set()
    streams = entry_streams + [_sys.stdout, _sys.stderr]
    if flush_files:
        # Match process shutdown for files retained by module/function cycles.
        # Do not flush pre-existing runtime handles or force-close student files.
        streams += [obj for obj in _station_gc_objects() if isinstance(obj, _station_io_base) and id(obj) not in old_files]
    for stream in streams:
        if stream is None or id(stream) in seen or getattr(stream, "closed", False):
            continue
        seen.add(id(stream))
        try:
            stream.flush()
        except BaseException as error:
            result.update(status="runtime_error", exitCode=120, errorType=type(error).__name__)
            _station_report_error(error, result)
    return _station_encode(result)
`;

async function initialize(data) {
  if(data.publicAPI)return initializePublic(data);
  const started = performance.now();
  const receivedEpochMs = performance.timeOrigin + started;
  const timings = {
    scriptStartupMs:workerScriptLoadedEpochMs - data.workerCreatedEpochMs,
    messageDeliveryMs:receivedEpochMs - data.sentEpochMs,
    wasmCompileInstantiateMs:0, moduleFactoryMs:0, stdlibInstallMs:0, snapshotRestoreMs:0,
    compiledModuleUsed:false
  };
  const baseURL = 'https://code-station.invalid/embedded/';
  const resources = new Map([
    [baseURL + 'pyodide.asm.wasm', {body:data.wasm, type:'application/wasm'}],
    [baseURL + 'python_stdlib.zip', {body:data.stdlib, type:'application/zip'}]
  ]);
  // Route the unmodified upstream loader to the two in-memory resources.
  // This worker has no fallback to the real network.
  self.fetch = async function(input) {
    const url = typeof input === 'string' ? input : input.url || String(input);
    const resource = resources.get(url);
    resourceRequests.push({url, embedded:!!resource});
    if (!resource) throw new Error('运行资源未内嵌：' + url);
    return new Response(resource.body, {headers:{
      'Content-Type':resource.type,
      'X-Station-Resource':url === baseURL + 'pyodide.asm.wasm' ? 'python-wasm' : 'python-stdlib'
    }});
  };
  const originalStreaming = WebAssembly.instantiateStreaming;
  const originalFactory = _createPyodideModule;
  // The pinned loader uses instantiateStreaming. Keep its imports and sentinel
  // setup intact, replacing only the marked in-memory Wasm response.
  WebAssembly.instantiateStreaming = async function(source, imports) {
    const response = await source;
    const wasmStarted = performance.now();
    try {
      if (data.module && response.headers.get('X-Station-Resource') === 'python-wasm') {
        const instance = await WebAssembly.instantiate(data.module, imports);
        timings.compiledModuleUsed = true;
        return {module:data.module, instance};
      }
      return await originalStreaming.call(WebAssembly, response, imports);
    } finally {timings.wasmCompileInstantiateMs += performance.now() - wasmStarted;}
  };
  // Profile upstream boundaries without changing the vendored files. The
  // factory contains overlapping Wasm/stdlib work; these spans are not additive.
  _createPyodideModule = async function(options) {
    options.preRun = options.preRun.map((hook, index) => index ? hook : function(...args) {
      const hookStarted = performance.now();
      const value = hook.apply(this, args);
      return Promise.resolve(value).finally(() => {timings.stdlibInstallMs = performance.now() - hookStarted;});
    });
    const factoryStarted = performance.now();
    const module = await originalFactory(options);
    timings.moduleFactoryMs = performance.now() - factoryStarted;
    const restore = module.API.restoreSnapshot;
    module.API.restoreSnapshot = function(...args) {
      const restoreStarted = performance.now();
      try {return restore.apply(this, args);}
      finally {timings.snapshotRestoreMs = performance.now() - restoreStarted;}
    };
    return module;
  };
  try {
    pyodide = await loadPyodide({
      indexURL:baseURL,packageBaseUrl:baseURL,
      lockFileContents:data.lock,
      _makeSnapshot:true,
      _loadSnapshot:data.snapshot,
      stdout:function() {},
      stderr:function() {}
    });
  } finally {
    WebAssembly.instantiateStreaming = originalStreaming;
    _createPyodideModule = originalFactory;
  }
  if (data.module && !timings.compiledModuleUsed) throw new Error('固定版本的编译模块装载路径未生效');
  timings.loadPyodideMs = performance.now() - started;
  const runnerStarted = performance.now();
  if (!data.snapshot) pyodide.runPython(runnerSource);
  timings.runnerSetupMs = performance.now() - runnerStarted;
  if (data.prepareSnapshot) {
    const snapshotStarted = performance.now();
    const snapshot = pyodide.makeMemorySnapshot();
    timings.snapshotMakeMs = performance.now() - snapshotStarted;
    self.postMessage({type:'snapshot', snapshot, bootstrapMs:performance.now() - started, timings}, [snapshot.buffer]);
    return;
  }
  await installLibraries(data,resources,baseURL);
  self.postMessage({
    type:'ready',environmentId:data.environmentId,
    initMs:performance.now() - started,
    runtimeVersion:pyodide.version,
    pythonVersion:pyodide.runPython('import sys; sys.version'),
    restoredFromSnapshot:!!data.snapshot,
    crossOriginIsolated:self.crossOriginIsolated,
    timings,
    resourceRequests
  });
}

// Per-worker compatibility adapter for the two exam material roots. This is
// deliberately installed AFTER the clean snapshot and saved output collectors.
// FS is Pyodide's exported Emscripten API; no Python source or vendor is patched.
function installWindowsPaths(fs, workdir) {
  function mapped(path) {
    if(typeof path!=='string'||!path.includes(':'))return path;
    // libc openat may prepend the POSIX cwd before calling FS.open. Reserve
    // drive-qualified components in this opt-in profile and discard that prefix.
    const match=/(?:^|\/)([A-Za-z]):(?=[\\/]|$)/.exec(path);
    if(!match)return path;
    const rest=path.slice(match.index+match[0].length).replace(/\\/g,'/');
    const parts=rest.split('/').filter(Boolean),root=parts.shift();
    if(match[1].toUpperCase()!=='C'||!rest.startsWith('/')||!root||!(root==='素材'||root.toUpperCase()==='KS'))throw new fs.ErrnoError(pyodide.ERRNO_CODES.ENOENT);
    const result=[root==='素材'?'素材':'KS'];
    for(const part of parts){
      if(part==='.')continue;
      if(part==='..'){
        if(result.length===1)throw new fs.ErrnoError(pyodide.ERRNO_CODES.EACCES);
        result.pop();
      }else result.push(part);
    }
    return workdir+'/'+result.join('/')+(rest.endsWith('/')?'/':'');
  }
  const operations={lookupPath:[0],open:[0],mknod:[0],mkdir:[0],mkdirTree:[0],
    stat:[0],lstat:[0],chdir:[0],readdir:[0],rename:[0,1],unlink:[0],rmdir:[0],
    readlink:[0],symlink:[0,1],chmod:[0],lchmod:[0],chown:[0],lchown:[0],
    truncate:[0],utime:[0],readFile:[0],writeFile:[0]};
  for(const [name,indices] of Object.entries(operations)){
    const original=fs[name];
    if(typeof original!=='function')throw new Error('Windows 路径适配所需文件接口缺失：'+name);
    fs[name]=function(...args){for(const index of indices)args[index]=mapped(args[index]);return original.apply(this,args);};
  }
}

function execute(data) {
  const fs = pyodide.FS;
  const inputFiles = data.inputFiles || [];
  const outputNames = data.outputNames || [];
  const fileRun = inputFiles.length > 0 || outputNames.length > 0;
  // A fresh worker receives only this test's files, after the clean snapshot.
  const workdir = '/station-files';
  if (fileRun) {
    fs.mkdirTree(workdir);
    fs.chdir(workdir);
    if(data.fileProtocol>=2){
      for(const name of inputFiles.map(file=>file.name).concat(outputNames)){
        const parent=name.lastIndexOf('/');
        if(parent>=0)fs.mkdirTree(workdir+'/'+name.slice(0,parent));
      }
    }
    if(data.windowsPaths===true){fs.mkdirTree(workdir+'/素材');fs.mkdirTree(workdir+'/KS');}
    for (const file of inputFiles) {
      const raw = atob(file.data);
      fs.writeFile(workdir + '/' + file.name, Uint8Array.from(raw, c => c.charCodeAt(0)));
    }
  }
  // Save the collection operations before running student code. Collect only
  // regular, explicitly declared files at absolute paths, never follow links.
  const lstat = fs.lstat.bind(fs), readFile = fs.readFile.bind(fs), isFile = fs.isFile.bind(fs), isDir = fs.isDir.bind(fs);
  const enoent = pyodide.ERRNO_CODES.ENOENT, enotdir = pyodide.ERRNO_CODES.ENOTDIR;
  function collectFiles() {
    let remaining = 65536;
    try {
      if (!isDir(lstat(workdir).mode)) return outputNames.map(name => ({name, state:'missing'}));
    } catch(error) {
      if (error.errno === enoent || error.errno === enotdir) return outputNames.map(name => ({name, state:'missing'}));
      throw error;
    }
    return outputNames.map(name => {
      const path = workdir + '/' + name;
      let stat;
      try {
        // lstat every ancestor before traversing it; final-component checks
        // alone would follow student-created directory symlinks.
        const parts=name.split('/');
        for(let i=1;i<parts.length;i++)if(!isDir(lstat(workdir+'/'+parts.slice(0,i).join('/')).mode))return {name,state:'missing'};
        stat = lstat(path);
      } catch(error) {
        if (error.errno === enoent || error.errno === enotdir) return {name, state:'missing'};
        throw error;
      }
      if (!isFile(stat.mode)) return {name, state:'missing'};
      if (stat.size > remaining) return {name, state:'too_large', bytes:stat.size};
      const bytes = readFile(path);
      remaining -= bytes.length;
      let raw = '';
      for (let offset = 0; offset < bytes.length; offset += 8192) raw += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
      return {name, state:'present', bytes:bytes.length, data:btoa(raw)};
    });
  }
  const input = new TextEncoder().encode(data.stdin);
  let inputOffset = 0;
  const streams = {stdout:[], stderr:[]};
  const sizes = {stdout:0, stderr:0};
  let outputExceeded = false;

  function outputState() {
    const result = {};
    for (const name of ['stdout', 'stderr']) {
      const bytes = new Uint8Array(sizes[name]);
      let offset = 0;
      for (const chunk of streams[name]) {bytes.set(chunk, offset); offset += chunk.length;}
      result[name] = bytes;
    }
    return result;
  }

  function write(name, bytes) {
    const remaining = data.outputLimitBytes - sizes.stdout - sizes.stderr;
    const saved = bytes.slice(0, Math.max(0, remaining));
    if (saved.length) {
      streams[name].push(saved);
      sizes[name] += saved.length;
      // Snapshots retain flushed output if the parent has to kill a busy worker.
      self.postMessage({type:'output', stream:name, chunk:saved});
    }
    if (saved.length !== bytes.length) {
      outputExceeded = true;
      self.postMessage({type:'result', result:{status:'output_limit', exitCode:null, ...outputState()}});
      throw new Error('程序输出超过限制');
    }
    return bytes.length;
  }

  pyodide.setStdin({
    isatty:false,
    read(buffer) {
      const count = Math.min(buffer.length, input.length - inputOffset);
      buffer.set(input.subarray(inputOffset, inputOffset + count));
      inputOffset += count;
      return count;
    }
  });
  pyodide.setStdout({isatty:false, write:bytes => write('stdout', bytes)});
  pyodide.setStderr({isatty:false, write:bytes => write('stderr', bytes)});
  if(data.windowsPaths===true)installWindowsPaths(fs,workdir);
  const started = performance.now();
  const run = pyodide.globals.get('_station_execute');
  let result;
  try {result = JSON.parse(run(data.code, fileRun));}
  finally {run.destroy();}
  if (result.stderrFallback) {
    write('stderr', new TextEncoder().encode(result.stderrFallback));
    delete result.stderrFallback;
  }
  if (outputExceeded) result.status = 'output_limit';
  if (outputNames.length) result.outputFiles = collectFiles();
  if (data.fileProtocol>=2) result.fileProtocol=data.fileProtocol;
  if (data.windowsPaths===true) result.windowsPaths=true;
  self.postMessage({type:'result', result:{...result, ...outputState(), runMs:performance.now() - started, finishedEpochMs:performance.timeOrigin + performance.now()}});
}

self.onmessage = async function({data}) {
  try {
    if (data.type === 'init') await initialize(data);
    else if (data.type === 'run') execute(data);
    else throw new Error('未知运行请求');
  } catch(error) {
    self.postMessage({type:'error', message:String(error), stack:error.stack});
  }
};

async function initializePublic(data) {
  const started = performance.now();
  const baseURL = 'https://code-station.invalid/embedded/';
  const resources = new Map([
    [baseURL + 'pyodide.asm.wasm', {body:data.wasm, type:'application/wasm'}],
    [baseURL + 'python_stdlib.zip', {body:data.stdlib, type:'application/zip'}]
  ]);
  self.fetch = async function(input) {
    const url = typeof input === 'string' ? input : input.url || String(input);
    const resource = resources.get(url);
    resourceRequests.push({url, embedded:!!resource});
    if (!resource) throw new Error('Unbundled resource: ' + url);
    return new Response(resource.body, {headers:{'Content-Type':resource.type}});
  };
  pyodide = await loadPyodide({indexURL:baseURL,packageBaseUrl:baseURL, lockFileContents:data.lock, stdout:function(){}, stderr:function(){}});
  pyodide.runPython(runnerSource);
  await installLibraries(data,resources,baseURL);
  self.postMessage({type:'ready',environmentId:data.environmentId, initMs:performance.now()-started, runtimeVersion:pyodide.version,
    pythonVersion:pyodide.runPython('import sys; sys.version'), restoredFromSnapshot:false, resourceRequests});
}

// Fixed application-owned offline package adapter; upstream files unmodified.
async function installLibraries(data,resources,baseURL){
  const packages=[];
  for(const addon of data.addons||[]){
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',addon.bytes)),b=>b.toString(16).padStart(2,'0')).join('');
    if(digest!==addon.sha256)throw new Error('Python库资源指纹不符：'+addon.id);
    if(addon.package){resources.set(baseURL+addon.file,{body:addon.bytes,type:'application/zip'});packages.push(addon.package);}
    else if(addon.id==='jieba-small'){pyodide.FS.mkdirTree('/opt/station-dicts');pyodide.FS.writeFile('/opt/station-dicts/dict.txt.small',addon.bytes);}
  }
  if(packages.length){
    const errors=[];await pyodide.loadPackage(packages,{messageCallback:function(){},errorCallback:function(m){errors.push(String(m));},checkIntegrity:true});
    if(errors.length||packages.some(name=>!Object.prototype.hasOwnProperty.call(pyodide.loadedPackages,name)))throw new Error(errors.join(' | ')||'库未完整装载');
  }
  if((data.libraries||[]).some(name=>name==='jieba'||name==='jieba-small')){
    pyodide.runPython('import jieba');
    if(data.libraries.includes('jieba-small'))pyodide.runPython('jieba.set_dictionary("/opt/station-dicts/dict.txt.small")');
    pyodide.runPython('jieba.initialize(); import jieba.posseg; jieba.posseg.initialize(); import jieba.analyse');
  }
  if((data.libraries||[]).includes('numpy'))pyodide.runPython('import numpy');
  for(const addon of data.addons||[])resources.delete(baseURL+addon.file);
}
