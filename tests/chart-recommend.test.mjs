import assert from 'node:assert/strict';
import test from 'node:test';
import { recommend } from '../charts/recommend.mjs';

const ids = result => result.choices.map(c => c.id);
const first = result => result.choices[0].project;

test('中英文日期按时间排序，识别季度并保留空值缺口', () => {
  const r = recommend([['时期日期', '净利润'], ['2024年3月', '−50.2'], ['2024/02', ''], ['2024.1', '1,200.5'], ['2024-02-31', 888]]);
  assert.deepEqual(r.summary, { rowCount: 4, entityCount: 1, timeCount: 2 });
  assert.deepEqual(ids(r), ['line-story']);
  assert.deepEqual(first(r).data, [{ time: '2024-01', entity: '净利润', value: 1200.5 },
    { time: '2024-03', entity: '净利润', value: -50.2 }]);
  assert.match(r.warnings.join(' '), /无效时间/);
  assert.match(r.warnings.join(' '), /未补零/);
  const q = recommend([['quarter','value'], ['2024Q2', '2亿'], ['2024年第1季度', '0.2亿']]);
  assert.deepEqual(first(q).data.map(d => [d.time, d.value]), [['2024-Q1', 2e7], ['2024-Q2', 2e8]]);
});

test('中文长表按真实名次变化推荐竞速，单位归一化，排除原行中的额外字段', () => {
  const input = [['年份','品牌','销量','备注','邮箱','负责人电话'],
    [2023,'甲','1.2万','内部备注样例','示例@邮箱',18888000000], [2023,'乙','2万'],[2023,'丙','1万'],
    [2024,'甲','25,000'], [2024,'乙','1.5万'], [2024,'丙','10,000']];
  const r = recommend(input);
  assert.equal(ids(r)[0], 'ranked-bars');
  assert.match(r.choices[0].reason,/首位更替 1 次/);
  assert.ok(r.choices.length <= 4);
  assert.equal(first(r).data[0].value,12000);
  assert.doesNotMatch(JSON.stringify(r.choices),/内部备注样例|邮箱|18888000000/);
  assert.deepEqual(recommend(input),r);
});

test('JSON 宽表、横向年份与字段覆盖均可使用', () => {
  const input = [{date:'2024-01', 'A':35, 'B':65},{date:'2024-02', 'A':46,'B':54}];
  const r = recommend(input);
  assert.deepEqual(r.mapping.series,['A','B']);
  assert.equal(ids(r)[0],'donut-race');
  assert.ok(ids(r).includes('stacked-area'));
  assert.equal(first(r).data.length,4);
  const manual = recommend(input,{value:'A'});
  assert.deepEqual(first(manual).data.map(d => d.value), [35,46]);
  assert.equal(ids(manual)[0],'line-story');
  const transposed = recommend([['国家','2021','2022'],['甲',10,25],['乙',20,28]]);
  assert.deepEqual(first(transposed).data.map(d => [d.time,d.entity]),[['2021','甲'],['2021','乙'],['2022','甲'],['2022','乙']]);
});

test('静态份额用百分数，不为负数或非完整构成推荐比例图', () => {
  const r = recommend([['渠道','市场份额'],['甲','25%'],['乙','75％']]);
  assert.equal(ids(r)[0],'donut-race');
  assert.equal(first(r).options.valueSuffix,'%');
  assert.equal(r.summary.timeCount,0);
  assert.ok(first(r).data.every(d => !('time' in d)));
  for (const [a,b] of [[-5,105], [10,36], [0,0]]) {
    const result = recommend([['渠道','市场份额'],['甲',a],['乙',b]]);
    assert.equal(ids(result)[0], 'ranked-bars');
    assert.equal(ids(result).includes('donut-race'),false);
  }
});

test('散点坐标及气泡面积独立映射，不使用负面积', () => {
  const r = recommend([['年份','国家','人均收入','预期寿命','人口'],[2021,'A',100,70,10],[2022,'A',120,72,12]]);
  assert.equal(ids(r)[0],'scatter-trails');
  assert.deepEqual(first(r).data[0],{time:'2021',entity:'A',x:100,y:70,size:10});
  assert.equal(first(r).options.xLabel,'人均收入');
  const bad = recommend([['entity','x','y','size'],['A',3,2,-3],['B',4,-2,10]]);
  assert.ok(first(bad).data.every(d => !('size' in d)));
  assert.match(bad.warnings.join(' '), /气泡/);
  const mixed = recommend([['日期','收入（元）','销量（件）'],['2023',120,2],['2024',150,3]]);
  assert.deepEqual(mixed.mapping.series,[]);
});

test('期限结构识别横表、长表及单位匹配的 x/y', () => {
  for (const input of [
    [['日期','3M','10Y'],['2024-05',3.7,4.1],['2024-06',3.6,4.2]],
    [['日期','期限','收益率'],['2024-05','3个月','3.7%'],['2024-05','10年','4.1%']],
    [['date','entity','x','y'],['2024-05','3M',.25,3.7],['2024-05','10Y',10,4.1]]
  ]) {
    const r = recommend(input);
    assert.equal(ids(r)[0],'curve-trails');
    assert.equal(first(r).options.mode,'yield');
    assert.equal(first(r).data[0].x,.25);
    assert.equal(first(r).data[1].y,4.1);
  }
});

