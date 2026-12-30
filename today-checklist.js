// Today is a view over the existing logs. Rendering never records completion.
function todayChecklistDisclosure(name, open) {
  window.__checklistDisclosure.open[name] = open;
}
// User-confirmed feeding baseline; no watering completion was reported.
const TODAY_PET_BASELINE = {spiderFeed:'2026-12-29'};
const TODAY_PET_KEYS = ['shrimp-am','fish-am','fish-pm','fish-extra','spider-feed','spider-water'];
function todayPetDateDay(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return null;
  const d = new Date(date+'T12:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0,10)===date ? Math.floor(d.getTime()/86400000) : null;
}
function todayPetLast(key, date) {
  const prefix = 'pet-' + key + '-';
  const dates = Object.keys(laundry).filter(k => k.indexOf(prefix) === 0 && laundry[k])
    .map(k => k.slice(prefix.length)).filter(d => todayPetDateDay(d)!==null && d <= date).sort();
  if(key==='spider-feed' && TODAY_PET_BASELINE.spiderFeed<=date) dates.push(TODAY_PET_BASELINE.spiderFeed);
  return dates.sort().at(-1) || null;
}
function todayPetItem(key, label, time, date, everyTwoDays) {
  const log = 'pet-'+key+'-'+date, pending = window.__petSavePending;
  const last = todayPetLast(key, date), done = pending && pending.log===log ? pending.previousDone : !!laundry[log];
  const age = last ? todayPetDateDay(date)-todayPetDateDay(last) : null;
  if (everyTwoDays && !done && age !== null && age < 2 && !(pending && pending.log===log)) return null;
  return {key:'pet:'+key, label, time, done, notBefore:time==='Evening'?1080:0, note:everyTwoDays ? 'Every 2 days · log only after care is done.' : ''};
}
function todayPetAction(key, undo) {
  if (!TODAY_PET_KEYS.includes(key) || !window.__stateHydrated || window.__petSavePending) return;
  const log = 'pet-'+key+'-'+todayKey(), previous = laundry[log], value = !undo;
  const updates = {}; updates['laundry/'+log] = value;
  window.__petSavePending = {log, previousDone:!!previous};
  function failed() { if(previous===undefined) delete laundry[log]; else laundry[log]=previous; toast('Could not save pet care. Reconnect and try again.'); }
  try {
    const request = ST.update(updates);
    Promise.resolve(request).then(() => {laundry[log]=value;}).catch(failed).finally(() => {window.__petSavePending=false; renderAll();});
  } catch (_) { failed(); window.__petSavePending=false; }
  renderAll();
}
function todayChecklistAction(key, undo) {
  if (!window.__stateHydrated) { toast('Still loading your saved progress.'); return; }
  const date = todayKey();
  if (key.indexOf('pet:') === 0) return todayPetAction(key.slice(4), undo);
  if (key.indexOf('morning:') === 0) {
    const id = key.slice(8);
    if (!ALMANAC_MORNING.some(t => t.id === id)) return;
    if (!undo) return almanacDone(id);
    const state = almanacStepState(id), log = almanacLogKey(id, date), updates = {};
    state.status = 'active'; delete state.completedAt; delete state.snoozedUntil;
    laundry[log] = false; updates['laundry/' + log] = false;
    almanacPersist(updates); renderAll(); return;
  }
  if (key === 'vitamin') return toggleWellness('litfulo');
  if (key === 'water') return undo ? waterUndo() : waterAdd();
  if (key === 'lunch' || key === 'dinner') return toggleMeal(key);
  if (key === 'newhome') return toggleNewHomeOneThing();
  if (key === 'winddown') return toggleWindDown();
  if (key === 'movement') {
    if(!undo&&typeof starterApplies==='function'&&starterApplies(date)){starterOpen();return;}
    if (!undo) { switchTab('wellness'); return; }
    // Older records can use either key; undo the completed workout explicitly.
    const updates = {};
    ['well-workout-', 'health-workout-'].forEach(prefix => {
      laundry[prefix + date] = false; updates['laundry/' + prefix + date] = false;
    });
    ST.update(updates); renderAll();
  }
}
function todayChecklistItems(date, nowM, hc) {
  const shortNames = {bed:'Make the bed', 'outdoor-water':'Check plants due today', health:'Five minutes of mobility', breakfast:'Protein breakfast', work:'Begin paid work'};
  const plan = typeof fitnessPlanForDate==='function'?fitnessPlanForDate(date):fitnessMonth1PlanForDate(date);
  const weekend = [0,6].includes(new Date(date + 'T12:00:00').getDay());
  const morning = almanacRoutineTasks(hc).filter(t => !['workout','warmup','outdoor-water'].includes(t.id)).map(t => ({
    key:'morning:' + t.id, label:shortNames[t.id] || t.label, note:t.detail,
    done:almanacRoutineDone(t.id), morning:true,
    locked:t.id === 'work' && nowM < 480 || t.id === 'outdoor-water' && !wateringStateLoaded,
    time:t.id === 'work' ? '8 AM' : '',
  }));
  morning.push(...[
    todayPetItem('shrimp-am','Feed shrimp aquariums','Morning',date),
    todayPetItem('fish-am','Feed fish · first feed','Morning',date),
  ]);
  const items = [
    {key:'vitamin', label:'Vitamins + Litfulo', note:'With breakfast · your morning lineup', done:!!laundry['well-litfulo-' + date]},
    {key:'water', label:'Water', done:waterCount() >= waterGoal(), water:true},
    {key:'lunch', label:'Protein lunch', note:'Something easy counts.', time:'Noon', done:!!laundry['meal-lunch-' + date]},
    {key:'newhome', label:'Make one spot feel like home', note:'One box, shelf, or surface. Then stop.', time:'10–15 min', done:!!laundry['newhome-one-' + date]},
  ];
  if (plan.type === 'strength') items.push({key:'movement', label:plan.title, note:'Open the guided workout in Health. Viewing does not mark it done.', time:weekend ? 'After waking' : '7 AM', done:hc.workoutDone, plan:plan});
  items.push(...[
    todayPetItem('spider-feed','Feed spiders','Every 2 days',date,true),
    todayPetItem('spider-water','Water spiders','Every 2 days',date,true),
    todayPetItem('fish-pm','Feed fish · second feed','Evening',date),
  ].filter(Boolean));
  items.push(
    {key:'dinner', label:'Dinner', note:'Keep it easy. Feed yourself well.', time:'7 PM', done:!!laundry['meal-dinner-' + date]},
    {key:'winddown', label:'Phone in the other room', note:'Evening wind-down · reading, then lights out', time:'10 PM', done:windDownDone()},
  );
  return {morning:morning, items:items};
}
function todayChecklistRow(item, next, disclosures) {
  const e = almanacEsc, ready = !!window.__stateHydrated && !item.locked;
  const clearing = item.mode === 'celebrate';
  const label = e(item.label), action = "todayChecklistAction('" + item.key + "',false)";
  let html = '<div class="td-item' + (next ? ' td-next' : '') + (clearing ? ' td-clearing' : '') + '" data-task="' + item.key + '">';
  html += '<button type="button" class="td-check" aria-label="' + (item.plan?'Open workout: ':'Complete: ') + label + '" onclick="' + action + '"' + (!ready || clearing || item.key.indexOf('pet:')===0 && window.__petSavePending ? ' disabled' : '') + '><span>' + (clearing ? '✓' : item.plan ? '↗' : '') + '</span></button>';
  html += '<div class="td-copy"><div class="td-label">' + label + (next ? '<span class="td-next-tag">Next</span>' : '') + '</div>';
  if (item.note && (!item.morning || next || item.locked)) html += '<div class="td-note">' + e(item.locked && item.key === 'morning:work' ? 'Available at 8 AM. Work preparation is paid time.' : item.note) + '</div>';
  if (item.plan) html += '<button type="button" class="sg-stretch-link" onclick="todayChecklistAction(\'movement\',false)">Open workout in Health</button>';
  html += '</div>' + (item.time ? '<span class="td-time">' + e(item.time) + '</span>' : '') + '</div>';
  return html;
}
function todayChecklistWater(item) {
  const count = waterCount(), goal = waterGoal(), step = waterServing(), clearing = item.mode === 'celebrate';
  const pct = Math.min(100, Math.round(count / goal * 100)), disabled = !window.__stateHydrated || clearing;
  return '<div class="td-water' + (clearing ? ' td-clearing' : '') + '" data-task="water"><div class="td-water-top"><span class="td-water-icon">💧</span><div class="td-copy"><div class="td-label">' + (clearing ? 'Water goal reached' : 'Water') + '</div><div class="td-note">' + count + ' / ' + goal + ' bottles · 32 oz each</div></div><button class="td-water-add" type="button" onclick="todayChecklistAction(\'water\',false)"' + (disabled ? ' disabled' : '') + '>+' + step + ' bottle' + (step === 1 ? '' : 's') + '</button></div><div class="td-water-track" role="progressbar" aria-label="Daily water goal" aria-valuemin="0" aria-valuemax="' + goal + '" aria-valuenow="' + Math.min(count,goal) + '"><span style="width:' + pct + '%"></span></div><div class="td-water-tools"><button type="button" onclick="todayChecklistAction(\'water\',true)"' + (count <= 0 || disabled ? ' disabled' : '') + '>Undo ' + Math.min(step,count) + '</button><button type="button" onclick="waterSetGoal()">Goal: ' + goal + '</button><button type="button" onclick="waterSetServing()">Per tap: ' + step + '</button></div></div>';
}
function openTodayWatering() {
  // The reminder counts every pot, even if the last Plants visit was filtered.
  gardenPlantFilter = 'all';
  gardenSub = 'watering';
  switchTab('garden');
  document.getElementById('subtabs').scrollIntoView({block:'start'});
}
function todayPlantWateringHtml(date) {
  const icon = `<svg class="td-plant-art" aria-hidden="true" viewBox="0 0 52 52" fill="none">
    <path d="M25 44C12 44 5 37 4 23c13-.5 23 6 21 21Z" fill="#69bd98"/>
    <path d="M26 41C24 25 34 18 49 17c-2 15-9 25-23 24Z" fill="#a2e5b3"/>
    <path d="M26 47C26 37 34 30 43 23M26 46C23 38 16 32 9 28" stroke="#29665b" stroke-width="2" stroke-linecap="round"/>
    <path d="M21 3c-2 5-8 10-8 15a8 8 0 0 0 16 0c0-5-6-10-8-15Z" fill="#89dded"/>
    <path d="M17 17q-1 3 2 5" stroke="#defbff" stroke-width="2.2" stroke-linecap="round"/>
    <path d="m38 4 1.3 4.7L44 10l-4.7 1.3L38 16l-1.3-4.7L32 10l4.7-1.3Z" fill="#f5dca3"/>
  </svg>`;
  if (!wateringStateLoaded) {
    const error = typeof wateringStateError !== 'undefined' && wateringStateError;
    return `<aside class="td-plants" role="status"><div class="td-plant-link">${icon}
      <span class="td-copy"><span class="td-label">Plant watering</span>
      <span class="td-plant-preview">${error ? 'History unavailable. Reconnect to check what’s due.' : 'Loading watering history…'}</span></span>
    </div></aside>`;
  }
  const due = plantsDueOn(date);
  const names = due.slice(0, 2).map(p => {
    const name = due.length > 2 ? p.name.split(/ [—·] /)[0] : p.name;
    return almanacEsc(name) + (p.plantType === 'sundew_provisional' ? ' (pure-water tray top-up)' : '');
  });
  const preview = names.join(' · ') + (due.length > names.length ? ' + ' + (due.length - names.length) + ' more' : '');
  return `<aside class="td-plants"${due.length ? ' data-plant-watering-due' : ''}>
    <button type="button" class="td-plant-link" onclick="openTodayWatering()"
      aria-label="Plant watering · ${due.length ? due.length + ' due' : 'All caught up'} · Open watering reminders" aria-describedby="td-plant-preview">
      ${icon}
      <span class="td-copy">
        <span class="td-plant-heading"><span class="td-label">Plant watering</span>${due.length ? '<span class="td-plant-count">' + due.length + ' due</span>' : ''}</span>
        <span class="td-plant-preview" id="td-plant-preview">${preview || 'All caught up for today'}</span>
      </span>
      <svg class="td-plant-arrow" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
    </button>
  </aside>`;
}
function renderTodayChecklist() {
  const el = document.getElementById('view-today'); if (!el) return;
  const date = todayKey(), now = new Date(), nowM = now.getHours()*60 + now.getMinutes(), day = new Date(date + 'T12:00:00');
  const hc = healthCoachState(date, nowM, day.getDay()), model = todayChecklistItems(date, nowM, hc);
  if (!window.__checklistDisclosure || window.__checklistDisclosure.date !== date) window.__checklistDisclosure = {date:date, open:{morning:true, shopping:false, workout:false, done:false}};
  const disclosures = window.__checklistDisclosure.open, all = model.morning.concat(model.items);
  all.forEach(item => {
    const state = todaySectionState('checklist:' + item.key, item.done); item.mode = state.mode;
    if (state.entered && !window.__petSavePending) todayAnnounce(item.label + ' complete. One less thing.');
  });
  const done = all.filter(x => x.done), activeMorning = model.morning.filter(x => x.mode !== 'hidden');
  const nextMorning = model.morning.find(x => !x.done && !x.locked);
  let next = nowM < 720 && nextMorning ? nextMorning : model.items.find(x => !x.done && nowM >= (x.notBefore||0) && x.key !== 'water' && (x.key !== 'dinner' || nowM >= 1080) && (x.key !== 'winddown' || nowM >= 1260) && (x.key !== 'movement' || nowM >= 420));
  if (!next) next = nextMorning;
  const progress = Math.round(done.length / all.length * 100), remaining = all.length - done.length;
  const subtitle = !window.__stateHydrated ? 'Loading your saved progress…' : remaining === 0 ? 'Your list is clear. Enjoy your evening.' : done.length === 0 ? 'Start small. Every check makes room.' : done.length + ' little wins. Keep the good feeling going.';
  let html = '<div class="td-page"><header class="td-header"><div class="td-eyebrow">' + day.toLocaleDateString('en-US',{weekday:'long',month:'short',day:'numeric'}) + ' · ' + ([0,6].includes(day.getDay()) ? 'Your own pace' : 'Workday') + '</div><div class="td-title-line"><h2>A little more done.</h2><span class="td-score">' + (window.__stateHydrated ? done.length + '<small> / ' + all.length + '</small>' : '…') + '</span></div><p>' + subtitle + '</p><div class="td-progress" role="progressbar" aria-label="Daily checklist" aria-valuemin="0" aria-valuemax="' + all.length + '" aria-valuenow="' + done.length + '"><span style="width:' + progress + '%"></span></div></header><section class="td-list" aria-label="Daily checklist">';
  if (activeMorning.length) {
    const morningCount = model.morning.filter(x => x.done).length;
    html += '<details class="td-morning"' + (disclosures.morning ? ' open' : '') + ' ontoggle="todayChecklistDisclosure(\'morning\',this.open)"><summary><span class="td-morning-icon">☀</span><span class="td-copy"><span class="td-label">Morning routine</span><span class="td-note">' + morningCount + ' of ' + model.morning.length + ' steps' + (nextMorning ? ' · ' + almanacEsc(nextMorning.label) : '') + '</span></span><span class="td-chevron">⌄</span></summary><div class="td-morning-steps">' + activeMorning.map(x => todayChecklistRow(x, next === x, disclosures)).join('') + '</div></details>';
  }
  html += todayPlantWateringHtml(date);
  model.items.filter(x => x.mode !== 'hidden').forEach(item => { html += item.water ? todayChecklistWater(item) : todayChecklistRow(item, next === item, disclosures); });
  if (!remaining && !all.some(x => x.mode === 'celebrate')) html += '<div class="td-clear"><span>✓</span><strong>Look at that breathing room.</strong><p>You showed up for yourself today.</p></div>';
  html += '</section>';
  const extraDone = !!laundry['pet-fish-extra-'+date];
  html += '<details class="td-shopping"><summary>Fish · optional third feed'+(extraDone?' ✓':'')+'</summary><p class="td-note">Optional, not a daily goal. Use the established portions for your tanks.</p><button type="button" class="water-btn" onclick="todayChecklistAction(\'pet:fish-extra\','+extraDone+')"'+(!window.__stateHydrated||window.__petSavePending?' disabled':'')+'>'+(extraDone?'Undo third feed':'Log third feed')+'</button></details>';
  if (!all.some(x=>x.key==='movement')) html += '<aside class="td-shopping"><div class="td-label">Workout &amp; stretches</div><p class="td-note">Recovery day · the guide is in Health.</p><button type="button" class="water-btn" onclick="starterOpen()">Open Health</button></aside>';
  const cleared = done.filter(x => x.mode === 'hidden');
  if (cleared.length) html += '<details class="td-done"' + (disclosures.done ? ' open' : '') + ' ontoggle="todayChecklistDisclosure(\'done\',this.open)"><summary><span>✓ Done today</span><span>' + cleared.length + ' <span class="td-chevron">⌄</span></span></summary>' + cleared.map(x => '<div class="td-done-row"><span>✓</span><span>' + almanacEsc(x.label) + '</span><button type="button" onclick="todayChecklistAction(\'' + x.key + '\',true)">Undo</button>' + (x.key==='movement'&&typeof starterApplies==='function'&&starterApplies(date)?'<button class="sg-stretch-link" type="button" onclick="starterOpenStretches()">Stretches</button>'+(typeof starterOpen==='function'?'<button class="sg-stretch-link" type="button" onclick="starterOpen()">View workout</button>':''):'') + (x.water ? '<button type="button" onclick="todayChecklistAction(\'water\',false)">+' + waterServing() + '</button>' : '') + '</div>').join('') + '</details>';
  const products = beautyItems(), needed = products.filter(x => !beautyPurchased[x.id]).length;
  html += '<details class="td-shopping"' + (disclosures.shopping ? ' open' : '') + ' ontoggle="todayChecklistDisclosure(\'shopping\',this.open)"><summary><span class="td-shopping-icon">✦</span><span class="td-copy"><span class="td-label">Beauty products to buy</span><span class="td-note">' + needed + ' on your list · whenever you shop</span></span><span class="td-chevron">⌄</span></summary>' + beautyShoppingTodayHtml() + '</details></div>';
  el.innerHTML = html;
}
