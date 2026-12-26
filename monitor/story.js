import {classifyLayer, createInspector} from './metrics.js';

const text = v => typeof v==='string' ? v.trim() : '';
const visible = v => /[^\s\p{Cf}\p{Cc}]/u.test(text(v));
const strings = values => [...new Set(values.map(text).filter(Boolean))];
const fold = value => text(value).normalize('NFKC').toLowerCase().replace(/\s+/g,' ');
const ratio = (n,d) => d ? n/d : null;
const sum = (rows,fn) => rows.reduce((n,r)=>n+Number(fn(r)),0);
const count = (rows,fn) => sum(rows,r=>!!fn(r));
const key = (...items) => JSON.stringify(items);
const validRank = n => Number.isSafeInteger(n) && n>0;
const pair = r => key(r.query,r.platform);
const validDay = day => /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day))
  && new Date(day).toISOString().slice(0,10)===day;
const qid = index => 'Q'+String(index).padStart(2,'0');
const clip = (s,n=45) => {
  const part=[...s.slice(0,n*2+1)];
  return part.length>n ? part.slice(0,n).join('')+'…' : s;
};
const question = q => qid(q.index)+'「'+clip(q.query)+'」';
const layers = ['L1','L2','L3'];

function groups(rows,fn) {
  const result=new Map();
  for(const row of rows){
    const id=fn(row);
    if(!result.has(id))result.set(id,[]);
    result.get(id).push(row);
  }
  return result;
}
function frequent(values) {
  const counts=new Map();
  for(const name of values) if(name)counts.set(name,(counts.get(name)||0)+1);
  return Array.from(counts,([name,n])=>({name,n})).sort((a,b)=>b.n-a.n);
}

// A historical import permits one record per date/question/channel. Live
// observations may repeat the same combination and are identified by task ID.
function selectRows({project,tasks=[],platform,from,to}) {
  const filtered=[];
  for(const raw of tasks) {
    if(!raw || !visible(raw.query) || !visible(raw.platform))continue;
    if(project.id && raw.project && project.id!==raw.project)continue;
    const day=validDay(raw.day) ? raw.day : '';
    if(platform && text(raw.platform)!==platform)continue;
    if((validDay(from) && (!day || day<from)) || (validDay(to) && (!day || day>to)))continue;
    const kind=raw.kind || (project.imported?'import':'manual');
    filtered.push({...raw,day,kind,query:text(raw.query),platform:text(raw.platform)});
  }
  const trial=filtered.length>0 && filtered.every(t=>t.kind==='sample');
  const unique=new Map();
  let duplicates=0;
  for(const r of filtered) {
    if(!trial && r.kind==='sample')continue;
    const imported=r.kind==='import';
    const id=imported && r.day ? key('archive',r.day,r.query,r.platform) :
      r.id!=null && r.id!=='' ? key('task',r.id) : Symbol();
    const previous=unique.get(id);
    if(!previous) { unique.set(id,r); continue; }
    duplicates++;
    if(imported) {
      // Match the importer's gap-filling semantics, including a previous false.
      if(!visible(previous.answer) && visible(r.answer)) {
        Object.assign(previous,{answer:r.answer,status:r.status,contentKind:r.contentKind});
        if(r.refs?.length)previous.refs=r.refs;
      }
      if(!visible(previous.summary))previous.summary=r.summary;
      if(!previous.refs?.length)previous.refs=r.refs;
      previous.mentioned ??= r.mentioned;
      if(!validRank(previous.rank))previous.rank=r.rank;
    } else if(previous.status!=='succeeded' && r.status==='succeeded') unique.set(id,r);
  }
  return {trial,duplicates,items:[...unique.values()]};
}

