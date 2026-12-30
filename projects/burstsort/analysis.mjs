// Work on luminance samples so all algorithms can be tested without a browser.
export function fingerprint(gray) {
  if (gray.length !== 81) throw new RangeError('Expected a 9 by 9 grid');
  let bits = 0n;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const i = y * 9 + x;
      bits = (bits << 2n) | (gray[i] > gray[i + 1] ? 2n : 0n) |
        (gray[i] > gray[i + 9] ? 1n : 0n);
    }
  }
  return bits;
}

export function distance(a, b) {
  let n = 0;
  for (let different = a ^ b; different; different &= different - 1n) n++;
  return n;
}

export function focusScore(gray, width) {
  if (width < 3 || !Number.isInteger(width) || gray.length % width || gray.length < 3 * width)
    throw new RangeError('Invalid focus grid');
  let sum = 0, squared = 0, n = 0;
  for (let y = 1; y < gray.length / width - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const v = 4 * gray[i] - gray[i-1] - gray[i+1] - gray[i-width] - gray[i+width];
      sum += v;
      squared += v * v;
      n++;
    }
  }
  return Math.max(0, squared / n - (sum / n) ** 2);
}

// A Burkhard–Keller tree indexed by Hamming distance.
// One representative per identical fingerprint is sufficient for connectivity.
export class Index {
  add(bits, id) {
    const entry = {bits, id, children: new Map()};
    if (!this.root) {
      this.root = entry;
      return;
    }
    let node = this.root;
    for (;;) {
      const d = distance(bits, node.bits);
      if (d === 0) return;
      if (!node.children.has(d)) {
        node.children.set(d, entry);
        return;
      }
      node = node.children.get(d);
    }
  }

  near(bits, radius) {
    const stack = this.root ? [this.root] : [];
    const found = [];
    while (stack.length) {
      const node = stack.pop();
      const d = distance(bits, node.bits);
      if (d <= radius) found.push(node.id);
      // Triangle inequality rules out every subtree outside this interval.
      for (const [edge, child] of node.children) {
        if (Math.abs(edge - d) <= radius) stack.push(child);
      }
    }
    return found;
  }
}

export function group(frames, radius) {
  if (!Number.isInteger(radius) || radius < 0 || radius > 128)
    throw new RangeError('Invalid distance threshold');
  const parent = frames.map((_, i) => i);
  function root(i) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }
  const tree = new Index();
  frames.forEach(({bits}, i) => {
    for (const j of tree.near(bits, radius)) parent[root(j)] = i;
    tree.add(bits, i);
  });
  const sets = new Map();
  frames.forEach((frame, i) => {
    const key = root(i);
    if (!sets.has(key)) sets.set(key, []);
    sets.get(key).push(frame);
  });
  return [...sets.values()].map(items => {
    const best = items.reduce((a, b) => a.focus >= b.focus ? a : b);
    return {ids: items.map(item => item.id), best: best.id};
  });
}

export function manifest(frames, groups, chosen, radius) {
  const byId = new Map(frames.map(f => [f.id, f]));
  return {version: 1, maxDistance: radius, groups: groups.map(({ids, best}, i) => ({
    group: i + 1, suggested: best, selected: chosen[i] ?? best,
    files: ids.map(id => {
      const {name, bytes, focus, width, height} = byId.get(id);
      return {id, name, bytes, width, height, focus};
    })
  }))};
}
