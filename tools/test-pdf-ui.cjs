const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),M=require('../pdf-notes-model');
const state={subjects:[{id:'biology'}],pdfMaterials:[{id:'pdf-1',subjectId:'biology',name:'<img onerror=alert(1)>.pdf',size:9500,pages:2,marks:[],deletedAt:0}]};
const panel={dataset:{pdfPanel:'biology'},outerHTML:''},unrelatedDraft={value:'Shënim ende i paruajtur'};
const document={addEventListener(){},querySelectorAll:selector=>selector==='[data-pdf-panel]'?[panel]:[],querySelector:()=>unrelatedDraft};
const context={EmmaPDFNotesModel:M,document};vm.runInNewContext(fs.readFileSync('pdf-notes.js','utf8'),context);
const controller=context.EmmaPDFNotes.create({getState:()=>state,canAccess:()=>true});
state.pdfMaterials[0].marks=[{id:'m1'},{id:'m2'}];controller.refreshPanels();assert(panel.outerHTML.includes('2 shënime'));assert(panel.outerHTML.includes('data-pdf-manage'));assert(panel.outerHTML.includes('&lt;img'));assert(!panel.outerHTML.includes('<img'));assert.equal(unrelatedDraft.value,'Shënim ende i paruajtur');
state.subjects=[];assert(controller.orphans().includes('PDF të lëndëve të hequra'));state.pdfMaterials[0].deletedAt=Date.now();assert(controller.orphans().includes('PDF-të e hequra'));assert(controller.orphans().includes('data-pdf-restore'));assert(controller.orphans().includes('data-pdf-purge'));
console.log('PASS: immediate PDF material counter refresh without replacing unsaved notes, manage/purge actions, safe filenames and recoverable orphan/removed materials');
