const fold = value => String(value ?? '').normalize('NFKC').toLowerCase().trim();
const unique = a => [...new Set(a)];
const normalizeLines = s => s.normalize('NFKC').replace(/https?:\/\/[^\s)\]。，！？；]+/gi, '')
  .replace(/\*\*|__|`/g, '').replace(/[ \t]+/g, ' ').trim();
// Each token belongs to a single tracked brand. Long names take precedence over
// overlapping short names and English initials do not match parts of other words.
function brandMatcher(project) {
  const lexicon = new Map();
  const names = [project.name];
  for (const alias of [project.name, ...(project.aliases || [])]) {
    if (fold(alias)) lexicon.set(fold(alias), project.name);
  }
  for (const name of project.competitors || []) {
    if (!fold(name) || lexicon.has(fold(name))) continue;
    lexicon.set(fold(name), name);
    names.push(name);
  }
  const phrases = [...lexicon.keys()].sort((a,b) => b.length - a.length).map(word => {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return (/^[a-z0-9]/.test(word) ? '(?<![a-z0-9])' : '') + escaped +
      (/[a-z0-9]$/.test(word) ? '(?![a-z0-9])' : '');
  });
  const expression = new RegExp(phrases.join('|') || '(?!)', 'giu');
  function matches(text) {
    const hits = [];
    for (const hit of text.matchAll(expression)) {
      const brand = lexicon.get(fold(hit[0]));
      if (brand) hits.push({brand, index: hit.index, end: hit.index + hit[0].length});
    }
    return hits;
  }
  return { names, matches };
}

const positiveWords = /性价比高|值得信赖|值得购买|值得推荐|口碑好|优秀|不错|很好|好吃|好评|优质|实惠|性价比不错|稳定|可靠|便利|方便|首选|推荐|适合|领先|优势|满意|\b(?:excellent|reliable|recommended|affordable|great|good)\b/gi;
const negativeWords = /不值得推荐|不推荐|不建议|不适合|不可靠|不稳定|不满意|不方便|不理想|不好|较差|差评|不足|缺点|劣势|昂贵|偏贵|过高|投诉|失望|难吃|问题频发|避雷|\b(?:not recommended|avoid|unreliable|bad|poor|expensive|disappointing)\b/gi;
const topics = [
  ['价格与性价比', /价格|定价|实惠|性价比|便宜|昂贵|偏贵|price|cost|afford/i],
  ['品牌与口碑', /口碑|评价|知名度|好评|差评|声誉|信赖|reputation|review/i],
  ['服务与售后', /客服|服务|售后|响应|投诉|service|support/i],
  ['质量与稳定性', /质量|品质|稳定|可靠|耐用|quality|reliab/i],
  ['购买与便利度', /门店|网点|渠道|配送|购买|方便|便利|delivery|store/i],
  ['功能与体验', /体验|功能|性能|易用|操作|performance|feature|experience/i],
  ['口味与食材', /口味|口感|食材|新鲜|好吃|难吃|taste|flavor/i],
  ['规模与覆盖', /覆盖|规模|连锁|市占|市场份额|coverage|market share/i],
];
function sentiment(text, hits, target) {
  const snippets = new Set();
  for (const [i, hit] of hits.entries()) {
    if (hit.brand !== target) continue;
    const left = text.slice(Math.max(hit.index - 32, hits[i-1]?.end || 0), hit.index).split(/[。!！？?;；\n,，]/).pop();
    const right = text.slice(hit.end, Math.min(hit.end + 60, hits[i+1]?.index ?? text.length)).split(/[。!！？?;；\n]/)[0];
    snippets.add(left + ' ' + right);
  }
  const sample = [...snippets].join('\n');
  const negatives = sample.match(negativeWords) || [];
  const positives = sample.replace(negativeWords, '').match(positiveWords) || [];
  const tone = !snippets.size ? null : positives.length > negatives.length ? 'positive' :
    positives.length < negatives.length ? 'negative' : 'neutral';
  return {
    tone, terms: unique([...negatives, ...positives]).slice(0, 5),
    topics: topics.filter(([,pattern]) => pattern.test(sample)).map(([name]) => name),
  };
}

export function classifyLayer(project, query) {
  const hits = brandMatcher(project).matches(String(query || '').normalize('NFKC'));
  if (hits.some(h => h.brand === project.name)) return 'L3';
  return hits.length ? 'L2' : 'L1';
}

// Compile the matcher once for all answers from a project. Only references
// explicitly cited by the platform count towards a brand's Source SOV.
export function createInspector(project) {
  const {names,matches} = brandMatcher(project);
  function inspect(task) {
    const text = normalizeLines(String(task.answer ?? ''));
    const hits = matches(text);
    const order = unique(hits.map(h => h.brand));
    const counts = new Map(names.map(name=>[name,{name,mentions:0,rank:null,sourceHits:0}]));
    for (const {brand} of hits) counts.get(brand).mentions++;
    order.forEach((name,i)=>{ counts.get(name).rank = i+1; });
    for (const ref of (Array.isArray(task.refs) ? task.refs : [])) {
      if (ref?.cited !== true) continue;
      const labels = normalizeLines([ref.title,ref.snippet].join(' '));
      for (const name of unique(matches(labels).map(h=>h.brand))) counts.get(name).sourceHits++;
    }
    const start = Math.max(0,(hits.find(h=>h.brand===project.name)?.index || 0) - 25);
    return {brands:[...counts.values()],order,rank:order.indexOf(project.name)+1,
      excerpt:(start ? '…' : '') + text.slice(start,start+145) + (text.length > start+145 ? '…' : ''),
      ...sentiment(text,hits,project.name)};
  }
  return {names,inspect};
}
export function inspectAnswer(project, task) {
  const {brands,tone} = createInspector(project).inspect(task);
  return {brands,sentiment:tone || 'unmentioned'};
}
