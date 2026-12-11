function snapshot(store, view, now = Date.now()) {
  const cycles = store.cycles.map(cycle => ({
    ...cycle,
    alarm: cycle.readyAt > 0 && cycle.readyAt <= now && !cycle.acknowledged,
  }));
  const people = store.people.map(person => ({
    ...person,
    tasks: person.tasks.concat(cycles
      .filter(cycle => cycle.participants[cycle.turn] === person.id && cycle.readyAt <= now)
      .map(cycle => ({ id: cycle.id, title: cycle.title, done: false, rotating: true, round: cycle.round }))),
  }));
  if (view === 'tv') {
    return {
      people,
      upcoming: cycles.filter(cycle => cycle.readyAt > now).map(cycle => ({
        title: cycle.title, readyAt: cycle.readyAt,
        name: people.find(person => person.id === cycle.participants[cycle.turn])?.name,
      })),
      alarms: cycles.filter(cycle => cycle.alarm).map(cycle => ({
        id: cycle.id, round: cycle.round, title: cycle.title,
        name: people.find(person => person.id === cycle.participants[cycle.turn])?.name,
      })),
    };
  }
  return { people, cycles, presets: store.presets, scores: Object.values(store.scores) };
}

function openStore(raw) {
  if (!Array.isArray(raw)) {
    raw.completionFeed ||= { id: randomUUID(), latest: 0, events: [] };
    return raw;
  }
  const store = { people: raw, presets: [], cycles: [], scores: {} };
  for (const person of raw) {
    for (const task of person.tasks) {
      if (task.done) record(store, person, task);
    }
  }
  store.completionFeed = { id: randomUUID(), latest: 0, events: [] };
  return store;
}

function record(store, person, task) {
  const entry = (store.scores[person.id] ||= { id: person.id, name: person.name, total: 0, tasks: [] });
  entry.total++;
  const item = entry.tasks.find(item => item.title === task.title);
  if (item) item.count++;
  else entry.tasks.push({ title: task.title, count: 1 });
}

function notifyCompletion(store, person, task, now) {
  const feed = store.completionFeed;
  feed.events.push({ id: ++feed.latest, name: person.name, title: task.title, completedAt: now });
  if (feed.events.length > 500) feed.events.shift();
}

function completions(store, cursor, feedId) {
  const feed = store.completionFeed;
  const events = feedId === feed.id && Number.isSafeInteger(cursor) && cursor >= 0
    ? feed.events.filter(event => event.id > cursor).slice(0, 50) : [];
  return { feedId: feed.id, latest: feed.latest, events };
}

function removePerson(store, person) {
  store.people = store.people.filter(item => item !== person);
  store.cycles = store.cycles.filter(cycle => {
    const current = cycle.participants[cycle.turn];
    const sequence = cycle.participants.slice(cycle.turn).concat(cycle.participants.slice(0, cycle.turn));
    const participants = sequence.filter(id => id !== person.id);
    if (!participants.length) return false;
    cycle.participants = participants;
    cycle.turn = 0;
    if (current === person.id) {
      cycle.round++;
      cycle.acknowledged = false;
    }
    return true;
  });
}

function change(store, view, body, now = Date.now()) {
  const person = store.people.find(item => item.id === body.personId);
  const preset = store.presets.find(item => item.id === body.presetId);
  const cycle = store.cycles.find(item => item.id === body.taskId);
  const task = person?.tasks.find(item => item.id === body.taskId);
  const name = clean(body.name, 50);
  const title = clean(body.title, 150);
  if (view === 'parents') {
    switch (body.action) {
      case 'person':
        if (!name) break;
        if (store.people.some(item => item.name === name)) return [409, 'השם כבר קיים בלוח'];
        store.people.push({ id: randomUUID(), name, tasks: [] });
        return;
      case 'removePerson':
        if (!person) break;
        removePerson(store, person);
        return;
      case 'preset':
        if (!title) break;
        if (store.presets.some(item => item.title === title)) return [409, 'הכפתור כבר קיים'];
        store.presets.push({ id: randomUUID(), title });
        return;
      case 'removePreset':
        if (!preset) break;
        store.presets = store.presets.filter(item => item !== preset);
        return;
      case 'task':
      case 'quickTask': {
        const taskTitle = body.action === 'quickTask' ? preset?.title : title;
        if (!person || !taskTitle) break;
        person.tasks.push({ id: randomUUID(), title: taskTitle, done: false });
        return;
      }
      case 'removeTask':
        if (!task) break;
        person.tasks = person.tasks.filter(item => item !== task);
        return;
      case 'cycle': {
        const { participants, minutes } = body;
        if (!title || !Array.isArray(participants) || participants.length < 2
            || new Set(participants).size !== participants.length
            || !participants.every(id => store.people.some(item => item.id === id))
            || !Number.isInteger(minutes) || minutes < 1 || minutes > 525600) break;
        store.cycles.push({ id: randomUUID(), title, participants, minutes, turn: 0, round: 0,
          readyAt: 0, acknowledged: false });
        return;
      }
      case 'removeCycle':
        if (!cycle) break;
        store.cycles = store.cycles.filter(item => item !== cycle);
        return;
    }
  } else if (body.action === 'complete' && person) {
    if (task) {
      if (!task.done) {
        record(store, person, task);
        notifyCompletion(store, person, task, now);
      }
      task.done = true;
      return;
    }
    if (cycle && cycle.participants[cycle.turn] === person.id && cycle.readyAt <= now
        && body.round === cycle.round && (cycle.readyAt === 0 || cycle.acknowledged)) {
      record(store, person, cycle);
      notifyCompletion(store, person, cycle, now);
      cycle.turn = (cycle.turn + 1) % cycle.participants.length;
      cycle.round++;
      cycle.readyAt = now + cycle.minutes * 60000;
      cycle.acknowledged = false;
      return;
    }
  } else if (body.action === 'acknowledge' && cycle && cycle.round === body.round && cycle.readyAt > 0 && cycle.readyAt <= now) {
    cycle.acknowledged = true;
    return;
  }
  return [400, 'לא ניתן לבצע את הפעולה. הלוח יתעדכן אוטומטית.'];
}

function clean(value, max) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return trimmed.length <= max ? trimmed : '';
}

const { randomUUID } = require('node:crypto');
module.exports = { openStore, snapshot, change, completions };
