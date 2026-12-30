const seats = [...'ABCDEF'].flatMap(row=>Array.from({length:10},(_,i)=>row+(i+1)));
const fail = (error,status=409)=>Response.json({error},{status});
const describe = (row,now)=>({
  seats:row.seats.slice(1,-1).split(','),reference:row.reference,expires:row.expires,
  status:row.expires<=now?'expired':row.status
});

async function booking(db, action, key, body, now) {
  const get = () => db.prepare('SELECT * FROM tickets WHERE token=?').bind(key).first();
  if (action==='seats') {
    const {results}=await db.prepare("SELECT * FROM tickets WHERE (expires>? AND status IN ('held','booked')) OR token=?").bind(now,key).all();
    const map=Object.fromEntries(seats.map(s=>[s,'free']));
    let mine=null;
    for(const row of results){
      const entry=describe(row,now);
      if(row.token===key) mine=entry;
      if (['held','booked'].includes(entry.status)) for(const id of entry.seats) map[id]=entry.status;
    }
    return Response.json({seats:map,limit:4,ttl:120,mine,now});
  }
  const allowed={confirm:['held','booked'],release:['held','released'],cancel:['booked','released']};
  if(action==='hold'){
    const ids=body?.seats;
    if(!Array.isArray(ids)||ids.length<1||ids.length>4||new Set(ids).size!==ids.length||!ids.every(id=>seats.includes(id)))
      return fail('Choose one to four different seats.',400);
    const group=','+ids.sort().join(',')+',';
    // A single conditional insert decides the entire group, including competing holds.
    const overlap=ids.map(()=> "instr(seats,?)>0").join(' OR ');
    await db.batch([
      db.prepare('DELETE FROM tickets WHERE expires<?').bind(now-3600),
      db.prepare(`INSERT OR IGNORE INTO tickets(token,seats,status,expires)
         SELECT ?,?,'held',? WHERE NOT EXISTS (
           SELECT 1 FROM tickets WHERE expires>? AND status IN ('held','booked') AND (${overlap})
         )`).bind(key,group,now+120,now,...ids.map(id=>','+id+','))]);
    const row=await get();
    if(!row || row.seats!==group || row.expires<=now || row.status==='released') return fail('Selection unavailable. Choose again.');
    return Response.json(describe(row,now));
  }
  if(!Object.hasOwn(allowed,action)) return fail('Unknown action',404);
  const [from,to]=allowed[action];
  const ref=action==='confirm'?'SL-'+crypto.randomUUID().replaceAll('-','').slice(0,12).toUpperCase():null;
  await db.prepare('UPDATE tickets SET status=?,reference=coalesce(?,reference),expires=? WHERE token=? AND status=? AND expires>?')
    .bind(to,ref,now+1800,key,from,now).run();
  const row=await get();
  if(!row || row.status!==to || row.expires<=now || (action==='cancel'&&!row.reference)) return fail('Ticket changed or expired.');
  return Response.json(describe(row,now));
}

async function circulation(db,action,reader,body,now) {
  if(action!=='catalog'){
    const book=books.find(b=>b.id===body?.book);
    if(!book) return fail('Book not found',404);
    const statements={
      reserve:()=>db.prepare(`INSERT OR IGNORE INTO shelf(reader,book,status,expires)
        SELECT ?,?,'held',? WHERE (SELECT COUNT(*) FROM shelf WHERE reader=?)<3
        AND (SELECT COUNT(*) FROM shelf WHERE book=?)<?`).bind(reader,book.id,now+300,reader,book.id,book.availableCopies),
      borrow:()=>db.prepare("UPDATE shelf SET status='loan', expires=? WHERE reader=? AND book=? AND status='held'").bind(now+900,reader,book.id),
      renew:()=>db.prepare("UPDATE shelf SET renewed=1,expires=expires+900 WHERE reader=? AND book=? AND status='loan' AND renewed=0").bind(reader,book.id),
      release:()=>db.prepare("DELETE FROM shelf WHERE reader=? AND book=? AND status='held'").bind(reader,book.id),
      return:()=>db.prepare("DELETE FROM shelf WHERE reader=? AND book=? AND status='loan'").bind(reader,book.id)
    };
    if(!Object.hasOwn(statements,action))return fail('Action not found',404);
    const [,result]=await db.batch([db.prepare("DELETE FROM shelf WHERE expires<=?").bind(now),statements[action]()]);
    if(!result.meta.changes) return fail('Check availability, your three-book limit or your loan status.');
  }
  const {results}=await db.prepare(`SELECT book, COUNT(*) AS taken,
    MAX(CASE WHEN reader=? THEN status END) AS status,
    MAX(CASE WHEN reader=? THEN expires END) AS expires,
    MAX(CASE WHEN reader=? THEN renewed END) AS renewed
    FROM shelf WHERE expires>? GROUP BY book`).bind(reader,reader,reader,now).all();
  return Response.json(results);
}

export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    const path=url.pathname;
    if(path==='/' || path==='/seatline'||path==='/unilib') return Response.redirect(url.origin+(path==='/'?'/seatline/':path+'/'),302);
    if(Object.hasOwn(assets,path)) {
      const [mime,content]=assets[path];
      return new Response(content,{headers:{'content-type':mime+'; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
    }
    if(!path.startsWith('/api/')) return fail('Not found',404);
    const action=path.slice(5), lib=action.startsWith('library/');
    const key=request.headers.get(lib?'X-Reader':'X-Reservation')||'';
    if((key||action!=='seats')&&!/^[0-9a-f]{32}$/.test(key))return fail('Invalid session',400);
    const read=action==='seats'||action==='library/catalog';
    if(request.method!==(read?'GET':'POST'))return fail('Invalid method',405);
    if(!read&&(request.headers.get('Origin')!==url.origin || !request.headers.get('Content-Type')?.startsWith('application/json')))return fail('Invalid request',403);
    let body;
    if(!read){
      if(Number(request.headers.get('Content-Length'))>2048)return fail('Payload too large',413);
      try {body=await request.json();}catch{return fail('Invalid JSON',400);}
    }
    const now=Math.floor(Date.now()/1000);
    try {
      const response=lib?await circulation(env.DB,action.slice(8),key,body,now):await booking(env.DB,action,key,body,now);
      response.headers.set('cache-control','no-store');
      return response;
    } catch {return fail('Service unavailable. Please retry.',503);}
  }
};
