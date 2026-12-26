(() => {
  'use strict';
  const form = document.getElementById('answer-form');
  const result = document.getElementById('answer-rates');
  const error = document.getElementById('answer-error');
  const rate = new Intl.NumberFormat(document.documentElement.lang, {
    style: 'percent', maximumFractionDigits: 2,
  });
  const outputs = result.querySelectorAll('bdi');
  let reported = false;
  form.hidden = false;
  form.addEventListener('input', () => { error.hidden = result.hidden = true; });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const counts = Array.from(form.querySelectorAll('input'), field => field.valueAsNumber);
    const [total, mentioned, supported] = counts;
    const valid = counts.every(Number.isSafeInteger) && total > 0 &&
      supported >= 0 && supported <= mentioned && mentioned <= total;
    error.hidden = valid;
    result.hidden = true;
    if (!valid) return;
    outputs[0].textContent = rate.format(mentioned / total);
    outputs[1].textContent = rate.format(supported / total);
    outputs[2].textContent = String(mentioned - supported);
    result.hidden = false;
    result.focus();
    if (!reported) {
      reported = true;
      window.dispatchEvent(new CustomEvent('eco:conversion', {detail: {name: 'audit_complete'}}));
    }
  });
})();
