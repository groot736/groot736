import {manifest} from './analysis.mjs';
import {samples} from './samples.mjs';

const el = id => document.getElementById(id);
const initial = el('summary').textContent;
let worker, frames = [], groups = [], chosen = [], skipped = [], busy = false;
let radius = Number(el('radius').value);

function lock(value) {
  busy = value;
  for (const id of ['radius', 'example', 'import', 'browse', 'reset']) el(id).disabled = value;
  el('export').disabled = value || !groups.length;
  el('gallery').inert = value;
}

function clear() {
  worker?.terminate();
  for (const frame of frames) URL.revokeObjectURL(frame.url);
  frames = [];
  skipped = [];
  groups = [];
  chosen = [];
  el('gallery').replaceChildren();
  el('drop').hidden = false;
  el('settings').hidden = true;
  el('summary').textContent = initial;
  el('info').textContent = '';
  el('files').value = '';
  lock(false);
}

function draw() {
  const byId = new Map(frames.map(f => [f.id, f]));
  const gallery = el('gallery');
  gallery.replaceChildren();
  el('summary').textContent = frames.length + ' photos  /  ' + groups.length +
    (groups.length === 1 ? ' group  /  ' : ' groups  /  ') + groups.length +
    (groups.length === 1 ? ' pick' : ' picks');
  groups.forEach(({ids, best}, index) => {
    const row = document.createElement('article');
    const label = document.createElement('div');
    label.className = 'label';
    const title = document.createElement('h2');
    title.textContent = 'Group ' + String(index + 1).padStart(2, '0');
    const size = document.createElement('span');
    size.textContent = ids.length + (ids.length === 1 ? ' frame' : ' frames');
    label.append(title, size);
    const strip = document.createElement('div');
    strip.className = 'strip';
    row.append(label, strip);
    gallery.append(row);
    const buttons = [];
    function choose(id) {
      chosen[index] = id;
      buttons.forEach((button, j) => {
        const selected = ids[j] === id;
        button.setAttribute('aria-pressed', String(selected));
        button.querySelector('.tag').textContent = selected ? '✓ Pick' : 'Pick';
      });
    }
    for (const id of ids) {
      const frame = byId.get(id);
      const button = document.createElement('button');
      button.className = 'frame';
      button.innerHTML = '<img alt="" loading="lazy"><span class="tag"></span><span class="caption"><b></b><span></span></span>';
      button.querySelector('img').src = frame.url;
      button.querySelector('b').textContent = frame.name;
      button.querySelector('.caption span').textContent = 'Focus ' + frame.focus;
      button.title = frame.name + ' · ' + frame.width + ' × ' + frame.height +
        (id === best ? ' · Highest focus score' : '');
      button.setAttribute('aria-label', 'Choose ' + frame.name + ', focus ' + frame.focus);
      button.onclick = () => choose(id);
      buttons.push(button);
      strip.append(button);
    }
    choose(chosen[index] ?? best);
  });
}

function finish(message) {
  clear();
  el('info').textContent = message;
}

function load(files) {
  if (!files.length || busy) return;
  if (files.length > 300) {
    el('info').textContent = 'Choose up to 300 photos per set.';
    return;
  }
  clear();
  lock(true);
  el('drop').hidden = true;
  el('settings').hidden = false;
  el('info').textContent = 'Reading photos…';
  worker = new Worker('./worker.mjs', {type: 'module'});
  worker.onerror = () => finish('Processing stopped. Try a smaller set in a modern browser.');
  worker.onmessage = ({data}) => {
    if (data.groups) {
      if (!frames.length) {
        finish('No readable images. Try JPEG, PNG or WebP files up to 32 MiB each.');
        return;
      }
      groups = data.groups;
      radius = data.radius;
      chosen = [];
      el('info').textContent = skipped.length ? 'Skipped ' + skipped.length + ' unreadable or unsupported files.' : '';
      draw();
      lock(false);
    } else {
      if (data.frame) {
        const {thumb, ...meta} = data.frame;
        frames.push({...meta, url: URL.createObjectURL(thumb)});
      } else skipped.push(data.skipped);
      el('info').textContent = 'Analyzing ' + (frames.length + skipped.length) + ' of ' + files.length + '…';
    }
  };
  worker.postMessage({files, radius: Number(el('radius').value)});
}

el('example').onclick = async () => {
  lock(true);
  try {
    const files = await samples();
    lock(false);
    load(files);
  } catch {
    finish('Could not create the sample set.');
  }
};
el('import').onclick = el('browse').onclick = () => el('files').click();
el('files').onchange = e => load([...e.target.files]);
el('clear').onclick = clear;
el('reset').onclick = () => { chosen = []; draw(); };
el('radius').oninput = e => { el('value').textContent = e.target.value + ' bits'; };
el('radius').onchange = e => {
  if (!frames.length || busy) return;
  lock(true);
  worker.postMessage({radius: Number(e.target.value)});
};
el('export').onclick = () => {
  const output = manifest(frames, groups, chosen, radius);
  const url = URL.createObjectURL(new Blob([JSON.stringify(output, null, 2)], {type:'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'burstsort-picks.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
};
window.addEventListener('dragover', event => event.preventDefault());
window.addEventListener('drop', event => {
  event.preventDefault();
  load([...event.dataTransfer.files]);
});
if (!window.Worker || !window.OffscreenCanvas || !window.createImageBitmap) {
  lock(true);
  el('info').textContent = 'Your browser needs Web Workers, OffscreenCanvas and ImageBitmap to review photos.';
}
