const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
(async()=>{
  const version='1.17.1',root=path.resolve(__dirname,'..'),directory=path.join(root,'tmp','pdf-lib');fs.mkdirSync(directory,{recursive:true});
  const response=await fetch('https://registry.npmjs.org/pdf-lib/'+version);if(!response.ok)throw Error('Registry unavailable');const metadata=await response.json();
  const archive=await fetch(metadata.dist.tarball);if(!archive.ok)throw Error('Archive unavailable');const bytes=Buffer.from(await archive.arrayBuffer());
  if('sha512-'+crypto.createHash('sha512').update(bytes).digest('base64')!==metadata.dist.integrity)throw Error('Integrity mismatch');
  const filename=path.join(directory,'package.tgz');fs.writeFileSync(filename,bytes);execFileSync('tar',['-xf',filename,'-C',directory]);
  for(const [input,output] of [['dist/pdf-lib.min.js','pdf-lib.js'],['LICENSE.md','PDF-LIB-LICENSE.md']])fs.copyFileSync(path.join(directory,'package',input),path.join(root,'vendor',output));
  fs.writeFileSync(path.join(root,'vendor','pdf-lib.lock.json'),JSON.stringify({name:'pdf-lib',version,url:metadata.dist.tarball,integrity:metadata.dist.integrity},null,2)+'\n');console.log('Vendored integrity-verified pdf-lib '+version);
})().catch(error=>{console.error(error.message);process.exitCode=1;});
