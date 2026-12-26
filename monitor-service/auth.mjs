import {publicJSON} from './public-json.mjs';
// The Worker enforces allowed origins before handing off requests to these routes.
const COOKIE = '__Host-eco-monitor';
const SESSION_SECONDS = 12 * 3600;
const INVITE_SECONDS = 48 * 3600;
const ROLES = ['viewer', 'editor', 'admin', 'owner'];
const encoder = new TextEncoder();
const time = (seconds = 0) => new Date(Date.now() + seconds * 1000).toISOString();
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
const token = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const digest = async value => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));

class AuthError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function check(condition, status, message) {
  if (!condition) throw new AuthError(status, message);
}

function json(body, cookie) {
  const headers = { 'Cache-Control': 'private, no-store' };
  if (cookie !== undefined) {
    headers['Set-Cookie'] = `${COOKIE}=${cookie}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${cookie ? SESSION_SECONDS : 0}`;
  }
  return publicJSON(body, { headers });
}

async function readBody(request) {
  if (!request.body) return {};
  check(/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') || ''), 415, '请使用 JSON 提交');
  const reader = request.body.getReader();
  const buffer = new Uint8Array(8192);
  let length = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      if (length + value.byteLength > buffer.length) {
        await reader.cancel();
        throw new AuthError(413, '提交内容过长');
      }
      buffer.set(value, length);
      length += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  const data = JSON.parse(new TextDecoder().decode(buffer.subarray(0, length)));
  check(data && typeof data === 'object' && !Array.isArray(data), 400, '提交格式错误');
  return data;
}

function email(value) {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
  check(normalized.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(normalized), 400, '请填写有效邮箱');
  return normalized;
}

function workspaceName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  check(name.length > 0 && name.length <= 80 && !/[\u0000-\u001f]/.test(name), 400, '组织名应为 1 到 80 个字符');
  return name;
}

function monthlyLimit(n) {
  check(Number.isSafeInteger(n) && n >= 0, 400, '每月任务上限应为非负整数');
  return n;
}

function expiration(value) {
  if (value == null || value === '') return null;
  check(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d))?$/.test(value), 400, '到期时间无效');
  const day = new Date(value.slice(0, 10));
  check(!isNaN(day) && day.toISOString().startsWith(value.slice(0, 10)), 400, '到期日期无效');
  const date = new Date(value.length === 10 ? value + 'T23:59:59.999+08:00' : value);
  check(!isNaN(date), 400, '到期时间无效');
  return date.toISOString();
}

function matches(a, b) {
  if (a.length !== b.length) return false;
  if (crypto.subtle.timingSafeEqual) return crypto.subtle.timingSafeEqual(encoder.encode(a), encoder.encode(b));
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function keyed(env, value) {
  const secret = env.MONITOR_AUTH_SECRET;
  check(typeof secret === 'string' && secret.length >= 32, 503, '账号服务尚未配置');
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC', hash:'SHA-256'}, false, ['sign']);
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value))));
}

// Workers caps PBKDF2 iterations at 100,000. The pepper stays in Worker secrets, outside D1.
async function passwordHash(env, password, salt = token()) {
  check(typeof password === 'string' && password.length >= 12 && password.length <= 128 && password.trim().length, 400, '密码应为 12 到 128 个字符');
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({name:'PBKDF2', hash:'SHA-256', salt:encoder.encode(salt), iterations:100000}, key, 256);
  const hash = await keyed(env, 'password:' + hex(new Uint8Array(bits)));
  return ['pbkdf2-sha256-100000-hmac', salt, hash].join('$');
}

async function verify(env, password, stored) {
  check(typeof password === 'string' && password.length <= 128 && password.length >= 12 && password.trim().length, 401, '邮箱或密码有误');
  // Run the same KDF for an unknown email, a pending invitation, and an active user.
  const calculated = await passwordHash(env, password, stored?.split('$')[1] || token());
  check(matches(calculated, stored || '0'.repeat(calculated.length)), 401, '邮箱或密码有误');
}

