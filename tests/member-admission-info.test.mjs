import test from 'node:test';
import assert from 'node:assert/strict';
import {admissionInfoMarkup,memberAdmissionMarkup} from '../member/admission-info.js';

const event={id:'united-2027',year:2027,admissionRegisteredCzk:500};

test('member panels show all three rates and highlight only the server rate',()=>{
  for(const amount of [500,600]){
    const markup=memberAdmissionMarkup({...event,admissionRegisteredCzk:amount});
    assert.doesNotMatch(markup,/<details|<summary|<button/);
    assert.deepEqual(markup.match(/\d+ Kč/g),['500 Kč','600 Kč','800 Kč']);
    assert.deepEqual(markup.match(/aria-current="true"/g),['aria-current="true"']);
    assert.equal(markup.match(/aria-current="true">\s*<div><strong>(\d+) Kč<\/strong>\s*<span class="admission-now">Nyní<\/span>/)?.[1],String(amount));
    assert.equal(markup.includes('<s>500 Kč</s>'),amount===600);
    for(const text of ['Vjezd za auto','Včetně celé posádky','do 31. 1. 2027','od 1. 2. 2027','Na místě bez registrace'])assert.ok(markup.includes(text));
  }
});

test('member panels omit unavailable prices and do not invent rates for other offers',()=>{
  assert.equal(memberAdmissionMarkup(null),'');
  for(const amount of [null,undefined,-1,0,NaN,'<img>'])assert.equal(memberAdmissionMarkup({...event,admissionRegisteredCzk:amount}),'');
  for(const other of [{id:'other'},{year:2026},{admissionRegisteredCzk:700}]){
    const markup=memberAdmissionMarkup({...event,...other});
    assert.ok(markup.includes((other.admissionRegisteredCzk??500)+' Kč'));
    assert.doesNotMatch(markup,/2027|800 Kč|admission-rate/);
  }
});

test('Planner uses the server rate, limiting the extra tariff details to United 2027',()=>{
  const early=admissionInfoMarkup(event);
  for(const copy of ['500 Kč','600 Kč','800 Kč','do 31. 1. 2027','Od 1. 2. 2027','Na místě bez registrace','Cena platí za celé auto bez ohledu na počet lidí.'])assert.ok(early.includes(copy),copy);
  assert.doesNotMatch(early,/QR|spayd|name=".*price|31\. 12\. 2026|<details open/);
  const regular=admissionInfoMarkup({...event,admissionRegisteredCzk:600});
  assert.match(regular,/600 Kč.*od 1\. 2\. 2027/);
  assert.doesNotMatch(regular,/500 Kč|31\. 1\. 2027/);
  for(const other of [{id:'united-2026',year:2026},{id:'united-2027',year:2026},{id:'other',year:2027},{admissionRegisteredCzk:700}]){
    const markup=admissionInfoMarkup({...event,...other});
    assert.ok(markup.includes((other.admissionRegisteredCzk??500)+' Kč'));
    assert.doesNotMatch(markup,/2027|800 Kč|<details/);
  }
});

test('missing prices are never assumed and a booking keeps its own admission',()=>{
  for(const missing of [null,undefined,-1,NaN,'<img>']){
    assert.equal(admissionInfoMarkup({...event,admissionRegisteredCzk:missing}),'');
    assert.equal(admissionInfoMarkup(event,{admissionCzk:missing}),'');
  }
  assert.equal(admissionInfoMarkup(null),'');
  const booking=admissionInfoMarkup({...event,admissionRegisteredCzk:600},{admissionCzk:500});
  assert.match(booking,/500 Kč/);
  assert.doesNotMatch(booking,/2027|600 Kč|800 Kč|<details/);
  assert.match(admissionInfoMarkup(event,{admissionCzk:0}),/>0 Kč/);
});
