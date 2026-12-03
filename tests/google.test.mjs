import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync, sign} from 'node:crypto';
import {googleSubject} from '../server/google.mjs';

test('Google login checks the signature, issuer, audience and expiry before creating a session',async t=>{
  const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const key={...publicKey.export({format:'jwk'}),kid:'demo-key'};
  t.mock.method(globalThis,'fetch',async()=>Response.json({keys:[key]}));
  const claims={iss:'https://accounts.google.com',aud:'studio-demo',exp:Math.floor(Date.now()/1000)+60,sub:'1234'};
  const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  function credential(changes={}){
    const data=encode({kid:key.kid,alg:'RS256'})+'.'+encode({...claims,...changes});
    return data+'.'+sign('RSA-SHA256',Buffer.from(data),privateKey).toString('base64url');
  }
  assert.equal(await googleSubject(credential(),claims.aud),claims.sub);
  for(const invalid of [credential({exp:1}),credential({aud:'other'}),credential({iss:'other'}),credential().replace(/\.[^.]+$/,'.AAAA')]){
    await assert.rejects(googleSubject(invalid,claims.aud),{status:401});
  }
});
