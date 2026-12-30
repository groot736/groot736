// Generate three repeatable bursts from synthetic scenes. They enter the same
// File -> worker -> thumbnail pipeline as imported photographs.
function landscape(scene, offset) {
  const view = document.createElement('canvas');
  view.width = 900;
  view.height = 600;
  const c = view.getContext('2d');
  const palettes = [
    ['#373b77','#fe9681','#ffe7aa','#b36973','#663f68','#322448','#171736'],
    ['#075a71','#8edccf','#ffdf98','#81a9a3','#317d82','#085966','#073744'],
    ['#922a33','#f27c45','#ffda83','#ce5835','#a73426','#661f20','#281725']
  ];
  const colors = palettes[scene];
  const gradient = c.createLinearGradient(0, 0, 0, 500);
  [0, 0.62, 1].forEach((stop, i) => gradient.addColorStop(stop, colors[i]));
  c.fillStyle = gradient;
  c.fillRect(0, 0, 900, 600);
  c.fillStyle = '#fff4c3';
  c.beginPath();
  c.arc([620,285,458][scene] + offset, [226,158,305][scene], [82,55,146][scene], 0, 2*Math.PI);
  c.fill();
  for (let i = 0; i < 4; i++) {
    c.fillStyle = colors[i+3];
    c.beginPath();
    c.moveTo(0, 600);
    for (let x = 0; x <= 900; x += 2) {
      const t = x + offset * (i+1) * 0.42;
      const wave = Math.sin(t/130 + i*2 + scene*4);
      const hill = scene === 1 ? -170*Math.exp(-(((t-645+i*70)/160)**2)) :
        scene === 2 ? 110*Math.sin(t/225 - 0.4) : 0;
      const ridge = (6*Math.sin(t/17+i) + 10*Math.sin(t/31+i) + 2*Math.sin(t*1.2));
      const y = 295 + i*73 + wave*56 + hill + ridge;
      c.lineTo(x, y);
      if (i === 3 && scene !== 2 && x % 8 === 0) {
        const h = 20 + 30*(1+Math.sin(x*397)) + 25*Math.cos(x/85);
        c.lineTo(x+5,y-h);
        c.lineTo(x+10,y+7);
      }
    }
    c.lineTo(900,600);
    c.fill();
  }
  c.strokeStyle = colors[6];
  c.lineWidth = 3;
  for (let i = 0; i < 5; i++) {
    const x = (scene === 1 ? 400 : 152) + 43*i + 2*offset;
    const y = 121 + Math.cos(i*4)*20 + i*6;
    c.beginPath();
    c.moveTo(x-16,y-9);
    c.quadraticCurveTo(x-6,y-8,x,y);
    c.quadraticCurveTo(x+7,y-9,x+16,y-9);
    c.stroke();
  }
  return view;
}

export async function samples() {
  const files = [];
  for (let scene = 0; scene < 3; scene++) {
    for (let i = 0; i < 3; i++) {
      const view = landscape(scene, (i-1)*5);
      const c = view.getContext('2d');
      c.filter = 'blur(' + [2.5,0,5][(i+scene)%3] + 'px)';
      c.drawImage(view, 0, 0);
      const blob = await new Promise(resolve => view.toBlob(resolve, 'image/jpeg', 0.94));
      files.push(new File([blob], 'IMG_' + (4210 + files.length) + '.jpg', {type: 'image/jpeg'}));
    }
  }
  return files;
}