async function throttle(request, env, action, account = '') {
  const now = Date.now();
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const limits = [[`${action}:ip:${ip}`, 30]];
  if (account) limits.push([`${action}:account:${account}`, 10]);
  for (const [subject, max] of limits) {
    const key = await keyed(env, 'rate:' + subject);
    const row = await env.DB.prepare(`
      INSERT INTO auth_limits (key,attempts,expires_at) VALUES (?,1,?)
      ON CONFLICT(key) DO UPDATE SET
        attempts=CASE WHEN expires_at <= ? THEN 1 ELSE attempts+1 END,
        expires_at=CASE WHEN expires_at <= ? THEN excluded.expires_at ELSE expires_at END
      RETURNING attempts`).bind(key, now + 10 * 60_000, now, now).first();
    check(row.attempts <= max, 429, '尝试次数过多，请在 10 分钟后重试');
  }
  await env.DB.prepare('DELETE FROM auth_limits WHERE expires_at <= ?').bind(now).run();
}

async function sessionKey(request) {
  const cookie = (request.headers.get('Cookie') || '').split(';')
    .map(c => c.trim()).find(c => c.startsWith(COOKIE + '='));
  const raw = cookie?.slice(COOKIE.length + 1);
  return /^[0-9a-f]{64}$/.test(raw || '') ? digest(raw) : null;
}

async function sessionUser(db, key) {
  if (!key) return null;
  const now = time();
  return db.prepare(`
    SELECT u.id,u.email,u.role,u.expires_at,w.id AS workspace_id,w.name AS workspace_name,w.monthly_limit
      FROM auth_sessions s JOIN users u ON u.id=s.user_id JOIN workspaces w ON w.id=s.workspace_id
      WHERE s.token_hash=? AND s.expires_at>? AND u.session_version=s.session_version
        AND u.enabled=1 AND u.password_hash IS NOT NULL AND (u.expires_at IS NULL OR u.expires_at>?)
        AND (u.role='owner' OR u.workspace_id=s.workspace_id)`).bind(key, now, now).first();
}

export async function requireUser(request, env, minRole = 'viewer') {
  const user = await sessionUser(env.DB, await sessionKey(request));
  check(user, 401, '请先登录，或请管理员检查账号状态');
  check(ROLES.includes(minRole) && ROLES.indexOf(user.role) >= ROLES.indexOf(minRole), 403, '当前账号无此权限');
  const expected = request.headers.get('X-Workspace-Id');
  const hints = request.method === 'GET' ? new URL(request.url).searchParams.getAll('workspace') : [];
  check((expected === null || expected === user.workspace_id) && hints.every(id => id === user.workspace_id),
    409, '当前组织已切换，请刷新页面');
  return user;
}

async function issueSession(env, id, passwordHash, workspaceId = null, workspaceInfo) {
  const raw = token(), key = await digest(raw);
  const db = env.DB;
  // Recheck the credential at insertion time in case a reset raced the login.
  await db.batch([
    db.prepare('DELETE FROM auth_sessions WHERE expires_at<=?').bind(time()),
    db.prepare(`INSERT INTO auth_sessions(token_hash,user_id,workspace_id,session_version,expires_at)
      SELECT ?,id,COALESCE(?,workspace_id),session_version,? FROM users
       WHERE id=? AND password_hash=? AND enabled=1 AND (expires_at IS NULL OR expires_at>?)`)
      .bind(key, workspaceId, time(SESSION_SECONDS), id, passwordHash, time())
  ]);
  const user = await sessionUser(db, key);
  check(user, 401, '账号已停用或到期，请联系管理员');
  let initial;
  if (workspaceInfo) {
    // A failed optional read must not discard the authenticated session.
    try { initial = await workspaceInfo(db, user.workspace_id); }
    catch { /* The client will reload through /auth/me. */ }
  }
  return json({user, initial}, raw);
}

async function hasOwner(db) {
  return !!await db.prepare("SELECT 1 FROM users WHERE role='owner' LIMIT 1").first();
}

