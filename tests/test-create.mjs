import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildPlan, estimate, fillQuestions, mergeQuestions, questionGroups} from '../monitor/create.js';
import {classifyLayer} from '../monitor/metrics.js';
import {catalog} from '../monitor/platforms.js';

const example = {name: '松原', aliases: ['Pine Field'], category: '果汁', competitors: ['杏山', '果林'],
  audience: 'ToB 餐饮采购', region: '上海', official: 'juice.example.com', facts: '核心产品是果汁\n支持团购'};
const items = [
  {platform: 'doubao', region: 'domestic', platform_status: 'normal', p1_credits: 6, p2_credits: 3},
  {platform: 'chatgpt', region: 'overseas', platform_status: 'degraded', p1_credits: 18, p2_credits: 9},
  {platform: 'kimi', region: 'domestic', platform_status: 'maintenance', p1_credits: 40, p2_credits: 20},
];
const plan = {...example, platforms: ['doubao'], priority: 2, frequency: 'once', thinking: false,
  questions: fillQuestions(example), country: ''};
const counts = (project, questions) => {
  const result = {L1: 0, L2: 0, L3: 0};
  for (const q of questions) result[classifyLayer(project, q)]++;
  return result;
};

test('recommended set follows the three GEO layers and uses audience and channel without leaking facts', () => {
  const qs = fillQuestions(example);
  assert.equal(new Set(qs).size, 10);
  assert.deepEqual(counts(example, qs), {L1: 5, L2: 2, L3: 3});
  assert.ok(qs.some(q => q.includes('餐饮采购')));
  assert.ok(qs.some(q => q.includes('上海')));
  assert.ok(qs.every(q => !q.includes('支持团购') && !q.includes('example.com')));
  const without = {...example, competitors: []};
  assert.deepEqual(counts(without, fillQuestions(without)), {L1: 7, L2: 0, L3: 3});
  const one = {...example, competitors: ['果林']};
  assert.deepEqual(counts(one, fillQuestions(one)), {L1: 5, L2: 2, L3: 3});
});

test('natural suggestions exclude names and aliases copied into fields, edited questions get reclassified', () => {
  const p = {...example, category: '松原果汁', audience: 'Pine Field 用户', region: '杏山专门店'};
  for (const [layer, questions] of questionGroups(p)) {
    for (const q of questions) assert.equal(classifyLayer(p, q), layer);
  }
  const keep = ['pine field 和杏山的果汁有什么不同？', '果林有平替吗？', '鲜榨果汁哪款好喝？'];
  const qs = fillQuestions(p, keep);
  assert.deepEqual(qs.slice(0, 3), keep);
  assert.deepEqual(counts(p, qs), {L1: 5, L2: 2, L3: 3});
  assert.deepEqual(counts(p, ['PINE FIELD 好喝吗？', '松原和杏山？']), {L1: 0, L2: 0, L3: 2});
});

test('paste handles numbering, CRLF and duplicate questions without truncating excess rows', () => {
  const original = ['怎么选？'];
  assert.deepEqual(mergeQuestions('1. 怎么选?\r\n2、怎么保存？\n• 哪种更甜？\nQ4：哪种更甜?', original),
    ['怎么选？', '怎么保存？', '哪种更甜？']);
  assert.deepEqual(original, ['怎么选？']);
  assert.throws(() => mergeQuestions('怎么选?', original), /没有新的问题/);
  assert.throws(() => mergeQuestions('问'.repeat(301)), /300/);
  assert.throws(() => mergeQuestions('又一题', plan.questions), /超过 10/);
});

test('full plan requires exactly ten nonempty, unique questions, with 300 Unicode characters allowed', () => {
  const withFirst = q => buildPlan({...plan, questions: [q, ...plan.questions.slice(1)]}, items);
  assert.throws(() => buildPlan({...plan, questions: plan.questions.slice(1)}, items), /还需选择 1/);
  assert.throws(() => withFirst('\u200b'), /为空/);
  assert.throws(() => withFirst(' ' + plan.questions[1].replace('？', '?')), /重复/);
  assert.throws(() => withFirst('字'.repeat(301)), /300/);
  assert.equal(withFirst('🍋'.repeat(300)).questions[0], '🍋'.repeat(300));
  assert.throws(() => buildPlan({...plan, questions: [...plan.questions, '多一题']}, items), /超过 10/);
});

test('normalizes brand metadata and refuses ambiguous competitors and oversized fields', () => {
  const normalized = buildPlan({...plan, aliases: '  松原,松原果汁；松原果汁\nPine Field ', competitors: '杏山、果林'}, items);
  assert.deepEqual(normalized.aliases, ['松原果汁', 'Pine Field']);
  assert.deepEqual(normalized.competitors, example.competitors);
  assert.equal(normalized.facts, example.facts);
  for (const changes of [{aliases: Array(21).fill('品牌')}, {competitors: ['PINE FIELD']},
    {name: '甲'.repeat(81)}, {category: ' '}, {audience: '人'.repeat(151)}, {region: '地'.repeat(151)},
    {official: 'https://example.com/path'}, {official: 'x'.repeat(151)}, {facts: '实'.repeat(1501)}]) {
    assert.throws(() => buildPlan({...plan, ...changes}, items));
  }
});

test('recompute per-round price from current platform rates, disregard stale clone IDs and amounts', () => {
  assert.deepEqual(buildPlan({...plan, id: 'ignore', price: 999, country: 'us'}, items), {...plan, price: 30});
  const copy = {...plan, frequency: 'weekly', priority: 1, platforms: ['chatgpt', 'doubao', 'doubao'], country: 'jp'};
  const result = buildPlan(copy, items);
  assert.deepEqual(result.platforms, ['chatgpt', 'doubao']);
  assert.equal(result.country, 'JP');
  assert.equal(result.price, 240);
  assert.equal(estimate(result.platforms, items, 2), 120);
  assert.equal(estimate(['doubao', 'chatgpt'], [...items.slice(0, 1), {...items[1], p2_credits: null}], 2), 0);
  assert.equal(buildPlan(plan, catalog).price, 0);
  for (const changes of [{country: 'usa'}, {platforms: []}, {platforms: ['kimi']}, {platforms: ['unknown']},
    {priority: 0}, {frequency: 'hourly'}]) {
    assert.throws(() => buildPlan({...copy, ...changes}, items));
  }
});
