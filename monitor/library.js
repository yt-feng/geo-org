import {platformName} from './platforms.js';

const text = value => typeof value === 'string' ? value : '';
const array = value => Array.isArray(value) ? value : [];
const unique = values => [...new Set(values.map(v => text(v).trim()).filter(Boolean))];
const position = n => Number.isSafeInteger(n) && n > 0 ? n : null;
const sensitive = /(?:^|[-_])(?:access[-_]?key|(?:access|auth|refresh|id)?token|secret|sig(?:nature)?|credential|auth(?:orization)?|session(?:id)?|ticket|jwt|api[-_]?key|password|passwd)(?:[-_]|$)/i;

function reference(ref) {
  let url, host;
  try {
    const raw = text(ref.url).trim();
    const parsed = new URL(raw);
    const fragment = parsed.hash.slice(1).split('?').at(-1);
    const fields = [...parsed.searchParams.keys(), ...new URLSearchParams(fragment).keys()];
    if (/^https?:\/\//i.test(raw) && !/[\\\u0000-\u0020]/u.test(raw) &&
        !parsed.username && !parsed.password && !fields.some(k => sensitive.test(k))) {
      url = parsed.href;
      host = parsed.hostname;
    }
  } catch { /* A provider may return just the source name. */ }
  return {
    title:text(ref.title) || undefined, snippet:text(ref.snippet) || undefined,
    domain:text(ref.domain) || host, source:text(ref.source) || undefined, url,
    rank:position(ref.rank) || undefined, cited:typeof ref.cited === 'boolean' ? ref.cited : undefined
  };
}

// Keep the original row order for row:N deep links. Only include display fields,
// never a provider response, a project configuration or an account identifier.
export function libraryMarkup({project, rows, questions:questionOrder, platforms:platformOrder}) {
  const name = text(project.name);
  const questions = unique([...array(questionOrder || project.questions), ...rows.map(r => r.query)]);
  const platforms = unique([...array(platformOrder || project.platforms), ...rows.map(r => r.platform)]);
  const entries = rows.map(r => {
    const order = unique(array(r.order));
    const answer = text(r.answer).trim() ? r.answer : '';
    const measured = !project.imported && r.kind !== 'import' && answer &&
      (!r.status || r.status === 'succeeded') && Array.isArray(r.order);
    const mentioned = typeof r.mentioned === 'boolean' ? r.mentioned :
      measured ? order.includes(name) : null;
    const state = mentioned === true ? 'mentions' : mentioned === false ? 'no' :
      answer ? 'unknown' : 'gaps';
    const imported = !!project.imported || r.kind === 'import';
    const basis = mentioned == null ? 'unknown' : imported && r.basis !== 'text' ? 'official' : 'text';
    return {
      d:text(r.day), q:questions.indexOf(text(r.query).trim()), p:platforms.indexOf(text(r.platform).trim()),
      layer:text(r.layer), state, rank:position(r.rank),
      status:text(r.status), imported, basis, disagrees:r.disagrees === true || undefined,
      answer, summary:text(r.summary), quote:text(r.quote), order,
      refs:array(r.refs).filter(ref => ref && typeof ref === 'object').map(reference)
    };
  });
  const data = {name, questions, platforms, channels:platforms.map(platformName), rows:entries};
  // Escape text before HTML parsing, including on the second parse of an offline export.
  const encoded = JSON.stringify(data).replace(/[<>&\u2028\u2029]/g, ch =>
    '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'));
  return '<template data-geo-library>' + encoded + '</template>';
}

