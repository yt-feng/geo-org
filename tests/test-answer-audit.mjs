import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

test('manual counts, corrections and reruns disclose only the first completion', () => {
  const actions = {}, events = [], labels = [{}, {}, {}, {}, {}, {}, {}];
  const fields = [{}, {}, {}, {}, {}];
  const form = {
    addEventListener: (type, cb) => { actions[type] = cb; },
    querySelectorAll: () => fields,
  };
  const result = {querySelectorAll: () => labels, focus: () => {}};
  const diagnosisText = {};
  const diagnosis = {querySelector: () => diagnosisText};
  const error = {};
  const nodes = {'answer-form': form, 'answer-rates': result, 'answer-error': error, 'answer-diagnosis': diagnosis};
  vm.runInNewContext(readFileSync(new URL('../assets/answer-audit.js', import.meta.url), 'utf8'), {
    document: {documentElement: {lang:'en'}, getElementById: id => nodes[id]},
    window: {dispatchEvent: (event) => { assert.equal(result.hidden, false); events.push(event); }},
    CustomEvent: class { constructor(type, {detail}) { this.type = type; this.detail = detail; } },
  });
  function calculate(...values) {
    actions.input();
    assert.equal(result.hidden, true);
    fields.forEach((field, i) => field.valueAsNumber = values[i]);
    actions.submit({preventDefault() {}});
  }
  for (const invalid of [[0,0,0,0,0], [3,1,2,0,0], [3,4,2,0,0], [3,1,-1,0,0], [3,1,1,4,0], [3,1,1,2,3], [3,1,1,2,-1], [3,1.2,0,0,0], [NaN,0,0,0,0]]) {
    calculate(...invalid);
    assert.equal(error.hidden, false);
    assert.equal(result.hidden, true);
  }
  assert.equal(events.length, 0);
  calculate(8, 4, 1, 6, 3);
  assert.deepEqual(labels.map(l => l.textContent), ['50%', '12.5%', '3', '75%', '37.5%', '-25%', '-25%']);
  assert.match(diagnosisText.textContent, /coverage|覆盖|تغطية/);
  calculate(8, 0, 0, 0, 0);
  assert.deepEqual(labels.map(l => l.textContent), ['0%', '0%', '0', '0%', '0%', '0%', '0%']);
  assert.match(diagnosisText.textContent, /clear gap|没有显示|فجوة واحدة واضحة/);
  assert.equal(JSON.stringify(events), '[{"type":"eco:conversion","detail":{"name":"audit_complete"}}]');
});