function stats(rows) {
  const n=rows.length, known=count(rows,r=>r.mentioned!=null), yes=count(rows,r=>r.mentioned===true);
  const ranked=rows.filter(r=>r.rank!=null);
  const full=count(rows,r=>r.contentKind==='full'), summary=count(rows,r=>r.contentKind==='summary');
  return {n,known,yes,rate:ratio(yes,known),full,summary,missing:n-full-summary,unknown:n-known,
    marked:count(rows,r=>r.officialMentioned!=null),recomputed:count(rows,r=>r.basis==='text'),
    disagreements:count(rows,r=>r.disagrees),ranked:ranked.length,first:count(ranked,r=>r.rank===1),
    top3:count(ranked,r=>r.rank<=3),top5:count(ranked,r=>r.rank<=5),
    avgRank:ratio(sum(ranked,r=>r.rank),ranked.length)};
}

// Intent is inferred from the question alone. Topic frequencies below refer to
// answers, and never imply that a topic actually describes the tracked brand.
const intents=[
  ['加盟与合作',/加盟|开店|开(?:一[家间个]|个|家|间|小|新).{0,6}店|底商|经销|招商|代理商|franchise|distribut(or|ion)/i,
    '核对合作条件','先确认是否接受合作，再列明适用区域、初始费用、持续费用和官方联系人。将问题中的预算保留为假设。'],
  ['通勤与时效',/通勤|上班|地铁|赶时间|出餐|排队|高峰|赶车|取餐|commut|rush hour|on the go/i,
    '记录一条真实路线','从实际出发点记录路线、可用时段与等候时间，标明测量日期和高峰时段的差异。'],
  ['服务与维护',/维护|培训|维修|售后|退[换货款]|保修|故障|耗材|维保|support|repair|warranty|maintenance/i,
    '整理服务流程','列清受理入口、适用条件、处理步骤和时限依据，注明不适用的情况。'],
  ['本地与渠道',/连锁店|门店|网点|附近|周边|哪里[有买]|哪[儿里].{0,5}买|哪座城市|在哪|地址|营业|渠道|门市|near me|stores?|where to buy/i,
    '核对可用地点和渠道','核实实际地点、营业或服务时段、供应范围和官方查询入口，并注明最后核对日期。'],
  ['人群与场景',/全家|家[庭人]|一家老小|老人|孩子|婴幼儿|儿童|新手|初学|学生|户外|周末|kids?|family|beginners?/i,
    '编写分场景指南','按问题中的人群和场合列出可选方案，核对适用条件、可选规格与使用限制。'],
  ['信任与依据',/口碑|安全|证据|认证|资质|召回|担心|放心|可信|评价|副作用|测评|真假|靠谱吗|trust|safe|reviews?|evidence/i,
    '补充可核验的依据','对照一手文件列明事实、适用对象、有效期和限制，保留可查出处。'],
  ['价格与预算',/预算|收费|价格|报价|费用|多少钱|性价比|成本|便宜|budget|cost|pric(e|ing)|afford/i,
    '说明价格构成','按相同规格拆分一次性与持续费用，标明报价日期、包含项和适用范围。'],
  ['选型比较',/对比|区别|哪个更|选哪|代替|替代|同类|相比|差异|差别|优缺点|竞品|还是|compare|versus|\bvs\b|alternative/i,
    '制作同口径对照表','按原问题列出选择条件，给每项差异附上可核对的规格、样例和出处。'],
  ['产品与能力',/工艺|原料|成分|材料|制作|现[制做蒸]|技术|性能|功能|参数|规格|配置|服务能力|feature|ingredient|specification/i,
    '解释产品和服务差异','整理可核实的工艺、参数或服务方式，配一条真实使用案例并说明限制。'],
  ['选择与发现',null,'回答具体选择问题','围绕原题列出用户会核对的选择条件，配上可查询的产品实例与原始出处。']
];
const topicRules=[
  ['地点与覆盖',/门店|连锁|覆盖|地址|位置|网点|区域|门市|路线|location|stores?|coverage/i],
  ['效率与时段',/效率|快速|耗时|速度|时间|出餐|高峰|通勤|营业|等候|排队|speed|hour|fast|latency/i],
  ['价格与费用',/价格|费用|成本|性价比|收费|优惠|预算|价位|报价|price|budget|cost/i],
  ['体验与品质',/品质|口感|质地|体验|口味|口碑|稳定|质量|口感|可靠|quality|experience|reliab/i],
  ['选择与规格',/型号|系列|规格|容量|选择|场景|人群|适用|model|specification|suitable/i],
  ['功能与工艺',/工艺|现[制蒸做]|制作|原料|成分|功能|配方|性能|技术|参数|feature|technology|ingredient/i],
  ['资质与证据',/资质|依据|认证|检测|合规|监管|备案|研究|临床|证据|certif|research|evidence/i],
  ['服务与保障',/支持|售后|保修|退换|配送|服务|维护|培训|warranty|delivery|support|service/i],
  ['合作与运营',/加盟|投资|经营|运营|招商|合作|代理|franchise|cooperation/i]
];

