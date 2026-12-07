const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{IDBFactory}=require('../tmp/test-idb/package/build/cjs'),lib=require('../vendor/pdf-lib'),model=require('../pdf-notes-model');
const storage=new Map(),factory=new IDBFactory();
const context={EmmaPDFNotesModel:model,EmmaLifeTools:require('../life-tools'),EmmaSpaceModel:require('../space-model'),EmmaJournalEditor:require('../journal-editor'),EmmaAuthService:{create:()=>({isAuthenticated:()=>true})},indexedDB:factory,window:{indexedDB:factory,addEventListener(){}},document:{addEventListener(){},querySelector(){return null;},querySelectorAll(){return[];}},localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},location:{hash:'#profile'},crypto:require('node:crypto').webcrypto,Date,TextEncoder,setTimeout,clearTimeout,setInterval,clearInterval,console};
const source=[...fs.readFileSync('index.html','utf8').matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('  bootstrapApp();'));
const replacement=`render=()=>{};applyTheme=()=>{};restoreJournalDraft=()=>{};resetAutoLockTimer=()=>{};storageReady=true;pdfStudy={validateFiles:globalThis.validatePDFs};globalThis.pdfApi={blankState,normalizeState,parseBackupPayload,completeBackupPayload,replaceWithRecovery,persistStoredState,readStoredState,openEmmaDB,readPdfMaterial,readRecoverySnapshot,getState:()=>state,setState:value=>state=value};`;
context.validatePDFs=async(files,items)=>{for(const file of files){const doc=await lib.PDFDocument.load(file.bytes);assert.equal(doc.getPageCount(),items.find(i=>i.id===file.id).pages);}};
vm.runInNewContext(source.replace('  bootstrapApp();',replacement),context);
(async()=>{
  const api=context.pdfApi,original=new Uint8Array(fs.readFileSync('tmp/pdfs/study-original.pdf')),changed=new Uint8Array(fs.readFileSync('tmp/pdfs/study-annotated.pdf'));
  const material={id:'pdf-original',subjectId:'sub-1',name:'Original.pdf',size:original.length,pages:2,lastPage:1,marks:[]};
  const state=api.normalizeState({...api.blankState(),pdfMaterials:[material]});api.setState(state);await api.persistStoredState(state,[{id:material.id,bytes:original}]);
  await api.persistStoredState({...state,pdfMaterials:[]});assert.equal((await api.readStoredState()).pdfMaterials.length,1,'An unrelated save cannot erase the PDF manifest');
  const db=await api.openEmmaDB();await new Promise((resolve,reject)=>{const tx=db.transaction('app-data','readwrite');tx.objectStore('app-data').put({key:'state',value:{...state,pdfMaterials:[]}});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});assert.equal((await api.readStoredState()).pdfMaterials.length,1,'A still-open older app window cannot erase PDF metadata');
  const backup=await api.completeBackupPayload();assert.equal(backup.version,9);assert.equal(backup.pdfFiles[material.id],model.encode(original));assert.deepEqual(api.parseBackupPayload(backup).pdfMaterials[0].marks,[]);
  const incoming={...backup,data:{...backup.data,pdfMaterials:[{...material,name:'Imported.pdf',size:changed.length}]},pdfFiles:{[material.id]:model.encode(changed)}};
  await api.replaceWithRecovery(api.parseBackupPayload(incoming));const imported=api.getState().pdfMaterials[0];assert.notEqual(imported.id,material.id,'Import must not overwrite original media sharing the same ID');assert.deepEqual(await api.readPdfMaterial(imported.id),changed);assert.deepEqual(await api.readPdfMaterial(material.id),original);
  const recovery=await api.readRecoverySnapshot();assert.equal(recovery.pdfMaterials[0].id,material.id);await api.replaceWithRecovery(api.normalizeState(recovery));assert.equal(api.getState().pdfMaterials[0].id,material.id);assert.deepEqual(await api.readPdfMaterial(material.id),original);
  const before=JSON.stringify(api.getState()),bad=Buffer.from('%PDF-this-is-corrupt');const corrupt={...incoming,data:{...incoming.data,pdfMaterials:[{...material,size:bad.length}]},pdfFiles:{[material.id]:model.encode(bad)}};
  await assert.rejects(()=>api.replaceWithRecovery(api.parseBackupPayload(corrupt)));assert.equal(JSON.stringify(api.getState()),before,'A corrupt embedded PDF cannot replace current data');
  assert.throws(()=>api.parseBackupPayload({...backup,pdfFiles:{}}),/mungojnë/);assert.equal(JSON.stringify(api.getState()),before);
  // Permanent deletion removes binary bytes unless referenced by pre-import recovery snapshot.
  const disposable={id:'pdf-temp',subjectId:'sub-1',name:'Temp.pdf',size:changed.length,pages:2,lastPage:1,marks:[]};
  const withTemp=api.normalizeState({...api.getState(),pdfMaterials:[...api.getState().pdfMaterials,disposable]});api.setState(withTemp);
  await api.persistStoredState(withTemp,[{id:disposable.id,bytes:changed}],true);assert.deepEqual(await api.readPdfMaterial(disposable.id),changed);
  const withoutTemp=api.normalizeState({...withTemp,pdfMaterials:withTemp.pdfMaterials.filter(m=>m.id!==disposable.id)});api.setState(withoutTemp);
  await api.persistStoredState(withoutTemp,[],true,[disposable.id]);await assert.rejects(()=>api.readPdfMaterial(disposable.id),/nuk u gjet/);
  console.log('PASS: atomic IndexedDB PDF/media storage, permanent deletion, full backup round-trip, ID collision remapping, previous-file recovery and non-destructive rejection of a corrupt embedded PDF');
})().catch(error=>{console.error(error);process.exitCode=1;});
