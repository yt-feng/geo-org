import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handleAuth, requireUser} from '../monitor-service/auth.mjs';

const schema = readFileSync(new URL('../monitor-service/auth.sql', import.meta.url), 'utf8');
const password = crypto.randomUUID();
const email = 'owner@example.test';
const url = 'https://monitor.example.test/auth/';
const origin = 'https://eco-geo.org';

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  db.exec(schema);
  const DB = {
    prepare(sql) {
      const statement = db.prepare(sql);
      let args = [];
      return {
        bind(...values) { args = values; return this; },
        first() { return statement.get(...args) ?? null; },
        all() { return {results:statement.all(...args)}; },
        run() { return {meta:{changes:statement.run(...args).changes}}; }
      };
    },
    batch(statements) {
      db.exec('BEGIN');
      try {
        const results = statements.map(s => s.run());
        db.exec('COMMIT');
        return results;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
  };
  const env = {DB, MONITOR_AUTH_SECRET:crypto.randomUUID(), OWNER_SETUP_TOKEN:crypto.randomUUID()};
  const owner = {email,password,token:env.OWNER_SETUP_TOKEN,workspace_name:'主组织',monthly_limit:600};
  function request(path, data, cookie = '', headers = {}) {
    return new Request(url + path, {
      method:data === undefined ? 'GET' : 'POST',
      headers:{'Origin':origin,'Cookie':cookie,'CF-Connecting-IP':'192.0.2.123','Content-Type':'application/json',...headers},
      body:typeof data === 'string' ? data : JSON.stringify(data)
    });
  }
  async function call(path, data, cookie, status = 200, headers) {
    const res = await handleAuth(request(path, data, cookie, headers), env);
    const body = await res.json();
    assert.equal(res.status, status, path + ' ' + (body.error || ''));
    assert.match(res.headers.get('Cache-Control'), /no-store/);
    if (status !== 200) assert.deepEqual(Object.keys(body), ['error']);
    const set = res.headers.get('Set-Cookie') || '';
    return {...body, set, cookie:set.split(';')[0]};
  }
  const setup = () => call('setup', owner);
  async function add(actor, role = 'viewer', address = role + '@example.test') {
    const invitation = await call('invite', {email:address,role}, actor);
    return call('accept', {token:invitation.token,password});
  }
  return {db, env, owner, request, call, setup, add};
}

test('setup requires separate secrets, validates JSON, and runs exactly once under concurrency', async () => {
  const {env, call, db, owner, request} = fixture();
  assert.equal(await handleAuth(request('me'), env, '/projects'), null);
  assert.equal((await call('me')).setupRequired, true);
  const pepper = env.MONITOR_AUTH_SECRET;
  delete env.MONITOR_AUTH_SECRET;
  await call('setup', owner, '', 503);
  env.MONITOR_AUTH_SECRET = pepper;
  delete env.OWNER_SETUP_TOKEN;
  await call('setup', owner, '', 503);
  env.OWNER_SETUP_TOKEN = owner.token;
  await call('setup', {...owner, token:crypto.randomUUID()}, '', 403);
  await call('setup', {...owner, password:'invalid'}, '', 400);
  await call('setup', {...owner, monthly_limit:-1}, '', 400);
  await call('setup', '{', '', 400);
  await call('setup', owner, '', 415, {'Content-Type':'text/plain'});
  await call('setup', {token:'x'.repeat(9000)}, '', 413);
  const results = await Promise.all([owner, {...owner, email:'racer@example.test'}]
    .map(data => handleAuth(request('setup', data), env)));
  assert.deepEqual(results.map(r => r.status).sort(), [200,409]);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM workspaces').get().n, 1);
  await call('setup', owner, '', 409);
  assert.equal((await call('me')).setupRequired, false);
});

test('opaque host-only sessions, password storage, login, expiry and logout', async () => {
  const {db, env, setup, call, request} = fixture();
  const {cookie, set, user} = await setup();
  assert.equal(user.role, 'owner');
  assert.equal(user.workspace_name, '主组织');
  assert.equal(user.monthly_limit, 600);
  assert.match(set, /^__Host-/);
  for (const attr of ['Path=/','HttpOnly','SameSite=Strict','Secure','Max-Age=43200']) assert.ok(set.includes(attr));
  const stored = db.prepare('SELECT * FROM users').get();
  assert.ok(!stored.password_hash.includes(password));
  assert.ok(!JSON.stringify(user).includes('hash'));
  assert.notEqual(db.prepare('SELECT token_hash FROM auth_sessions').get().token_hash, cookie.split('=')[1]);
  assert.deepEqual((await call('me', undefined, cookie)).user, user);
  assert.equal((await call('me', undefined, cookie + 'x')).user, null);
  for (const role of ['viewer','editor','admin','owner']) {
    assert.equal((await requireUser(request('me', undefined, cookie), env, role)).id, user.id);
  }
  await assert.rejects(requireUser(request('me', undefined, cookie), env, 'unknown'), {status:403});
  delete env.OWNER_SETUP_TOKEN;
  await call('login', {email,password:crypto.randomUUID()}, '', 401);
  const login = await call('login', {email:email.toUpperCase(),password});
  assert.notEqual(login.cookie, cookie);
  assert.match((await call('logout', {}, cookie)).set, /Max-Age=0/);
  assert.equal((await call('me', undefined, cookie)).user, null);
  assert.equal((await call('me', undefined, login.cookie)).user.id, user.id);
  db.exec("UPDATE auth_sessions SET expires_at='2000-01-01T00:00:00.000Z'");
  await assert.rejects(requireUser(request('me', undefined, login.cookie), env), {status:401});
});

test('throttles both account and ingress across calls without storing cleartext identifiers', async () => {
  const {db, call} = fixture();
  for (let i = 1; i <= 10; i++) {
    await call('login', {email,password:'x'}, '', 401, {'CF-Connecting-IP':'192.0.2.' + i});
  }
  await call('login', {email,password}, '', 429);
  db.exec('UPDATE auth_limits SET expires_at=0');
  for (let i = 0; i < 30; i++) {
    await call('login', {email:i + '@example.test',password:'x'}, '', 401);
  }
  await call('login', {email,password}, '', 429);
  assert.ok(db.prepare('SELECT key FROM auth_limits').all().every(row => /^[a-f0-9]{64}$/.test(row.key)));
});

test('invitations are single-use, time-limited and hashed, with no public self-registration', async () => {
  const {db, call, setup, env, request} = fixture();
  const {cookie} = await setup();
  const data = {email:'invite@example.test', role:'editor'};
  await call('register', data, '', 404);
  await call('invite', data, '', 401);
  await call('invite', {...data,role:'owner'}, cookie, 403);
  await call('invite', {...data,expires_at:'2025-02-30'}, cookie, 400);
  await call('invite', {...data,expires_at:'2000-01-01'}, cookie, 400);
  const {token} = await call('invite', data, cookie);
  const row = db.prepare("SELECT * FROM users WHERE role='editor'").get();
  assert.equal(row.password_hash, null);
  assert.notEqual(row.invite_hash, token);
  await call('invite', {...data,email:data.email.toUpperCase()}, cookie, 409);
  await call('login', {email:data.email,password}, '', 401);
  db.exec("UPDATE users SET invite_expires_at='2000-01-01' WHERE role='editor'");
  await call('accept', {token,password}, '', 400);
  const next = await call('members/' + row.id + '/reset', {}, cookie);
  await call('accept', {token,password}, '', 400);
  const claim = () => handleAuth(request('accept', {token:next.token,password}), env);
  const res = await Promise.all([claim(),claim()]);
  assert.deepEqual(res.map(r => r.status).sort(), [200,400]);
  await call('accept', {token:next.token,password}, '', 400);
  assert.equal(db.prepare("SELECT invite_hash FROM users WHERE role='editor'").get().invite_hash, null);
  const list = await call('members', undefined, cookie);
  assert.equal(list.members.find(m => m.id === row.id).pending, false);
  assert.doesNotMatch(JSON.stringify(list), /password|hash|token/);
  assert.equal(new Set(db.prepare('SELECT password_hash FROM users').all().map(r => r.password_hash)).size, 2);
});

test('role enforcement, revocation on disable, expiration, reactivation, reset and change of password', async () => {
  const {db, call, request, env, setup, add} = fixture();
  const owner = await setup();
  const admin = await add(owner.cookie, 'admin');
  const admin2 = await add(owner.cookie, 'admin', 'second@example.test');
  const viewer = await add(admin.cookie);
  const editor = await add(admin.cookie, 'editor');
  const target = 'members/' + viewer.user.id;
  for (const session of [viewer,editor]) {
    await call('members', undefined, session.cookie, 403);
    await call('invite', {role:'viewer',email:'member@example.test'}, session.cookie, 403);
    await call(target, {role:'editor'}, session.cookie, 403);
    await call(target + '/reset', {}, session.cookie, 403);
  }
  await assert.rejects(requireUser(request('me', undefined, viewer.cookie), env, 'editor'), {status:403});
  assert.equal((await requireUser(request('me', undefined, editor.cookie), env, 'editor')).role, 'editor');
  for (const member of [owner,admin,admin2]) {
    await call('members/' + member.user.id, {enabled:false}, admin.cookie, 403);
    await call('members/' + member.user.id + '/reset', {}, admin.cookie, 403);
  }
  await call('members/' + owner.user.id, {role:'viewer'}, owner.cookie, 403);
  await call('invite', {email:'a@example.test',role:'admin'}, admin.cookie, 403);
  await call(target, {role:'admin'}, admin.cookie, 403);
  await call(target, {role:'owner'}, owner.cookie, 403);
  await call(target, {workspace_id:'wrong'}, admin.cookie, 400);
  await call(target, {enabled:false}, admin.cookie);
  assert.equal((await call('me', undefined, viewer.cookie)).user, null);
  const login = status => call('login', {email:viewer.user.email,password}, '', status);
  await login(401);
  await call(target + '/reset', {}, admin.cookie, 400);
  await call(target, {enabled:true,role:'editor',expires_at:'2099-12-31'}, admin.cookie);
  assert.equal((await call('me', undefined, viewer.cookie)).user, null);
  const active = await login(200);
  assert.equal(active.user.role, 'editor');
  assert.equal(active.user.expires_at, '2099-12-31T15:59:59.999Z');
  db.prepare("UPDATE users SET expires_at='2000-01-01' WHERE id=?").run(viewer.user.id);
  assert.equal((await call('me', undefined, active.cookie)).user, null);
  await login(401);
  await call(target, {expires_at:null}, admin.cookie);
  const beforeReset = await login(200);
  const reset = await call(target + '/reset', {}, admin.cookie);
  await login(401);
  assert.equal((await call('me', undefined, beforeReset.cookie)).user, null);
  const activated = await call('accept', {token:reset.token,password});
  const duplicate = await login(200);
  const new_password = crypto.randomUUID();
  await call('password', {password:crypto.randomUUID(),new_password}, activated.cookie, 401);
  const changed = await call('password', {password,new_password}, activated.cookie);
  assert.notEqual(changed.cookie, activated.cookie);
  for (const previous of [activated,duplicate]) assert.equal((await call('me', undefined, previous.cookie)).user, null);
  await login(401);
  await call('login', {email:viewer.user.email,password:new_password});
});

test('organizations stay isolated, switching affects one owner session, and stale workspace writes fail', async () => {
  const {call, setup, add, env, request} = fixture();
  const owner = await setup();
  const admin = await add(owner.cookie, 'admin');
  const anotherSession = await call('login', {email,password});
  const {workspace} = await call('workspaces', {name:'独立客户',monthly_limit:400}, owner.cookie);
  await call('workspaces', {name:workspace.name}, owner.cookie, 409);
  await call('workspaces/' + workspace.id, {monthly_limit:1.5}, owner.cookie, 400);
  await call('workspaces/' + workspace.id, {name:'主组织'}, owner.cookie, 409);
  await call('workspaces/' + workspace.id, {name:'第二组织',monthly_limit:0}, owner.cookie);
  assert.equal((await call('workspaces', undefined, owner.cookie)).workspaces.length, 2);
  await call('switch', {workspace_id:'absent'}, owner.cookie, 404);
  const next = await call('switch', {workspace_id:workspace.id}, owner.cookie);
  assert.equal(next.user.monthly_limit, 0);
  assert.equal(next.user.workspace_name, '第二组织');
  assert.equal((await call('me', undefined, anotherSession.cookie)).user.workspace_id, owner.user.workspace_id);
  assert.deepEqual((await call('members', undefined, owner.cookie)).members, []);
  await call('members', undefined, owner.cookie, 409, {'X-Workspace-Id':owner.user.workspace_id});
  const viewer = await add(owner.cookie);
  await call('workspaces', undefined, admin.cookie, 403);
  await call('workspaces', {name:'偷建'}, admin.cookie, 403);
  await call('workspaces/' + workspace.id, {monthly_limit:999}, admin.cookie, 403);
  await call('switch', {workspace_id:workspace.id}, admin.cookie, 403);
  await call('members/' + viewer.user.id, {enabled:false}, admin.cookie, 404);
  await call('members/' + viewer.user.id + '/reset', {}, admin.cookie, 404);
  await call('members/' + admin.user.id + '/reset', {}, owner.cookie, 404);
  assert.equal((await call('members', undefined, admin.cookie)).members.some(m => m.id === viewer.user.id), false);
  env.DB.prepare('UPDATE auth_sessions SET workspace_id=? WHERE user_id=?').bind(workspace.id, admin.user.id).run();
  await assert.rejects(requireUser(request('me', undefined, admin.cookie), env), {status:401});
});