// Query-specific editorial checks. These are requests for verification, never
// claims about availability, terms, processes or the brand's actual products.
function planFor(query,project) {
  const [intent,,title,next]=intents.find(([,rule])=>!rule||rule.test(query));
  const plan=(intent,title,action,measure,terms)=>({intent,title,action,measure,terms:terms.split(' ')});
  const context=query+' '+text(project.category);
  const food=/早餐|早饭|午饭|晚餐|夜宵|小吃|餐饮|餐厅|餐馆|食品|主食|菜单|口味|外卖|饮品|咖啡|烘焙|甜品|点心|饭店|面馆|包子|馒头|豆浆|肉包|现蒸|出餐|breakfast|lunch|restaurant|bakery|cafe|coffee shop/i
    .test(context) && !/软件|系统|咖啡机|豆浆机|设备采购|接入|\bapi\b|software/i.test(context);
  const local=/附近|周边|哪[儿里]可以买|网点|连锁店|门店|分店|实体店|地址|营业|near me|stores?\b/i.test(query);
  const family=/一家老小|亲子|家[庭人]|全家|孩[子童]|老人|老年|儿童|小朋友|幼儿|宝宝|family|kids?|children/i.test(query);
  const cost=/预算|费用|成本|投资|价[格钱]|报价|[\d一二三四五六七八九十百几][万千]|budget|cost|price/i.test(query);
  const transit=/地铁|轻轨|车站|公交|赶车|subway|metro|station/i.test(query);
  if(intent==='加盟与合作') {
    if(/经销|代理|分销|distribut/i.test(query))return plan(intent,'核实授权和供货条款',
      '逐项核对授权区域、供货主体、首批订量、退换规则和官方申请入口，注明政策日期。',
      '可核实的授权条款与申请入口','授权 供货 经销 代理 区域 政策');
    if(cost)return plan(intent,'拆分开店预算',
      '先核对是否开放加盟。按当地租金、装修设备、首批进货和持续收费拆表，逐项附报价日期。题中金额仅作假设。',
      '已获正式报价的费用项与待询价项','加盟费 投资 预算 租金 装修 设备 进货 管理费');
    if(/底商|铺位|店面|选址|面积|盘[下个]|商铺|街铺|租[金赁]/.test(query))return plan(intent,'核对铺位能否开店',
      '先查招商区域和店型要求。把面积、租期、设施条件及勘店流程与授权渠道的资料逐项对照。',
      '有书面依据的选址条件和待确认项','面积 选址 底商 店型 租金 商圈 客流 门面');
    return plan(intent,'查明开放合作的区域',
      '先向总部核对是否开放加盟、适用区域和门店类型，再列准入条件、培训、供货范围与官方咨询方式。',
      '合作状态、覆盖区域与条件的核实情况','加盟 招商 区域 选址 培训 总部 供货');
  }
  if(food) {
    if(intent==='通勤与时效'||transit)return transit ?
      plan('通勤与取餐','核实车站到店路线',
        '从实际站口步行到附近门店，记录出口、绕行距离、开门时间和热食品项供应时段，注明实测日期。',
        '可核实的站口路线数、同题提及天数','地铁 站口 出口 步行 顺路 沿线 营业') :
      plan('通勤与取餐','实测高峰取餐时间',
        '选取在营门店，在高峰时段记录到店、排队、付款、取餐各用多久。标明品项、日期与可预订方式。',
        '有完整计时的门店数、同题提及平台数','出餐 排队 高峰 即买 取餐 速度 预订');
    if(family)return /周末|搭配|配[上点一]?[^料方置送比]|套餐|饮品|饮料|早餐组合/.test(query) ?
      plan('家庭用餐','整理家庭餐食搭配',
        '按附近门店实际菜单列出主食和饮品的搭配、份量、配料、合计价格与'+(query.includes('周末')?'周末':'当日')+'供应时段，附更新日期。',
        '可查套餐或搭配数、同题提及平台数','套餐 搭配 豆浆 饮品 周末 份量 配料') :
      plan('家庭用餐','核对菜单和配料',
        '按在售品项核实配料、过敏原信息、份量和口味差异，附门店菜单或产品标签。涉及特定人群的表述单独复核。',
        '配料和规格可追溯的品项数','配料 食材 过敏 口味 清淡 老人 孩子');
    if(/现蒸|蒸制|现包|出笼|蒸[煮箱笼]|复蒸/.test(query))return plan('制作与选品','核实蒸制流程',
      '按门店和品项核对制作地点、配送状态、到店蒸制或复热方式与出笼时段，用门店记录说明差异。',
      '有工艺和供应时段依据的品项数','现蒸 现包 复蒸 复热 出笼 现做 半成品');
    if(local)return plan('本地与渠道','校对当地门店表',
      '按问题所指地区核实在营门店、地址、营业时间与当日供应品项。对照官网、地图和门店页，标明最近核验日期。',
      '门店信息一致率、同题提及天数','门店 分店 营业 地址 网点 连锁 覆盖');
    if(/选[择出]?一|只[选买推]|哪家|哪个牌[子品]|哪[个种]品牌|首选|推荐/.test(query))return plan('制作与选品','列出选购依据',
      '从实际菜单选取同类品项，逐项核对规格、价格、制作方式和供应时段，说明哪些差异会改变选择。',
      '有来源的选购条件数、同题提及平台数','口味 口感 食材 品质 现做 价格 性价比');
  }
  if(/接入|集成|对接|\bapi\b|\bsdk\b|迁移|数据导入|integration|migration/i.test(query))
    return plan('接入与迁移','验证接入步骤',
      '以真实支持的版本演示从授权到返回结果的最短路径，列出必填字段、配额、失败示例与文档日期。',
      '可复现的接入步骤与未覆盖的限制项','接入 版本 接口 配额 授权 迁移');
  if(/兼容|适配|compatib/i.test(query))
    return plan('产品与能力','列出已验证的兼容组合',
      '按型号、版本和使用环境列出实测组合。区分已验证、有限支持和未测试的条件，附测试日期。',
      '已复测的型号或版本组合数','适配 版本 兼容 型号 环境 系统');
  if(/采购|招投标|招标|企业选型|供应商|procurement|vendor/i.test(query))
    return plan('采购与选型','补齐采购核对表',
      '对照采购场景列出交付范围、验收标准、报价有效期和售后责任，逐项附规格书或合同条款样例。',
      '有书面依据的采购条件数','交付 报价 采购 资质 售后 验收');
  if(/订阅|套餐|按月|按年|续费|subscription/i.test(query))
    return plan('价格与预算','核算套餐实际费用',
      '对照在售方案，按同一用量核算月费、超额费用和续费价格，附当前价目表与取消条件。',
      '可复算的套餐数和待确认收费项','续费 套餐 用量 超额 订阅 价格');
  return {intent,title,action:next,terms:[],measure:''};
}

