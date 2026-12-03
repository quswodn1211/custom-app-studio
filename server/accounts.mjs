import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const derive = promisify(scrypt);
const digest = value => createHash('sha256').update(value).digest('hex');
const fail = (status, message) => { throw Object.assign(new Error(message), {status}); };

export async function accounts(directory) {
  await mkdir(directory, {recursive:true});
  const users = new Map();
  for (const file of await readdir(directory)) {
    if (file.endsWith('.json')) {
      const user = JSON.parse(await readFile(join(directory,file),'utf8'));
      users.set(user.id,user);
    }
  }
  async function save(user) {
    const path = join(directory,user.id+'.json');
    await writeFile(path+'.tmp',JSON.stringify(user),{mode:0o600});
    await rename(path+'.tmp',path);
    users.set(user.id,user);
  }
  // Call mutations through the server's serialized write queue.
  const attempts = new Map();
  function limit(ip) {
    const now = Date.now();
    for (const [key,entry] of attempts) if (entry.end <= now) attempts.delete(key);
    const entry = attempts.get(ip) || {count:0,end:now+60000};
    attempts.set(ip,entry);
    if (++entry.count > 20) fail(429,'잠시 후 다시 시도해주세요.');
  }
  async function enter(input, register) {
    const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
    const password = input?.password;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254 || typeof password!=='string' || !password.length || password.length>128)
      fail(400,'이메일과 비밀번호를 확인해주세요.');
    const id = digest('account:'+email);
    let user = users.get(id);
    if (register && password.length<10) fail(400,'비밀번호는 10자 이상 입력해주세요.');
    const salt = user?.salt || randomBytes(16).toString('hex');
    const key = await derive(password,salt,64);
    if (register) {
      if (user) fail(409,'이 이메일로 가입할 수 없습니다.');
      user = {id,salt,key:key.toString('hex'),guideSeen:false,sessions:[]};
    } else if (!user || !timingSafeEqual(key,Buffer.from(user.key,'hex'))) {
      fail(401,'이메일 또는 비밀번호를 확인해주세요.');
    }
    return issue(user);
  }
  async function google(subject) {
    const id=digest('google:'+subject);
    return issue(users.get(id) || {id,guideSeen:false,sessions:[]});
  }
  async function issue(user) {
    const token=user.id+'.'+randomBytes(32).toString('hex');
    const sessions=user.sessions.filter(s=>s.until>Date.now()).slice(-9);
    sessions.push({hash:digest(token),until:Date.now()+7*86400000});
    await save({...user,sessions});
    return {token,guideSeen:user.guideSeen};
  }
  function session(token) {
    const user=users.get(token.split('.')[0]);
    if (user?.sessions.some(s=>s.until>Date.now() && s.hash===digest(token))) return user;
  }
  async function update(token,logout) {
    const user=session(token);
    if (!user) fail(401,'다시 로그인해주세요.');
    await save(logout ? {...user,sessions:user.sessions.filter(s=>s.hash!==digest(token))} : {...user,guideSeen:true});
  }
  return {limit,enter,google,session,update};
}
