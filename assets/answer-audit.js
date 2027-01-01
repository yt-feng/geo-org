(() => {
  'use strict';
  const form = document.getElementById('answer-form');
  const result = document.getElementById('answer-rates');
  const error = document.getElementById('answer-error');
  const diagnosis = document.getElementById('answer-diagnosis');
  const rate = new Intl.NumberFormat(document.documentElement.lang, {
    style: 'percent', maximumFractionDigits: 2,
  });
  const outputs = result.querySelectorAll('bdi');
  const messages = {
    'zh-CN': {
      coverage: '优先检查实体与场景覆盖：这批回答中所选竞品出现得更多。先确认问题集是否覆盖用户真实比较场景，再补一页能清楚说明产品、适用条件和差异点的公开事实。',
      support: '优先检查来源支持：本品牌已被提及，但仍有回答没有能支持关键说法的有效引用。把功能、适用条件和可公开出处放在同一页，并保留原问题复测。',
      authority: '优先检查来源质量：本品牌与竞品都出现，但竞品在这批回答中的有效引用率更高。逐条核对来源是否可访问、当前、具体且与说法匹配，不把来源数量当权威分数。',
      balanced: '这批回答没有显示出明确的单一缺口。保留同一问题集、平台、语言和日期继续复测，不把一次人工抽样当作排名、市场份额或 AI 引用率。',
    },
    en: {
      coverage: 'Check entity and scenario coverage first: the selected competitor appears more often in this sample. Confirm that the prompt set reflects real comparisons, then publish a clear public fact page for the product, conditions, and differentiator.',
      support: 'Check source support first: your brand appears, but some answers lack a source that supports the key claim. Put the feature, conditions, and a public source together, then keep the original prompts for a repeat check.',
      authority: 'Check source quality first: both brands appear, but the competitor has a higher supported-citation rate in this sample. Review whether each source is accessible, current, specific, and matched to the claim; source count is not an authority score.',
      balanced: 'This sample does not show one clear gap. Keep the same prompt set, platform, language, and date for another check; do not treat one manual sample as ranking, market share, or total AI citation rate.',
    },
    ar: {
      coverage: 'افحص تغطية الكيان والسيناريو أولاً: ظهر المنافس أكثر في هذه العينة. تأكد أن مجموعة الأسئلة تمثل المقارنات الحقيقية، ثم انشر صفحة حقائق عامة توضّح المنتج والشروط والاختلاف.',
      support: 'افحص دعم المصدر أولاً: ظهرت علامتك، لكن بعض الإجابات لا تحتوي مصدراً يؤيد الادعاء الأساسي. اجمع وصف الميزة والشروط والمصدر العام في صفحة واحدة، ثم أعد الفحص بالأسئلة نفسها.',
      authority: 'افحص جودة المصدر أولاً: ظهرت العلامتان، لكن معدل الاستشهاد الموثق للمنافس أعلى في هذه العينة. راجع إتاحة المصدر وحداثته وتحديده ومطابقته للادعاء؛ عدد المصادر ليس درجة للسلطة.',
      balanced: 'لا تظهر في هذه العينة فجوة واحدة واضحة. احتفظ بمجموعة الأسئلة والمنصة واللغة والتاريخ نفسه للفحص التالي؛ لا تعتبر عينة يدوية واحدة ترتيباً أو حصة سوق أو معدل استشهاد كلياً.',
    },
  }[document.documentElement.lang] || {};
  let reported = false;
  form.hidden = false;
  form.addEventListener('input', () => {
    error.hidden = result.hidden = diagnosis.hidden = true;
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const counts = Array.from(form.querySelectorAll('input'), field => field.valueAsNumber);
    const [total, mentioned, supported, competitorMentioned, competitorSupported] = counts;
    const valid = counts.every(Number.isSafeInteger) && total > 0 &&
      supported >= 0 && supported <= mentioned && mentioned <= total &&
      competitorSupported >= 0 && competitorSupported <= competitorMentioned && competitorMentioned <= total;
    error.hidden = valid;
    result.hidden = diagnosis.hidden = true;
    if (!valid) return;
    const mentionRate = mentioned / total;
    const supportedRate = supported / total;
    const competitorMentionRate = competitorMentioned / total;
    const competitorSupportedRate = competitorSupported / total;
    outputs[0].textContent = rate.format(mentionRate);
    outputs[1].textContent = rate.format(supportedRate);
    outputs[2].textContent = String(mentioned - supported);
    outputs[3].textContent = rate.format(competitorMentionRate);
    outputs[4].textContent = rate.format(competitorSupportedRate);
    outputs[5].textContent = rate.format(mentionRate - competitorMentionRate);
    outputs[6].textContent = rate.format(supportedRate - competitorSupportedRate);
    const diagnosisKey = mentionRate < competitorMentionRate ? 'coverage' :
      supportedRate < competitorSupportedRate ? 'authority' :
      mentioned > supported ? 'support' : 'balanced';
    diagnosis.querySelector('p').textContent = messages[diagnosisKey];
    diagnosis.hidden = false;
    result.hidden = false;
    result.focus();
    if (!reported) {
      reported = true;
      window.dispatchEvent(new CustomEvent('eco:conversion', {detail: {name: 'audit_complete'}}));
    }
  });
})();
