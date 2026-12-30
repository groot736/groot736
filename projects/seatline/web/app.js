'use strict';
const el = id => document.getElementById(id);
const chosen = new Set();
const buttons = new Map();
let token = sessionStorage.getItem('seatline');
let state, receivedAt, pending = false, generation = 0;

function saveToken(value) {
  token = value;
  if (value) sessionStorage.setItem('seatline', value);
  else sessionStorage.removeItem('seatline');
}

async function request(action, data) {
  const headers = token ? {'X-Reservation': token} : {};
  const options = {headers, signal: AbortSignal.timeout(8000)};
  if (data) {
    headers['Content-Type'] = 'application/json';
    Object.assign(options, {method: 'POST', body: JSON.stringify(data)});
  }
  const response = await fetch('/api/' + action, options);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error);
  return body;
}

function toggle(seat) {
  if (chosen.has(seat)) chosen.delete(seat);
  else if (chosen.size < state.limit) chosen.add(seat);
  else {
    el('notice').textContent = 'You can hold up to four seats.';
    return;
  }
  el('notice').textContent = '';
  draw();
}

function draw() {
  if (!state) return;
  const mine = state.mine;
  const held = mine?.status === 'held', booked = mine?.status === 'booked';
  const picks = mine ? mine.seats : [...chosen].sort();
  let free = 0;
  for (const [seat, status] of Object.entries(state.seats)) {
    if (!buttons.has(seat)) {
      const button = document.createElement('button');
      button.textContent = seat;
      button.onclick = () => toggle(seat);
      buttons.set(seat, button);
      el('grid').append(button);
    }
    const button = buttons.get(seat);
    const selected = picks.includes(seat);
    if (status === 'free') free++;
    button.className = selected ? 'mine' : status;
    button.disabled = pending || Boolean(mine) || status !== 'free';
    button.setAttribute('aria-pressed', String(selected));
    button.setAttribute('aria-label', seat + ' ' + (selected ? 'yours' : status));
  }
  el('count').textContent = free + ' available';
  el('step').textContent = booked ? '03 / Confirmed' : held ? '02 / On hold' : '01 / Selection';
  el('heading').textContent = booked ? 'You’re booked' : held ? 'Seats reserved' : 'Choose seats';
  el('details').textContent = booked ? 'Save this booking reference.' :
    held ? 'Confirm before your hold expires.' : 'Pick up to four seats. Your hold lasts two minutes.';
  el('picks').replaceChildren(...picks.map(seat => {
    const chip = document.createElement('span');
    chip.textContent = seat;
    return chip;
  }));
  el('total').textContent = picks.length + (picks.length === 1 ? ' seat' : ' seats');
  el('clock').textContent = booked ? mine.reference : '';
  el('primary').textContent = booked ? 'New booking' : held ? 'Confirm booking' : 'Hold seats';
  el('primary').disabled = pending || !picks.length;
  el('release').hidden = !held;
  el('release').disabled = pending;
  tick();
}

function tick() {
  if (state?.mine?.status !== 'held') return;
  const elapsed = Math.floor((performance.now() - receivedAt) / 1000);
  const seconds = Math.max(0, state.mine.expires - state.now - elapsed);
  el('clock').textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + ' left';
  if (!seconds) el('primary').disabled = true;
}

async function sync() {
  const id = ++generation;
  try {
    const result = await request('seats');
    if (id !== generation) return;
    state = result;
    receivedAt = performance.now();
    if (state.mine?.status === 'expired' || state.mine?.status === 'released') {
      el('notice').textContent = state.mine.status === 'expired' ? 'Hold expired. Choose again.' : 'Hold released.';
      state.mine = null;
      chosen.clear();
    }
    if (state.mine) chosen.clear();
    else saveToken(null);
    for (const seat of chosen) {
      if (state.seats[seat] !== 'free') {
        chosen.delete(seat);
        el('notice').textContent = 'Availability changed. Check your selection.';
      }
    }
    el('sync').textContent = 'Live seat map';
    el('sync').className = 'live';
    draw();
  } catch {
    if (id !== generation) return;
    el('sync').textContent = 'Offline · retrying';
    el('sync').className = '';
    el('primary').disabled = el('release').disabled = true;
    for (const button of buttons.values()) button.disabled = true;
  }
}

async function submit(action) {
  if (pending) return;
  pending = true;
  ++generation;
  el('notice').textContent = '';
  draw();
  try {
    if (action === 'new') saveToken(null);
    else {
      if (action === 'hold' && !token) saveToken(crypto.randomUUID().replaceAll('-', ''));
      await request(action, action === 'hold' ? {seats: [...chosen]} : {});
    }
  } catch (error) {
    el('notice').textContent = error.message;
  } finally {
    await sync();
    pending = false;
    if (el('sync').className === 'live') draw();
  }
}
el('primary').onclick = () => submit(!state.mine ? 'hold' : state.mine.status === 'held' ? 'confirm' : 'new');
el('release').onclick = () => submit('release');
setInterval(tick, 250);
let refreshing = false;
setInterval(async () => {
  if (!pending && !refreshing && !document.hidden) {
    refreshing = true;
    await sync();
    refreshing = false;
  }
}, 2000);
sync();
