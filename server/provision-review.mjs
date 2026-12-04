import {text} from 'node:stream/consumers';
import {join} from 'node:path';
import {accounts} from './accounts.mjs';
import {createBilling,tossProvider} from './billing.mjs';

const directory=process.env.DATA_DIR||'server/data';
const email='studio-review-61db34@example.com';
const password=(await text(process.stdin)).replace(/\r?\n$/,'');
const auth=await accounts(join(directory,'accounts'));
let profile;
try {
  profile=await auth.enter({email,password},true);
} catch(error) {
  if(error.status!==409)throw error;
  profile=await auth.enter({email,password},false);
}
const user=auth.session(profile.token);
await auth.update(profile.token,true);
const wallet=await createBilling({directory:join(directory,'billing'),provider:tossProvider({mode:'disabled'})});
const owner=user.owner??user.id;
await wallet.grantReview(owner);
console.log(email,wallet.summary(owner).balance*1000,'tokens');

