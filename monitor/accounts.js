const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[c]);
const roles = {
  owner:'站点所有者', admin:'组织管理员', editor:'分析师', viewer:'只读成员'
};
const roleHelp = {
  owner:'管理所有组织、账号和任务额度',
  admin:'管理本组织的监控项目、分析师和只读成员',
  editor:'创建和管理监控项目，查看分析结果',
  viewer:'查看监控项目和分析结果'
};
const beijing = date => new Date(Date.parse(date) + 8 * 3600_000).toISOString();
const dateValue = date => date ? beijing(date).slice(0, 10) : '';
const expiryText = date => date ? dateValue(date) + ' 到期' : '长期有效';
const errorLine = '<p hidden role="alert" class="acct-error"></p>';
const submit = label => `<button class="btn primary" type="submit">${label}</button>`;
const open = (key, label, primary = false) => `<button class="btn${primary ? ' primary' : ''}" type="button" data-acct-open="${key}" aria-haspopup="dialog">${label}</button>`;
const form = (action, content, attrs = '') => `<form class="acct-form" method="post" data-acct-form="${action}" ${attrs}>${content}${errorLine}</form>`;
const emailField = invite => `<label class="field">${invite ? '成员邮箱' : '登录邮箱'}
  <input name="email" type="email" required autocomplete="${invite ? 'off' : 'username'}" autocapitalize="none" spellcheck="false" maxlength="254" placeholder="name@company.com"></label>`;
const nameField = name => `<label class="field">组织名称<input name="name" required maxlength="80" value="${escape(name)}" placeholder="公司或团队名称"></label>`;
const limitField = (limit = 300) => `<label class="field">每月任务上限<input name="monthly_limit" type="number" required min="0" step="1" value="${escape(limit)}" inputmode="numeric"></label>`;

function passwordField(name, label, current = false) {
  return `<div class="field"><label for="acct-${name}">${label}</label><span class="acct-secret">
    <input id="acct-${name}" name="${name}" type="password" required minlength="12" maxlength="128"
      autocomplete="${current ? 'current-password' : 'new-password'}" placeholder="${current ? '请输入密码' : '12 至 128 个字符'}">
    <button type="button" data-acct-eye aria-label="显示${label}" aria-pressed="false">
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
        <path d="M2 12Q12 -4 22 12Q12 28 2 12Z"/><circle cx="12" cy="12" r="3.3"/><path class="acct-slash" d="M3 3l18 18"/>
      </svg>
    </button></span></div>`;
}

function dialog(key, title, content) {
  return `<dialog class="acct-dialog" data-acct-dialog="${key}" aria-labelledby="acct-heading-${key}">
    <div class="acct-heading"><h3 id="acct-heading-${key}">${title}</h3>
      <button type="button" class="acct-close" aria-label="关闭" data-acct-close>×</button></div>
    ${content}
  </dialog>`;
}

export function authPage({setupRequired, token, setupToken}) {
  const setup = !!setupToken && setupRequired !== false;
  const accept = !!token && !setup;
  const login = !setup && !accept;
  const title = login ? '登录工作台' : setup ? '开通站点账号' : '设置登录密码';
  const lead = setup ? '创建站点所有者账号和第一个组织。'
    : accept ? '凭邀请或重置链接设置密码，完成后即可登录。'
    : setupToken ? '站点已开通，请使用已有账号登录。' : '使用组织管理员邀请的邮箱登录。';
  const fields = `
    ${accept ? '' : emailField(false)}
    ${setup ? nameField('eco-geo.org') + limitField() : ''}
    ${passwordField('password', login ? '密码' : '新密码', login)}
    ${login ? '' : passwordField('confirm', '确认新密码')}
    ${submit(setup ? '创建并进入工作台' : accept ? '保存并进入工作台' : '登录')}`;
  return `<section class="card acct-panel acct-login">
    <header><h2>${title}</h2><p class="muted">${lead}</p></header>
    ${form(login ? 'login' : setup ? 'setup' : 'accept', fields)}
    ${login ? `<details class="acct-help"><summary>首次登录或忘记密码？</summary>
      <p class="muted">请向组织管理员索取邀请或重置链接，打开链接后设置密码。链接 48 小时内有效，只能使用一次。</p>
    </details>` : '<a class="acct-help" href="/monitor/">返回登录</a>'}
  </section>`;
}

