import test from 'node:test';
import assert from 'node:assert/strict';
import {checkCallsign,normalizeCallsign,randomCallsign,isCleanCallsign,PLANE_COLORS,DEFAULT_PLANE_COLOR,HOUSE_CALLSIGN} from '../src/save/names.js';
import {DEFAULTS,cleanCallsign,cleanColor} from '../src/save/save.js';

test('typing is normalised the way the field shows it',()=>{
  assert.equal(normalizeCallsign('sky pirate 7'),'SKY-PIRATE-7');assert.equal(normalizeCallsign('--a__b!!c'),'A-BC');assert.equal(normalizeCallsign('abcdefghijklmnop'),'ABCDEFGHIJKL');
});
test('good callsigns pass and come back cleaned',()=>{
  for(const [i,o] of [['heron 17','HERON-17'],['ok--go-','OK-GO'],['rami','RAMI'],['assassin','ASSASSIN'],['peacock','PEACOCK'],['titan','TITAN']])assert.deepEqual([checkCallsign(i).ok,checkCallsign(i).value],[true,o],i);
});
test('bad callsigns are refused with a reason',()=>{
  for(const s of ['x','','--','fuck','SH1T-PILOT','big-ass','n1gg4','GUEST',HOUSE_CALLSIGN]){const c=checkCallsign(s);assert.equal(c.ok,false,s);assert.ok(c.reason.length>5,s);}
});
test('every generated default is a valid, clean callsign that the save accepts',()=>{
  for(let b=0;b<16;b++)for(let d=10;d<100;d++){let i=0;const c=randomCallsign(()=>i++===0?(b+.5)/16:(d-10+.5)/90);assert.equal(checkCallsign(c).ok,true,c);assert.equal(cleanCallsign(c),c);}
});
test('colour presets are valid, distinct, and start with the default',()=>{
  assert.equal(DEFAULT_PLANE_COLOR,DEFAULTS.planeColor);assert.equal(new Set(PLANE_COLORS.map(c=>c.hex)).size,PLANE_COLORS.length);
  for(const c of PLANE_COLORS)assert.equal(cleanColor(c.hex),c.hex);
});
test('the filter is exported for the relay',()=>{assert.equal(isCleanCallsign('HERON-17'),true);assert.equal(isCleanCallsign('WH0RE'),false);});
