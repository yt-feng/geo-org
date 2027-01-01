"""Publish the manual answer audit on the existing multilingual visibility guide."""
from html import escape
from bs4 import BeautifulSoup

PAGE = "resources/ai-search-visibility/"
COPY = {
    "zh-CN": {
        "title": "AI 搜索品牌提及率与有效引用率计算器",
        "summary": "用实际回答计算 AI 搜索品牌提及率、有效引用率，并与一个竞品做同分母对照。按平台、语言和提问方式分组，检查引用来源能否支持产品功能和适用条件。",
        "link": "用实际回答计算品牌提及率和有效引用率",
        "heading": "AI 提到了品牌，也引用了有效来源吗？",
        "lead": "固定市场、语言、平台、日期和一组问题，每次选一个竞品做对照。每条有效回答只计一次；品牌与竞品可以在同一回答中同时出现。所有比例使用同一个有效回答总数，结果只描述这批人工核对的回答。",
        "method": "怎样检查一组 AI 搜索回答？",
        "steps": [
            "先固定市场、语言、平台、日期和问题集。每次只选一个竞品。比如先问“哪些工具能让外部客户免登录批注？”，再在新会话问“这款产品允许客户免登录批注吗？”，把品牌与竞品放在同一批问题里比较。",
            "逐条记录原问题、回答、日期、品牌是否出现、竞品是否出现及来源。排除超时、报错和空响应，把有实质回答但没有提到品牌的也计入总数；同一回答中的重复提及只算一次。",
            "打开品牌和竞品的引用页，找出能支持关键说法的原句，核对套餐、地区和适用日期。只写着“可预览”不能证明“可以批注”。打不开、过时或无法核实的链接单列待查。",
            "看完对照再决定动作：品牌未出现而竞品出现，先补实体与场景覆盖；品牌出现但没有有效引用，先补事实页和来源链；竞品的有效引用率更高，优先检查来源质量。不要把一次抽样当作市场份额或排名。",
        ],
        "calculator": "用一个竞品做同分母对照",
        "hint": "填写已经人工核对的回答数。竞品每次只选一个；计算在浏览器内完成，不上传这五个数字，也不会代你查询 AI 平台。",
        "labels": ["有效回答总数", "本品牌被提及", "本品牌有有效引用", "所选竞品被提及", "所选竞品有有效引用"],
        "submit": "计算并诊断", "error": "请填整数。总数至少为 1；品牌或竞品的有效引用数不能超过各自提及数，提及数不能超过总数。",
        "metrics": ["本品牌提及率", "本品牌有效引用率", "本品牌提及但无有效引用", "竞品提及率", "竞品有效引用率", "提及率差值（品牌 − 竞品）", "有效引用率差值（品牌 − 竞品）"],
        "diagnosis_title": "缺口提示（只针对这批回答）",
        "diagnoses": {"coverage": "优先检查实体与场景覆盖：这批回答中所选竞品出现得更多。先确认问题集是否覆盖用户真实比较场景，再补一页能清楚说明产品、适用条件和差异点的公开事实。", "support": "优先检查来源支持：本品牌已被提及，但仍有回答没有能支持关键说法的有效引用。把功能、适用条件和可公开出处放在同一页，并保留原问题复测。", "authority": "优先检查来源质量：本品牌与竞品都出现，但竞品在这批回答中的有效引用率更高。逐条核对来源是否可访问、当前、具体且与说法匹配，不把来源数量当权威分数。", "balanced": "这批回答没有显示出明确的单一缺口。保留同一问题集、平台、语言和日期继续复测，不把一次人工抽样当作排名、市场份额或 AI 引用率。"},
        "follow": "从对照结果到下一步",
        "note": "先看缺口提示，再回到具体回答和引用页。把要核验的功能、适用条件和可公开出处写在同一页；保留一组未用于改稿的问题，更新后按原条件复测。这里的差值是同一批回答的手工对照，不能代替真实到站访问、咨询量或平台监控。",
        "reference_title": "公开方法参考（非本站数据）",
        "reference": "一些公开产品文档也把可见度、引用来源和竞品对照分开讨论；本站不连接这些平台，只按你已核对的回答做本地计算。",
        "reference_links": [("Profound：竞品对照与引用份额说明", "https://www.tryprofound.com/features/answer-engine-insights/competitors"), ("Peec AI：来源与竞品分析说明", "https://peec.ai/ai-instructions")],
        "evidence": "查看 AIBE 品牌评测方法", "contact": "咨询跨平台品牌评测",
    },
    "en": {
        "title": "AI search brand mention and citation rate calculator",
        "summary": "Check how often AI answers mention your brand, cite a supporting source, and compare one competitor on the same sample.",
        "link": "Calculate mention and citation rates from your answers",
        "heading": "When AI mentions your brand, does the source back it up?",
        "lead": "Fix the market, language, platform, date, and prompt set, then compare one competitor at a time. Count each usable answer once; your brand and the competitor may appear in the same answer. Every rate uses the same usable-answer denominator and describes only this manually checked sample.",
        "method": "How do I check a set of AI answers?",
        "steps": [
            "Keep the market, language, platform, date and prompt set fixed. Compare one competitor per run. Ask “Which file review tools let guests comment without signing in?” In a fresh chat ask “Can guests comment in [product] without signing in?” Keep the brand and competitor in the same sample.",
            "Save the prompt, answer, date, brand/competitor presence and sources. Exclude errors, timeouts and blank responses. Include usable answers that omit the brand; count each answer once even if a name repeats.",
            "Open the brand and competitor sources and find the passage supporting each claim. Check the plan, region and date. Guest viewing alone cannot establish guest commenting. Set aside inaccessible, outdated or inconclusive links for review.",
            "Use the comparison to choose an action: if the competitor appears while you do not, check entity and scenario coverage; if you appear without support, fix your fact and source chain; if the competitor has better supported citations, review source quality. Do not treat one sample as market share or ranking.",
        ],
        "calculator": "Compare your brand with one competitor",
        "hint": "Enter counts you have checked. Use one competitor per run. The calculation runs in your browser, sends none of the five numbers, and makes no queries to AI services.",
        "labels": ["Usable answers", "Your brand mentioned", "Your brand with supported citation", "Selected competitor mentioned", "Selected competitor with supported citation"],
        "submit": "Calculate and diagnose", "error": "Use whole numbers. Total answers must be positive. Supported citations cannot exceed mentions, and mentions cannot exceed total answers.",
        "metrics": ["Your brand mention rate", "Your supported citation rate", "Your mentions without verified citation", "Competitor mention rate", "Competitor supported citation rate", "Mention-rate gap (brand − competitor)", "Citation-rate gap (brand − competitor)"],
        "diagnosis_title": "Gap signal (this sample only)",
        "diagnoses": {"coverage": "Check entity and scenario coverage first: the selected competitor appears more often in this sample. Confirm that the prompt set reflects real comparisons, then publish a clear public fact page for the product, conditions, and differentiator.", "support": "Check source support first: your brand appears, but some answers lack a source that supports the key claim. Put the feature, conditions, and a public source together, then keep the original prompts for a repeat check.", "authority": "Check source quality first: both brands appear, but the competitor has a higher supported-citation rate in this sample. Review whether each source is accessible, current, specific, and matched to the claim; source count is not an authority score.", "balanced": "This sample does not show one clear gap. Keep the same prompt set, platform, language, and date for another check; do not treat one manual sample as ranking, market share, or total AI citation rate."},
        "follow": "Turn the comparison into the next action",
        "note": "Read the gap signal, then return to the individual answers and citation pages. Publish the feature, conditions, and public source together; reserve prompts for a repeat check under the same conditions. These gaps describe one manually checked sample, not visits, enquiries, or platform monitoring.",
        "reference_title": "Public method references (not Eco GEO data)",
        "reference": "Public product documentation also separates visibility, citation sources, and competitor comparison. This page connects to none of those platforms; it calculates only from answers you have checked.",
        "reference_links": [("Profound: competitor benchmarking and citation share", "https://www.tryprofound.com/features/answer-engine-insights/competitors"), ("Peec AI: sources and competitor analysis", "https://peec.ai/ai-instructions")],
        "evidence": "Explore the AIBE assessment method", "contact": "Discuss a cross-platform audit",
    },
    "ar": {
        "title": "حاسبة معدّل ذكر العلامة والاستشهاد بالمصادر في بحث الذكاء الاصطناعي",
        "summary": "احسب نسبة ذكر علامتك والاستشهاد بمصدر داعم، وقارنها بعلامة منافسة واحدة ضمن العينة نفسها.",
        "link": "احسب معدّل ذكر العلامة والاستشهاد بالمصادر من إجاباتك",
        "heading": "عندما يذكر الذكاء الاصطناعي علامتك، هل يؤيد المصدر ما يقوله؟",
        "lead": "ثبّت السوق واللغة والمنصة والتاريخ ومجموعة الأسئلة، ثم قارن علامة منافسة واحدة في كل مرة. احسب كل إجابة صالحة مرة واحدة؛ ويمكن أن تظهر علامتك والمنافس في الإجابة نفسها. تستخدم كل النسب مجموع الإجابات الصالحة نفسه، وتصف هذه العينة التي راجعتها يدوياً فقط.",
        "method": "كيف أراجع مجموعة من الإجابات؟",
        "steps": [
            "ثبّت السوق واللغة والمنصة والتاريخ ومجموعة الأسئلة. قارن منافساً واحداً في كل مرة. اسأل «ما أدوات مراجعة الملفات التي تتيح للضيف التعليق من دون تسجيل الدخول؟» ثم اسأل في محادثة جديدة «هل يستطيع الضيف التعليق في [اسم المنتج] من دون تسجيل الدخول؟» وضع العلامة والمنافس في العينة نفسها.",
            "سجّل السؤال والإجابة والتاريخ وظهور العلامة والمنافس والمصادر. استبعد الأخطاء والمهل المنتهية والإجابات الفارغة. ضمّن الإجابات الصالحة التي لم تذكر العلامة، واحسب كل إجابة مرة واحدة مهما تكرر الاسم.",
            "افتح مصادر العلامة والمنافس وحدّد العبارة التي تؤيد المعلومة. تحقّق من الباقة والمنطقة والتاريخ. إتاحة العرض للضيف لا تثبت إمكان التعليق. افصل الروابط القديمة أو المتعذّر التحقّق منها للمراجعة.",
            "استخدم المقارنة لاختيار الفعل التالي: إذا ظهر المنافس ولم تظهر علامتك فافحص تغطية الكيان والسيناريو؛ إذا ظهرت علامتك بلا دعم فأصلح سلسلة الحقائق والمصادر؛ وإذا كان للمنافس معدّل استشهاد موثّق أعلى فراجع جودة المصدر. لا تعتبر عينة واحدة حصة سوق أو ترتيباً.",
        ],
        "calculator": "قارن علامتك بعلامة منافسة واحدة",
        "hint": "أدخل الأعداد بعد مراجعتها. استخدم منافساً واحداً في كل مرة. يجري الحساب داخل المتصفح من دون إرسال الأعداد الخمسة أو الاستعلام من خدمات الذكاء الاصطناعي.",
        "labels": ["الإجابات الصالحة", "ذُكرت علامتك", "ذُكرت علامتك مع مصدر داعم", "ذُكرت العلامة المنافسة", "ذُكرت المنافسة مع مصدر داعم"],
        "submit": "احسب وشخّص", "error": "أدخل أعداداً صحيحة غير سالبة. يجب أن يكون المجموع أكبر من صفر، وألا يتجاوز عدد الاستشهادات عدد مرات الذكر أو يتجاوز عدد مرات الذكر المجموع.",
        "metrics": ["معدّل ذكر علامتك", "معدّل استشهاد علامتك", "ذكر علامتك بلا استشهاد موثّق", "معدّل ذكر المنافس", "معدّل استشهاد المنافس", "فرق الذكر (العلامة − المنافس)", "فرق الاستشهاد (العلامة − المنافس)"],
        "diagnosis_title": "إشارة الفجوة (لهذه العينة فقط)",
        "diagnoses": {"coverage": "افحص تغطية الكيان والسيناريو أولاً: ظهر المنافس أكثر في هذه العينة. تأكد أن مجموعة الأسئلة تمثل المقارنات الحقيقية، ثم انشر صفحة حقائق عامة توضّح المنتج والشروط والاختلاف.", "support": "افحص دعم المصدر أولاً: ظهرت علامتك، لكن بعض الإجابات لا تحتوي مصدراً يؤيد الادعاء الأساسي. اجمع وصف الميزة والشروط والمصدر العام في صفحة واحدة، ثم أعد الفحص بالأسئلة نفسها.", "authority": "افحص جودة المصدر أولاً: ظهرت العلامتان، لكن معدل الاستشهاد الموثق للمنافس أعلى في هذه العينة. راجع إتاحة المصدر وحداثته وتحديده ومطابقته للادعاء؛ عدد المصادر ليس درجة للسلطة.", "balanced": "لا تظهر في هذه العينة فجوة واحدة واضحة. احتفظ بمجموعة الأسئلة والمنصة واللغة والتاريخ نفسه للفحص التالي؛ لا تعتبر عينة يدوية واحدة ترتيباً أو حصة سوق أو معدل استشهاد كلياً."},
        "follow": "حوّل المقارنة إلى الفعل التالي",
        "note": "اقرأ إشارة الفجوة ثم عد إلى الإجابات وصفحات المصادر. انشر وصف الميزة والشروط والمصدر العام معاً، واحتفظ بأسئلة لإعادة الاختبار في الظروف نفسها. تصف الفروق عينة يدوية واحدة، وليست زيارات أو استفسارات أو مراقبة منصة.",
        "reference_title": "مراجع منهجية عامة (ليست بيانات Eco GEO)",
        "reference": "تفصل وثائق منتجات عامة أيضاً بين الظهور ومصادر الاستشهاد ومقارنة المنافسين. لا تتصل هذه الصفحة بأي منصة؛ بل تحسب فقط من الإجابات التي راجعتها.",
        "reference_links": [("Profound: مقارنة المنافسين وحصة الاستشهاد", "https://www.tryprofound.com/features/answer-engine-insights/competitors"), ("Peec AI: تحليل المصادر والمنافسين", "https://peec.ai/ai-instructions")],
        "evidence": "اطّلع على منهج التقييم AIBE", "contact": "استفسر عن تقييم يشمل عدّة منصات",
    },
}


