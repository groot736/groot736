import {fingerprint, focusScore, group} from './analysis.mjs';

let frames = [];

function samples(image, size) {
  const ctx = new OffscreenCanvas(size, size).getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, size, size);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, size, size);
  const {data} = ctx.getImageData(0, 0, size, size);
  const gray = new Float32Array(size * size);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = Math.round(0.299*data[4*i] + 0.587*data[4*i+1] + 0.114*data[4*i+2]);
  }
  return gray;
}

async function analyze(file, id) {
  const image = await createImageBitmap(file);
  try {
    const {width, height} = image;
    const scale = Math.min(1, 480 / Math.max(width, height));
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(width * scale)),
                                       Math.max(1, Math.round(height * scale)));
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const bits = fingerprint(samples(canvas, 9));
    const focus = Math.round(focusScore(samples(canvas, 128), 128));
    const thumb = await canvas.convertToBlob({type: 'image/webp', quality: 0.86});
    frames.push({bits, focus, id});
    return {id, width, height, focus, thumb, name: file.name, bytes: file.size};
  } finally {
    image.close();
  }
}

self.onmessage = async ({data}) => {
  const {files, radius} = data;
  if (files) {
    frames = [];
    for (let id = 0; id < files.length; id++) {
      const file = files[id];
      try {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 32 * 1024 ** 2)
          throw new Error('Unsupported format or file over 32 MiB');
        self.postMessage({frame: await analyze(file, id)});
      } catch {
        self.postMessage({skipped: file.name});
      }
    }
  }
  self.postMessage({groups: group(frames, radius), radius});
};