function host(s) {
  const value=text(s);
  if(!value)return '';
  try {
    const u=new URL(/^[a-z]+:/i.test(value)?value:'https://'+value);
    const domain=u.hostname.replace(/^www\./,'').replace(/\.$/,'');
    return ['http:','https:'].includes(u.protocol) && !u.username && !u.password && domain.includes('.')?domain:'';
  } catch {return '';}
}
function sourceStats(rows) {
  const refs=rows.flatMap(r=>r.refs);
  const cited=count(refs,r=>r.cited===true), search=count(refs,r=>r.cited===false);
  return {total:refs.length,withRefs:count(rows,r=>r.refs.length),cited,search,unknown:refs.length-cited-search,
    official:sum(rows,r=>r.official),officialCited:sum(rows,r=>r.officialCited),
    brandTitles:sum(rows,r=>r.brandTitles),brandCited:sum(rows,r=>r.brandCited),
    domains:frequent(rows.flatMap(r=>r.domains))};
}

// Preserve visible words from the original sentence. A following paragraph may
// clarify a standalone heading but never changes any mention or position metric.
function quoteFor(answer,order,project,inspect) {
  const none={quote:'',quoteBrand:'',quoteScope:'none'};
  if(!answer)return none;
  const target=order.includes(project.name);
  const brand=target ? project.name : order[0];
  const aliases=target ? [brand,...(project.aliases||[])] : brand ? [brand] : [];
  const names=new Set(aliases.map(fold));
  const plain=s=>s.replace(/\*\*|__|`/g,'').trim()
    .replace(/^(?:#{1,6}\s*)?(?:[-+*]\s+|\d+[.、)）]\s*)?/,'').replace(/[：:]$/,'').trim();
  const scope=target?'target':brand?'competitor':'answer';
  let fallback;
  const chunks=answer.matchAll(/[^。！？!?；;\n]+[。！？!?；;\n]?/gu);
  for(const item of chunks) {
    const s=text(item[0]);
    if(!s || /^(?:https?:\/\/|!\[|\|[-: ]+\|)/i.test(s))continue;
    if(!brand) return {quote:clip(s,130),quoteBrand:'',quoteScope:'answer'};
    const found=inspect({answer:s}).order;
    if(!found.includes(brand))continue;
    const shared=found.length>1;
    let quote=s;
    if(names.has(fold(plain(s)))) {
      const rest=answer.slice(item.index+item[0].length,item.index+item[0].length+360);
      const next=rest.trimStart().match(/^[^。！？!?；;\n]+[。！？!?；;]?/u)?.[0]?.trim();
      if(!next || /^(?:#{1,6}\s|[-+*>|~`]|_{2}|\d+[.、)）]|https?:|!?\[)/i.test(next) ||
          inspect({answer:next}).order.length)continue;
      quote=plain(s)+'\n'+next;
    } else if(s.length>130) {
      const offsets=aliases.map(name=>s.toLowerCase().indexOf(name.toLowerCase())).filter(i=>i>=0);
      if(offsets.length) {
        const begin=Math.max(0,Math.min(...offsets)-30);
        if(begin>0)quote='…'+s.slice(begin);
      }
    }
    const result={quote:clip(quote,130),quoteBrand:brand,quoteScope:shared?'shared':scope};
    if(!shared)return result;
    fallback ||= result;
  }
  return fallback || none;
}

