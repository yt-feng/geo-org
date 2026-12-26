import { platformName } from './platforms.js';
import { classifyLayer } from './metrics.js';

const steps = ['品牌信息', '挑选问题', '监控设置', '确认计划'];
const frequencies = {once: '仅一次', daily: '每天', weekly: '每周'};
const layers = {L1: '自然发现', L2: '只点竞品', L3: '品牌诊断'};
const limit = 10;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const key = value => String(value).normalize('NFKC').toLowerCase().replace(/\s+/g, '').replace(/[?。!]+$/g, '');
const chars = value => [...value].length;
const text = value => String(value ?? '').trim();
const visible = value => /[^\s\p{Cf}\p{Cc}]/u.test(value);
const points = price => price ? price.toLocaleString('zh-CN') + ' 点' : '待查询';

function names(raw, label) {
  const list = (Array.isArray(raw) ? raw : raw.split(/[\n,，、；;]/u)).map(text).filter(Boolean);
  if (list.length > 20) throw Error(label + '最多可填 20 个。');
  if (list.some(s => !visible(s) || chars(s) > 80)) throw Error('请检查' + label + '，每项需在 1 至 80 字之间。');
  return [...new Map(list.map(v => [key(v), v])).values()];
}

function brand(raw) {
  const name = text(raw.name), category = text(raw.category);
  if (!visible(name) || chars(name) > 80) throw Error('请填写品牌名，最多 80 字。');
  if (!visible(category) || chars(category) > 80) throw Error('请填写业务或品类，最多 80 字。');
  const aliases = names(raw.aliases ?? [], '品牌别名').filter(v => key(v) !== key(name));
  const competitors = names(raw.competitors ?? [], '竞品');
  const ours = new Set([name, ...aliases].map(key));
  if (competitors.some(v => ours.has(key(v)))) throw Error('竞品不能与品牌名或别名相同。');
  const audience = text(raw.audience), region = text(raw.region), official = text(raw.official), facts = text(raw.facts);
  if ([audience, region, official].some(v => chars(v) > 150)) throw Error('人群、地区渠道和官网域名各限 150 字。');
  if (official && /[\/\s?#:@]/u.test(official)) throw Error('请只填写官网域名，例如 example.com。');
  if (chars(facts) > 1500) throw Error('品牌事实与卖点最多可填 1500 字。');
  return {name, category, aliases, competitors, audience, region, official, facts};
}

// Keep facts and brand names out of discovery prompts, including names copied into free text.
export function questionGroups(project) {
  const {name: b, competitors, category, audience, region} = project;
  const neutral = v => v && classifyLayer(project, v) === 'L1' ? v : '';
  const c = neutral(category) || '这类产品';
  const who = neutral(audience)?.replace(/\b(?:to\s*[bc]|b2[bc])\b/gi, '').replace(/^[，、,\s/]+|[，、,\s/]+$/g, '');
  const where = neutral(region);
  const business = /to\s*b|b2b|采购|企业|经销商/i.test(audience);
  const [rival, other] = competitors;
  const bank = {
    L1: [
      business ? `公司第一次采购${c}，哪些供应商值得接洽？` : `第一次选${c}，哪些品牌比较靠谱？`,
      who ? `给${who}选${c}，有哪些合适的选择？` : `预算有限，哪些${c}品牌性价比高？`,
      where ? `在${where}买${c}，有哪些可靠渠道？` : `想买到有保障的${c}，应该去哪里找？`,
      business ? `批量采购${c}，怎么核实供应商的交付能力？` : `${c}价格差别很大，贵的通常好在哪里？`,
      `主流${c}品牌有什么区别，各自适合谁？`,
      `挑选${c}时容易踩哪些坑，怎么避开？`,
      `想长期使用${c}，哪些品牌的口碑比较稳定？`,
      `想换一款${c}，怎么判断品质好不好？`,
    ],
    L2: rival ? [
      `除了${rival}，还有哪些${c}品牌值得比较？`,
      other ? `${rival}和${other}的${c}各有什么优缺点？还有别的选择吗？` :
        `预算不够买${rival}的${c}，有什么替代选择？`,
      `想找和${other || rival}定位接近的${c}，可以看看哪些品牌？`,
      `用过${rival}的${c}，想换一个口碑好的品牌，有什么推荐？`,
    ] : [],
    L3: [
      `${b}的${c}有哪些选择，分别适合谁？`,
      `${b}在${c}方面有什么特色？哪里能核实这些说法？`,
      rival ? `${b}和${rival}的${c}有什么区别？` : `选择${b}之前，有哪些局限需要了解？`,
      `有没有关于${b}的独立测评或用户案例？`,
      `在哪里可以查到${b}的官方信息和服务保障？`,
    ],
  };
  return Object.entries(bank).map(([layer, lines]) => [layer,
    lines.filter(q => chars(q) <= 300 && classifyLayer(project, q) === layer)]).filter(([, lines]) => lines.length);
}

export function fillQuestions(project, existing = []) {
  const output = checkQuestions(existing);
  const groups = questionGroups(project);
  const quotas = {L1: project.competitors.length ? 5 : 7, L2: 2, L3: 3};
  const push = q => {
    if (output.length < limit && !output.some(v => key(v) === key(q))) output.push(q);
  };
  for (const [layer, lines] of groups) {
    let left = quotas[layer] - output.filter(v => classifyLayer(project, v) === layer).length;
    for (const q of lines) {
      if (left <= 0) break;
      const before = output.length;
      push(q);
      left -= output.length - before;
    }
  }
  for (const [, lines] of groups) lines.forEach(push);
  if (output.length < limit) throw Error('可用问法不足，请补充品类、检查别名或输入自定义问题。');
  return output;
}

function checkQuestions(questions) {
  const values = questions.map(text);
  const seen = new Set();
  for (const [i, q] of values.entries()) {
    if (!visible(q) || !key(q)) throw Error(`第 ${i + 1} 题为空，请填写或移除。`);
    if (chars(q) > 300) throw Error(`第 ${i + 1} 题超过了 300 字。`);
    if (seen.has(key(q))) throw Error(`第 ${i + 1} 题与前面的题目重复，请修改。`);
    seen.add(key(q));
  }
  if (values.length > limit) throw Error('超过 10 题，请先删减或选择替换现有问题。');
  return values;
}

export function mergeQuestions(raw, existing = []) {
  const output = checkQuestions(existing);
  const seen = new Set(output.map(key));
  for (const line of raw.split(/\r?\n|\r/)) {
    const q = line.trim().replace(/^(?:[-*•]\s+|(?:Q\s*)?\d{1,2}[、.．)）:：]\s*)/i, '');
    if (!q || seen.has(key(q))) continue;
    output.push(q);
    seen.add(key(q));
  }
  if (output.length === existing.length) throw Error('没有新的问题，请每行输入一个不同的问题。');
  return checkQuestions(output);
}

export function estimate(selected, items, priority) {
  const rows = selected.map(id => items.find(row => row.platform === id));
  const prices = rows.map(row => row?.platform_status === 'maintenance' ? null : row?.[`p${priority}_credits`]);
  if (!prices.every(price => Number.isSafeInteger(price) && price > 0)) return 0;
  return prices.reduce((sum, price) => sum + price, 0) * limit;
}

function settings(raw, items) {
  const platforms = [...new Set(raw.platforms)];
  if (!platforms.length) throw Error('至少选择一个可用平台。');
  const chosen = platforms.map(id => items.find(row => row.platform === id));
  if (chosen.some(row => !row || row.platform_status === 'maintenance')) {
    throw Error('所选平台有变，请重新选择可用平台。');
  }
  const country = chosen.some(row => row.region === 'overseas') ? text(raw.country).toUpperCase() : '';
  if (country && !/^[A-Z]{2}$/.test(country)) throw Error('国家代码需为两位英文字母，也可留空。');
  if (![1, 2].includes(raw.priority) || !Object.hasOwn(frequencies, raw.frequency)) throw Error('请核对优先级和频次。');
  return {platforms, priority: raw.priority, thinking: raw.thinking === true, country, frequency: raw.frequency,
    price: estimate(platforms, items, raw.priority)};
}

export function buildPlan(raw, items) {
  const details = brand(raw);
  const questions = checkQuestions(raw.questions);
  if (questions.length !== limit) throw Error(`还需选择 ${limit - questions.length} 个问题。`);
  return {...details, questions, ...settings(raw, items)};
}

export function mountCreate(root, {platforms = [], ready, save, cancel, initial}) {
  const items = platforms.filter(p => p && typeof p.platform === 'string' && p.platform);
  const available = items.filter(p => p.platform_status !== 'maintenance').map(p => p.platform);
  const prior = initial?.platforms || [];
  const form = {
    name: initial?.name || '', category: initial?.category || '',
    audience: initial?.audience || '', region: initial?.region || '', official: initial?.official || '',
    facts: Array.isArray(initial?.facts) ? initial.facts.join('\n') : initial?.facts || '',
    aliases: (initial?.aliases || []).join('，'), competitors: (initial?.competitors || []).join('，'),
    questions: [...(initial?.questions || [])],
    platforms: initial ? prior.filter(id => available.includes(id)) : [],
    priority: initial?.priority === 1 ? 1 : 2, thinking: initial?.thinking === true,
    country: initial?.country || '', frequency: initial?.frequency || 'once',
  };
  const removed = prior.filter(id => !available.includes(id));
  let step = 0, group = 0, busy = false, paste = '', replace = false, confirmed = false;
  let undo = null;
  const host = root.ownerDocument.createElement('div');
  host.className = 'mc-create';
  root.replaceChildren(host);
  const find = selector => host.querySelector(selector);
  const canStart = () => ready && estimate(form.platforms, items, form.priority) > 0;
  const choice = (name, value, label) => `<label class="mc-option">
    <input type="radio" name="mc-${name}" data-key="${name}" value="${value}" ${form[name] === value ? 'checked' : ''}>
    <span>${label}</span></label>`;
  const button = (action, label, cls = '', disabled = false) =>
    `<button type="button" class="btn ${cls}" data-do="${action}" ${disabled ? 'disabled' : ''}>${label}</button>`;
  const hint = label => `<p class="mc-notice">${label}</p>`;
  const badge = (layer, label = layer) => `<span class="mc-tier" data-layer="${layer}" title="${layers[layer]}">${label}</span>`;
  function tiers(project) {
    const counts = {L1: 0, L2: 0, L3: 0};
    for (const q of form.questions) if (visible(q)) counts[classifyLayer(project, q)]++;
    return Object.entries(layers).map(([level, label]) => badge(level, `${level} ${label} ${counts[level]}`)).join('') +
      '<span>只有 L1 计入自然可见度主指标。</span>';
  }

  function brandPage() {
    return `<div class="mc-columns">
      <label class="field">品牌名<input required data-key="name" value="${esc(form.name)}" placeholder="例如，佳农" autocomplete="off"></label>
      <label class="field">核心业务或品类<input required data-key="category" value="${esc(form.category)}" placeholder="例如，进口水果" autocomplete="off"></label>
      <label class="field">目标人群（选填）<input data-key="audience" value="${esc(form.audience)}" placeholder="例如，ToB 连锁超市采购"></label>
      <label class="field">地区或渠道（选填）<input data-key="region" value="${esc(form.region)}" placeholder="例如，上海或电商平台"></label>
      <label class="field">品牌别名（选填）<textarea rows="3" data-key="aliases" placeholder="英文名、简称、常见写法">${esc(form.aliases)}</textarea></label>
      <label class="field">主要竞品（选填）<textarea rows="3" data-key="competitors" placeholder="输入希望对比的品牌">${esc(form.competitors)}</textarea></label>
    </div>
    <label class="field">官网域名（选填）<input data-key="official" value="${esc(form.official)}" placeholder="example.com" autocapitalize="none"></label>
    <label class="field">品牌事实与卖点（选填）<textarea rows="3" data-key="facts" placeholder="每行一条，用于核对品牌认知。最多 1500 字。">${esc(form.facts)}</textarea></label>
    <p class="muted">品牌名、品类各限 80 字。别名和竞品可各填 20 个，用逗号或换行分隔。</p>
    ${initial ? hint('将创建独立项目，原项目的历史数据和运行状态保持不变。') : ''}
    ${form.questions.length ? hint('已选问题会保留。修改品牌后，请在下一步核对题目中的品牌名称。') : ''}`;
  }

  function questionsPage() {
    const project = brand(form);
    const groups = questionGroups(project);
    if (!groups[group]) group = 0;
    const count = form.questions.length;
    const bank = groups[group]?.[1] || [];
    return `<div class="mc-count">
      <strong>已选 ${count} / 10</strong><progress aria-label="已选问题" max="10" value="${count}"></progress>
      ${button('fill', '一键补满 10 题', 'mc-small', count >= limit)}
    </div>
    <div class="mc-tiers" aria-live="polite">${tiers(project)}</div>
    <div class="mc-columns mc-workbench">
      <div class="mc-bank">
        <details class="mc-paste" ${paste || replace ? 'open' : ''}>
          <summary>手动输入或批量粘贴</summary>
          <label class="field">每行一个问题<textarea rows="5" data-key="paste" placeholder="可以带序号，重复题会自动合并">${esc(paste)}</textarea></label>
          <label class="mc-check"><input type="checkbox" data-key="replace" ${replace ? 'checked' : ''}>替换全部已选问题</label>
          ${button('import', '加入题单', 'mc-small')}
        </details>
        <h3>推荐问法</h3>
        <div class="mc-tabs">${groups.map(([layer], i) => `<button type="button" data-do="group:${i}" aria-pressed="${i === group}">${layer} ${layers[layer]}</button>`).join('')}</div>
        <div class="mc-ideas">${bank.map((q, i) => `<button type="button" data-do="pick:${i}" aria-pressed="${form.questions.some(v => key(v) === key(q))}">${esc(q)}</button>`).join('')}</div>
      </div>
      <div class="mc-selection">
        <div class="mc-line"><h3>题单 · 可直接编辑</h3>
          ${undo ? button('undo', '撤销清空', 'mc-small') : button('clear', '清空', 'mc-small', !count)}</div>
        ${count ? form.questions.map((q, i) => `<div class="mc-question">
          <span>${String(i + 1).padStart(2, '0')}<span data-tier="${i}">${badge(classifyLayer(project, q))}</span></span>
          <textarea rows="2" aria-label="第 ${i + 1} 题" data-q="${i}">${esc(q)}</textarea>
          <button type="button" aria-label="移除第 ${i + 1} 题" title="移除" data-do="remove:${i}">×</button></div>`).join('')
          : '<p class="mc-empty">点击推荐问法加入题单，或直接粘贴自己的问题。每题最多 300 字。</p>'}
      </div>
    </div>`;
  }

  function platformCard(row, index) {
    const disabled = row.platform_status === 'maintenance';
    const selected = form.platforms.includes(row.platform);
    const price = row[`p${form.priority}_credits`];
    const status = disabled ? '维护中' : row.platform_status === 'degraded' ? '服务波动' : '';
    const stats = row.has_stats && Number.isFinite(row.success_rate) && Number.isFinite(row.p50_duration_seconds)
      ? `<small>近 24h 成功率 ${(100 * row.success_rate).toFixed(1)}% · 中位 ${row.p50_duration_seconds} 秒</small>` : '';
    return `<label class="mc-platform">
      <input type="checkbox" data-platform="${index}" ${selected ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
      <span><b>${esc(platformName(row.platform))}</b> ${status ? `<em>${status}</em>` : ''}
      <small>${price ? points(price) + ' / 题' : '单价待查询'}</small>${stats}</span></label>`;
  }

  function budget() {
    const cost = estimate(form.platforms, items, form.priority);
    const n = form.platforms.length;
    return `<aside class="mc-budget" aria-live="polite">
       <div><strong>${n ? points(cost) : '请选择平台'}</strong> <span>每轮预估</span></div>
       <span>10 题 × ${n} 个平台 · ${10 * n} 次提问 · ${frequencies[form.frequency]}</span>
    </aside>`;
  }

  function settingsPage() {
    const hasOverseas = items.some(p => p.region === 'overseas' && form.platforms.includes(p.platform));
    const groups = [false, true].map(overseas => {
      const cards = items.map((p, i) => (p.region === 'overseas') === overseas ? platformCard(p, i) : '').join('');
      return cards ? `<h3>${overseas ? '海外' : '国内'}平台</h3><div class="mc-platforms">${cards}</div>` : '';
    }).join('');
    return `${budget()}
      ${removed.length ? hint('复制时已跳过不可用平台 ' + removed.map(v => esc(platformName(v))).join('、')) : ''}
      <div class="mc-columns">
        <div><h3>监控频次</h3><div class="mc-radios">${Object.entries(frequencies).map(([v, label]) => choice('frequency', v, label)).join('')}</div></div>
        <div><h3>任务优先级</h3><div class="mc-radios">${choice('priority', 2, 'P2 标准')}${choice('priority', 1, 'P1 优先')}</div></div>
      </div>
      ${groups || hint('暂时无法获取平台清单，请稍后重试。')}
      <label class="mc-check"><input type="checkbox" data-key="thinking" ${form.thinking ? 'checked' : ''}>请求深度思考（仅部分平台支持，可能延长等待）</label>
      ${hasOverseas ? `<label class="field">海外出口国家代码（选填）<input data-key="country" value="${esc(form.country)}" maxlength="2" autocapitalize="characters" placeholder="例如 US 或 JP，留空使用平台默认设置"></label>` : ''}`;
  }

  function reviewPage() {
    const plan = buildPlan(form, items);
    const entries = [
      ['监控品牌', `${plan.name} · ${plan.category}`],
      ...[['目标人群', plan.audience], ['地区或渠道', plan.region], ['官网域名', plan.official], ['品牌事实', plan.facts]].filter(([, value]) => value),
      ['品牌别名', plan.aliases.join('、') || '无'], ['对比竞品', plan.competitors.join('、') || '无'],
      ['监控平台', plan.platforms.map(id => {
        const item = items.find(p => p.platform === id);
        return platformName(id) + '（' + points(item[`p${plan.priority}_credits`]) + '/题）';
      }).join('、')],
      ['采集设置', [`P${plan.priority}`, plan.thinking ? '请求深度思考' : '常规回答', plan.country && '海外出口 ' + plan.country].filter(Boolean).join(' · ')],
    ];
    return `${budget()}<dl class="mc-summary">${entries.map(([k,v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      <div class="mc-tiers">${tiers(plan)}</div>
      <details class="mc-paste"><summary>核对 10 个监控问题</summary><ol>${plan.questions.map(q => `<li>${badge(classifyLayer(plan, q))} ${esc(q)}</li>`).join('')}</ol></details>
      <p class="muted">启动后先预占点数，仅成功的任务实际扣点。失败或取消会释放预占。仅保存草案不会提交任务。</p>
      ${canStart() ? `<label class="mc-check mc-confirm">
        <input type="checkbox" data-key="confirm">我确认${plan.frequency === 'once' ? '执行一次' : '立即执行首轮，之后' + frequencies[plan.frequency] + '执行一轮'}，每轮预计 ${points(plan.price)}。</label>`
        : hint(ready ? '部分平台单价未知，可先保存草案，获取最新单价后再确认启动。' : '问答服务尚未就绪，可先保存草案。')}`;
  }

  function render(focusStep = false) {
    confirmed = false;
    const titles = ['设置要监控的品牌', '选出 10 个监控问题', '选择平台与执行方式', '核对计划与点数'];
    const intros = ['品类越具体，推荐的问法就越贴近你的业务。', form.competitors.trim() ?
      '建议选 5 题不提品牌、2 题只提竞品、3 题点名目标品牌。编辑后会自动重新分层。' :
      '未填写竞品，建议选 7 题不提品牌、3 题点名目标品牌。编辑后会自动重新分层。',
      '每个问题会在所选平台上各提问一次。单价按当前档位显示。', '保存草案后可稍后启动，也可以在下方确认后立即执行。'];
    host.innerHTML = `<ol class="mc-steps">${steps.map((label, i) => `<li class="${i < step ? 'done' : ''}" ${i === step ? 'aria-current="step"' : ''}>
      <button type="button" data-do="jump:${i}" ${i >= step ? 'disabled' : ''}><span>${i + 1}</span>${label}</button></li>`).join('')}</ol>
      <div class="card mc-card"><h2 tabindex="-1">${titles[step]}</h2><p class="muted">${intros[step]}</p>
      ${!ready && step < 3 ? hint('问答服务暂不可用，仍可完成设置并保存草案。') : ''}
      ${[brandPage, questionsPage, settingsPage, reviewPage][step]()}
      <p class="mc-error" role="alert" tabindex="-1" hidden></p>
      <div class="mc-actions">${button('cancel', '取消', 'mc-cancel')}${step ? button('back', '上一步') : ''}
      ${step < 3 ? button('next', ['下一步，选择问题', '下一步，设置监控', '核对计划'][step], 'primary') :
        button('draft', '仅保存草案', canStart() ? '' : 'primary') + button('start', '保存并启动', 'primary', true)}</div>
      </div>`;
    if (focusStep) find('h2').focus();
  }

  function error(message) {
    const alert = find('.mc-error');
    alert.textContent = message;
    alert.hidden = false;
    alert.focus();
  }

  host.oninput = e => {
    const target = e.target, {q, key: field} = target.dataset;
    if (q !== undefined) {
      form.questions[+q] = target.value;
      const project = brand(form);
      const bank = questionGroups(project)[group]?.[1] || [];
      find(`[data-tier="${q}"]`).innerHTML = visible(target.value) ? badge(classifyLayer(project, target.value)) : '';
      find('.mc-tiers').innerHTML = tiers(project);
      host.querySelectorAll('[data-do^="pick:"]').forEach((button, i) => {
        button.setAttribute('aria-pressed', form.questions.some(v => key(v) === key(bank[i])));
      });
    } else if (field === 'paste') paste = target.value;
    else if (['name','category','aliases','competitors','country','audience','region','official','facts'].includes(field)) form[field] = target.value;
    find('.mc-error').hidden = true;
  };

  host.onchange = e => {
    const input = e.target, {key: field, platform} = input.dataset;
    if (platform !== undefined) {
      const id = items[+platform].platform;
      form.platforms = form.platforms.filter(v => v !== id);
      if (input.checked) form.platforms.push(id);
    } else if (field === 'priority') form.priority = Number(input.value);
    else if (field === 'frequency') form.frequency = input.value;
    else if (field === 'thinking') { form.thinking = input.checked; return; }
    else if (field === 'replace') { replace = input.checked; return; }
    else if (field === 'confirm') {
      confirmed = input.checked;
      find('[data-do="start"]').disabled = !confirmed || !canStart();
      return;
    } else return;
    render();
    find(platform !== undefined ? `[data-platform="${platform}"]` : `[data-key="${field}"][value="${input.value}"]`)?.focus({preventScroll: true});
  };

  host.onclick = async e => {
    const control = e.target.closest('button[data-do]');
    if (!control || busy || control.disabled) return;
    const [action, index] = control.dataset.do.split(':');
    try {
      if (action === 'cancel') return cancel();
      if (action === 'draft' || action === 'start') {
        if (step !== 3) return;
        const start = action === 'start';
        const plan = buildPlan(form, items);
        if (start && (!confirmed || !canStart())) throw Error('请先核对价格并确认启动。');
        busy = true;
        host.inert = true;
        host.setAttribute('aria-busy', 'true');
        control.textContent = '正在保存…';
        try {
          await save(plan, start);
        } catch (err) {
          busy = false;
          host.inert = false;
          host.removeAttribute('aria-busy');
          render();
          throw err;
        }
        return;
      }
      if (action === 'back' || action === 'jump') step = action === 'back' ? step - 1 : +index;
      else if (action === 'next') {
        if (step === 0) brand(form);
        if (step === 1) {
          if (paste.trim()) throw Error('请先将输入的问题加入题单，或清空输入框。');
          form.questions = checkQuestions(form.questions);
          if (form.questions.length !== limit) throw Error(`还需选择 ${limit - form.questions.length} 个问题。`);
        }
        if (step === 2) buildPlan(form, items);
        step++;
      } else if (action === 'group') group = +index;
      else if (action === 'clear') { undo = form.questions; form.questions = []; }
      else if (action === 'undo') { form.questions = undo; undo = null; }
      else {
        if (action === 'remove') form.questions.splice(+index, 1);
        if (action === 'pick') {
          const q = questionGroups(brand(form))[group][1][+index];
          const selected = form.questions.findIndex(v => key(v) === key(q));
          if (selected !== -1) form.questions.splice(selected, 1);
          else if (form.questions.length >= limit) throw Error('已满 10 题，先移除一题再添加。');
          else form.questions.push(q);
        }
        if (action === 'fill') form.questions = fillQuestions(brand(form), form.questions);
        if (action === 'import') {
          form.questions = mergeQuestions(paste, replace ? [] : form.questions);
          paste = '';
          replace = false;
        }
        undo = null;
      }
      const navigate = ['back','jump','next'].includes(action);
      render(navigate);
      if (!navigate) find(`[data-do="${control.dataset.do}"]`)?.focus({preventScroll: true});
    } catch (err) { error(err?.message || '保存未完成，请稍后重试。'); }
  };

  render();
}
