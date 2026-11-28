(function(root){
  'use strict';
  const MAX_BYTES=12*1024*1024,MAX_PAGES=300,MAX_MARKS=2000;
  const COLORS={yellow:'#f5cd48',pink:'#ed91b4',green:'#83c8a5',blue:'#82b9eb'};
  const validId=value=>typeof value==='string'&&/^[a-zA-Z0-9:_-]{1,120}$/.test(value);
  const finite=value=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<1000000;
  function mark(value,pages){
    if(!value||!validId(value.id)||!Number.isInteger(value.page)||value.page<1||value.page>pages||!Object.hasOwn(COLORS,value.color)||!['highlight','underline','comment'].includes(value.type))return null;
    if(value.type==='comment'){
      if(!Array.isArray(value.point)||value.point.length!==2||!value.point.every(finite)||typeof value.text!=='string'||!value.text.trim()||value.text.length>2000)return null;
      return {id:value.id,page:value.page,type:value.type,color:value.color,point:[...value.point],text:value.text};
    }
    if(!Array.isArray(value.quad)||value.quad.length!==8||!value.quad.every(finite))return null;
    const xs=value.quad.filter((_,i)=>i%2===0),ys=value.quad.filter((_,i)=>i%2===1);
    if(Math.max(...xs)-Math.min(...xs)<.1||Math.max(...ys)-Math.min(...ys)<.1)return null;
    return {id:value.id,page:value.page,type:value.type,color:value.color,quad:[...value.quad]};
  }
  function materials(values,strict=false){
    if(values===undefined)return [];
    if(!Array.isArray(values)||values.length>200){if(strict)throw Error('Lista e PDF-ve është e dëmtuar.');return [];}
    const ids=new Set(),result=[];
    for(const v of values){
      const valid=v&&validId(v.id)&&validId(v.subjectId)&&!ids.has(v.id)&&typeof v.name==='string'&&v.name.trim()&&v.name.length<=180&&Number.isInteger(v.pages)&&v.pages>0&&v.pages<=MAX_PAGES&&Number.isInteger(v.size)&&v.size>0&&v.size<=MAX_BYTES&&Array.isArray(v.marks)&&v.marks.length<=MAX_MARKS;
      if(!valid){if(strict)throw Error('Një material PDF është i dëmtuar.');continue;}
      const marks=[],seen=new Set();for(const item of v.marks){const clean=mark(item,v.pages);if(!clean||seen.has(clean.id)){if(strict)throw Error('Shënime PDF të pavlefshme.');continue;}seen.add(clean.id);marks.push(clean);}
      ids.add(v.id);result.push({id:v.id,subjectId:v.subjectId,name:v.name,size:v.size,pages:v.pages,marks,lastPage:Math.max(1,Math.min(v.pages,Math.floor(Number(v.lastPage)||1))),createdAt:Number(v.createdAt)||0,updatedAt:Number(v.updatedAt)||0,deletedAt:Math.max(0,Number(v.deletedAt)||0),digest:/^[a-f0-9]{64}$/.test(v.digest||'')?v.digest:''});
    }
    return result;
  }
  function bytes(value){const array=value instanceof Uint8Array?value:new Uint8Array(value);if(!array.length||array.length>MAX_BYTES||String.fromCharCode(...array.slice(0,5))!=='%PDF-')throw Error('Zgjidh një PDF të vlefshëm deri në 12 MB.');return array;}
  function encode(value){const data=bytes(value);let binary='';for(let i=0;i<data.length;i+=32768)binary+=String.fromCharCode(...data.subarray(i,i+32768));return 'data:application/pdf;base64,'+btoa(binary);}
  function decode(value){
    if(typeof value!=='string'||!/^data:application\/pdf;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)||value.length>MAX_BYTES*4/3+32)throw Error('PDF i dëmtuar në kopjen rezervë.');
    let data;try{const raw=atob(value.slice(28));data=Uint8Array.from(raw,c=>c.charCodeAt(0));}catch{throw Error('PDF i dëmtuar në kopjen rezervë.');}return bytes(data);
  }
  function backupFiles(values,files){
    const clean=materials(values,true),input=files??{};if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==clean.length)throw Error('Kopjes i mungojnë materialet PDF.');
    return clean.map(m=>{const data=decode(input[m.id]);if(data.length!==m.size)throw Error('Madhësia e PDF-së nuk përputhet.');return {id:m.id,bytes:data};});
  }
  function quadFromViewport(viewport,start,end){const x=Math.min(start[0],end[0]),y=Math.min(start[1],end[1]),right=Math.max(start[0],end[0]),bottom=Math.max(start[1],end[1]);return [[x,y],[right,y],[x,bottom],[right,bottom]].flatMap(p=>viewport.convertToPdfPoint(...p));}
  function screenPoints(viewport,value){if(value.type==='comment')return [viewport.convertToViewportPoint(...value.point)];const p=[];for(let i=0;i<8;i+=2)p.push(viewport.convertToViewportPoint(value.quad[i],value.quad[i+1]));return p;}
  async function exportPDF(input,material,library){
    const {PDFDocument,PDFName,PDFDict,PDFHexString,PDFArray}=library;
    const doc=await PDFDocument.load(bytes(input),{updateMetadata:false});
    if(doc.context.enumerateIndirectObjects().some(([,o])=>o instanceof PDFDict&&o.has(PDFName.of('ByteRange'))))throw Error('PDF-ja ka nënshkrim digjital. Për shkarkim me shënime përdor një kopje pa nënshkrim.');
    if(doc.getPageCount()!==material.pages)throw Error('Faqet e materialit nuk përputhen.');
    for(const value of material.marks){
      const item=mark(value,material.pages);if(!item)throw Error('Shënim PDF i pavlefshëm.');
      const page=doc.getPage(item.page-1),hex=COLORS[item.color],rgb=[1,3,5].map(n=>parseInt(hex.slice(n,n+2),16)/255);
      let rect,paint,resources={};
      if(item.type==='comment'){
        const [x,y]=item.point;rect=[x-10,y-10,x+10,y+10];paint=`q ${rgb.join(' ')} rg 0 0 20 20 re f 0.15 0.15 0.15 RG 1 w 4 14 m 16 14 l 4 10 m 16 10 l 4 6 m 12 6 l S Q`;
      }else{
        const q=item.quad,xs=q.filter((_,i)=>i%2===0),ys=q.filter((_,i)=>i%2===1),pad=item.type==='underline'?1:0;
        rect=[Math.min(...xs)-pad,Math.min(...ys)-pad,Math.max(...xs)+pad,Math.max(...ys)+pad];const p=[];for(let i=0;i<8;i+=2)p.push([q[i]-rect[0],q[i+1]-rect[1]]);
        if(item.type==='highlight'){resources={ExtGState:{GS:{Type:'ExtGState',ca:.3,CA:.3,BM:'Multiply'}}};paint=`q /GS gs ${rgb.join(' ')} rg ${p[0].join(' ')} m ${p[1].join(' ')} l ${p[3].join(' ')} l ${p[2].join(' ')} l h f Q`;}
        else paint=`q ${rgb.join(' ')} RG 1.5 w ${p[2].join(' ')} m ${p[3].join(' ')} l S Q`;
      }
      const stream=doc.context.register(doc.context.flateStream(paint,{Type:'XObject',Subtype:'Form',BBox:[0,0,rect[2]-rect[0],rect[3]-rect[1]],Resources:resources}));
      const entries={Type:'Annot',Subtype:item.type==='comment'?'Text':item.type==='highlight'?'Highlight':'Underline',Rect:rect,C:rgb,F:4,P:page.ref,NM:PDFHexString.fromText('emma-'+item.id),T:PDFHexString.fromText('Emma’s Space'),AP:{N:stream}};
      if(item.type==='comment'){entries.Contents=PDFHexString.fromText(item.text);entries.Name=PDFName.of('Comment');entries.Open=false;}
      else {entries.QuadPoints=item.quad;entries.CA=item.type==='highlight'?.3:1;}
      let annotations=page.node.lookupMaybe(PDFName.of('Annots'),PDFArray);if(!annotations){annotations=doc.context.obj([]);page.node.set(PDFName.of('Annots'),annotations);}annotations.push(doc.context.register(doc.context.obj(entries)));
    }
    return doc.save({useObjectStreams:false,updateFieldAppearances:false});
  }
  const api={MAX_BYTES,MAX_PAGES,MAX_MARKS,COLORS,materials,mark,bytes,encode,decode,backupFiles,quadFromViewport,screenPoints,exportPDF};if(typeof module==='object'&&module.exports)module.exports=api;else root.EmmaPDFNotesModel=api;
})(globalThis);
