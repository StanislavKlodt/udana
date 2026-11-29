const {test}=require('node:test');const assert=require('node:assert/strict');
const {ORIGIN,workUrl,externalUrl,deepLink,safeFilename}=require('../policy.cjs');
test('only exact Work origin can run inside application',()=>{
  assert.equal(workUrl(ORIGIN+'/?task=123'),ORIGIN+'/?task=123');
  for(const raw of [ORIGIN+'.evil.com','https://evil.com', 'javascript:alert(1)','file:///C:/test',ORIGIN.replace('https:','http:'),ORIGIN.replace('https://','https://user:pass@')])assert.equal(workUrl(raw),null);
});
test('desktop links never become arbitrary navigation',()=>{
  const raw='work-team://open?url='+encodeURIComponent(ORIGIN+'/?screen=mine&task=123');
  assert.equal(deepLink(raw),ORIGIN+'/?screen=mine&task=123');
  assert.equal(deepLink('work-team://open?url=https://evil.com'),null);
  assert.equal(deepLink('work-team://other?url='+encodeURIComponent(ORIGIN)),null);
});
test('external links exclude executable system protocols',()=>{
  for(const raw of ['file:///C:/x.exe','ms-settings:privacy','powershell:test','javascript:alert(1)','https://user:pass@example.com'])assert.equal(externalUrl(raw),null);
  assert.equal(externalUrl('https://example.com/brief'),'https://example.com/brief');
});
test('download names cannot escape destination folder',()=>{
  assert.equal(safeFilename('../../secret.txt'),'.._.._secret.txt');
  assert.equal(safeFilename('CON.txt'),'udana-download');assert.equal(safeFilename(''),'udana-download');
});
test('Udana links preserve task and fragment for the configured server',()=>{
  const target=ORIGIN+'/?task=123#details';
  assert.equal(workUrl(target),target);
  assert.equal(deepLink('udana://open?url='+encodeURIComponent(target)),target);
  assert.equal(workUrl(target.replace('https://','https://user:pass@')),null);
  assert.equal(workUrl(target.replace(ORIGIN,ORIGIN+'.evil.com')),null);
  assert.equal(deepLink('udana://open?url=https://evil.com'),null);
});