async function setup(request, env, data) {
  const db = env.DB;
  check(!await hasOwner(db), 409, '站点已初始化，请直接登录');
  const configured = env.OWNER_SETUP_TOKEN;
  check(typeof configured === 'string' && configured.length >= 32, 503, '尚未配置初始化口令');
  await throttle(request, env, 'setup');
  check(typeof data.token === 'string' && matches(await digest(configured), await digest(data.token)), 403, '初始化口令无效');
  const workspaceId = crypto.randomUUID(), id = crypto.randomUUID();
  const address = email(data.email);
  const name = workspaceName(data.workspace_name ?? 'Eco GEO');
  const limit = monthlyLimit(data.monthly_limit ?? 300);
  const hash = await passwordHash(env, data.password);
  // Both inserts are conditional in the same D1 transaction. Concurrent setup has only one winner.
  const [created] = await db.batch([
    db.prepare(`INSERT INTO workspaces(id,name,monthly_limit)
      SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM users WHERE role='owner')`).bind(workspaceId, name, limit),
    db.prepare(`INSERT INTO users(id,email,role,workspace_id,password_hash)
      SELECT ?,?,'owner',id,? FROM workspaces WHERE id=?`).bind(id, address, hash, workspaceId)
  ]);
  check(created.meta.changes === 1, 409, '站点已初始化，请直接登录');
  return issueSession(env, id, hash);
}

async function login(request, env, data, workspaceInfo) {
  const address = email(data.email);
  await throttle(request, env, 'login', address);
  const user = await env.DB.prepare('SELECT id,password_hash FROM users WHERE email=?').bind(address).first();
  await verify(env, data.password, user?.password_hash);
  return issueSession(env, user.id, user.password_hash, null, data.projects === true ? workspaceInfo : undefined);
}

async function accept(request, env, data) {
  await throttle(request, env, 'accept');
  const invalid = '链接已使用、已失效或账号不可用，请联系管理员';
  check(typeof data.token === 'string' && /^[0-9a-f]{64}$/.test(data.token), 400, invalid);
  const key = await digest(data.token);
  const valid = `invite_hash=? AND invite_expires_at>? AND role!='owner' AND enabled=1 AND (expires_at IS NULL OR expires_at>?)`;
  const candidate = await env.DB.prepare('SELECT id FROM users WHERE ' + valid).bind(key, time(), time()).first();
  check(candidate, 400, invalid);
  const hash = await passwordHash(env, data.password);
  // Conditional UPDATE consumes the link once, including when requests are simultaneous.
  const changed = await env.DB.prepare(`UPDATE users SET password_hash=?,invite_hash=NULL,invite_expires_at=NULL,
      session_version=session_version+1 WHERE id=? AND ${valid}`).bind(hash, candidate.id, key, time(), time()).run();
  check(changed.meta.changes === 1, 400, invalid);
  return issueSession(env, candidate.id, hash);
}

async function changePassword(request, env, data) {
  const user = await requireUser(request, env);
  await throttle(request, env, 'password', user.id);
  const current = await env.DB.prepare('SELECT password_hash FROM users WHERE id=?').bind(user.id).first();
  await verify(env, data.password, current.password_hash);
  const hash = await passwordHash(env, data.new_password);
  const changed = await env.DB.prepare(`UPDATE users SET password_hash=?,session_version=session_version+1,
      invite_hash=NULL,invite_expires_at=NULL WHERE id=? AND password_hash=?`).bind(hash, user.id, current.password_hash).run();
  check(changed.meta.changes === 1, 409, '账号已变更，请重新登录');
  return issueSession(env, user.id, hash, user.workspace_id);
}

function mayManage(actor, role) {
  return ['viewer', 'editor'].includes(role) || (actor.role === 'owner' && role === 'admin');
}

async function members(request, env) {
  const actor = await requireUser(request, env, 'admin');
  const {results} = await env.DB.prepare(`
    SELECT id,email,role,workspace_id,enabled,expires_at,password_hash IS NULL AS pending,invite_expires_at
    FROM users WHERE workspace_id=? ORDER BY email`).bind(actor.workspace_id).all();
  return json({members:results.map(row => ({...row, enabled:!!row.enabled, pending:!!row.pending}))});
}