function personal(user) {
  const password = form('password', `
    <p class="muted">修改后，其他设备需要使用新密码重新登录。</p>
    ${passwordField('password', '当前密码', true)}
    ${passwordField('new_password', '新密码')}
    ${passwordField('confirm', '确认新密码')}
    ${submit('保存新密码')}`);
  return `<section class="card acct-panel">
    <div class="acct-heading acct-flex">
      <div class="acct-identity">
        <span class="acct-avatar" aria-hidden="true">${escape(Array.from(user.email)[0]?.toUpperCase())}</span>
        <div><h3>${escape(user.email)}</h3><p class="muted">${escape(user.workspace_name)} · ${roles[user.role]} · ${expiryText(user.expires_at)}</p></div>
      </div>
      ${open('password', '修改密码')}
    </div>
    <p class="muted">${roleHelp[user.role]}。当前组织每月可提交 ${Number(user.monthly_limit).toLocaleString('zh-CN')} 个任务。</p>
    ${dialog('password', '修改登录密码', password)}
  </section>`;
}

function organizations(user, workspaces) {
  const options = workspaces.map(w => `<option value="${escape(w.id)}"${w.id === user.workspace_id ? ' selected' : ''}>${escape(w.name)}</option>`).join('');
  const workspaceFields = (name, limit) => nameField(name) + limitField(limit) +
    '<p class="muted">上限按组织共享。设为 0 后，该组织将无法提交新任务。</p>';
  return `<section class="card acct-panel">
    <div class="acct-heading acct-flex">
      <h3>组织管理 <span class="muted">${workspaces.length}</span></h3>
      <div class="acct-actions">${open('edit', '编辑当前组织')}${open('new', '新增组织', true)}</div>
    </div>
    ${form('switch', `<div class="acct-switch"><label class="field">当前组织<select name="workspace_id">${options}</select></label>
      <button class="btn" type="submit" disabled>切换组织</button></div>`)}
    <p class="muted">切换后，工作台将显示所选组织的项目、监控数据和成员。</p>
    ${dialog('edit', '编辑当前组织', form('edit', workspaceFields(user.workspace_name, user.monthly_limit) + submit('保存设置')))}
    ${dialog('new', '新增组织', form('new', workspaceFields('') + submit('创建组织')))}
  </section>`;
}

function memberFields(owner, current = 'viewer', expires) {
  const options = (owner ? ['viewer', 'editor', 'admin'] : ['viewer', 'editor']).map(role =>
    `<option value="${role}"${role === current ? ' selected' : ''}>${roles[role]}</option>`).join('');
  return `<div><label class="field">成员角色<select name="role">${options}</select></label>
      <p data-acct-role-note class="muted">${roleHelp[current]}</p></div>
    <div><label class="field">账号到期日（选填）<input type="date" name="expires_at" value="${dateValue(expires)}"></label>
      <p class="muted">按北京时间当日结束时到期，留空长期有效。</p></div>`;
}

function memberRow(user, member, index) {
  const owner = user.role === 'owner';
  const self = user.id === member.id;
  const canEdit = !self && member.role !== 'owner' && (owner || member.role !== 'admin');
  const expired = member.expires_at && Date.parse(member.expires_at) <= Date.now();
  const canReset = member.enabled && !expired;
  const inviteValid = Date.parse(member.invite_expires_at) > Date.now();
  const state = !member.enabled ? '已停用' : expired ? '已到期' : !member.pending ? '使用中' : inviteValid ? '待激活' : '需重新邀请';
  const tone = !canReset ? 'off' : member.pending ? 'wait' : 'active';
  const key = 'member-' + index;
  const row = `<div class="acct-person">
    <strong>${escape(member.email)}${self ? '（我）' : ''}</strong><span>${roles[member.role]}</span>
    <span class="acct-status acct-${tone}">${state}</span><span class="muted">${expiryText(member.expires_at)}</span>
    ${canEdit ? open(key, '管理') : ''}
  </div>`;
  if (!canEdit) return row;
  const reset = canReset ? `<details class="acct-reset">
      <summary>${member.pending ? '重新生成邀请链接' : '重置登录密码'}</summary>
      <p class="muted">${member.pending ? '生成后，上一次邀请链接立即失效。' : '生成后，原密码和所有登录会话立即失效。请将新链接交给成员本人设置密码。'}</p>
      <button class="btn" type="submit" value="reset" formnovalidate>确认生成新链接</button>
    </details>` : '<p class="muted">请先启用账号并确认有效期，再生成新链接。</p>';
  const content = `<p class="acct-address">${escape(member.email)}</p>
    ${memberFields(owner, member.role, member.expires_at)}
    <label class="field">账号状态<select name="enabled">
      <option value="1"${member.enabled ? ' selected' : ''}>启用</option>
      <option value="0"${member.enabled ? '' : ' selected'}>停用</option>
    </select></label>
    <p class="muted">${member.pending ? '改角色或停用后，原邀请链接失效，需重新生成。' : '保存后，该成员需要重新登录。'}</p>
    ${submit('保存成员设置')}${reset}`;
  return row + dialog(key, '管理成员', form('member', content, `data-id="${escape(member.id)}"`));
}

