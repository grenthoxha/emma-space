(function(root) {
  'use strict';
  const dayKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  const days = values => Array.isArray(values) ? [...new Set(values.filter(v=>Number.isInteger(v)&&v>=0&&v<=6))] : [1,2,3,4,5,6,0];
  const schedule = (value={}) => ({period:['morning','afternoon','evening'].includes(value.period)?value.period:'morning',days:days(value.days),label:typeof value.label==='string'?value.label.slice(0,180):''});
  function rollover(state,key=dayKey()) {
    if (!state.routineDate) {state.routineDate=key;return false;}
    if (state.routineDate===key) return false;
    state.routineHistory ||= {};
    state.routineHistory[state.routineDate]={completed:[...state.completed],customDone:[...state.customRoutineDone]};
    state.completed=[];state.customRoutineDone=[];state.routineDate=key;return true;
  }
  function home(state,key=dayKey()) {
    const all=[...state.studyTasks.filter(t=>t.dueDate===key).map(t=>({...t,key:'study:'+t.id,text:t.title,source:'study'})),...state.priorities.filter(t=>t.date===key).map(t=>({...t,key:'priority:'+t.id,source:'priority'}))];
    const keys=state.homePrioritySelection?.[key] || all.slice(0,3).map(t=>t.key);
    return {all,selected:keys.map(k=>all.find(t=>t.key===k)).filter(Boolean).slice(0,3)};
  }
  // Earliest first; tasks without a date or hour come after those that have one.
  const taskOrder = task => (task.dueDate||'9999-12-31')+'T'+(task.dueTime||'99:99');
  const sortTasks = tasks => [...(tasks||[])].sort((a,b)=>taskOrder(a).localeCompare(taskOrder(b)));
  // An exam counts as upcoming until six hours after it starts, or while it has no valid date.
  const EXAM_WINDOW = 6*3600000;
  function examUpcoming(exam,now=new Date()) {
    const start=new Date(exam.dateTime||NaN).getTime();
    return Number.isNaN(start) || start+EXAM_WINDOW>now.getTime();
  }
  function splitExams(exams,now=new Date()) {
    const time=exam=>new Date(exam.dateTime||NaN).getTime()||Infinity;
    const sorted=[...(exams||[])].sort((a,b)=>time(a)===time(b)?0:time(a)-time(b));
    return {upcoming:sorted.filter(e=>!e.completed&&examUpcoming(e,now)),past:sorted.filter(e=>e.completed||!examUpcoming(e,now)).reverse()};
  }
  // Calendar days, so an exam tomorrow at 09:00 is "tomorrow" at any hour today.
  function examCountdown(date,now=new Date()) {
    const diff=date.getTime()-now.getTime();
    if (diff<=-EXAM_WINDOW) return {text:'Përfundoi',status:'done',hoursLeft:-1};
    if (diff<=0) return {text:'Po mbahet',status:'urgent',hoursLeft:0};
    const noon=value=>new Date(value.getFullYear(),value.getMonth(),value.getDate(),12).getTime();
    const days=Math.round((noon(date)-noon(now))/86400000),hoursLeft=Math.floor(diff/3600000);
    const clock=String(date.getHours()).padStart(2,'0')+':'+String(date.getMinutes()).padStart(2,'0');
    if (days===0) return {text:hoursLeft?`Sot, pas ${hoursLeft} orësh`:`Edhe ${Math.max(1,Math.ceil(diff/60000))} min`,status:'urgent',hoursLeft};
    if (days===1) return {text:`Nesër, ${clock}`,status:'urgent',hoursLeft};
    return {text:`Edhe ${days} ditë`,status:days<=3?'soon':'normal',hoursLeft};
  }
  const dueCards = (state,key=dayKey()) => (state.flashcards||[]).filter(c=>(!c.dueDate||c.dueDate<=key)&&(state.subjects||[]).some(s=>s.id===c.subjectId));
  // What needs attention on the home screen: late tasks, an exam within a week, cards to review.
  function agenda(state,now=new Date()) {
    const key=dayKey(now),week=new Date(now);week.setDate(week.getDate()+7);
    return {
      overdue:(state.studyTasks||[]).filter(t=>!t.completed&&t.dueDate&&t.dueDate<key).length,
      exam:splitExams(state.exams,now).upcoming.find(e=>new Date(e.dateTime)<=week)||null,
      cards:dueCards(state,key).length
    };
  }
  const api={dayKey,days,schedule,rollover,home,sortTasks,examUpcoming,splitExams,examCountdown,dueCards,agenda};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.EmmaSpaceModel=api;
})(globalThis);
