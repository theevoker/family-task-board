const board = document.querySelector('#content');
const notice = document.querySelector('#notice');
const endpoint = document.body.dataset.api;
const tv = document.body.classList.contains('tv');
let state = { people: [], presets: [], cycles: [], scores: [], alarms: [] };
let people = [];
let showScores = false;
let previousFocus;
let alarmKey;
const alarmAudio = tv ? new Audio(endpoint.replace(/api$/, 'alarm.wav')) : null;
if (alarmAudio) alarmAudio.loop = true;
let selected = null;
let writing = false;
let revision = 0;

function element(tag, text, className) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  if (className) item.className = className;
  return item;
}

function button(label, key) {
  const item = element('button', label);
  item.type = 'button';
  item.dataset.key = key;
  return item;
}

async function request(options) {
  const response = await fetch(endpoint, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

async function write(data, success, focusAfter) {
  if (writing) return;
  writing = true;
  revision += 1;
  try {
    state = await request({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    people = state.people;
    notice.textContent = success;
    render(focusAfter);
  } catch (error) {
    notice.textContent = error instanceof TypeError ? 'החיבור לשרת נכשל. אפשר לנסות שוב.' : error.message;
  } finally {
    writing = false;
  }
}

function addForm(label, submitText, key, maxLength, onSubmit) {
  const form = element('form');
  const field = element('label', label);
  const input = element('input');
  input.required = true;
  input.maxLength = maxLength;
  input.dataset.key = key;
  field.append(input);
  const submit = element('button', submitText);
  form.append(field, submit);
  form.addEventListener('submit', event => {
    event.preventDefault();
    onSubmit(input.value);
  });
  return form;
}

function renderParents() {
  const add = element('section', undefined, 'panel add-person');
  add.append(addForm('שם חדש', 'הוספת שם', 'new-name', 50,
    name => write({ action: 'person', name }, 'השם נוסף ללוח', 'new-name')));
  const scoreButton = actionButton(showScores ? 'חזרה לניהול המשימות' : 'ניקוד וטבלאות מובילים',
    'scores', () => { showScores = !showScores; render('scores'); });
  board.append(scoreButton);
  if (showScores) {
    renderScores();
    return;
  }
  board.append(add, renderPresets(), renderCycles());
  if (!people.length) board.append(element('p', 'כאן יופיעו המשימות אחרי הוספת השם הראשון.', 'empty'));
  const cards = element('div', undefined, 'cards');
  for (const person of people) {
    const card = element('article', undefined, 'panel');
    const pending = person.tasks.filter(task => !task.done).length;
    card.append(element('h2', person.name), element('p', pending + ' משימות פתוחות', 'muted'));
    card.append(addForm('משימה חדשה', 'הוספת משימה', person.id, 150,
      title => write({ action: 'task', title, personId: person.id }, 'המשימה נוספה', person.id)));
    const shortcuts = element('div', undefined, 'actions');
    for (const preset of state.presets) {
      shortcuts.append(actionButton('+ ' + preset.title, person.id + preset.id, () =>
        write({ action: 'quickTask', presetId: preset.id, personId: person.id }, 'המשימה נוספה', person.id + preset.id)));
    }
    if (shortcuts.childElementCount) card.append(shortcuts);
    if (person.tasks.length) {
      const tasks = element('ul', undefined, 'tasks');
      for (const task of person.tasks) {
        const row = element('li', undefined, task.done ? 'done' : '');
        row.append(element('span', task.title), element('small', task.done ? 'הושלמה' : 'פתוחה'));
        if (!task.rotating) row.append(removeButton('הסרת משימה', 'להסיר את המשימה ״' + task.title + '״?',
          { action: 'removeTask', taskId: task.id, personId: person.id }));
        tasks.append(row);
      }
      card.append(tasks);
    }
    card.append(removeButton('הסרת משתתף', 'להסיר את ' + person.name + ' ואת המשימות האישיות שלו או שלה?',
      { action: 'removePerson', personId: person.id }));
    cards.append(card);
  }
  board.append(cards);
}

function renderTV(person) {
  if (person) {
    const back = button('חזרה ללוח', 'back');
    back.className = 'back';
    back.onclick = () => {
      selected = null;
      notice.textContent = '';
      render(person.id);
    };
    const title = element('h2', person.name);
    board.append(back, title);
    const remaining = person.tasks.filter(task => !task.done);
    if (!remaining.length) board.append(element('p', 'אין משימות פתוחות.', 'empty'));
    const list = element('ul', undefined, 'tv-tasks');
    for (const task of remaining) {
      const row = element('li');
      const item = button(task.title, task.id);
      item.append(element('span', 'סימון כבוצעה', 'task-action'));
      item.onclick = () => {
        const index = remaining.indexOf(task);
        const next = remaining[index + 1] || remaining[index - 1];
        write({ action: 'complete', personId: person.id, taskId: task.id, round: task.round }, 'המשימה סומנה כבוצעה', next ? next.id : 'back');
      };
      row.append(item);
      list.append(row);
    }
    board.append(list);
    return;
  }

  if (!people.length) {
    board.append(element('p', 'הלוח עדיין ריק. אפשר להוסיף שמות ומשימות באתר ההורים.', 'empty'));
    return;
  }
  const table = element('table', undefined, 'panel');
  const columns = table.createTHead().insertRow();
  columns.append(element('th', 'שם'), element('th', 'משימות שנותרו'));
  for (const person of people) {
    const row = (table.tBodies[0] || table.createTBody()).insertRow();
    const pending = person.tasks.filter(task => !task.done);
    const choose = button(person.name, person.id);
    choose.onclick = () => {
      selected = person.id;
      notice.textContent = '';
      render(pending.length ? pending[0].id : 'back');
    };
    row.insertCell().append(choose);
    const summary = row.insertCell();
    summary.append(element('span', String(pending.length), 'count'));
    summary.append(element('span', pending.length ? pending.map(task => task.title).join(' · ') : 'הכול בוצע', 'summary'));
  }
  board.append(table);
}

function render(focusKey) {
  const currentKey = focusKey || document.activeElement.dataset.key;
  board.replaceChildren();
  if (tv) renderTV(people.find(person => person.id === selected));
  else renderParents();
  if (tv && state.upcoming?.length) {
    const timers = element('ul', undefined, 'tv-timers');
    for (const rotation of state.upcoming) {
      const item = element('li');
      const time = element('time');
      time.dataset.readyAt = rotation.readyAt;
      item.append(element('span', rotation.title + ' · הבא בתור: ' + rotation.name), time);
      timers.append(item);
    }
    board.append(timers);
    updateTimers();
  }
  if (tv && syncAlarm(currentKey)) return;
  if (tv || currentKey) {
    const controls = Array.from(board.querySelectorAll('[data-key]'));
    const control = controls.find(item => item.dataset.key === currentKey) || (tv && controls[0]);
    if (control) control.focus();
  }
}

if (tv) {
  document.addEventListener('keydown', event => {
    if (state.alarms.length) {
      const stop = board.querySelector('.alarm button');
      if (event.key === 'Enter' || event.key === ' ' || event.keyCode === 13) stop.click();
      event.preventDefault();
      return;
    }
    const controls = Array.from(board.querySelectorAll('button'));
    const active = controls.indexOf(document.activeElement);
    const step = { ArrowDown: 1, ArrowUp: -1, ArrowLeft: 1, ArrowRight: -1 }[event.key];
    if (step && controls.length) {
      event.preventDefault();
      controls[Math.min(controls.length - 1, Math.max(0, active < 0 ? 0 : active + step))].focus();
    }
    if ((event.key === 'Escape' || event.key === 'Backspace' || event.key === 'BrowserBack') && selected) {
      event.preventDefault();
      board.querySelector('.back').click();
    }
  });
}

async function refresh() {
  if (writing) return;
  const currentRevision = revision;
  try {
    const result = await request();
    if (writing || currentRevision !== revision) return;
    if (!tv && Array.from(board.querySelectorAll('input')).some(input => input.value)) return;
    if (!writing && (!board.hasChildNodes() || JSON.stringify(state) !== JSON.stringify(result))) {
      state = result;
      people = state.people;
      render();
    }
    if (notice.dataset.loadError) {
      notice.textContent = '';
      delete notice.dataset.loadError;
    }
  } catch {
    notice.textContent = 'לא ניתן לטעון את הלוח. מנסים שוב בעוד כמה שניות.';
    notice.dataset.loadError = 'true';
  }
}

refresh();
if (tv) setInterval(() => { updateTimers(); refresh(); }, 1000);
else {
  window.addEventListener('focus', refresh);
  const retry = setInterval(() => {
    if (!board.hasChildNodes()) refresh();
    else clearInterval(retry);
  }, 5000);
}


if (tv && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(error => {
    console.warn('Service worker registration failed:', error);
  });
}

function actionButton(label, key, onClick) {
  const item = button(label, key);
  item.onclick = onClick;
  return item;
}

function removeButton(label, question, data) {
  const key = 'remove-' + (data.taskId || data.presetId || data.personId);
  const group = element('span', undefined, 'remove-control');
  const remove = actionButton(label, key, () => {
    remove.hidden = true;
    confirmation.hidden = false;
    cancel.focus();
  });
  remove.className = 'remove';
  const confirmation = element('span', undefined, 'remove-confirmation');
  confirmation.hidden = true;
  const cancel = actionButton('ביטול', key + '-cancel', () => {
    confirmation.hidden = true;
    remove.hidden = false;
    remove.focus();
  });
  const confirm = actionButton('אישור הסרה', key + '-confirm', () => write(data, 'הפריט הוסר'));
  confirm.className = 'remove';
  confirmation.append(element('span', question), cancel, confirm);
  group.append(remove, confirmation);
  return group;
}

function renderPresets() {
  const panel = element('section', undefined, 'panel settings');
  panel.append(element('h2', 'כפתורי הוספה מהירה'));
  panel.append(addForm('שם המשימה', 'יצירת כפתור', 'preset-title', 150,
    title => write({ action: 'preset', title }, 'הכפתור נוצר', 'preset-title')));
  const items = element('ul', undefined, 'tasks');
  for (const preset of state.presets) {
    const row = element('li');
    row.append(element('span', preset.title), removeButton('הסרת כפתור',
      'להסיר את הכפתור ״' + preset.title + '״?', { action: 'removePreset', presetId: preset.id }));
    items.append(row);
  }
  panel.append(items);
  return panel;
}

function renderCycles() {
  const panel = element('section', undefined, 'panel settings');
  panel.append(element('h2', 'משימות בתורנות'));
  if (people.length >= 2) {
    const form = element('form', undefined, 'cycle-form');
    const titleLabel = element('label', 'שם המשימה');
    const title = element('input');
    title.required = true;
    title.maxLength = 150;
    titleLabel.append(title);
    const timeLabel = element('label', 'המתנה בין תורות בדקות');
    const time = element('input');
    Object.assign(time, { type: 'number', min: '1', max: '525600', step: '1', required: true, value: '30' });
    timeLabel.append(time);
    const lineup = element('fieldset');
    lineup.append(element('legend', 'בחרו משתתפים לפי סדר התורנות'));
    const sequence = [];
    for (const person of people) {
      const pick = element('label', undefined, 'choice');
      const checkbox = element('input');
      checkbox.type = 'checkbox';
      const order = element('span');
      pick.append(checkbox, element('span', person.name), order);
      checkbox.onchange = () => {
        if (checkbox.checked) sequence.push({ id: person.id, order });
        else sequence.splice(sequence.findIndex(entry => entry.id === person.id), 1);
        order.textContent = '';
        sequence.forEach((entry, index) => { entry.order.textContent = String(index + 1); });
      };
      lineup.append(pick);
    }
    form.append(titleLabel, timeLabel, lineup, element('button', 'יצירת תורנות'));
    form.onsubmit = event => {
      event.preventDefault();
      if (sequence.length < 2) {
        notice.textContent = 'בחרו לפחות שני משתתפים.';
        return;
      }
      write({ action: 'cycle', title: title.value, minutes: Number(time.value),
        participants: sequence.map(entry => entry.id) }, 'התורנות נוצרה');
    };
    panel.append(form);
  } else {
    panel.append(element('p', 'הוסיפו לפחות שני משתתפים כדי ליצור תורנות.', 'muted'));
  }
  const items = element('ul', undefined, 'tasks');
  for (const cycle of state.cycles) {
    const row = element('li');
    const details = element('div');
    const names = cycle.participants.map(id => people.find(person => person.id === id)?.name);
    details.append(element('strong', cycle.title),
      element('p', names.join(' ← '), 'muted'),
      element('p', 'בתור: ' + names[cycle.turn] + ' · ' + cycle.minutes + ' דקות בין תורות'));
    if (cycle.readyAt > Date.now()) details.append(element('p', 'התור מתחיל ב־' +
      new Intl.DateTimeFormat('he-IL', { dateStyle: 'short', timeStyle: 'short' }).format(cycle.readyAt)));
    row.append(details, removeButton('הסרת תורנות', 'להפסיק את התורנות ״' + cycle.title + '״?',
      { action: 'removeCycle', taskId: cycle.id }));
    items.append(row);
  }
  panel.append(items);
  return panel;
}

function renderScores() {
  const leaders = people.map(person => ({ id: person.id, name: person.name, total: 0, tasks: [] }));
  for (const score of state.scores) {
    const current = leaders.find(person => person.id === score.id);
    if (current) Object.assign(current, score);
    else leaders.push(score);
  }
  const panels = element('div', undefined, 'cards scores');
  const countFor = (person, title) => person.tasks.find(task => task.title === title)?.count || 0;
  function ranking(title, count) {
    const panel = element('section', undefined, 'panel settings');
    panel.append(element('h2', title));
    const list = element('ol', undefined, 'ranking');
    for (const person of [...leaders].sort((a, b) => count(b) - count(a) || a.name.localeCompare(b.name, 'he'))) {
      list.append(element('li', person.name + ' · ' + count(person)));
    }
    if (!leaders.length) panel.append(element('p', 'אין עדיין משתתפים.', 'muted'));
    panel.append(list);
    panels.append(panel);
  }
  ranking('סך כל המשימות', person => person.total);
  for (const preset of state.presets) ranking(preset.title, person => countFor(person, preset.title));
  board.append(panels);
  const breakdown = element('div', undefined, 'cards');
  for (const person of leaders) {
    const panel = element('section', undefined, 'panel settings');
    panel.append(element('h2', person.name));
    const list = element('ul', undefined, 'tasks');
    for (const task of [...person.tasks].sort((a, b) => b.count - a.count)) {
      list.append(element('li', task.title + ' · ' + task.count));
    }
    if (!person.tasks.length) panel.append(element('p', 'עדיין אין משימות שבוצעו.', 'muted'));
    panel.append(list);
    breakdown.append(panel);
  }
  board.append(breakdown);
}

function syncAlarm(currentKey) {
  const alarm = state.alarms[0];
  if (!alarm) {
    alarmAudio.pause();
    alarmKey = undefined;
    return false;
  }
  const key = alarm.id + ':' + alarm.round;
  if (!alarmKey) previousFocus = currentKey;
  if (alarmKey !== key) {
    alarmKey = key;
    alarmAudio.currentTime = 0;
    alarmAudio.play().catch(() => {});
  }
  const overlay = element('aside', undefined, 'alarm');
  overlay.setAttribute('role', 'alertdialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'הגיע תורך');
  const panel = element('div', undefined, 'panel');
  panel.append(element('h2', alarm.name + ', הגיע תורך'), element('p', alarm.title));
  const stop = actionButton('אישור והשתקת הצלצול', 'alarm', () => {
    alarmAudio.pause();
    write({ action: 'acknowledge', taskId: alarm.id, round: alarm.round }, '', previousFocus)
      .then(() => { if (state.alarms[0]?.id === alarm.id) alarmAudio.play().catch(() => {}); });
  });
  panel.append(stop);
  overlay.append(panel);
  board.append(overlay);
  stop.focus();
  return true;
}

function updateTimers() {
  for (const item of board.querySelectorAll('[data-ready-at]')) {
    const seconds = Math.max(0, Math.ceil((Number(item.dataset.readyAt) - Date.now()) / 1000));
    const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
    item.textContent = parts.map(part => String(part).padStart(2, '0')).join(':');
  }
}