function team(user, members) {
  const invite = form('invite', `<p class="muted">加入组织「${escape(user.workspace_name)}」。生成链接后，请自行发给受邀人。</p>
    ${emailField(true)}${memberFields(user.role === 'owner')}${submit('生成邀请链接')}`);
  const link = `<p data-acct-recipient class="acct-address"></p>
    <label class="field">一次性链接<input data-acct-link type="text" readonly spellcheck="false"></label>
    <p class="muted" data-acct-validity></p>
    <button class="btn primary" data-acct-copy type="button">复制链接</button>
    <p role="status" class="muted" data-acct-copy-status></p>`;
  return `<section class="card acct-panel">
    <div class="acct-heading acct-flex"><h3>组织成员 <span class="muted">${members.length}</span></h3>${open('invite', '邀请成员', true)}</div>
    ${members.length ? `<div class="acct-list">${members.map((member,i) => memberRow(user, member, i)).join('')}</div>` :
      '<p class="muted">当前组织暂无成员。邀请成员后，可在这里管理角色、有效期和登录状态。</p>'}
    ${dialog('invite', '邀请成员', invite)}${dialog('link', '链接已生成', link)}
  </section>`;
}

export async function accountPage({user, api}) {
  const owner = user.role === 'owner';
  const manager = owner || user.role === 'admin';
  const [organizationsData, teamData] = await Promise.all([
    owner ? api('/auth/workspaces') : null,
    manager ? api('/auth/members') : null
  ]);
  return `<div class="acct-page">${personal(user)}
    ${owner ? organizations(user, organizationsData.workspaces) : ''}
    ${manager ? team(user, teamData.members) : ''}
  </div>`;
}

function changed(field) {
  if (field.tagName === 'SELECT') {
    return field.value !== Array.from(field.options).find(o => o.defaultSelected)?.value;
  }
  return field.value !== field.defaultValue;
}

async function save(form, submitter, {api, user, token, setupToken}) {
  const action = form.dataset.acctForm;
  const values = Object.fromEntries(new FormData(form));
  const {email, password, new_password, name, workspace_id, role} = values;
  const expires_at = values.expires_at || null;
  const monthly_limit = Number(values.monthly_limit);
  if ('confirm' in values && values.confirm !== (new_password ?? password)) {
    form.elements.namedItem('confirm').focus();
    throw new Error('两次输入的新密码不一致');
  }
  const result = {message:''};
  switch (action) {
    case 'login': {
      const session = await api('/auth/login', {email,password,projects:true});
      if (session?.user && Array.isArray(session.initial?.projects)) {
        result.initialSession = {user:session.user, initial:session.initial};
      }
      break;
    }
    case 'setup':
      await api('/auth/setup', {token:setupToken,email,password,workspace_name:name,monthly_limit});
      break;
    case 'accept':
      await api('/auth/accept', {token,password});
      break;
    case 'password':
      await api('/auth/password', {password,new_password});
      result.message = '登录密码已更新';
      break;
    case 'new':
      await api('/auth/workspaces', {name,monthly_limit});
      result.message = '组织已创建，可在组织列表中切换';
      break;
    case 'edit':
      await api('/auth/workspaces/' + encodeURIComponent(user.workspace_id), {name,monthly_limit});
      result.message = '组织设置已更新';
      break;
    case 'switch':
      await api('/auth/switch', {workspace_id});
      result.message = '已切换组织';
      break;
    case 'invite':
      result.link = await api('/auth/invite', {email,role,expires_at});
      result.recipient = email;
      break;
    case 'member': {
      const path = '/auth/members/' + encodeURIComponent(form.dataset.id);
      const fields = {role, expires_at, enabled:values.enabled === '1'};
      const changes = Object.fromEntries(Object.entries(fields).filter(([key]) => changed(form.elements.namedItem(key))));
      if (submitter?.value === 'reset') {
        if (Object.keys(changes).length) throw new Error('请先保存成员设置，再生成新链接');
        result.link = await api(path + '/reset', {});
        result.recipient = form.querySelector('.acct-address').textContent;
      } else {
        if (!Object.keys(changes).length) throw new Error('成员设置尚未修改');
        await api(path, changes);
        result.message = '成员设置已保存';
      }
      break;
    }
  }
  return result;
}

