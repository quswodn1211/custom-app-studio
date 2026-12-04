import test from 'node:test';
import assert from 'node:assert/strict';
import configuration from '../configuration.cjs';
import expoConfig from '../app.config.js';
test('domain normalizes to a base origin and rejects path/credentials',()=>{
  assert.equal(configuration.domainOrigin(undefined),'https://43.200.59.32');
  assert.equal(configuration.domainOrigin('apps.example.com'),'https://apps.example.com');
  assert.equal(configuration.domainOrigin('http://192.168.0.5:8787'),'http://192.168.0.5:8787');
  for(const input of ['https://user:pass@example.com','https://example.com/app','javascript:alert(1)'])assert.throws(()=>configuration.domainOrigin(input));
});
test('only the public domain is included in Expo configuration',()=>{
  const oldDomain=process.env.APP_DOMAIN,oldKey=process.env.OPENAI_API_KEY;
  try{process.env.APP_DOMAIN='apps.example.com';process.env.OPENAI_API_KEY='PRIVATE_TEST_MARKER';
    const result=expoConfig({config:{name:'Studio'}});assert.equal(result.extra.serverUrl,'https://apps.example.com');assert.ok(!JSON.stringify(result).includes('PRIVATE_TEST_MARKER'));
  }finally{if(oldDomain===undefined)delete process.env.APP_DOMAIN;else process.env.APP_DOMAIN=oldDomain;if(oldKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=oldKey;}
});
