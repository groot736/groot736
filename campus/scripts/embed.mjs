import {readFileSync as read,writeFileSync as write} from 'node:fs';
const assets={};
for(const name of ['seatline','unilib']){
  for(const file of ['index.html','app.js','style.css',...(name==='unilib'?['catalog.js']:[])]){
    let source=read('src/'+name+'/'+file,'utf8');
    if(file==='index.html'){
      source=source.replace('<body>','<body data-mode="shared">')
        .replace('Local sample','Shared sample')
        .replace('Guest library','Shared library')
        .replace('Workshop demo &nbsp; · &nbsp; Free entry','Shared demo · Tickets expire in 30 min')
        .replace('</main>',`<nav class="switch"><a href="/${name==='seatline'?'unilib':'seatline'}/">${name==='seatline'?'Visit UniLib AI':'Visit Seatline'} →</a> · <a href="https://groot736.github.io/groot736/">All projects</a></nav></main>`);
    }
    if(file==='style.css')source+='\n.switch{padding:2rem 0;text-align:center}.switch a{color:inherit}';
    const route='/'+name+'/'+(file==='index.html'?'':file);
    assets[route]=[file.endsWith('html')?'text/html':file.endsWith('js')?'text/javascript':'text/css',source];
  }
}
const {books}=await import('../src/unilib/catalog.js');
write('worker/index.js','const assets='+JSON.stringify(assets)+';\nconst books='+JSON.stringify(books)+';\n'+read('src/api.js','utf8'));