function showLink(panel, result) {
  const {token, expires_at} = result.link;
  const link = panel.querySelector('[data-acct-link]');
  link.value = location.origin + '/monitor/#invite=' + encodeURIComponent(token);
  panel.querySelector('[data-acct-recipient]').textContent = '请单独发给 ' + result.recipient;
  panel.querySelector('[data-acct-validity]').textContent =
    '北京时间 ' + beijing(expires_at).slice(0, 16).replace('T', ' ') + ' 前可用一次。关闭后将无法再次查看，请先复制。';
  panel.showModal();
  link.select();
}

export function bindAccounts(root, {user, api, done, token, setupToken, toast}) {
  const panel = key => root.querySelector(`[data-acct-dialog="${key}"]`);
  const on = (selector, event, callback) => root.querySelectorAll(selector).forEach(node => {
    node.addEventListener(event, e => callback(node, e));
  });
  on('[data-acct-eye]', 'click', button => {
    const input = button.previousElementSibling;
    const reveal = input.type === 'password';
    input.type = reveal ? 'text' : 'password';
    button.setAttribute('aria-pressed', String(reveal));
  });
  on('[data-acct-open]', 'click', button => panel(button.dataset.acctOpen).showModal());
  on('[data-acct-close]', 'click', button => button.closest('dialog').close());
  on('[data-acct-dialog]', 'cancel', (dialog,e) => {
    if (dialog.querySelector('[aria-busy="true"]')) e.preventDefault();
  });
  on('[data-acct-dialog]', 'close', dialog => {
    if (dialog.dataset.acctDialog === 'link') {
      dialog.querySelector('[data-acct-link]').value = '';
      done();
      return;
    }
    const form = dialog.querySelector('form');
    if (!form) return;
    form.reset();
    form.querySelector('.acct-error').hidden = true;
    form.querySelectorAll('[data-acct-eye][aria-pressed="true"]').forEach(button => button.click());
    const role = form.elements.namedItem('role');
    if (role) form.querySelector('[data-acct-role-note]').textContent = roleHelp[role.value];
    form.querySelectorAll('details').forEach(details => details.open = false);
  });
  on('[data-acct-copy]', 'click', async button => {
    const input = panel('link').querySelector('[data-acct-link]');
    const status = panel('link').querySelector('[data-acct-copy-status]');
    input.select();
    try {
      await navigator.clipboard.writeText(input.value);
      status.textContent = '链接已复制';
    } catch {
      input.focus();
      input.select();
      status.textContent = '请手动复制上方已选中的链接';
    }
  });
  on('[data-acct-form] [name="role"]', 'change', select => {
    select.form.querySelector('[data-acct-role-note]').textContent = roleHelp[select.value];
  });
  on('[data-acct-form] [name="workspace_id"]', 'change', select => {
    select.form.querySelector('button[type="submit"]').disabled = select.value === user.workspace_id;
  });
  on('[data-acct-form]', 'submit', async (form, event) => {
    event.preventDefault();
    if (form.hasAttribute('aria-busy')) return;
    const error = form.querySelector('.acct-error');
    error.hidden = true;
    const dialog = form.closest('dialog');
    const controls = (dialog || form).querySelectorAll('button:not(:disabled)');
    controls.forEach(control => control.disabled = true);
    form.setAttribute('aria-busy', 'true');
    let result;
    try {
      result = await save(form, event.submitter, {api,user,token,setupToken});
    } catch (exception) {
      error.textContent = exception.message || '操作失败，请重试';
      error.hidden = false;
      return;
    } finally {
      form.removeAttribute('aria-busy');
      controls.forEach(control => control.disabled = false);
    }
    dialog?.close();
    if (result.link) {
      showLink(panel('link'), result);
      return;
    }
    if (!user && (token || setupToken)) history.replaceState(null, '', location.pathname + location.search);
    form.reset();
    if (result.message) toast(result.message);
    await done(result.initialSession);
  });
}