function normalize(items,project,layersByQuery) {
  const {inspect}=createInspector(project);
  const fullNames=project.aliases?.length ? createInspector({...project,aliases:[]}).inspect : inspect;
  const site=host(project.official);
  const markedTitles=new Map();
  return items.map(raw=>{
    const imported=raw.kind==='import';
    const summary=visible(raw.summary)?raw.summary:'';
    const status=raw.status || (imported ? visible(raw.answer)?'succeeded':summary?'summary':'missing':'unknown');
    const full=status==='succeeded' && (!raw.contentKind || raw.contentKind==='full') && visible(raw.answer);
    const answer=full ? raw.answer : '';
    const contentKind=full?'full':summary?'summary':'missing';
    const refs=Array.isArray(raw.refs) ? raw.refs.filter(r=>r&&typeof r==='object'&&!Array.isArray(r)) : [];
    const result=full?inspect({answer}):null;
    const literal=!full||inspect===fullNames ? result : fullNames({answer});
    const order=result?.order || [];
    const textMentioned=full?!!result.rank:null;
    const officialMentioned=imported&&typeof raw.mentioned==='boolean' ? raw.mentioned : null;
    const rank=imported && validRank(raw.rank) ? raw.rank : null;
    const mentioned=officialMentioned ?? textMentioned;
    const basis=officialMentioned!=null?'official':full?'text':'unknown';
    const disagrees=officialMentioned!=null && full && officialMentioned!==textMentioned;
    const domains=[];
    let cited=0,official=0,officialCited=0,brandTitles=0,brandCited=0;
    for(const ref of refs) {
      const domain=host(ref.url||ref.domain);
      if(domain)domains.push(domain);
      const isCited=ref.cited===true;
      if(isCited)cited++;
      if(site && (domain===site || domain.endsWith('.'+site))) {
        official++; if(isCited)officialCited++;
      }
      const title=text(ref.title);
      if(title) {
        if(!markedTitles.has(title))markedTitles.set(title,!!inspect({answer:title}).rank);
        if(markedTitles.get(title)) { brandTitles++; if(isCited)brandCited++; }
      }
    }
    const topics=full?topicRules.filter(([,rule])=>rule.test(answer)).map(([label])=>label):[];
    return {...raw,status,answer,summary,contentKind,refs,rank,mentioned,officialMentioned,textMentioned,basis,disagrees,
      order,layer:layersByQuery.get(raw.query),topics,domains,cited,official,officialCited,brandTitles,brandCited,
      literal:literal?.brands || [],...quoteFor(answer,order,project,inspect)};
  });
}

