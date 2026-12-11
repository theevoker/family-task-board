const board = document.querySelector('#content');
const notice = document.querySelector('#notice');
const endpoint = document.body.dataset.api;
const tv = document.body.classList.contains('tv');
let people = [];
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
    people = await request({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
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
  board.append(add);
  if (!people.length) board.append(element('p', 'כאן יופיעו המשימות אחרי הוספת השם הראשון.', 'empty'));
  const cards = element('div', undefined, 'cards');
  for (const person of people) {
    const card = element('article', undefined, 'panel');
    const pending = person.tasks.filter(task => !task.done).length;
    card.append(element('h2', person.name), element('p', pending + ' משימות פתוחות', 'muted'));
    card.append(addForm('משימה חדשה', 'הוספת משימה', person.id, 150,
      title => write({ action: 'task', title, personId: person.id }, 'המשימה נוספה', person.id)));
    if (person.tasks.length) {
      const tasks = element('ul', undefined, 'tasks');
      for (const task of person.tasks) {
        const row = element('li', undefined, task.done ? 'done' : '');
        row.append(element('span', task.title), element('small', task.done ? 'הושלמה' : 'פתוחה'));
        tasks.append(row);
      }
      card.append(tasks);
    }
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
        write({ action: 'complete', personId: person.id, taskId: task.id }, 'המשימה סומנה כבוצעה', next ? next.id : 'back');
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
  if (tv || currentKey) {
    const controls = Array.from(board.querySelectorAll('[data-key]'));
    const control = controls.find(item => item.dataset.key === currentKey) || (tv && controls[0]);
    if (control) control.focus();
  }
}

if (tv) {
  document.addEventListener('keydown', event => {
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
    if (!writing && (!board.hasChildNodes() || JSON.stringify(people) !== JSON.stringify(result))) {
      people = result;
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
if (tv) setInterval(refresh, 5000);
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