// Also serialized by Function.prototype.toString for the offline report.
// All helpers and all markup used at interaction time must remain inside it.
export function bindLibrary(article) {
  const bound = Symbol.for('eco-geo.answer-library');
  if (!article || article[bound]) return;
  const doc = article.ownerDocument;
  const win = doc.defaultView;
  let opened, lastTemplate, data;
  const el = (name, value, cls) => {
    const node = doc.createElement(name);
    if (value != null) node.textContent = value;
    if (cls) node.className = cls;
    return node;
  };
  function open(trigger) {
    const template = article.querySelector('template[data-geo-library]');
    if (!template || opened) return;
    if (lastTemplate !== template) {
      data = JSON.parse(template.content.textContent);
      lastTemplate = template;
    }
    const {name, questions, channels, platforms, rows} = data;
    const target = trigger.getAttribute('data-open') || 'all';
    const dlg = el('dialog', null, 'geo-library');
    dlg.setAttribute('aria-label', name + ' · 回答原文与来源');
    // This shell is constant. All project and response text is inserted with textContent.
    dlg.innerHTML = [
      '<div class="gl-head"><div><span>eco-geo.org</span><h2 data-lib="title"></h2></div>',
      '<button type="button" data-lib="close" aria-label="关闭回答原文与来源">关闭 ×</button></div>',
      '<div class="gl-tools"><div class="gl-fields">',
      '<label>全文搜索<input type="search" data-lib="search" maxlength="300" autocomplete="off" placeholder="问法、原文或来源，空格分词"></label>',
      '<label>平台<select data-lib="platform"><option value="">全部平台</option></select></label>',
      '<label>问题<select data-lib="question"><option value="">全部问题</option></select></label>',
      '<label>日期<select data-lib="day"><option value="">全部日期</option></select></label>',
      '<label>问题层级<select data-lib="layer"><option value="">全部层级</option></select></label>',
      '<label>内容范围<select data-lib="scope"><option value="">全部内容</option><option value="answers">仅搜原文</option>',
      '<option value="sources">仅搜来源</option><option value="summary">仅有摘要</option>',
      '<option value="without">未附原文</option><option value="unranked">提及无排名</option></select></label>',
      '</div><div class="gl-between"><div class="gl-chips" data-lib="chips" role="group" aria-label="提及状态"></div>',
      '<button type="button" class="gl-light" data-lib="reset">清除筛选</button></div></div>',
      '<div class="gl-work"><section class="gl-list" aria-label="记录列表">',
      '<div class="gl-between"><b data-lib="count" aria-live="polite"></b>',
      '<select data-lib="sort" aria-label="排列顺序"><option value="hits">提及优先</option>',
      '<option value="latest">日期从新到旧</option><option value="earliest">日期从旧到新</option>',
      '<option value="platform">按平台</option><option value="question">按问题</option></select></div>',
      '<div class="gl-scroll" data-lib="list"><table><thead><tr><th>题号与平台</th><th>日期</th><th>标记</th><th>原排名</th></tr></thead>',
      '<tbody data-lib="rows"></tbody></table><p class="gl-empty" data-lib="empty" hidden>没有匹配记录。请调整条件或清除筛选。</p></div>',
      '<div class="gl-between" data-lib="pages"><button type="button" data-lib="prev-page">上一页</button>',
      '<small data-lib="page"></small><button type="button" data-lib="next-page">下一页</button></div>',
      '<p class="gl-note">原排名为空表示未提供名次。无提及标记且无原文的记录归入缺口，不计为未提及。</p></section>',
      '<section class="gl-detail" data-lib="detail" aria-label="单条回答">',
      '<div class="gl-between"><button type="button" class="gl-back" data-lib="back">返回列表</button><div class="gl-pager">',
      '<small data-lib="pos"></small><button type="button" data-lib="prev">上一条</button><button type="button" data-lib="next">下一条</button></div></div>',
      '<div class="gl-tags" data-lib="tags"></div><h3 data-lib="prompt"></h3>',
      '<div class="gl-tabs"><button type="button" data-lib="body-tab">回答原文</button>',
      '<button type="button" data-lib="sources-tab">来源记录</button></div>',
      '<div data-lib="content" class="gl-scroll gl-content" tabindex="0"></div>',
      '<div class="gl-between gl-foot"><small data-lib="hint" role="status"></small><button type="button" data-lib="copy">复制原文</button></div>',
      '</section></div>'
    ].join('');
    const $ = key => dlg.querySelector('[data-lib="' + key + '"]');
    const button = (label, action, cls) => {
      const node = el('button', label, cls);
      node.type = 'button';
      node.addEventListener('click', action);
      return node;
    };
    const press = (node, active) => node.setAttribute('aria-pressed', String(active));
    const qid = n => n < 0 ? '未编号' : 'Q' + String(n+1).padStart(2,'0');
    const platform = r => channels[r.p] || '平台未标注';
    const prompt = r => questions[r.q] || '题目未提供';
    const states = {all:'全部', mentions:'已提及', no:'未提及', gaps:'缺口', unknown:'未标注'};
    const layers = {L1:'自然发现', L2:'竞品种子', L3:'点名诊断'};
    const status = r => el('span', states[r.state], 'gl-status gl-' + r.state);
    const active = field => $(field).value;
    const option = (field, label, value) => {
      const item = el('option', label);
      item.value = String(value);
      $(field).append(item);
    };
    const perPage = 12;
    const cache = new Map();
    let filtered = [], selected = 0, mode = 'all', terms = [], timer, invalid = false;
    $('title').textContent = name + ' · 回答原文与来源';
    questions.forEach((q,i) => option('question', qid(i) + ' · ' + q, i));
    platforms.forEach((id,i) => option('platform', channels[i], i));
    const days = [...new Set(rows.map(r => r.d).filter(Boolean))].sort().reverse();
    days.forEach(day => option('day', day, day));
    const levels = [...new Set(rows.map(r => r.layer).filter(Boolean))].sort();
    levels.forEach(l => option('layer', l + ' ' + (Object.hasOwn(layers,l) ? layers[l] : ''), l));
    const modes = Object.keys(states).filter(s => s !== 'unknown' || rows.some(r => r.state === s));
    const chips = new Map(modes.map(s => {
      const chip = button(states[s], () => { mode = s; filter(); });
      $('chips').append(chip);
      return [s,chip];
    }));

    function marked(node, value) {
      node.replaceChildren();
      if (!terms.length || !value) { node.textContent = value || ''; return; }
      const escaped = terms.map(t => t.replace(/[.*+?^$()|[\]{}\\]/g,'\\$&'));
      const pattern = new RegExp(escaped.join('|'), 'giu');
      let n = 0, start = 0;
      for (const hit of value.matchAll(pattern)) {
        if (++n > 120) break;
        node.append(value.slice(start,hit.index),el('mark',hit[0]));
        start = hit.index + hit[0].length;
      }
      node.append(value.slice(start));
    }
    function index(r) {
      if (!cache.has(r)) cache.set(r, {
        answer:r.answer.toLowerCase(),
        refs:r.refs.map(f => [f.title,f.domain,f.source,f.snippet,f.url].join(' ')).join('\n').toLowerCase(),
        other:[qid(r.q),prompt(r),platform(r),r.d,r.summary,r.quote].join(' ').toLowerCase()
      });
      return cache.get(r);
    }
    function filter(rowIndex) {
      win.clearTimeout(timer);
      terms = [...new Set(active('search').trim().toLowerCase().split(/\s+/).filter(Boolean))].sort((a,b)=>b.length-a.length);
      const q = active('question'), p = active('platform'), day = active('day');
      const layer = active('layer'), scope = active('scope'), sort = active('sort');
      const counts = {all:0,mentions:0,no:0,gaps:0,unknown:0};
      filtered = rows.filter(r => {
        if (invalid || (q !== '' && r.q !== Number(q)) || (p !== '' && r.p !== Number(p)) ||
            (day && day !== r.d) || (layer && layer !== r.layer)) return false;
        if ((scope === 'answers' && !r.answer) || (scope === 'sources' && !r.refs.length) ||
            (scope === 'summary' && (r.answer || !r.summary)) || (scope === 'without' && r.answer) ||
            (scope === 'unranked' && (r.state !== 'mentions' || r.rank !== null))) return false;
        if (terms.length) {
          const item = index(r);
          if (!terms.every(term => scope === 'sources' ? item.refs.includes(term) :
            scope === 'answers' ? item.answer.includes(term) :
            item.answer.includes(term) || item.other.includes(term) || item.refs.includes(term))) return false;
        }
        counts.all++; counts[r.state]++;
        return mode === 'all' || mode === r.state;
      });
      for (const [key,node] of chips) {
        node.textContent = states[key] + ' ' + counts[key];
        press(node,key === mode);
      }
      const priority = {mentions:0, no:1, unknown:2, gaps:3};
      filtered.sort((a,b) => {
        const dayOrder = a.d < b.d ? -1 : a.d > b.d ? 1 : 0;
        const recent = -dayOrder || a.q-b.q || a.p-b.p;
        if (sort === 'hits') return priority[a.state]-priority[b.state] || recent;
        if (sort === 'question') return a.q-b.q || recent;
        if (sort === 'platform') return a.p-b.p || recent;
        return sort === 'earliest' ? dayOrder || a.q-b.q || a.p-b.p : recent;
      });
      $('count').textContent = filtered.length + ' 条记录';
      $('empty').hidden = !!filtered.length;
      $('pages').hidden = $('detail').hidden = !filtered.length;
      dlg.dataset.pane = 'list';
      select(rowIndex == null ? 0 : filtered.indexOf(rows[rowIndex]), rowIndex != null);
    }
    function select(i, focusDetail = false) {
      const n = filtered.length;
      selected = Math.max(0, Math.min(n-1, i));
      const start = Math.floor(selected/perPage)*perPage;
      $('prev-page').disabled = !start;
      $('next-page').disabled = start + perPage >= n;
      $('page').textContent = (1+start/perPage) + ' / ' + Math.ceil(n/perPage) + ' 页';
      const list = $('rows');
      list.replaceChildren();
      filtered.slice(start,start+perPage).forEach((r,j) => {
        const current = start+j, tr = el('tr'), title = el('td'), tag = el('td');
        tr.dataset.at = String(current);
        const open = el('button', qid(r.q) + ' · ' + platform(r), 'gl-open');
        open.type = 'button';
        open.title = prompt(r);
        open.setAttribute('aria-label', platform(r) + ' ' + r.d + ' ' + prompt(r));
        if (selected === current) { tr.className = 'gl-current'; open.setAttribute('aria-current','true'); }
        title.append(open, el('small', prompt(r)));
        tag.append(status(r));
        tr.append(title, el('td',r.d), tag, el('td',r.rank));
        list.append(tr);
      });
      if (!n) return;
      const r = filtered[selected];
      if (focusDetail) dlg.dataset.pane = 'detail';
      const scroller = $('list'), chosen = list.querySelector('.gl-current');
      const bounds = scroller.getBoundingClientRect(), row = chosen.getBoundingClientRect();
      if (row.bottom > bounds.bottom || row.top < bounds.top + 35) scroller.scrollTop += row.top - bounds.top - 35;
      $('prev').disabled = selected === 0;
      $('next').disabled = selected === n-1;
      $('pos').textContent = (selected+1)+' / '+n;
      $('tags').replaceChildren(el('b',qid(r.q)),el('b',platform(r)),el('span',r.d), el('span',r.layer),status(r));
      if (r.rank !== null) $('tags').append(el('span','原排名第 '+r.rank+' 位'));
      marked($('prompt'),prompt(r));
      $('sources-tab').textContent = '来源记录 · ' + r.refs.length;
      const sourceMatch = terms.length && terms.some(x => !index(r).answer.includes(x) && index(r).refs.includes(x));
      show(active('scope') === 'sources' || sourceMatch);
      if (focusDetail && win.matchMedia?.('(max-width:760px)').matches) $('back').focus();
    }
    function show(showSources, page = 0) {
      const r = filtered[selected];
      if (!r) return;
      press($('body-tab'), !showSources);
      press($('sources-tab'), !!showSources);
      const content = $('content');
      content.replaceChildren();
      content.scrollTop = 0;
      $('copy').hidden = !!showSources || !r.answer;
      if (showSources) {
        $('hint').textContent = '来源按原始顺序保留。仅搜索及未标注条目不计作已引用。';
        const refs = r.refs;
        if (!refs.length) {
          content.append(el('p','此条未附来源明细，无法据此判断平台是否使用了外部资料。','gl-empty'));
          return;
        }
        const cited = refs.filter(f=>f.cited === true).length;
        const found = refs.filter(f=>f.cited === false).length;
        content.append(el('p','已引用 '+cited+' 条　·　仅搜索 '+found+' 条　·　未标注 '+(refs.length-cited-found)+' 条','gl-note'));
        const list = el('ol',null,'gl-sources');
        const size = 25;
        refs.slice(page*size,(page+1)*size).forEach((ref,i) => {
          const item = el('li');
          const label = ref.cited === true ? '已引用' : ref.cited === false ? '仅搜索' : '未标注';
          const heading = el('div',null,'gl-tags');
          const source = el('small');
          marked(source,[...new Set([ref.source,ref.domain].filter(Boolean))].join(' · '));
          heading.append(el('b',ref.rank || page*size+i+1),el('span',label,'gl-status'),source);
          item.append(heading);
          let title = el('b');
          if (ref.url) {
            try {
              const url = new URL(ref.url);
              if (['https:','http:'].includes(url.protocol) && !url.username && !url.password) {
                title = el('a');
                title.href = url.href;
                title.target = '_blank';
                title.rel = 'noopener noreferrer';
                title.referrerPolicy = 'no-referrer';
              }
            } catch { /* Still render a plain-text source title. */ }
          }
          marked(title,ref.title || ref.domain || ref.source || ref.url || '未提供标题');
          if (title.tagName === 'A') title.append(' ↗');
          item.append(title);
          if (ref.snippet) { const line = el('p'); marked(line,ref.snippet); item.append(line); }
          list.append(item);
        });
        content.append(list);
        if (refs.length > size) {
          const nav = el('div',null,'gl-between');
          const prev = button('上一页来源',()=>show(true,page-1));
          const next = button('下一页来源',()=>show(true,page+1));
          prev.disabled = page === 0;
          next.disabled = (page+1)*size >= refs.length;
          nav.append(prev,el('small',(page+1)+' / '+Math.ceil(refs.length/size)),next);
          content.append(nav);
        }
        return;
      }
      $('hint').textContent = r.disagrees ? '原始提及标记与正文匹配不同。此处保留原标记，请核对原文。' :
        r.basis === 'official' ? '提及与原排名沿用历史记录。摘要不参与站内正文分析。' :
        r.basis === 'text' ? '提及与出现顺序按项目品牌词匹配。出现顺序不代表推荐排名。' :
          '此条没有可用的提及标记。摘要不参与正文分析。';
      if (r.answer) {
        if (r.order.length) content.append(el('p','首次出现顺序　'+r.order.join(' → '),'gl-note'));
        if (r.quote && r.quote !== r.answer) {
          const details = el('details');
          const quote = el('blockquote');
          marked(quote,r.quote);
          details.append(el('summary','查看站内摘录'),quote);
          content.append(details);
        }
        const full = el('div', null, 'gl-answer');
        marked(full, r.answer);
        content.append(full);
      } else {
        const missing = r.imported ? '历史记录未附回答原文。' :
          r.status === 'failed' ? '此条采集失败，尚无可核对的原文。' :
          r.status === 'canceled' ? '此条采集已取消。' : '此条未收录回答原文。';
        content.append(el('p',missing + (r.state === 'gaps' ? '也没有提及标记，计为缺口。' : '提及与排名按已有标记列示。'),'gl-empty'));
      }
      if (r.summary) {
        const summary = el('div',null,'gl-answer');
        marked(summary,r.summary);
        content.append(el('b','原记录摘要','gl-summary'),summary);
      }
    }
    function reset() {
      mode = 'all';
      invalid = false;
      for (const field of ['platform','question','day','scope','layer','search']) $(field).value = '';
      $('sort').value = 'hits';
      filter();
    }
    function action(key, callback) { $(key).addEventListener('click',callback); }
    function close() {
      if (opened !== dlg) return;
      win.clearTimeout(timer);
      opened = null;
      dlg.remove();
      if (trigger.isConnected) trigger.focus({preventScroll:true});
    }
    action('close', () => typeof dlg.close === 'function' ? dlg.close() : close());
    dlg.addEventListener('close',close,{once:true});
    action('reset', reset);
    action('prev-page',()=>select((Math.floor(selected/perPage)-1)*perPage));
    action('next-page',()=>select((Math.floor(selected/perPage)+1)*perPage));
    action('prev',()=>select(selected-1,true));
    action('next',()=>select(selected+1,true));
    action('back',()=>{
      dlg.dataset.pane = 'list';
      $('list').querySelector('.gl-current button')?.focus();
    });
    action('body-tab',()=>show(false));
    action('sources-tab',()=>show(true));
    action('copy',async()=>{
      const r = filtered[selected];
      if (!r?.answer) return;
      try {
        await win.navigator.clipboard.writeText(r.answer);
        if (filtered[selected] === r) $('hint').textContent = '已复制回答原文。';
      } catch {
        if (filtered[selected] !== r || !dlg.open) return;
        show(false);
        const range = doc.createRange();
        range.selectNodeContents($('content').querySelector('.gl-answer'));
        const selection = win.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        $('hint').textContent = '原文已选中，请使用系统复制命令。';
      }
    });
    $('rows').addEventListener('click',e=>{
      const row = e.target.closest('tr[data-at]');
      if (!row) return;
      select(Number(row.dataset.at),true);
      if (!win.matchMedia?.('(max-width:760px)').matches) {
        $('list').querySelector('.gl-current button')?.focus({preventScroll:true});
      }
    });
    $('search').addEventListener('input',()=>{
      win.clearTimeout(timer);
      timer = win.setTimeout(()=>filter(),130);
    });
    for (const key of ['platform','question','day','layer','scope','sort']) {
      $(key).addEventListener('change',()=>{ invalid = false; filter(); });
    }
    let rowIndex;
    if (modes.includes(target)) mode = target;
    else if (/^Q[0-9]+$/i.test(target)) {
      const q = Number(target.slice(1))-1;
      invalid = !questions[q];
      $('question').value = String(q);
    } else if (/^row:\d+$/.test(target)) {
      rowIndex = Number(target.slice(4));
      invalid = !rows[rowIndex];
    } else if (target.startsWith('platform:')) {
      const p = platforms.indexOf(target.slice(9));
      invalid = p < 0;
      $('platform').value = String(p);
    } else if (target.startsWith('layer:') || target.startsWith('day:')) {
      const key = target.startsWith('layer:') ? 'layer' : 'day';
      $(key).value = target.slice(key.length+1);
      invalid = !active(key);
    } else if (['answers','sources','summary','unranked','without'].includes(target)) {
      $('scope').value = target;
    } else invalid = true;
    // Keep the live modal outside the report's serialized HTML.
    (article.parentElement || doc.body).append(dlg);
    opened = dlg;
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open','');
    filter(rowIndex);
  }
  article.addEventListener('click',event=>{
    const trigger = event.target.closest?.('[data-open]');
    if (!trigger || !article.contains(trigger)) return;
    event.preventDefault();
    open(trigger);
  });
  article[bound] = true;
}
