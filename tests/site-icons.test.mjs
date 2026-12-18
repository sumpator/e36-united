import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,globSync} from 'node:fs';

test('web pages including invitations use the same root icons',()=>{
  const pages=globSync(['*.html','invitations/*.html']).filter(file=>!file.includes('email'));
  assert.ok(pages.includes('index.html')&&pages.includes('member.html')&&pages.includes('admin.html'));
  for(const file of pages){
    const head=readFileSync(file,'utf8').split('</head>')[0];
    for(const [rel,path] of [['icon','/favicon.ico'],['apple-touch-icon','/apple-touch-icon.png']]){
      const links=head.match(/<link\b[^>]+>/gi).filter(tag=>tag.includes('rel="'+rel+'"'));
      assert.equal(links.length,1,file);
      assert.equal(links[0].match(/href="([^"?]+)/)[1],path,file);
    }
  }
  const ico=readFileSync('favicon.ico');
  assert.equal(ico.readUInt16LE(2),1);
  assert.equal(ico.readUInt16LE(4),3);
  assert.deepEqual([ico[6],ico[22],ico[38]].sort((a,b)=>a-b),[16,32,48]);
  const apple=readFileSync('apple-touch-icon.png');
  assert.deepEqual([apple.readUInt32BE(16),apple.readUInt32BE(20)],[180,180]);
});
