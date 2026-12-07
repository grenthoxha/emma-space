(function(root){
  'use strict';
  const M=root.EmmaPDFNotesModel,esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const labels={highlight:'Ngjyrosje',underline:'Nënvizim',comment:'Koment'},colors={yellow:'E verdhë',pink:'Rozë',green:'E gjelbër',blue:'E kaltër'};
  let writerPromise;
  function writer(){if(root.PDFLib)return Promise.resolve(root.PDFLib);return writerPromise||=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='./vendor/pdf-lib.js';script.onload=()=>resolve(root.PDFLib);script.onerror=()=>{writerPromise=null;script.remove();reject(Error('Shkarkuesi i PDF-së nuk u hap. Provo përsëri.'));};document.head.append(script);});}
  const uid=prefix=>prefix+'-'+crypto.randomUUID();
  function create(host){
    let session=null,epoch=0,uploading=false;
    const accessible=()=>host.canAccess();
    function panel(subjectId,orphan=false){
      const items=(host.getState().pdfMaterials||[]).filter(m=>orphan?!host.getState().subjects.some(s=>s.id===m.subjectId):m.subjectId===subjectId),active=items.filter(m=>!m.deletedAt),trash=items.filter(m=>m.deletedAt);
      if(orphan&&!items.length)return '';
      const row=(m,deleted)=>`<div class="pdf-material-row"><div><b>${esc(m.name)}</b><small>${m.pages} faqe · ${m.size<1048576?Math.max(1,Math.round(m.size/1024))+' KB':(m.size/1048576).toFixed(1)+' MB'}${m.marks.length?' · '+m.marks.length+' shënime':''}</small></div><div>${deleted?`<button type="button" class="subtle-button" data-pdf-restore="${esc(m.id)}">Rikthe</button><button type="button" class="subtle-button pdf-danger-btn" data-pdf-purge="${esc(m.id)}" aria-label="Fshi përfundimisht ${esc(m.name)}">Fshi</button>`:`<button type="button" class="subtle-button" data-pdf-open="${esc(m.id)}">Hap</button><button type="button" class="subtle-button" data-pdf-manage="${esc(m.id)}" aria-label="Ndrysho ${esc(m.name)}">⋮</button><button type="button" class="subtle-button" data-pdf-remove="${esc(m.id)}" aria-label="Hiq ${esc(m.name)}">×</button>`}</div></div>`;
      return `<section class="subject-tool-panel pdf-materials" data-pdf-panel="${esc(orphan?'__orphan':subjectId)}"><div class="subject-tool-panel-head"><div><b>${orphan?'PDF të lëndëve të hequra':'Materiale PDF'}${active.length?' · '+active.length:''}</b><small>Nënvizo, ngjyros dhe komento mbi faqe.</small></div>${orphan?'':`<button type="button" class="subtle-button" data-pdf-upload="${esc(subjectId)}">+ Shto PDF</button><input type="file" accept=".pdf,application/pdf" data-pdf-file="${esc(subjectId)}" hidden>`}</div><small>Deri në 12 MB dhe 300 faqe. Ruhen në këtë pajisje dhe në kopjen rezervë.</small><p class="pdf-upload-status" data-pdf-upload-status role="status"></p>${active.map(m=>row(m,false)).join('')}${trash.length?`<details class="pdf-removed"><summary>PDF-të e hequra · ${trash.length}</summary>${trash.map(m=>row(m,true)).join('')}</details>`:''}</section>`;
    }
    function current(s=session){return s&&session===s&&s.epoch===epoch&&s.scope===host.scope()&&accessible();}
    function refreshPanels(){document.querySelectorAll('[data-pdf-panel]').forEach(node=>{const key=node.dataset.pdfPanel;node.outerHTML=panel(key,key==='__orphan');});}
    function material(s=session){return (host.getState().pdfMaterials||[]).find(m=>m.id===s?.id&&!m.deletedAt);}
    function status(text,error=false){const output=session?.root.querySelector('[data-pdf-status]');if(output){output.textContent=text;output.classList.toggle('pdf-error',error);}}
    function dirty(){const s=session,input=s?.root.querySelector('[data-pdf-comment-text]');return !!input&&input.value!==String(s.draft?.text||'');}
    function allowMove(){if(dirty()){status('Ruaje ose anuloje komentin për të vazhduar.',true);return false;}return true;}
    function close(force=false){
      const s=session;if(!s)return;if(!force&&(s.busy||!allowMove()))return;
      session=null;epoch++;s.renderVersion++;s.renderTask?.cancel();s.observer?.disconnect();clearTimeout(s.resizeTimer);s.root.remove();s.doc?.destroy().catch(()=>{});
      document.getElementById('app').inert=s.wasInert;document.body.classList.remove('pdf-reader-open');
      if(!force){refreshPanels();const button=document.querySelector('[data-pdf-open="'+CSS.escape(s.id)+'"]');if(button)button.focus();else if(s.returnFocus?.isConnected)s.returnFocus.focus();}
    }
    function updateControls(){
      const s=session;if(!s)return;const m=material();
      s.root.querySelectorAll('[data-pdf-tool]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.pdfTool===s.tool)));
      s.root.querySelectorAll('[data-pdf-color]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.pdfColor===s.color)));
      s.root.querySelector('[data-pdf-ink]').dataset.tool=s.tool;
      s.root.querySelector('[data-pdf-help]').textContent=s.tool==='pan'?'Lëvize faqen. Prek një shënim për ta ndryshuar.':s.tool==='comment'?'Prek vendin ku dëshiron ta vendosësh komentin.':'Tërhiq gishtin mbi pjesën që dëshiron të shënosh.';
      s.root.querySelectorAll('[data-pdf-prev],[data-pdf-next],[data-pdf-zoom],[data-pdf-export],[data-pdf-tool],[data-pdf-color],[data-pdf-undo],[data-pdf-save-comment],[data-pdf-delete-mark]').forEach(b=>b.disabled=!!s.busy||!!s.loading);
      s.root.querySelector('[data-pdf-prev]').disabled=!!s.busy||!!s.loading||s.page===1;s.root.querySelector('[data-pdf-next]').disabled=!!s.busy||!!s.loading||s.page===m?.pages;
      s.root.querySelector('[data-pdf-undo]').disabled=!!s.busy||!!s.loading||!s.history.length;
      s.root.querySelector('[data-pdf-page]').value=s.page;s.root.querySelector('[data-pdf-page-count]').textContent='/ '+(m?.pages||'');
      s.root.querySelector('[data-pdf-notes-toggle]').textContent='Shënimet · '+(m?.marks.length||0);
    }
    function paint(preview=null){
      const s=session,m=material();if(!s?.viewport||!m)return;const svg=s.root.querySelector('[data-pdf-ink]'),v=s.viewport;
      svg.setAttribute('viewBox',`0 0 ${v.width} ${v.height}`);
      svg.innerHTML=m.marks.filter(a=>a.page===s.page).map(a=>{
        const points=M.screenPoints(v,a),color=M.COLORS[a.color],selected=s.selected===a.id,attributes=`data-pdf-mark="${esc(a.id)}" role="button" tabindex="0" aria-label="${esc(labels[a.type]+(a.text?': '+a.text:''))}"`;
        if(a.type==='comment'){const [x,y]=points[0];return `<g ${attributes}><circle cx="${x}" cy="${y}" r="12" fill="${color}" stroke="${selected?'#222':'#fff'}" stroke-width="2"/><path d="M${x-5} ${y-3}h10m-10 3h10m-10 3h6" stroke="#25232b" stroke-width="1.5"/></g>`;}
        if(a.type==='underline')return `<g ${attributes}><line x1="${points[2][0]}" y1="${points[2][1]}" x2="${points[3][0]}" y2="${points[3][1]}" stroke="${color}" stroke-width="${selected?4:2.5}"/><polygon points="${[points[0],points[1],points[3],points[2]].map(p=>p.join(',')).join(' ')}" fill="transparent" stroke="${selected?'#524656':'transparent'}" stroke-dasharray="3 3"/></g>`;
        return `<g ${attributes}><polygon points="${[points[0],points[1],points[3],points[2]].map(p=>p.join(',')).join(' ')}" fill="${color}" fill-opacity=".32" stroke="${selected?'#524656':'none'}" stroke-dasharray="3 3"/></g>`;
      }).join('');
      if(s.draft&&s.draft.type==='comment'&&s.draft.page===s.page&&!m.marks.some(a=>a.id===s.draft.id)){const [x,y]=M.screenPoints(v,s.draft)[0];svg.innerHTML+=`<g pointer-events="none"><circle cx="${x}" cy="${y}" r="12" fill="${M.COLORS[s.draft.color]||M.COLORS[s.color]}" stroke="#222" stroke-width="2" stroke-dasharray="3 2"/><path d="M${x-5} ${y-3}h10m-10 3h10m-10 3h6" stroke="#25232b" stroke-width="1.5"/></g>`;}
      if(preview){const [a,b]=preview;svg.innerHTML+=`<rect x="${Math.min(a[0],b[0])}" y="${Math.min(a[1],b[1])}" width="${Math.abs(a[0]-b[0])}" height="${Math.max(4,Math.abs(a[1]-b[1]))}" fill="${M.COLORS[s.color]}" fill-opacity=".3" stroke="#62566b" stroke-dasharray="4 3" pointer-events="none"/>`;}
    }
    function notes(){
      const s=session,m=material();if(!s||!m)return;const output=s.root.querySelector('[data-pdf-notes]');output.hidden=!s.showNotes;
      if(!s.showNotes){output.innerHTML='';return;}
      const selected=m.marks.find(a=>a.id===s.selected),draft=s.draft;
      if(draft){
        output.innerHTML=`<form data-pdf-comment-form><label>Komenti<textarea data-pdf-comment-text maxlength="2000" placeholder="Shkruaj shënimin tënd…" required>${esc(draft.text||'')}</textarea></label><div class="pdf-comment-actions"><button type="button" class="subtle-button" data-pdf-cancel-comment>Anulo</button>${selected?'<button type="button" class="subtle-button" data-pdf-delete-mark>Hiq komentin</button>':''}<button type="submit" class="primary-button" data-pdf-save-comment>Ruaj komentin</button></div></form>`;
      }else if(selected){
        output.innerHTML=`<div class="pdf-selected-note"><span class="pdf-note-meta"><span class="pdf-note-dot" style="--pdf-color:${M.COLORS[selected.color]}"></span><b>${esc(labels[selected.type])} · Faqja ${selected.page}</b></span><button class="subtle-button" type="button" data-pdf-delete-mark>Hiq shënimin</button></div>`;
      }else{
        const filter=s.noteFilter||'all',pageCount=m.marks.filter(a=>a.page===s.page).length,commentCount=m.marks.filter(a=>a.type==='comment').length;
        const filtered=m.marks.filter(a=>filter==='page'?a.page===s.page:filter==='comment'?a.type==='comment':true);
        const filters=m.marks.length?`<div class="pdf-note-filters" role="group" aria-label="Filtro shënimet">${[['all','Të gjitha',m.marks.length],['page','Kjo faqe',pageCount],['comment','Komente',commentCount]].map(([value,label,count])=>`<button type="button" data-pdf-filter="${value}" aria-pressed="${filter===value}">${label} · ${count}</button>`).join('')}</div>`:'';
        output.innerHTML=`${filters}<div class="pdf-note-list">${filtered.length?filtered.map(a=>`<button type="button" data-pdf-select="${esc(a.id)}"><span class="pdf-note-meta"><span class="pdf-note-dot" style="--pdf-color:${M.COLORS[a.color]}"></span><b>${esc(labels[a.type])} · Faqja ${a.page}</b></span>${a.text?`<span>${esc(a.text)}</span>`:''}</button>`).join(''):`<p>${m.marks.length?'Asnjë shënim për këtë filtër.':'Ende pa shënime në këtë PDF.'}</p>`}</div>`;
      }
      updateControls();
    }
    async function commit(marks,history=true){
      const s=session;if(!current(s)||s.busy)return false;const before=material(s).marks;s.busy=true;updateControls();status('Duke ruajtur…');
      try{await host.update(items=>items.map(m=>m.id===s.id?{...m,marks,lastPage:s.page,updatedAt:Date.now()}:m));if(!current(s))return false;if(history){s.history.push(before);if(s.history.length>30)s.history.shift();}status('✓ U ruajt në pajisje');return true;}
      catch(error){if(current(s))status(error.message||'Shënimi nuk u ruajt. Provo përsëri.',true);return false;}
      finally{if(current(s)){s.busy=false;paint();updateControls();}}
    }
    async function renderPage(){
      const s=session;if(!current(s))return;const version=++s.renderVersion;s.loading=true;updateControls();status('Po hapet faqja…');
      const old=s.renderTask;old?.cancel();if(old)await old.promise.catch(()=>{});
      try{
        const page=await s.doc.getPage(s.page);if(!current(s)||version!==s.renderVersion)return;
        const base=page.getViewport({scale:1}),area=s.root.querySelector('[data-pdf-scroll]'),scale=Math.max(.1,(area.clientWidth-24)/base.width)*s.zoom;
        const viewport=page.getViewport({scale}),canvas=s.root.querySelector('canvas'),surface=s.root.querySelector('[data-pdf-surface]');
        const ratio=Math.min(root.devicePixelRatio||1,2,Math.sqrt(5000000/(viewport.width*viewport.height)));
        surface.style.width=viewport.width+'px';surface.style.height=viewport.height+'px';canvas.width=Math.max(1,Math.floor(viewport.width*ratio));canvas.height=Math.max(1,Math.floor(viewport.height*ratio));canvas.style.width=viewport.width+'px';canvas.style.height=viewport.height+'px';
        s.viewport=viewport;s.renderTask=page.render({canvasContext:canvas.getContext('2d'),viewport,transform:[ratio,0,0,ratio,0,0],background:'rgb(255,255,255)'});await s.renderTask.promise;
        if(!current(s)||version!==s.renderVersion)return;paint();status('Shënimet ruhen vetëm në këtë pajisje.');
      }catch(error){if(current(s)&&version===s.renderVersion&&error.name!=='RenderingCancelledException')status('Faqja nuk u hap. Provo përsëri ose zgjidh një PDF tjetër.',true);}
      finally{if(current(s)&&version===s.renderVersion){s.loading=false;updateControls();}}
    }
    function point(event){const s=session,rect=s.root.querySelector('[data-pdf-ink]').getBoundingClientRect();return [Math.max(0,Math.min(s.viewport.width,(event.clientX-rect.left)*s.viewport.width/rect.width)),Math.max(0,Math.min(s.viewport.height,(event.clientY-rect.top)*s.viewport.height/rect.height))];}
    function select(id){if(!allowMove())return;const s=session,a=material()?.marks.find(m=>m.id===id);if(!a)return;s.selected=id;s.showNotes=true;s.draft=a.type==='comment'?{...a}:null;if(s.page!==a.page){s.page=a.page;renderPage();}paint();notes();}
    function bind(s){
      const svg=s.root.querySelector('[data-pdf-ink]');
      svg.addEventListener('pointerdown',event=>{
        if(!current(s)||s.busy||s.loading||event.button>0)return;
        const marked=event.target.closest('[data-pdf-mark]');if(marked){event.preventDefault();select(marked.dataset.pdfMark);return;}
        if(s.tool==='pan'||!allowMove())return;event.preventDefault();s.selected='';const p=point(event);
        if(s.tool==='comment'){s.draft={id:uid('mark'),type:'comment',page:s.page,color:s.color,point:s.viewport.convertToPdfPoint(...p),text:''};s.showNotes=true;paint();notes();s.root.querySelector('textarea').focus();return;}
        s.draft=null;s.drag={pointer:event.pointerId,start:p};svg.setPointerCapture(event.pointerId);paint([p,p]);
      });
      svg.addEventListener('pointermove',event=>{if(s.drag?.pointer===event.pointerId){event.preventDefault();paint([s.drag.start,point(event)]);}});
      svg.addEventListener('pointercancel',()=>{s.drag=null;paint();});
      svg.addEventListener('pointerup',async event=>{
        if(s.drag?.pointer!==event.pointerId)return;const start=s.drag.start,end=point(event);s.drag=null;if(svg.hasPointerCapture(event.pointerId))svg.releasePointerCapture(event.pointerId);
        if(Math.abs(start[0]-end[0])<5){paint();return;}if(Math.abs(start[1]-end[1])<4)end[1]=Math.min(s.viewport.height,start[1]+4);
        const m=material(s);if(m.marks.length>=M.MAX_MARKS){status('Ky PDF ka arritur kufirin prej 2000 shënimesh.',true);paint();return;}
        await commit([...m.marks,{id:uid('mark'),type:s.tool,color:s.color,page:s.page,quad:M.quadFromViewport(s.viewport,start,end)}]);notes();
      });
      s.root.addEventListener('submit',async event=>{
        if(!event.target.matches('[data-pdf-comment-form]'))return;event.preventDefault();const draft=s.draft,text=s.root.querySelector('textarea').value.trim();if(!draft||!text||s.busy)return;
        const m=material(s),existing=m.marks.some(a=>a.id===draft.id);if(!existing&&m.marks.length>=M.MAX_MARKS){status('Ky PDF ka arritur kufirin e shënimeve.',true);return;}
        if(await commit(existing?m.marks.map(a=>a.id===draft.id?{...draft,text}:a):[...m.marks,{...draft,text}])){s.draft=null;s.selected='';notes();}
      });
      s.root.addEventListener('click',async event=>{
        const button=event.target.closest('button');if(!button||!current(s))return;const d=button.dataset;
        if('pdfClose'in d){close();return;}if(s.busy||s.loading)return;
        if('pdfCancelComment'in d){s.draft=null;s.selected='';notes();paint();return;}
        if('pdfSelect'in d){select(d.pdfSelect);return;}
        if('pdfDeleteMark'in d){const id=s.selected;if(id&&await commit(material().marks.filter(a=>a.id!==id))){s.selected='';s.draft=null;notes();}return;}
        if('pdfUndo'in d){if(!allowMove())return;const previous=s.history.at(-1);if(previous&&await commit(previous,false)){s.history.pop();s.selected='';s.draft=null;notes();updateControls();}return;}
        if('pdfNotesToggle'in d){if(!allowMove())return;s.showNotes=!s.showNotes;s.selected='';s.draft=null;notes();paint();return;}
        if('pdfFilter'in d){if(!allowMove())return;s.noteFilter=d.pdfFilter;notes();return;}
        if('pdfTool'in d){if(!allowMove())return;s.tool=d.pdfTool;s.draft=null;s.selected='';notes();paint();updateControls();return;}
        if('pdfColor'in d){s.color=d.pdfColor;if(s.draft){s.draft.color=s.color;paint();}const selected=material().marks.find(a=>a.id===s.selected);if(selected){await commit(material().marks.map(a=>a.id===selected.id?{...a,color:s.color}:a));notes();}updateControls();return;}
        if('pdfPrev'in d||'pdfNext'in d){if(!allowMove())return;s.page+=('pdfNext'in d?1:-1);s.page=Math.max(1,Math.min(material().pages,s.page));s.selected='';s.draft=null;notes();await renderPage();rememberPage(s);return;}
        if('pdfZoom'in d){if(!allowMove())return;s.zoom=d.pdfZoom==='fit'?1:Math.max(1,Math.min(3,s.zoom+Number(d.pdfZoom)));await renderPage();return;}
        if('pdfExport'in d){
          if(!allowMove())return;s.busy=true;updateControls();status('Po përgatitet kopja…');
          try{const data=await M.exportPDF(s.bytes,material(s),await writer());if(!current(s))return;const result=await saveExport(data,material(s).name.replace(/\.pdf$/i,'')+'-me-shenime.pdf');if(current(s))status(result==='shared'?'Kopja me shënime u hap për ruajtje/ndarje.':result==='cancelled'?'Shkarkimi u anulua.':'Shkarkimi i kopjes me shënime u nis.');}catch(error){if(current(s))status(error.message||'PDF-ja nuk u shkarkua.',true);}finally{if(current(s)){s.busy=false;updateControls();}}
        }
      });
      s.root.querySelector('[data-pdf-page]').addEventListener('change',async event=>{if(!allowMove()||s.loading||s.busy){updateControls();return;}s.page=Math.max(1,Math.min(material().pages,Math.floor(Number(event.target.value)||1)));s.selected='';s.draft=null;notes();await renderPage();rememberPage(s);});
      const scroller=s.root.querySelector('[data-pdf-scroll]'),surface=s.root.querySelector('[data-pdf-surface]');
      let pinch=null;
      const touchDistance=t=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);
      scroller.addEventListener('touchstart',event=>{if(!current(s)||s.tool!=='pan'||s.busy||s.loading||event.touches.length!==2)return;pinch={startDist:Math.max(1,touchDistance(event.touches)),startZoom:s.zoom,ratio:1};},{passive:true});
      scroller.addEventListener('touchmove',event=>{if(!pinch||event.touches.length!==2)return;event.preventDefault();const nextZoom=Math.max(1,Math.min(3,pinch.startZoom*(touchDistance(event.touches)/pinch.startDist)));pinch.ratio=nextZoom/s.zoom;surface.style.transformOrigin='top center';surface.style.transform=`scale(${pinch.ratio})`;},{passive:false});
      scroller.addEventListener('touchend',async event=>{if(!pinch||event.touches.length>=2)return;const targetZoom=Math.max(1,Math.min(3,Math.round(s.zoom*pinch.ratio*4)/4));pinch=null;surface.style.transform='';if(Math.abs(targetZoom-s.zoom)>=0.1&&current(s)&&allowMove()){s.zoom=targetZoom;await renderPage();}},{passive:true});
      scroller.addEventListener('touchcancel',()=>{pinch=null;surface.style.transform='';},{passive:true});
      s.root.addEventListener('keydown',async event=>{
        host.touch?.();event.stopPropagation();if(event.key==='Escape'){event.preventDefault();close();return;}
        if((event.key==='Enter'||event.key===' ')&&event.target.matches('[data-pdf-mark]')){event.preventDefault();select(event.target.dataset.pdfMark);return;}
        if(event.key==='Tab'){const elements=[...s.root.querySelectorAll('button:not([disabled]),input,textarea,[tabindex="0"]')].filter(e=>e.getClientRects().length);const first=elements[0],last=elements.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}return;}
        if(s.busy||s.loading||event.target.closest('input,textarea,select'))return;
        if((event.ctrlKey||event.metaKey)&&!event.shiftKey&&event.key.toLowerCase()==='z'){if(s.history.length&&allowMove()){event.preventDefault();const previous=s.history.at(-1);if(previous&&await commit(previous,false)){s.history.pop();s.selected='';s.draft=null;notes();updateControls();}}return;}
        if(event.key==='ArrowLeft'||event.key==='PageUp'){if(s.page>1&&allowMove()){event.preventDefault();s.page--;s.selected='';s.draft=null;notes();await renderPage();rememberPage(s);}return;}
        if(event.key==='ArrowRight'||event.key==='PageDown'){if(s.page<material().pages&&allowMove()){event.preventDefault();s.page++;s.selected='';s.draft=null;notes();await renderPage();rememberPage(s);}return;}
        if(event.key==='+'||event.key==='='){if(allowMove()){event.preventDefault();s.zoom=Math.min(3,s.zoom+0.5);await renderPage();}return;}
        if(event.key==='-'){if(allowMove()){event.preventDefault();s.zoom=Math.max(1,s.zoom-0.5);await renderPage();}return;}
        if(event.key==='0'){if(allowMove()){event.preventDefault();s.zoom=1;await renderPage();}}
      });
    }
    async function saveExport(data,name){
      const blob=new Blob([data],{type:'application/pdf'});
      const preferShare=navigator.standalone===true||root.matchMedia?.('(pointer: coarse)').matches;
      if(preferShare&&typeof File==='function'&&typeof navigator.share==='function'&&typeof navigator.canShare==='function'){
        try{const file=new File([blob],name,{type:'application/pdf'});if(navigator.canShare({files:[file]})){await navigator.share({files:[file],title:name});return 'shared';}}
        catch(error){if(error?.name==='AbortError')return 'cancelled';}
      }
      const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.hidden=true;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
      return 'downloaded';
    }
    function rememberPage(s){if(current(s))host.update(items=>items.map(m=>m.id===s.id?{...m,lastPage:s.page}:m)).catch(()=>{if(current(s))status('Faqja e fundit nuk u ruajt.',true);});}
    async function open(id,prepared=null){
      if(!accessible())return;if(session&&!allowMove())return;close(true);const version=++epoch,scope=host.scope(),m=(host.getState().pdfMaterials||[]).find(x=>x.id===id&&!x.deletedAt);if(!m)return;
      let doc=prepared;
      try{
        const data=M.bytes(await host.getBinary(id));if(version!==epoch||scope!==host.scope()||!accessible()){await doc?.destroy();return;}
        doc||=await EmmaSchedulePdf.open(data.slice(),{purpose:'material'});if(doc.numPages!==m.pages)throw Error('Faqet e PDF-së nuk përputhen me materialin e ruajtur.');if(version!==epoch||scope!==host.scope()||!accessible()){await doc.destroy();return;}
        const overlay=document.createElement('section');overlay.className='pdf-reader';overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-label','Shënime mbi PDF');
        overlay.innerHTML=`<header class="pdf-reader-head"><div><small>Material PDF</small><h2>${esc(m.name)}</h2></div><button type="button" class="subtle-button" data-pdf-close aria-label="Mbyll PDF-në">Mbyll</button></header><div class="pdf-toolbar" role="toolbar" aria-label="Mjetet e shënimit"><div class="pdf-tools">${[['pan','Lëviz'],['highlight','Ngjyros'],['underline','Nënvizo'],['comment','Koment']].map(([value,label])=>`<button type="button" data-pdf-tool="${value}" aria-pressed="${value==='pan'}">${label}</button>`).join('')}</div><div class="pdf-colors" role="group" aria-label="Ngjyra">${Object.entries(M.COLORS).map(([value,color])=>`<button type="button" data-pdf-color="${value}" aria-label="${colors[value]}" aria-pressed="${value==='yellow'}" style="--pdf-color:${color}"><span></span></button>`).join('')}</div><button type="button" class="subtle-button" data-pdf-undo>Zhbëj</button></div><div class="pdf-page-tools"><button type="button" data-pdf-prev aria-label="Faqja e mëparshme">‹</button><label>Faqja <input type="number" data-pdf-page min="1" max="${m.pages}" value="${m.lastPage}" inputmode="numeric" aria-label="Numri i faqes"></label><span data-pdf-page-count></span><button type="button" data-pdf-next aria-label="Faqja tjetër">›</button><div class="pdf-zoom"><button type="button" data-pdf-zoom="-0.5" aria-label="Zvogëlo">−</button><button type="button" data-pdf-zoom="fit">Përshtat</button><button type="button" data-pdf-zoom="0.5" aria-label="Zmadho">+</button></div></div><p class="pdf-help" data-pdf-help></p><div class="pdf-scroll" data-pdf-scroll><div class="pdf-surface" data-pdf-surface><canvas aria-label="Faqja e materialit PDF"></canvas><svg data-pdf-ink xmlns="http://www.w3.org/2000/svg" aria-label="Shënimet mbi faqe"></svg></div></div><aside class="pdf-notes-panel" data-pdf-notes hidden></aside><footer class="pdf-reader-footer"><div><button type="button" class="subtle-button" data-pdf-notes-toggle>Shënimet</button><button type="button" class="primary-button" data-pdf-export>Shkarko PDF</button></div><p data-pdf-status role="status"></p></footer>`;
        const app=document.getElementById('app');session={id,root:overlay,doc,bytes:data,epoch:version,scope,page:m.lastPage||1,zoom:1,tool:'pan',color:'yellow',selected:'',draft:null,noteFilter:'all',history:[],busy:false,loading:false,showNotes:false,renderVersion:0,wasInert:app.inert,returnFocus:document.activeElement};
        app.inert=true;document.body.classList.add('pdf-reader-open');document.body.append(overlay);bind(session);updateControls();overlay.querySelector('[data-pdf-close]').focus();
        const s=session;let lastWidth=0;s.observer=new ResizeObserver(entries=>{const width=entries[0].contentRect.width;if(Math.abs(width-lastWidth)<1)return;lastWidth=width;clearTimeout(s.resizeTimer);s.resizeTimer=setTimeout(()=>{if(current(s)&&!s.drag)renderPage();},120);});s.observer.observe(overlay.querySelector('[data-pdf-scroll]'));await renderPage();
      }catch(error){await doc?.destroy().catch(()=>{});if(version===epoch&&accessible())host.toast('PDF-ja nuk u hap. '+(error.message||''),'⚠️');}
    }
    function openManageModal(id){
      const m=(host.getState().pdfMaterials||[]).find(x=>x.id===id&&!x.deletedAt);if(!m||!host.modal)return;
      const subjects=host.getState().subjects||[],hasCurrent=subjects.some(s=>s.id===m.subjectId);
      const options=(hasCurrent?'':`<option value="${esc(m.subjectId)}" selected>Lëndë e hequr (ruaj këtu)</option>`)+subjects.map(s=>`<option value="${esc(s.id)}" ${s.id===m.subjectId?'selected':''}>${esc(s.name)}</option>`).join('');
      host.modal(`<section class="quick-add-modal" role="dialog" aria-modal="true" aria-labelledby="pdf-manage-heading"><form data-pdf-manage-form="${esc(m.id)}"><div class="quick-add-main"><h2 id="pdf-manage-heading">Ndrysho materialin PDF</h2><label>Emri i PDF-së<input class="clean-input" name="pdfName" maxlength="180" value="${esc(m.name)}" required></label><label>Lënda<select class="clean-select" name="pdfSubject">${options}</select></label><p class="pdf-manage-error" data-pdf-manage-error role="alert"></p></div><div class="quick-add-footer"><button type="button" class="subtle-button" id="btn-close-modal">Anulo</button><button type="submit" class="primary-button">Ruaj</button></div></form></section>`);
      document.querySelector('[data-pdf-manage-form] input[name="pdfName"]')?.focus();
    }
    async function purgeMaterial(id,button){
      const run=async()=>{
        if(button)button.disabled=true;
        try{
          if(session?.id===id)close(true);
          await host.update(items=>items.filter(m=>m.id!==id),[],[id]);
          host.refresh();host.toast('PDF-ja u fshi përfundimisht.');
        }catch(error){host.toast(error.message||'PDF-ja nuk u fshi.','⚠️');}
        finally{if(button)button.disabled=false;}
      };
      if(host.confirm)host.confirm('Fshi PDF-në përfundimisht','Skedari dhe të gjitha shënimet e tij do të fshihen nga kjo pajisje dhe nuk mund të rikthehen.',run,'Po, fshi');
      else await run();
    }
    document.addEventListener('submit',async event=>{
      if(!accessible()||!event.target.matches('[data-pdf-manage-form]'))return;
      event.preventDefault();event.stopImmediatePropagation();
      const form=event.target,id=form.dataset.pdfManageForm,name=form.elements.pdfName.value.trim().slice(0,180),subjectId=form.elements.pdfSubject.value,err=form.querySelector('[data-pdf-manage-error]');
      if(!name){if(err)err.textContent='Shkruaj një emër për PDF-në.';return;}
      const submitBtn=form.querySelector('button[type="submit"]');if(submitBtn)submitBtn.disabled=true;
      try{
        await host.update(items=>items.map(m=>m.id===id?{...m,name,subjectId,updatedAt:Date.now()}:m));
        host.closeModal?.();host.refresh();host.toast('Materiali PDF u përditësua.');
      }catch(error){if(err)err.textContent=error.message||'Ndryshimi nuk u ruajt.';if(submitBtn)submitBtn.disabled=false;}
    },true);
    document.addEventListener('click',async event=>{
      if(!accessible()||event.target.closest('.pdf-reader'))return;const target=event.target.closest('[data-pdf-upload],[data-pdf-open],[data-pdf-manage],[data-pdf-remove],[data-pdf-restore],[data-pdf-purge]');if(!target)return;event.preventDefault();
      if(target.hasAttribute('data-pdf-upload')){if(!uploading)target.closest('.pdf-materials').querySelector('input[type=file]').click();return;}
      if(target.hasAttribute('data-pdf-open')){open(target.dataset.pdfOpen);return;}
      if(target.hasAttribute('data-pdf-manage')){openManageModal(target.dataset.pdfManage);return;}
      if(target.hasAttribute('data-pdf-purge')){await purgeMaterial(target.dataset.pdfPurge,target);return;}
      const id=target.dataset.pdfRemove||target.dataset.pdfRestore;target.disabled=true;
      try{if(target.dataset.pdfRestore)await host.getBinary(id);await host.update(items=>items.map(m=>m.id===id?{...m,deletedAt:target.dataset.pdfRemove?Date.now():0}:m));host.refresh();host.toast(target.dataset.pdfRemove?'PDF-ja u hoq. Mund ta kthesh te “PDF-të e hequra”.':'PDF-ja u rikthye.');}catch(error){host.toast(error.message,'⚠️');}finally{target.disabled=false;}
    });
    document.addEventListener('change',async event=>{
      if(!event.target.matches('[data-pdf-file]')||!accessible()||uploading)return;const input=event.target,file=input.files?.[0];input.value='';if(!file)return;
      const version=epoch,scope=host.scope(),subjectId=input.dataset.pdfFile,output=input.closest('.pdf-materials').querySelector('[data-pdf-upload-status]');uploading=true;output.textContent='Po hapet PDF-ja…';let doc=null;
      try{
        if(!/\.pdf$/i.test(file.name)||!file.size||file.size>M.MAX_BYTES)throw Error('Zgjidh një PDF deri në 12 MB.');
        const data=M.bytes(new Uint8Array(await file.arrayBuffer()));doc=await EmmaSchedulePdf.open(data.slice(),{purpose:'material'});if(doc.numPages>M.MAX_PAGES)throw Error('PDF-ja mund të ketë deri në 300 faqe.');
        const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',data))].map(b=>b.toString(16).padStart(2,'0')).join('');
        if(version!==epoch||scope!==host.scope()||!accessible())return;
        const same=(host.getState().pdfMaterials||[]).find(m=>m.subjectId===subjectId&&m.digest===digest);
        if(same){if(same.deletedAt)await host.update(items=>items.map(m=>m.id===same.id?{...m,deletedAt:0}:m));host.refresh();await open(same.id,doc);doc=null;return;}
        const item={id:uid('pdf'),subjectId,name:file.name.slice(0,180),pages:doc.numPages,size:data.length,marks:[],lastPage:1,createdAt:Date.now(),updatedAt:Date.now(),deletedAt:0,digest};
        await host.update(items=>[...items,item],[{id:item.id,bytes:data}]);if(version!==epoch||scope!==host.scope()||!accessible())return;host.refresh();await open(item.id,doc);doc=null;
      }catch(error){if(scope===host.scope()&&accessible()){output.textContent=error.message||'PDF-ja nuk u ruajt.';host.toast(error.message||'PDF-ja nuk u ruajt.','⚠️');}}finally{uploading=false;await doc?.destroy().catch(()=>{});}
    });
    return {panel,refreshPanels,orphans:()=>panel('',true),open,close,guard(){if(session&&!accessible())close(true);},reset(){epoch++;uploading=false;close(true);},async validateFiles(files,items){for(const file of files){const item=items.find(m=>m.id===file.id),pdf=await EmmaSchedulePdf.open(file.bytes.slice(),{purpose:'material'});try{if(pdf.numPages!==item?.pages)throw Error('Faqet e PDF-së në kopje nuk përputhen.');if(item.digest){const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',file.bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');if(digest!==item.digest)throw Error('PDF-ja në kopje është ndryshuar ose dëmtuar.');}}finally{await pdf.destroy();}}}};
  }
  root.EmmaPDFNotes={create};
})(globalThis);