async function invite(request, env, data) {
  const actor = await requireUser(request, env, 'admin');
  check(mayManage(actor, data.role), 403, '不可分配该角色');
  const expiresAt = expiration(data.expires_at);
  check(!expiresAt || expiresAt > time(), 400, '新成员的到期时间应晚于当前时间');
  const raw = token(), validUntil = time(INVITE_SECONDS);
  const added = await env.DB.prepare(`
    INSERT INTO users(id,email,workspace_id,role,expires_at,invite_hash,invite_expires_at)
    VALUES(?,?,?,?,?,?,?) ON CONFLICT(email) DO NOTHING`)
    .bind(crypto.randomUUID(), email(data.email), actor.workspace_id, data.role, expiresAt, await digest(raw), validUntil).run();
  check(added.meta.changes === 1, 409, '该邮箱不可用，已有账号请在成员列表中管理');
  return json({token:raw, expires_at:validUntil});
}

async function updateMember(request, env, id, reset, data) {
  const actor = await requireUser(request, env, 'admin');
  const target = await env.DB.prepare(`
    SELECT role,enabled,expires_at,session_version FROM users WHERE id=? AND workspace_id=?`)
    .bind(id, actor.workspace_id).first();
  check(target, 404, '未找到成员');
  check(actor.id !== id && mayManage(actor, target.role), 403, '不可管理本人或该级别的账号');
  const where = 'WHERE id=? AND workspace_id=? AND session_version=? AND role=?';
  const args = [id, actor.workspace_id, target.session_version, target.role];
  const stale = '成员状态已变化，请刷新页面';
  if (reset) {
    check(target.enabled && (!target.expires_at || target.expires_at > time()), 400, '请先启用账号并确认有效期');
    const raw = token(), validUntil = time(INVITE_SECONDS);
    const changed = await env.DB.prepare(`UPDATE users SET password_hash=NULL,invite_hash=?,invite_expires_at=?,
      session_version=session_version+1 ${where}`).bind(await digest(raw), validUntil, ...args).run();
    check(changed.meta.changes === 1, 409, stale);
    return json({token:raw, expires_at:validUntil});
  }
  const fields = Object.keys(data);
  check(fields.length && fields.every(k => ['role','expires_at','enabled'].includes(k)), 400, '仅可修改角色、状态和有效期');
  const role = data.role === undefined ? target.role : data.role;
  check(mayManage(actor, role), 403, '不可分配该角色');
  const enabled = data.enabled === undefined ? target.enabled : data.enabled;
  check([true, false, 0, 1].includes(enabled), 400, '账号状态无效');
  const expiresAt = data.expires_at === undefined ? target.expires_at : expiration(data.expires_at);
  // A previously shared link must not survive deactivation or elevation of privileges.
  const revoke = !enabled || role !== target.role || (expiresAt && expiresAt <= time()) ? 1 : 0;
  const changed = await env.DB.prepare(`UPDATE users SET role=?,enabled=?,expires_at=?,session_version=session_version+1,
    invite_hash=CASE WHEN ?=1 THEN NULL ELSE invite_hash END,
    invite_expires_at=CASE WHEN ?=1 THEN NULL ELSE invite_expires_at END ${where}`)
    .bind(role, Number(enabled), expiresAt, revoke, revoke, ...args).run();
  check(changed.meta.changes === 1, 409, stale);
  return json({ok:true});
}

