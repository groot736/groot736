import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import './scripts/embed.mjs';
const {default:worker}=await import('./worker/index.js');
const sql=new DatabaseSync(':memory:');
sql.exec(readFileSync('drizzle/0000_campus.sql','utf8'));
const DB={
  prepare(q){
    const stmt=sql.prepare(q);
    return {bind(...args){return {
      first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),
      run:()=>({meta:stmt.run(...args)})
    };}};
  },
  batch(items){
    sql.exec('BEGIN');
    try {const rows=items.map(i=>i.run());sql.exec('COMMIT');return rows;}
    catch(e){sql.exec('ROLLBACK');throw e;}
  }
};
const origin='https://test.invalid';
const token=n=>n.toString(16).padStart(32,'0');
async function call(n,action,body,expected=200){
  const headers={'Content-Type':'application/json',Origin:origin,'X-Reader':token(n),'X-Reservation':token(n)};
  const response=await worker.fetch(new Request(origin+'/api/'+action,{headers,method:body?'POST':'GET',body:JSON.stringify(body)}),{DB});
  const result=await response.json();
  assert.equal(response.status,expected,action+' '+JSON.stringify(result).slice(0,70));
  return result;
}
await call(1,'hold',{seats:['A1','A2']});
await call(2,'hold',{seats:['A2','A3']},409);
await call(2,'hold',{seats:['A10']});
assert.equal((await call(2,'seats')).seats.A3,'free');
const ticket=await call(1,'confirm',{});
assert.equal((await call(1,'confirm',{})).reference,ticket.reference);
assert.equal((await call(2,'seats')).mine.reference,null);
await call(1,'cancel',{});
await call(3,'hold',{seats:['A1']});
sql.exec('UPDATE tickets SET expires=0');
await call(3,'confirm',{},409);
const b={book:'b3'};
await call(1,'library/reserve',b);
await call(2,'library/reserve',b,409);
assert.equal((await call(2,'library/catalog'))[0].status,null);
await call(1,'library/borrow',b);
await call(1,'library/renew',b);
await call(1,'library/renew',b,409);
await call(1,'library/return',b);
await call(2,'library/reserve',b);
await call(2,'library/release',b);
for (const book of ['b1','b2','b3']) await call(1,'library/reserve',{book});
await call(1,'library/reserve',{book:'b4'},409);
sql.exec('UPDATE shelf SET expires=0');
assert.deepEqual(await call(1,'library/catalog'),[]);
for (const path of ['/seatline/','/unilib/','/unilib/app.js','/seatline/style.css']){
  assert.equal((await worker.fetch(new Request(origin+path),{DB})).status,200);
}
console.log('PASS shared booking and library integration');