def publish(soup, lang, prefix, relative):
    copy = COPY[lang]
    if relative in ("brand-audit/index.html", "resources/aibe/index.html", "index.html"):
        anchor = soup.select_one("main .actions") if relative != "resources/aibe/index.html" else soup.select_one("main .lead")
        if anchor and not soup.select_one("#visibility-guide"):
            link = soup.new_tag("a", href=f"/{prefix}{PAGE}", id="visibility-guide")
            link.string = copy["link"]
            paragraph = soup.new_tag("p")
            paragraph.append(link)
            anchor.insert_after(paragraph)
    if relative != PAGE + "index.html":
        return
    soup.title.string = copy["title"] + " | Eco GEO"
    soup.find("meta", attrs={"name": "description"})["content"] = copy["summary"]
    soup.h1.string = copy["heading"]
    soup.select_one("main .lead").string = copy["lead"]
    soup.select_one("main .eyebrow").string = "Eco GEO"
    steps = "".join(f"<li>{escape(step)}</li>" for step in copy["steps"])
    inputs = "".join(
        f'<label>{escape(label)}<input id="answer-count-{i}" type="number" min="{int(i == 0)}" step="1" required inputmode="numeric" dir="ltr"></label>'
        for i, label in enumerate(copy["labels"])
    )
    metrics = "".join(f'<div><dt>{escape(label)}</dt><dd><bdi></bdi></dd></div>' for label in copy["metrics"])
    references = " ".join(
        f'<a href="{escape(url, quote=True)}" target="_blank" rel="noopener">{escape(label)}</a>'
        for label, url in copy["reference_links"]
    )
    markup = f"""
    <section id="answer-audit">
      <h2>{copy['calculator']}</h2>
      <p>{copy['hint']}</p>
      <form id="answer-form" novalidate hidden>
        <div class="answer-grid">{inputs}</div>
        <button type="submit" id="answer-calculate">{copy['submit']}</button>
        <p id="answer-error" role="alert" hidden>{copy['error']}</p>
      </form>
      <section id="answer-rates" aria-live="polite" tabindex="-1" hidden>
        <dl class="answer-grid">{metrics}</dl>
        <div id="answer-diagnosis" role="status" hidden><strong>{escape(copy['diagnosis_title'])}</strong><p></p></div>
      </section>
    </section>
    <section><h2>{copy['method']}</h2><ol>{steps}</ol></section>
    <section><h2>{copy['follow']}</h2><p>{copy['note']}</p>
      <p><a id="answer-evidence" href="/{prefix}resources/aibe/">{copy['evidence']}</a>
       · <a id="answer-consult" href="/{prefix}contact/#inquiry">{copy['contact']}</a></p>
    </section>"""
    markup += f'<section><h2>{escape(copy["reference_title"])}</h2><p>{escape(copy["reference"])}</p><p class="answer-references">{references}</p></section>'
    old = soup.select_one("main > section")
    if not old or not old.h2 or old.h2.get_text(strip=True) != "Eco GEO framework":
        raise ValueError("Review the visibility guide template before replacing its placeholder")
    old.replace_with(BeautifulSoup(markup, "html.parser"))
    soup.head.append(soup.new_tag("link", rel="stylesheet", href="/assets/answer-audit.css"))
    soup.head.append(soup.new_tag("script", src="/assets/answer-audit.js", defer=""))
    return copy