test('流向取最后一期并显式提示，不画负权重及过大的网络', () => {
  const input = [['日期','来源','去向','金额'],['2023','A','B',123],['2024','B','C','1.234,56']];
  const r = recommend(input);
  assert.deepEqual(ids(r),['flow-network']);
  assert.deepEqual(first(r).data,[{source:'B',target:'C',weight:1234.56}]);
  assert.match(r.warnings.join(' '),/最后一期/);
  assert.deepEqual(ids(recommend([['from','to','weight'],['A','B',-1]])),[]);
  const many = Array.from({length:9},(_,i) => ({ source:'from'+i, target:'to', weight:4 }));
  assert.match(recommend(many).warnings.join(' '),/8 个节点/);
});

test('具有跨组迁移的数据优先按分组展示', () => {
  const r = recommend([['时刻','姓名','活动','value'], ['6:00','甲','睡眠',1],['6:00','乙','睡眠',1],
    ['8:00','甲','通勤',1],['8:00','乙','工作',1]]);
  assert.equal(ids(r)[0],'force-clusters');
  assert.match(r.choices[0].reason,/2 次跨组迁移/);
  assert.equal(first(r).data[0].time,'06:00');
});

test('世界样本的分组面积沿用人口，排名保留人均 GDP，四列人口表优先聚类', async () => {
  const {samples} = await import('../charts/samples.mjs');
  const {rows} = samples.find(s => s.demo === 'scatter-trails');
  const report = recommend(rows);
  assert.equal(ids(report)[0], 'scatter-trails');
  const {project, reason} = report.choices.find(c => c.id === 'force-clusters');
  assert.deepEqual(project.options, {sizeScale:'area', sizeLabel:'人口', clusterStat:'sum'});
  assert.match(project.title, /人口/);
  assert.match(reason, /面积表示人口/);
  assert.equal(project.data.length, rows.length - 1);
  assert.equal(project.data[0].value, rows[1][5]);
  assert.equal(report.choices.find(c => c.id === 'ranked-bars').project.data[0].value, rows[1][3]);
  const population = recommend(rows.map(([time,entity,group,,,size]) => [time,entity,group,size]));
  assert.equal(ids(population)[0], 'force-clusters');
  assert.deepEqual(first(population).data, project.data);
});

test('分组按选定数值编码，单价、比率与人均指标不做加法', () => {
  const input = [['国家','大洲','人均收入','预期寿命','人口'],['甲','亚洲',120,78,500],['乙','非洲',80,60,700]];
  const cluster = result => result.choices.find(c => c.id === 'force-clusters')?.project;
  const manual = cluster(recommend(input, {value:'人均收入'}));
  assert.equal(manual.options.sizeLabel, '人均收入');
  assert.equal(manual.options.clusterStat, 'count');
  assert.deepEqual(manual.data.map(d => d.value), [120,80]);
  const incomplete = recommend([...input,['丙','欧洲',90,70,-1]]);
  assert.equal(cluster(incomplete), undefined, '无有效面积列时，不回退到人均指标');
  for (const [key, stat] of [['销量','sum'],['营收','sum'],['单价','count'],['市场占比','count'],['人均 GDP','count'],['人口密度','count']]) {
    const project = cluster(recommend([['品牌','行业',key],['甲','零售',10],['乙','工业',30]]));
    assert.equal(project.options.clusterStat, stat, key);
    assert.equal(project.options.sizeLabel, key);
  }
});

test('单数值列自动分箱，静态标签及重复记录不捏造日期', () => {
  const r = recommend([['metric'], [1222],[1878],[1109],[2044]]);
  assert.equal(ids(r)[0],'vertical-bars');
  assert.equal(first(r).data.reduce((sum,d)=>sum+d.value,0),4);
  assert.equal(r.summary.timeCount,0);
  const dup = recommend([['name','value'], ['a',1], ['a',2]]);
  assert.deepEqual(ids(dup),[]);
  assert.match(dup.warnings.join(' '), /重复记录/);
});

test('无有效数据、无可用指标、重复列和字段覆盖错误有明确反馈', () => {
  assert.throws(() => recommend([['time','time'],[1,2]]), /重复/);
  assert.throws(() => recommend([['x']]),/数据行/);
  assert.throws(() => recommend([['x'],[1]],{value:'Y'}),/指定列/);
  const r = recommend([['类别','备注'],['A','缺失'],['B','待定']]);
  assert.equal(r.choices.length,0);
  assert.ok(r.warnings.length);
});

test('货币、不可加比例和错误的映射有明确检查', () => {
  const r = recommend([['国家','价格'],['甲','US$ 40'],['乙','$60']]);
  assert.equal(first(r).options.valuePrefix, '$');
  assert.ok(!ids(r).includes('donut-race'));
  const conversion = recommend([['品牌','转化率'],['甲','40%'],['乙','60%']]);
  assert.ok(!ids(conversion).includes('donut-race'));
  const mixed = recommend([['名称','价格'],['甲','¥300'],['乙','€25']]);
  assert.deepEqual(mixed.choices, []);
  assert.match(mixed.warnings[0], /币种/);
  const same = recommend([['日期','指标'], [2020, 1]], {value:'日期'});
  assert.match(same.warnings[0], /重复的列/);
});

test('内置六个案例走同一条自动推荐路径', async () => {
  const {samples} = await import('../charts/samples.mjs');
  const expected = ['ranked-bars','line-story','donut-race','scatter-trails','flow-network','curve-trails'];
  for (const [i,id] of expected.entries()) {
    const r = recommend(samples[i].rows);
    assert.equal(ids(r)[0], id);
    assert.deepEqual(r.warnings, []);
    assert.ok(r.choices.every(c => c.id === c.project.templateId && c.reason && c.project.data.length > 0));
  }
});