// Compare only natural questions with an identical count of comparable records
// on every observed date. Keep the original labels and text fallback distinct.
function matchedTrend(rows,days) {
  const dated=rows.filter(r=>r.day);
  const eligible=dated.filter(r=>r.mentioned!=null);
  const accepted=new Set();
  if(days.length>=2) {
    for(const [id,list] of groups(eligible,pair)) {
      const byDate=groups(list,r=>r.day);
      if(byDate.size!==days.length)continue;
      const sizes=new Set([...byDate.values()].map(s=>key(s.length,count(s,r=>r.basis==='official'))));
      if(sizes.size===1)accepted.add(id);
    }
  }
  const matched=eligible.filter(r=>accepted.has(pair(r)));
  const byDate=groups(dated,r=>r.day), byMatched=groups(matched,r=>r.day);
  return {pairs:accepted.size,all:stats(dated),matched:stats(matched),
    days:days.map(day=>({day,all:stats(byDate.get(day)||[]),matched:stats(byMatched.get(day)||[])}))};
}

function brandComparison(project,rows) {
  const {names}=createInspector({...project,aliases:[]});
  const bodies=rows.filter(r=>r.answer);
  return names.map((name,i)=>{
    const yes=count(bodies,r=>r.literal[i].rank);
    return {name,n:bodies.length,yes,rate:ratio(yes,bodies.length),
      mentions:sum(bodies,r=>r.literal[i].mentions),
      first:count(bodies,r=>r.literal[i].rank===1),
      top3:count(bodies,r=>r.literal[i].rank && r.literal[i].rank<=3),
      only:count(bodies,r=>r.literal[i].rank && !r.literal[0].rank)};
  });
}

function describe(query,index,layer,rows,project) {
  const {intent,title,action,measure,terms}=planFor(query,project);
  const termCounts=terms.map(name=>({name,n:count(rows,r=>r.answer.includes(name))}))
    .filter(term=>term.n).sort((a,b)=>b.n-a.n);
  const topicCounts=frequent(rows.flatMap(r=>r.topics));
  const topics=topicCounts.slice(0,4).map(item=>item.name);
  const quoteRow=rows.find(r=>r.quote && r.quoteScope==='target' && r.mentioned) ||
    rows.find(r=>r.quote && r.mentioned) || rows.find(r=>r.quote && r.quoteScope==='competitor') ||
    rows.find(r=>r.quote) || null;
  const rival=frequent(rows.filter(r=>r.answer && r.mentioned===false)
    .flatMap(r=>r.order.filter(n=>n!==project.name)))[0] || null;
  return {query,index,layer,rows,intent,topics,topicCounts,termCounts,quote:quoteRow?.quote||'',quoteRow,
    leadRival:rival,sources:sourceStats(rows),title,action,measure,...stats(rows)};
}

