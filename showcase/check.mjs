import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const browser = await chromium.launch({executablePath:'/usr/bin/google-chrome', headless:true});
const errors = [];
const base = 'http://127.0.0.1:8080/';
try {
  for (const width of [1366, 375]) {
    const p = await browser.newPage({viewport:{width, height:880}, reducedMotion:'reduce'});
    p.setDefaultTimeout(9000);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('response',r=>{if(r.status()>=400) errors.push(r.url()+' '+r.status())});
    async function view(slug) {
      await p.goto(base + slug);
      const overflow=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
      assert(overflow<=1, slug+' overflow by '+overflow+'px at '+width);
      console.log(slug || 'Gallery',width);
    }
    await view('');
    assert(await p.evaluate(()=>typeof window.Motion?.animate==='function'));
    assert.equal(await p.locator('article').count(),7);
    await p.getByRole('button',{name:'Campus'}).click();
    assert.equal(await p.locator('article:visible').count(),2);
    await view('seatline/');
    await p.getByRole('button',{name:'D3 free'}).click();
    await p.click('#primary');
    await p.getByText('Seats reserved').waitFor();
    await p.click('#primary');
    await p.getByText('You’re booked').waitFor();
    await view('burstsort/');
    await p.click('#example');
    await p.waitForFunction(()=>document.querySelectorAll('.frame').length===9);
    await p.click('.frame');
    assert.equal(await p.locator('.frame').first().getAttribute('aria-pressed'),'true');
    await view('colleges/');
    await p.fill('#q','Roorkee');
    await p.locator('article button').first().click();
    await p.click('#saved');
    assert.equal(await p.locator('article').count(),1);
    await view('unilib/');
    await p.fill('#query','python');
    await p.locator('article button').first().click();
    await p.click('#mine');
    assert.equal(await p.locator('article').count(),1);
    await view('frames/');
    assert.match(await p.innerText('#light'),/255/);
    await p.locator('#mix').press('End');
    assert.equal(await p.innerText('#amount'),'100%');
    await view('shifra/');
    await p.fill('#prompt','7 * 8');
    await p.press('#prompt','Enter');
    await p.getByText('56',{exact:true}).waitFor();
    await view('pulseplay/');
    await p.click('#play');
    await p.waitForFunction(()=>document.querySelector('audio').currentTime>0.1);
    await p.click('#play');
    await p.close();
  }
  assert.deepEqual(errors,[]);
} finally {await browser.close()}