async function workspaces(request, env, id, data) {
  await requireUser(request, env, 'owner');
  const db = env.DB;
  if (request.method === 'GET') {
    const {results} = await db.prepare('SELECT id,name,monthly_limit FROM workspaces ORDER BY name').all();
    return json({workspaces:results});
  }
  const duplicate = '组织名已存在';
  if (!id) {
    const workspace = {
      id:crypto.randomUUID(), name:workspaceName(data.name), monthly_limit:monthlyLimit(data.monthly_limit ?? 300)
    };
    const added = await db.prepare('INSERT INTO workspaces(id,name,monthly_limit) VALUES(?,?,?) ON CONFLICT(name) DO NOTHING')
      .bind(workspace.id, workspace.name, workspace.monthly_limit).run();
    check(added.meta.changes === 1, 409, duplicate);
    return json({workspace});
  }
  check(data.name !== undefined || data.monthly_limit !== undefined, 400, '请填写组织名或每月任务上限');
  const name = data.name === undefined ? null : workspaceName(data.name);
  const limit = data.monthly_limit === undefined ? null : monthlyLimit(data.monthly_limit);
  const changed = await db.prepare(`
    UPDATE OR IGNORE workspaces SET name=COALESCE(?,name),monthly_limit=COALESCE(?,monthly_limit) WHERE id=?`)
    .bind(name, limit, id).run();
  if (!changed.meta.changes) {
    check(await db.prepare('SELECT 1 FROM workspaces WHERE id=?').bind(id).first(), 404, '未找到组织');
    throw new AuthError(409, duplicate);
  }
  return json({ok:true});
}

async function switchWorkspace(request, env, data) {
  const actor = await requireUser(request, env, 'owner');
  check(typeof data.workspace_id === 'string', 400, '请选择组织');
  const key = await sessionKey(request);
  const changed = await env.DB.prepare(`
    UPDATE auth_sessions SET workspace_id=? WHERE token_hash=? AND user_id=?
      AND EXISTS (SELECT 1 FROM workspaces WHERE id=?)`)
    .bind(data.workspace_id, key, actor.id, data.workspace_id).run();
  check(changed.meta.changes === 1, 404, '未找到组织');
  return json({user:await sessionUser(env.DB, key)});
}

async function route(request, env, path, workspaceInfo) {
  if (request.method === 'GET') {
    if (path === '/auth/me') {
      const user = await sessionUser(env.DB, await sessionKey(request));
      const initial=user && workspaceInfo && new URL(request.url).searchParams.get('projects')==='1'
        ? await workspaceInfo(env.DB,user.workspace_id) : undefined;
      return json({user, initial, setupRequired:!user && !await hasOwner(env.DB)});
    }
    if (path === '/auth/members') return members(request, env);
    if (path === '/auth/workspaces') return workspaces(request, env);
  }
  if (request.method === 'POST') {
    const data = await readBody(request);
    switch (path) {
      case '/auth/setup': return setup(request, env, data);
      case '/auth/login': return login(request, env, data, workspaceInfo);
      case '/auth/accept': return accept(request, env, data);
      case '/auth/password': return changePassword(request, env, data);
      case '/auth/invite': return invite(request, env, data);
      case '/auth/workspaces': return workspaces(request, env, null, data);
      case '/auth/switch': return switchWorkspace(request, env, data);
      case '/auth/logout': {
        const key = await sessionKey(request);
        if (key) await env.DB.prepare('DELETE FROM auth_sessions WHERE token_hash=?').bind(key).run();
        return json({ok:true}, '');
      }
    }
    const member = path.match(/^\/auth\/members\/([^/]+)(\/reset)?$/);
    if (member) return updateMember(request, env, member[1], !!member[2], data);
    const workspace = path.match(/^\/auth\/workspaces\/([^/]+)$/);
    if (workspace) return workspaces(request, env, workspace[1], data);
  }
  throw new AuthError(404, '账号接口不存在');
}

export async function handleAuth(request, env, path = new URL(request.url).pathname, workspaceInfo) {
  if (!path.startsWith('/auth/')) return null;
  try {
    return await route(request, env, path, workspaceInfo);
  } catch (error) {
    const known = error instanceof AuthError;
    const status = known ? error.status : error instanceof SyntaxError ? 400 : 503;
    const message = known ? error.message : status === 400 ? '提交格式错误' : '账号服务暂不可用';
    return publicJSON({error:message}, {status, headers:{'Cache-Control':'private, no-store'}});
  }
}
