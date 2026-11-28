const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const lib=require('../vendor/pdf-lib'),M=require('../pdf-notes-model');
const directory=path.resolve(__dirname,'../tmp/pdfs');fs.mkdirSync(directory,{recursive:true});
(async()=>{
  const doc=await lib.PDFDocument.create(),font=await doc.embedFont(lib.StandardFonts.Helvetica);
  const first=doc.addPage([450,600]);first.drawText('Material studimi - Biologji',{x:40,y:550,size:20,font});first.drawText('Fotosinteza: drita, uji dhe dioksidi i karbonit.',{x:40,y:500,size:14,font});first.drawText('Klorofili ndihmon perthithjen e drites.',{x:40,y:460,size:14,font});
  const field=doc.getForm().createTextField('student');field.setText('Emma');field.addToPage(first,{x:40,y:380,width:150,height:25});
  const existing=doc.context.register(doc.context.obj({Type:'Annot',Subtype:'Text',Rect:[390,530,410,550],Contents:lib.PDFHexString.fromText('Koment i mëparshëm'),F:4}));first.node.set(lib.PDFName.of('Annots'),doc.context.obj([...first.node.lookup(lib.PDFName.of('Annots'),lib.PDFArray).asArray(),existing]));
  const second=doc.addPage([400,580]);second.setCropBox(20,30,350,500);second.setRotation(lib.degrees(90));second.drawText('Faqja e dyte - rrotullim 90 grade',{x:50,y:300,size:15,font});
  const source=await doc.save({useObjectStreams:false});fs.writeFileSync(path.join(directory,'study-original.pdf'),source);
  const viewport={convertToPdfPoint:(x,y)=>[y+20,x+30],convertToViewportPoint:(x,y)=>[y-30,x-20]};
  const quad=M.quadFromViewport(viewport,[50,100],[260,130]);assert.deepEqual(quad,[120,80,120,290,150,80,150,290]);assert.deepEqual(M.screenPoints(viewport,{type:'highlight',quad}),[[50,100],[260,100],[50,130],[260,130]]);
  const material={id:'pdf-test',subjectId:'biology',name:'Biologji.pdf',pages:2,size:source.length,lastPage:1,marks:[
    {id:'highlight',page:1,type:'highlight',color:'yellow',quad:[39,516,329,516,39,494,329,494]},
    {id:'underline',page:1,type:'underline',color:'blue',quad:[40,474,281,474,40,455,281,455]},
    {id:'comment',page:1,type:'comment',color:'pink',point:[350,490],text:'Përsërit këtë pjesë — çfarë roli ka drita? 🧠'},
    {id:'rotated',page:2,type:'highlight',color:'green',quad}
  ]};
  const normalized=M.materials([material],true);assert.equal(normalized.length,1);assert.equal(M.decode(M.encode(source)).length,source.length);
  const restored=M.backupFiles(normalized,{[material.id]:M.encode(source)});assert.deepEqual(restored[0].bytes,source);
  assert.throws(()=>M.backupFiles(normalized,{}),/mungojnë/);assert.throws(()=>M.decode('data:application/pdf;base64,%%%%'),/dëmtuar/);assert.throws(()=>M.materials([{...material,marks:[{...material.marks[0],quad:[Infinity,1]}]}],true),/pavlefshme/);
  assert.throws(()=>M.materials([material,material],true),/dëmtuar/);assert.throws(()=>M.bytes(new Uint8Array(M.MAX_BYTES+1)),/12 MB/);
  const output=await M.exportPDF(source,material,lib);fs.writeFileSync(path.join(directory,'study-annotated.pdf'),output);
  const reader=await lib.PDFDocument.load(output);assert.equal(reader.getForm().getTextField('student').getText(),'Emma');assert.equal(reader.getPage(1).getRotation().angle,90);assert.deepEqual(reader.getPage(1).getCropBox(),{x:20,y:30,width:350,height:500});
  const annotations=reader.getPage(0).node.lookup(lib.PDFName.of('Annots'),lib.PDFArray).asArray().map(ref=>reader.context.lookup(ref));assert.equal(annotations.length,5);assert(annotations.some(a=>a.get(lib.PDFName.of('Contents'))?.decodeText?.()===material.marks[2].text));
  const signed=await lib.PDFDocument.create();signed.addPage();signed.context.register(signed.context.obj({Type:'Sig',ByteRange:[0,10,20,30]}));
  const signedBytes=await signed.save();await assert.rejects(()=>M.exportPDF(signedBytes,{...material,pages:1},lib),/nënshkrim digjital/);
  console.log('PASS: PDF annotation geometry/rotation, Unicode comments, original form and annotations preserved, media backup validation and signed-document guard');
})().catch(error=>{console.error(error);process.exitCode=1;});
