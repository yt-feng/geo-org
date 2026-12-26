// Online, offline and PDF renderers share the same tables, cohorts and narrative.
import {story} from './story.js';
import {diagnosisModel} from './diagnosis.js';
import {evidenceModel} from './evidence.js';
import {platformName} from './platforms.js';

const number = n => n.toLocaleString('zh-CN');
const pct = n => n == null ? '—' : n>0 && n<.001 ? '<0.1%' : Number((100*n).toFixed(1))+'%';
const share = (n,total) => total ? (100*n/total).toFixed(2)+'%' : '—';
const frac = s => s.known ? s.yes+'/'+s.known : '—';
const id = n => 'Q'+String(n).padStart(2,'0');
const cut = (s,max=70) => {
  const chars=Array.from(String(s??'').trim());
  return chars.length>max?chars.slice(0,max-1).join('')+'…':chars.join('');
};
const sections=['核心判断','问题矩阵','平台与趋势','品牌对照','回答原话','声量与证据','引用与原题','行动与方法'];
const table=(heads,rows,widths=[],style='')=>({kind:'table',heads,rows,widths,style});
const title=text=>({kind:'title',text});
const note=text=>({kind:'note',text});
const box=(label,text)=>({kind:'box',label,text});
const button=(label,open)=>({label,open});
const page=(i,heading,lead,...blocks)=>({index:i,label:sections[i-1],heading,lead,blocks:blocks.filter(Boolean)});
const kpis=(...items)=>({kind:'kpis',items});
function popular(values,n=3){
  const counts=new Map();
  for(const value of values)if(value)counts.set(value,(counts.get(value)||0)+1);
  return [...counts].sort((a,b)=>b[1]-a[1]).slice(0,n);
}
function hosts(rows){
  return popular(rows.flatMap(r=>r.refs.map(ref=>{
    if(ref.domain)return ref.domain;
    try{return new URL(ref.url).hostname.replace(/^www\./,'');}catch{return null;}
  }))).map(([host])=>host).join(' / ')||'—';
}
const layerLabel={L1:'自然发现',L2:'竞品带入',L3:'点名诊断'};
export function reportBook(input){
  const s=story(input),{project,total,rows,questions,platforms,byQuestion,byPlatform,byDay,layers,trend,days,sources,imported,trial}=s;
  const analysis={...input,tasks:rows.filter(r=>r.answer&&r.status==='succeeded')};
  const diagnosis=diagnosisModel(analysis),evidence=evidenceModel(analysis);
  const from=input.from||days[0]||'',to=input.to||days.at(-1)||'';
  const meta=[from===to?from:from+' 至 '+to,input.platform?platformName(input.platform):'全部平台',trial?'单题试跑样本':imported?'历史导入':'正式监控'].filter(Boolean).join('　·　');
  const snap=project.snapshot;
  // Totals from an original dashboard must never follow a filtered slice.
  const snapshot=imported&&snap&&!input.platform&&snap.from===days[0]&&snap.to===days.at(-1)
    &&snap.answers===total.known&&(!from||from<=snap.from)&&(!to||to>=snap.to)?snap:null;
  const hitQuestions=byQuestion.filter(q=>q.yes);
  const hitPlatforms=byPlatform.filter(p=>p.yes);
  const covered=s.matrix.flat().filter(g=>g.known).length;
  const combos=questions.length*platforms.length;
  const natural=layers.L1, l1=diagnosis.summaries.L1;
  const missing=total.n-total.known;
  const scope=natural.known===total.known?'自然提及率':'已知记录提及率';
  const intro=trial?'单题试跑样本，仅供核对采集结果，尚未形成正式基线。':!total.full?
    '暂无可分析的回答原文。仅展示已有记录的提及和位次，缺口不计作品牌缺席。':
    s.insights[0]||'提及、推荐位次与来源分开统计。可从问题和渠道查看原始证据。';
  const main=page(1,s.headline||project.name+' · 品牌诊断报告',intro,
    kpis([pct(total.rate),scope,frac(total)+' 条回答'],[hitQuestions.length+' / '+questions.length,'出现过品牌的问题','已知 '+byQuestion.filter(q=>q.known).length+' 题'],
      [hitPlatforms.length+' / '+platforms.length,'出现过品牌的平台','已知 '+byPlatform.filter(p=>p.known).length+' 个平台'],
      [number(total.full),'回答原文',number(total.n)+' 条记录 · '+missing+' 条未知']),
    {kind:'links',links:[button('查看全部记录','all'),button(total.yes+' 条提及','mentions'),button(missing+' 个缺口','gaps')]},
    title(byQuestion.some(q=>q.n>140)?'逐题记录分布 · 长序列以比例条展示':'每个圆点代表一条监测记录'),{kind:'dots'},
    note('按题号排列，题内按日期、平台排序。橙色为提及，绿色为未提及，空心为缺口。没有任务记录的位置不计入分母。'),
    hitQuestions.length===1&&box('唯一出现品牌的问法',hitQuestions[0].query+'　'+frac(hitQuestions[0])+'，提及率 '+pct(hitQuestions[0].rate)+'。其余问题共 '+(total.known-hitQuestions[0].known)+' 条已知记录。'),
    s.insights[1]&&box('优先核对',s.insights[1]),
    note('已覆盖 '+covered+' / '+combos+' 组问题与平台。自然发现、竞品带入和点名诊断的结果分开展示。'+(imported?'优先采用历史提及标记与原始位次。':'站内按配置的品牌名称及别名识别正文。')));
  const grids=[];
  for(let i=0;i<platforms.length;i+=8){
    const slice=platforms.slice(i,i+8);
    const matrix=byQuestion.map((q,j)=>[button(id(q.index),id(q.index)),...slice.map((_,k)=>frac(s.matrix[j][i+k])),frac(q),q.n-q.known]);
    grids.push(table(['题号',...slice.map(platformName),'合计','缺口'],matrix,[],'matrix'));
  }
  const matrix=page(2,s.matrix.flat().filter(g=>g.yes).length+' 组问题与平台出现过品牌',
    '每格为提及次数 / 有明确结论的记录数。点题号可打开回答。“—”表示没有可计入分母的记录。',...grids,
    title('按问题层级和场景对照'),
    table(['层级','问题场景','题号','提及 / 已知','提及率'],s.scenarios.map(g=>[g.layer,g.intent,g.indices.map(id).join('、'),frac(g),pct(g.rate)]),[9,27,34,17,13]),
    box('自然发现单独计算',natural.known?'未直接点名已配置品牌的问法中，'+frac(natural)+' 条有提及，提及率 '+pct(natural.rate)+'。':'本期没有可计算自然发现率的记录。点名后出现品牌不等于自然发现。'));
  const matched=trend.matched;
  const trends=page(3,days.length>1?'跨天比较先对齐问题和平台':'各平台的样本覆盖与提及',
    hitPlatforms.length?'出现过品牌的平台包括'+hitPlatforms.map(p=>platformName(p.platform)+'（'+frac(p)+'）').join('、')+'。':'当前范围内没有记录到品牌提及。',
    title('平台表现'),
    table(['平台','原文','提及 / 已知','提及率','缺口','有位次'],byPlatform.map(p=>[button(platformName(p.platform),'platform:'+p.platform),p.full,frac(p),pct(p.rate),p.n-p.known,p.ranked]),[24,12,20,17,12,15]),
    title('逐日提及率 · 同题同平台的自然发现对照'),
    table(['日期','全部问题','自然发现','固定样本','全部提及率'],byDay.map(d=>{
      const t=trend.days.find(x=>x.day===d.day);
      return [d.day,frac(d),t?frac(t.all):'—',t&&days.length>1?frac(t.matched):'—',pct(d.rate)];
    }),[22,19,20,18,21],'trend'),
    days.length>1&&matched.known?box('同题、同平台对齐后','连续 '+days.length+' 个监测日样本数一致的自然发现组合为 '+trend.pairs+' 组，合计 '+frac(matched)+'，提及率 '+pct(matched.rate)+'。缺少回答的平台不会被当成零提及。'):
      note('缺少可跨日对照的自然发现样本，暂不推断趋势。'));
  const rivals=snapshot?.brands||[];
  const comparison=page(4,project.name+'与竞品的相对位置',
    snapshot?'历史看板与正文分析分开列示。一个回答可以提到多个品牌。':'只看自然发现层，按本项目配置的名称和别名识别。出现顺序仅反映正文中已配置品牌首次出现的先后。',
    rivals.length&&title('原始看板 · 采集周期内全部问题'),
    rivals.length&&table(['品牌','提及率','首推率','前三率'],rivals.map(r=>[r.name,r.rate,r.first,r.top3]),[40,23,19,18],'bars'),
    title('自然发现 · 正文识别'),
    l1.n?table(['品牌','出现的回答','出现率','首先出现','前三出现','与本品牌同现'],
      l1.brands.map((r,i)=>[r.name,r.appeared,pct(r.presence),r.first,r.top3,i?r.together:'—']),[24,16,13,15,14,18],'brands'):
      note('没有自然发现层的回答原文，本期不比较自然声量。'),
    total.ranked?box('原始位次',total.ranked+' 条有位次，平均第 '+Number(total.avgRank.toFixed(2))+' 位。第 1 位 '+total.first+' 条，前三 '+total.top3+' 条，前五 '+total.top5+' 条。未提供位次的记录不参加平均。'):
      note('未返回原始推荐位次。正文先后顺序不能代替推荐排名。'),
    snapshot?.positive&&note('原始看板对提及本品牌的回答标注正面占比 '+snapshot.positive+'。样本仅代表模型回答。'),
    title('不同层级的提及与覆盖'),
    table(['层级','已知记录','有提及','提及率','可读原文'],Object.entries(layers).map(([k,g])=>[k+' '+layerLabel[k],g.known,g.yes,pct(g.rate),g.full]),[29,17,18,17,19]));
  const positive=rows.filter(r=>r.mentioned===true);
  const samples=[...new Set([...s.examples,...positive.filter(r=>r.answer)])].filter(r=>r.quote&&r.mentioned).slice(0,10);
  const misses=byQuestion.filter(q=>q.known&&!q.yes&&q.quoteRow?.quote).slice(0,3).map(q=>q.quoteRow);
  const quotes=[...samples,...misses];
  const readings=evidence.groups.flatMap(g=>g.rows).filter(r=>r.rank);
  const examples=page(5,'模型怎样描述品牌和替代选择',quotes.length?
    '节选来自当前范围的回答。品牌事实、数字、资质和效果仍需核对原始材料。点日期和平台可查看上下文。':'当前没有可展示的原文节选，提及标记无法还原推荐理由。',
    quotes.length&&table(['日期与平台','问题','回答原话节选','记录说明'],quotes.map(r=>[
      button(r.day.slice(5)+' '+platformName(r.platform),'row:'+rows.indexOf(r)),id(questions.indexOf(r.query)+1),cut(r.quote,100),
      r.mentioned?(r.rank?'原位次 '+r.rank:'提及 · 无原位次'):(r.quoteBrand?'对照 · '+r.quoteBrand:'未提及本品牌')]),[20,10,49,21],'quote'),
    readings.length&&box('可复核的描述',popular(readings.flatMap(r=>r.topics),5).map(([name,n])=>name+' '+n+' 条').join('，')||'没有足够明确的单一品牌描述。建议逐条查看品牌名前后的语境。'),
    samples.length<positive.length&&note('本节展示 '+samples.length+' 条提及摘录。其余记录可在原文中筛选。'),
    total.disagreements&&note('有 '+total.disagreements+' 条原始标记与正文匹配结果不一致，请在明细中逐条查看。'),
    note('推荐线索只用于定位原文。共同列名、描述特点和明确首推须分别判断。'));
  const titleHit=r=>String(r.title||'').toLowerCase().includes(project.name.toLowerCase());
  const silent=rows.find(r=>r.mentioned===false&&r.answer&&r.refs.some(titleHit));
  const own=rows.find(r=>r.officialCited&&r.mentioned);
  const describe=r=>r.day+' '+platformName(r.platform)+' · '+id(questions.indexOf(r.query)+1);
  const nameExamples=[];
  if(silent)nameExamples.push([button(describe(silent),'row:'+rows.indexOf(silent)),cut(silent.refs.find(titleHit).title,52),'来源标题有品牌名，回答未提及。']);
  if(own)nameExamples.push([button(describe(own),'row:'+rows.indexOf(own)),cut(own.quote,60),'有官网引用标记，需核对原文能否支持该句。']);
  const shares=page(6,'回答声量与来源声量',l1.n?'自然发现层共有 '+l1.mentions+' 次配置品牌词出现，'+l1.citations+' 个品牌与引用条目的对应关系。两项指标分母不同。':'自然发现层没有可分析的正文，来源明细仍按当前筛选范围展示。',
    l1.n&&table(['品牌','正文次数','回答声量','来源命中','来源声量'],l1.brands.map(r=>[r.name,r.mentions,share(r.mentions,l1.mentions),r.citations,share(r.citations,l1.citations)]),[28,16,20,16,20]),
    note('回答声量按正文中品牌词总出现次数计算，重复出现计次。来源声量按有引用标记且标题或摘要出现品牌词的条目计算，每条对同一品牌最多计一次。'+(l1.citations<50?'可识别的品牌来源样本偏少，解读需谨慎。':'')),
    title('从来源列表追到回答 · 全部层级'),
    kpis([number(sources.total),'来源条目','保留重复出现'],[number(sources.cited),'有引用标记','含正文编号匹配'],[number(sources.official),'官网条目','按配置域名'],[number(sources.officialCited),'官网引用','已标明引用']),
    snapshot&&box('逐条回收与原始看板对照','看板合计 '+number(snapshot.refs)+' 条，明细可辨认 '+number(sources.total)+' 条。差额 '+number(Math.abs(snapshot.refs-sources.total))+' 条。按正文编号匹配的来源仍需逐句核对。'),
    nameExamples.length&&table(['查看原答','来源标题或正文节选','核对提示'],nameExamples,[26,42,32]),
    title('按层级查看引用构成'),
    table(['问题层级','已引用','官网','公共与研究等','电商与社区','其他引用','仅检索','未标注'],evidence.groups.map(g=>{
      const x=g.summary;return [g.code+' '+layerLabel[g.code],x.cited,x.counts.own,x.authority,x.commercial,x.counts.self+x.counts.other,x.search,x.unknown];
    }),[19,10,8,16,14,12,10,11]),
    note('已引用按域名分为四类。公共与研究等包括公共机构、研究机构及新闻媒体。其他引用包括平台自身和未能归类的域名。仅检索和未标注另计。'));
  const domains=snapshot?.domains||sources.domains;
  const sourceTotal=snapshot?.refs??sources.total;
  const original=page(7,'引用来源与全部原题',domains.length?'出现最多的来源为 '+domains[0].name+'，共 '+number(domains[0].n)+' 条。来源数按条目累计，包含重复文章。':'没有足够的来源明细。下表保留每道原题及可用记录。',
    domains.length&&title(snapshot?'原始看板 · 前十项来源':'按列示条目统计的主要域名'),
    domains.length&&table(['来源','条目','占比','来源','条目','占比'],Array.from({length:Math.min(5,Math.ceil(domains.length/2))},(_,i)=>
      [domains[i*2],domains[i*2+1]].flatMap(r=>r?[r.name,r.n,share(r.n,sourceTotal)]:['','',''])),[25,11,14,25,11,14]),
    title('点题号查看该题全部回答与来源'),
    table(['题号','问题','提及 / 已知','前三来源'],byQuestion.map((q,i)=>[button(id(q.index),id(q.index)),q.query,frac(q),snapshot?.questionSources?.[i]||hosts(q.rows)]),[10,42,15,33],'prompts'));
  const actions=page(8,'优先行动与复测方法','先核实多次提及的问题，兼顾不同场景。建议根据题干与正文关键词归类，不会自动启动新采集。',
    s.actions.length&&table(['问题','判断依据','下一步','验收指标'],s.actions.map(a=>[
      button(id(a.index)+' '+a.title,id(a.index)),a.why,a.next,a.measure]),[19,24,37,20],'actions'),
    !s.actions.length&&box('先补齐可核对的材料','核对日期、问题和渠道，确认历史记录里是否有可用原文。'),
    box('同口径复测','固定问题、品牌词、渠道与观察天数，单独比较两期都有有效回答的组合。分别报告自然提及率、进入前三的次数、回答声量和官网引用。'),
    title('数据说明'),
    note('L1 自然发现不点名已配置品牌。L2 只点名竞品，观察本品牌是否进入替代选择。L3 主动点名本品牌，核实描述和事实。各层单独判断。'),
    note('提及率按有明确结论的回答计，每条最多计一次。原始标记和按品牌词重算的结果可能不同。缺口与失败不算未提及。站内统计不用于推断销售、到店或市场份额。'));
  return {name:project.name,project,meta,from,to,story:s,analysis,diagnosis,evidence,pages:[main,matrix,trends,comparison,examples,shares,original,actions]};
}