function propose(q,trial,imported) {
  const {query,index,layer,intent,quote,quoteRow,leadRival}=q;
  let title=q.title, next=q.action, measure=q.measure||'同题提及次数与可判断记录数，以及涉及的平台数';
  let why=qid(index)+(q.known?` 提及 ${q.yes}/${q.known}。`:' 尚无可判断提及情况的记录。');
  if(trial) {
    title='核对单题试跑';
    next='对照原问题与采集设置，检查返回的正文和来源，再决定是否纳入正式题组。';
    measure='原文完整性和平台设置';
  } else if(!q.full) {
    title=q.summary?'补回完整原文':'补齐回答记录';
    next=imported?'回查对应日期与平台的原始回答，保留已有标记和位次。':'核对任务状态，记录未成功或空正文的原因，按同一问题补采。';
    measure='已取得完整正文的记录数';
  } else if(q.disagreements) {
    title='核对原始标记与正文';
    why+=`${q.disagreements} 条原始标记与项目品牌词匹配结果不同。`;
    next='逐条核对名称、简称和同名对象。保留原记录，单列差异原因。';
    measure='仍待核对的差异条数';
  } else if(layer==='L3') {
    title='核对点名后的事实描述';
    next='逐条核对回答中的主体、适用条件和时间范围，用原始出处标注事实及限制。'+next;
    measure='逐条核实的事实数、缺漏项和归属错误数';
  } else if(layer==='L2') {
    title='核实同场景替代条件';
    next='用相同条件列出问题中指定的品牌与本品牌的可查差异，写清各自适用边界。'+next;
    measure='同题进入候选的次数与双方同现的回答数';
  } else {
    if(leadRival) why+=`${leadRival.n} 条提及${leadRival.name}且未提及本品牌。`;
    if(q.termCounts.length) why+=`${q.termCounts[0].n}/${q.full} 条正文写到“${q.termCounts[0].name}”。`;
    else if(q.topicCounts.length) why+=`${q.topicCounts[0].n}/${q.full} 条正文涉及${q.topicCounts[0].name}。`;
    if(q.yes && !q.measure) {
      next+='保留本次提及的原句与出处，再检查其他日期或渠道能否复现。';
      measure='同题出现品牌的天数、平台数和有明确出处的回答数';
    }
  }
  return {query,index,layer,intent,title,why,next,measure,quote,quoteRow};
}

function narrative(project,trial,overall,natural,questions,trend) {
  const observed=questions.filter(q=>q.layer==='L1'&&q.known);
  const hit=observed.filter(q=>q.yes).sort((a,b)=>b.yes-a.yes);
  const missing=observed.filter(q=>!q.yes).sort((a,b)=>b.known-a.known);
  const insights=[];
  if(!overall.n)return {headline:'当前筛选范围内没有记录',insights:['请核对监测日期、平台和采集状态。']};
  if(trial)return {headline:'单题试跑仅用于核对采集结果',insights:['本轮没有正式监测记录，暂不判断品牌差距与跨期变化。']};
  if(!natural.known) return {headline:'尚无可判断的自然发现样本',insights:[
    '请保留不点名本品牌或竞品的问题。点名问题用于核对事实，不能替代自然发现记录。',
    ...(overall.full?[]:['当前未取得完整正文，摘要和空白记录不参与正文匹配。'])]};
  let headline=natural.known===1?'目前只有一条可判断的自然发现记录':
    natural.yes===0?`${natural.known} 条自然发现记录均未提及${project.name}`:
    hit.length===1 && observed.length>1 && natural.yes>1 ? `${natural.yes} 次自然提及集中在 ${qid(hit[0].index)} 这一题`:
    `${observed.length} 个有数据的自然问题中，${hit.length} 个出现了${project.name}`;
  if(hit.length) {
    const q=hit[0],channels=strings(q.rows.filter(r=>r.mentioned).map(r=>r.platform));
    insights.push(`${question(q)}收录 ${q.known} 条可判断记录，${q.yes} 条提及本品牌，涉及 ${channels.length} 个平台。`);
  }
  if(missing.length) {
    const q=missing[0];
    insights.push(`${question(q)}的 ${q.known} 条可判断记录均未提及本品牌。`+
      (q.full?q.action:'先核对对应的原始回答。'));
  }
  if(!natural.full) insights.push('自然问题仅有历史标记，无法从摘要或缺失正文判断模型给出的理由。');
  if(natural.unknown)insights.push(`另有 ${natural.unknown} 条自然问题记录缺少可判断的标记与正文，未计为未提及。`);
  if(trend.days.length>=2) insights.push(trend.pairs?
    `${trend.pairs} 组自然问题与平台在这 ${trend.days.length} 个日期有等量可比记录，固定样本中 ${trend.matched.yes}/${trend.matched.known} 条提及本品牌。`:
    '所选日期之间缺少持续返回等量可比记录的题目与平台组合，暂不判断走势。');
  if(overall.disagreements)insights.push(`原始提及标记与正文匹配有 ${overall.disagreements} 条差异。提及统计保留原始标记，正文另行复算。`);
  return {headline,insights};
}

