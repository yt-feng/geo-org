(() => {
  const $ = selector => document.querySelector(selector);
  const groups = [...document.querySelectorAll('#evidence-list fieldset')];
  const plan = $('#plan');
  const choices = () => groups.map(group => group.querySelector(':checked'));
  let completed = false;

  function refresh() {
    const answered = choices().filter(Boolean).length;
    $('#done').textContent = answered + ' / ' + groups.length;
    $('.evidence progress').value = answered;
    plan.hidden = true;
    groups.forEach(group => { group.querySelector('.hint').hidden = true; });
  }

  function visit(element) {
    element.focus({preventScroll: true});
    (element.closest('fieldset') || element).scrollIntoView({block: 'center'});
  }

  $('#evidence-list').addEventListener('change', refresh);
  window.addEventListener('pageshow', refresh);
  refresh();

  $('#make-plan').addEventListener('click', () => {
    refresh();
    const answers = choices();
    const gap = answers.indexOf(null);
    if (gap !== -1) {
      const hint = groups[gap].querySelector('.hint');
      hint.hidden = false;
      hint.id = 'hint-' + gap;
      const input = groups[gap].querySelector('input');
      input.setAttribute('aria-describedby', hint.id);
      visit(input);
      return;
    }
    const counts = ['yes', 'missing', 'check'].map(value => {
      const label = groups[0].querySelector('input[value="' + value + '"]').nextElementSibling.textContent;
      return label + ' ' + answers.filter(a => a.value === value).length;
    });
    $('#summary').textContent = counts.join('  ·  ');
    const list = $('#tasks');
    list.replaceChildren();
    for (const value of ['missing', 'check']) {
      answers.forEach((answer, i) => {
        if (answer.value !== value) return;
        const item = document.createElement('li');
        const heading = document.createElement('strong');
        heading.textContent = plan.dataset[value] + ' · ' + groups[i].querySelector('b').textContent;
        item.append(heading, ' ' + groups[i].dataset[value]);
        list.append(item);
      });
    }
    if (!list.childElementCount) {
      const item = document.createElement('li');
      item.textContent = plan.dataset.ready;
      list.append(item);
    }
    plan.hidden = false;
    visit($('#plan-title'));
    if (!completed) {
      completed = true;
      window.dispatchEvent(new CustomEvent('eco:conversion', {detail:{name:'audit_complete'}}));
    }
  });

  $('#review').addEventListener('click', () => visit(choices().find(a => a.value !== 'yes') || choices()[0]));
  $('#save-plan').addEventListener('click', () => {
    if (plan.hidden || choices().includes(null)) return;
    const lines = [document.title, new Date().toLocaleDateString(document.documentElement.lang)];
    for (const field of document.querySelectorAll('.evidence details input')) {
      if (field.value.trim()) lines.push(field.parentNode.textContent + ' · ' + field.value.trim());
    }
    lines.push('', $('#summary').textContent);
    choices().forEach((answer, i) => {
      lines.push(groups[i].querySelector('legend').textContent + ' — ' + answer.nextElementSibling.textContent);
    });
    lines.push('', $('#plan-title').textContent);
    [...$('#tasks').children].forEach((item, i) => lines.push((i + 1) + '. ' + item.textContent));
    lines.push('', $('#visibility-guide').textContent, $('#visibility-guide').href);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\uFEFF' + lines.join('\r\n')], {type:'text/plain;charset=utf-8'}));
    link.download = 'eco-geo-' + document.documentElement.lang + '.txt';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  });
})();
