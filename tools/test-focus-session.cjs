/* Focus timer rules: pause, adjust, early end and a session that ends while the app is closed. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),source=fs.readFileSync(path.join(root,'index.html'),'utf8');
const script=[...source.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('  bootstrapApp();')).replace('  bootstrapApp();','  save=async()=>{};bloomToast=()=>{};playSound=()=>{};triggerBloomBurst=()=>{};globalThis.api={focus,blankState,toggleFocus,adjustFocus,endFocusSession,hydrateFocusSession,tickFocus,persistFocusSession,setState:s=>state=s};');
let clock=new Date(2026,11,23,10,0).getTime();
class FakeDate extends Date{constructor(...args){super(...(args.length?args:[clock]));}static now(){return clock;}}
const context={EmmaPDFNotesModel:require('../pdf-notes-model'),EmmaLifeTools:require('../life-tools'),EmmaSpaceModel:require('../space-model'),EmmaJournalEditor:require('../journal-editor'),EmmaAuthService:require('../auth-service'),document:{addEventListener(){},getElementById(){return null;},querySelector(){return null;},querySelectorAll(){return[];}},window:{addEventListener(){}},localStorage:{getItem(){return null;},setItem(){}},location:{hash:'#study'},console,Date:FakeDate,TextEncoder,setTimeout,clearTimeout,setInterval:()=>1,clearInterval(){}};
vm.runInNewContext(script,context);
const {api}=context,{focus}=api,state=api.blankState();state.focusRecords=[];api.setState(state);
const pass=minutes=>{clock+=minutes*60000;};
focus.minutes=25;focus.seconds=1500;api.toggleFocus();assert(focus.active);
pass(20);api.tickFocus();assert.equal(focus.seconds,300,'Wall-clock time counts even when ticks were throttled');
api.adjustFocus(5);assert.equal(focus.minutes,30);assert.equal(focus.seconds,600);
api.toggleFocus();assert(!focus.active);assert(state.focusSession,'A paused session stays available');
pass(60);api.toggleFocus();assert.equal(focus.seconds,600,'Paused time is not studied time');
assert.equal(api.endFocusSession(),20);assert.equal(state.focusRecords.at(-1).minutes,20,'Adjusting the timer must not lose studied minutes');assert.equal(state.focusSession,null);
focus.minutes=25;focus.seconds=1500;api.toggleFocus();pass(25);api.tickFocus();assert.equal(state.focusRecords.at(-1).minutes,25);assert.equal(state.focusRecords.length,2);
state.focusSession={active:true,minutes:45,seconds:0,subjectId:'sub-1',endAt:clock-1000};api.hydrateFocusSession();
assert.equal(state.focusRecords.at(-1).minutes,45,'A session finished while closed keeps its minutes');assert.equal(state.focusRecords.at(-1).subjectId,'sub-1');assert.equal(state.focusSession,null);assert(!focus.active);
console.log('PASS: focus pause/resume, adjustment, early end, natural end and recovery after closing');
