// The update log: well-formed releases, newest first, and CHANGELOG.md never drifting from the source.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CHANGELOG,LATEST,compareVersions,changelogMarkdown} from '../src/data/changelog.js';
import {sanitize} from '../src/save/save.js';

test('releases are well formed and strictly newest first',()=>{
  assert.equal(LATEST,CHANGELOG[0]);
  for(const [i,r] of CHANGELOG.entries()){
    assert.match(r.version,/^\d+\.\d+\.\d+$/,r.version);assert.match(r.date,/^\d{4}-\d{2}-\d{2}$/);assert.ok(!Number.isNaN(Date.parse(r.date)));
    assert.ok(r.title&&r.items.length>0,r.version);
    if(i)assert.ok(compareVersions(CHANGELOG[i-1].version,r.version)>0&&CHANGELOG[i-1].date>=r.date,`${CHANGELOG[i-1].version} after ${r.version}`);
    for(const t of [r.title,r.summary??'',...r.items])assert.ok(!/—|–/.test(t),`no em or en dashes: "${t}"`);
  }
});
test('version comparison',()=>{
  assert.ok(compareVersions('0.10.0','0.9.1')>0);assert.ok(compareVersions('0.9.1','0.10.0')<0);assert.equal(compareVersions('1.2.3','1.2.3'),0);assert.ok(compareVersions('1.0.0','0.99.99')>0);
});
test('CHANGELOG.md is generated from the source (run npm run changelog)',()=>{
  assert.equal(readFileSync(new URL('../CHANGELOG.md',import.meta.url),'utf8'),changelogMarkdown());
});
test('the save remembers which version was last seen, and nothing else',()=>{
  assert.equal(sanitize(null).prefs.seenVersion,'');
  assert.equal(sanitize({v:1,prefs:{seenVersion:'0.9.1'}}).prefs.seenVersion,'0.9.1');
  for(const bad of ['<script>','9',12,null,'1.2.3.4','x'.repeat(40)])assert.equal(sanitize({v:1,prefs:{seenVersion:bad}}).prefs.seenVersion,'');
});