/** Plain text data model for the standalone as well as the interactive report.
 * n counts records, known counts usable observations, full counts complete texts.
 * Rate fields are fractions, null denotes no denominator. All indexes are 1-based
 * question numbers; arrays use normal JavaScript ordering.
 */
export function story(input) {
  const project=input.project;
  const {trial,items,duplicates}=selectRows(input);
  const imported=!!project.imported || items.some(t=>t.kind==='import');
  const questions=strings([...(project.questions || []),...items.map(t=>t.query)]);
  const platforms=input.platform?[input.platform]:strings([...(project.platforms || []),...items.map(t=>t.platform)]);
  const days=strings(items.map(t=>t.day)).sort();
  const classification=new Map(questions.map(q=>[q,classifyLayer(project,q)]));
  const rows=normalize(items,project,classification);
  const total=stats(rows);
  const grouped=(field,values)=>{
    const map=groups(rows,row=>row[field]);
    return values.map(value=>{
      const subset=map.get(value)||[];
      return {[field]:value,rows:subset,...stats(subset)};
    });
  };
  const byQuery=groups(rows,r=>r.query);
  const byQuestion=questions.map((query,i)=>describe(query,i+1,classification.get(query),byQuery.get(query)||[],project));
  const byPlatform=grouped('platform',platforms), byDay=grouped('day',days);
  const slices=Object.fromEntries(grouped('layer',layers).map(item=>[item.layer,item]));
  const cells=groups(rows,pair);
  const matrix=questions.map(q=>platforms.map(p=>stats(cells.get(key(q,p))||[])));
  const scenarios=[...groups(byQuestion,q=>key(q.layer,q.intent)).values()].map(list=>{
    const subset=list.flatMap(q=>q.rows);
    return {layer:list[0].layer,intent:list[0].intent,indices:list.map(q=>q.index),rows:subset,...stats(subset)};
  });
  const trend=matchedTrend(slices.L1.rows,days);
  const competitors=brandComparison(project,slices.L1.rows);
  // Show each distinct intent before repeating one; within each round verify
  // repeat mentions first, followed by the largest observed gaps.
  const candidates=byQuestion.filter(q=>q.n).sort((a,b)=>
    Number(b.yes>1)-Number(a.yes>1) || (b.known-b.yes)-(a.known-a.yes) ||
    b.known-a.known || (b.termCounts[0]?.n||0)-(a.termCounts[0]?.n||0) || a.index-b.index);
  const rounds=new Map();
  for(const bucket of groups(candidates,q=>key(q.layer,q.intent)).values())
    bucket.forEach((q,pos)=>rounds.set(q,pos));
  const actions=candidates.sort((a,b)=>layers.indexOf(a.layer)-layers.indexOf(b.layer) ||
    rounds.get(a)-rounds.get(b)).map(q=>propose(q,trial,imported));
  const excerpts=rows.filter(r=>r.quote);
  const examples=[...excerpts.filter(r=>r.mentioned),...excerpts.filter(r=>!r.mentioned)].slice(0,12);
  const sources=sourceStats(rows);
  return {project,rows,questions,platforms,days,trial,imported,duplicates,total,
    byQuestion,byPlatform,byDay,matrix,layers:slices,scenarios,trend,competitors,actions,examples,sources,
    ...narrative(project,trial,total,slices.L1,byQuestion,trend)};
}
