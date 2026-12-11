async function compileEntry(m,source) {
 const languageMode=m.languageMode||'c99';
 if(!['c99','legacy'].includes(languageMode))throw Error('Unknown language mode');
 if(self.activeLanguageMode!==languageMode)toolchain.runtime.lastBuildKey=undefined;
 self.activeLanguageMode=languageMode;
 const args=['-fgnuc-version=4.2.1','-std=c99','-O0',...(m.compileArgs||[]),...(languageMode==='legacy'?['-std=gnu99','-Wno-error=implicit-function-declaration','-Wno-error=implicit-int','-Werror=main-return-type']:[])];
 const build=(code,extra=[])=>toolchain.lock(()=>toolchain.captureCompilerOutput(()=>toolchain.runtime.compileArtifact(code,{language:'C',fileName:'main.c',cVersion:'c99',compileArgs:[...args,...extra]})));
 let result=await build(source);let bridge=false;
 if(result.error&&languageMode==='legacy'&&/main.*(?:must return 'int'|is not 'int')/.test(result.raw)){
  const probe=await toolchain.lock(()=>toolchain.captureCompilerOutput(async()=>{
   toolchain.addFile('cq-entry-probe.c',new TextEncoder().encode(source));
   const clang=await toolchain.runtime.getModule(toolchain.runtime.assetUrls.clang);
   return toolchain.runtime.run(clang,true,'clang','-cc1','-triple','wasm32-wasi','-isysroot','/','-resource-dir','/lib/clang/22','-internal-isystem','/lib/clang/22/include','-internal-isystem','/include/wasm32-wasi','-internal-isystem','/include',...args,'-w','-ffreestanding','-fsyntax-only','-ast-dump=json','-x','c','cq-entry-probe.c');
  }));
  if(!probe.error){
   const start=probe.raw.indexOf('{');let ast;
   try{ast=JSON.parse(probe.raw.slice(start));}catch(_){}
   const aliases=new Map(),definitions=[];
   for(const n of ast?.inner||[]){if(n.kind==='TypedefDecl')aliases.set(n.name,n.type?.desugaredQualType||n.type?.qualType);if(n.kind==='FunctionDecl'&&n.name==='main'&&n.inner?.some(x=>x.kind==='CompoundStmt'))definitions.push(n);}
   const n=definitions.length===1?definitions[0]:null,type=(n?.type?.desugaredQualType||n?.type?.qualType||'').match(/^(.+?)\s*\((?:void)?\)$/);
   let ret=type?.[1]?.trim();const seen=new Set();while(aliases.has(ret)&&!seen.has(ret)){seen.add(ret);ret=aliases.get(ret);}
   if(n&&ret==='void'&&!n.inner.some(x=>x.kind==='ParmVarDecl')&&!n.variadic){
    const sensitive=x=>x?.kind==='PredefinedExpr'||(x?.kind==='DeclRefExpr'&&['__builtin_FUNCTION','__builtin_source_location'].includes(x.referencedDecl?.name))||(x?.inner||[]).some(sensitive);
    if(sensitive(n)){result.raw+='\n旧题入口暂不支持函数名自省，请将 main 改为 int main 并显式返回 0。\n';result.entryCompatibility={languageMode,voidMainBridge:false};return result;}
    const pre=await toolchain.lock(()=>toolchain.captureCompilerOutput(async()=>{
     toolchain.addFile('main.c',new TextEncoder().encode(source));
     const clang=await toolchain.runtime.getModule(toolchain.runtime.assetUrls.clang);
     return toolchain.runtime.run(clang,true,'clang','-cc1','-triple','wasm32-wasi','-isysroot','/','-resource-dir','/lib/clang/22','-internal-isystem','/lib/clang/22/include','-internal-isystem','/include/wasm32-wasi','-internal-isystem','/include',...args,'-w','-E','-x','c','main.c');
    }));
    const marker=pre.raw.search(/^#\s+1\s+"main\.c"/m);
    if(pre.error||marker<0){result.raw+='\n旧题入口预处理失败。\n';result.entryCompatibility={languageMode,voidMainBridge:false};return result;}
    const expanded=pre.raw.slice(marker);
    let name='__cq_legacy_main_0',i=0;while(source.includes(name))name='__cq_legacy_main_'+(++i);
    while(expanded.includes(name))name='__cq_legacy_main_'+(++i);
    const wrapped=expanded+'\n#undef main\n#line 1 "cq-entry-bridge.c"\nint main(void){'+name+'();return 0;}\n';
    result=await build(wrapped,['-Dmain='+name]);bridge=!result.error;
   }
  }
 }
 result.entryCompatibility={languageMode,voidMainBridge:bridge};return result;
}
