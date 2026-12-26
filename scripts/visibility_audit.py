"""Publish the manual answer audit on the existing multilingual visibility guide."""
from html import escape
from bs4 import BeautifulSoup

PAGE = "resources/ai-search-visibility/"
COPY = {
    "zh-CN": {
        "title": "AI 搜索品牌提及率与有效引用率计算器",
        "summary": "用实际回答计算 AI 搜索品牌提及率与有效引用率。按平台、语言和提问方式分组，检查引用来源能否支持产品功能和适用条件。",
        "link": "用实际回答计算品牌提及率和有效引用率",
        "heading": "AI 提到了品牌，也引用了有效来源吗？",
        "lead": "把点名品牌的提问与未点名的提问分开统计。每条有效回答只计一次。品牌提及率等于提到品牌的回答数除以有效回答总数。有效引用率只计提到品牌且附有来源支持相关说法的回答，分母相同。",
        "method": "怎样检查一组 AI 搜索回答？",
        "steps": [
            "先固定市场、语言、平台和日期。假设客户需要多人审阅文件，先问“哪些工具能让外部客户免登录批注？”另开会话问“这款产品允许客户免登录批注吗？”把产品名填进第二问，两组分开计算。",
            "逐条记录原问题、回答、日期和来源。排除超时、报错和空响应，把有实质回答但没提到品牌的也计入总数。核对同名品牌，重复出现只算一次。",
            "打开引用页，找出能支持关键说法的原句，核对套餐、地区和适用日期。只写着“可预览”不能证明“可以批注”。打不开、过时或无法核实的链接单列待查。",
        ],
        "calculator": "计算这组回答的两个比例",
        "hint": "用你已核对的回答数填写。计算在浏览器内完成，不上传这三个数字，也不会代你查询 AI 平台。",
        "labels": ["有效回答总数", "其中提到品牌", "其中有有效引用"],
        "submit": "计算比例", "error": "请填整数。总数至少为 1，有效引用数不能超过提及数，提及数不能超过总数。",
        "metrics": ["品牌提及率", "有效引用率", "提到品牌但尚无有效引用"],
        "follow": "怎样用结果改进官网内容？",
        "note": "先检查被提到却没有有效引用的回答。把要核验的功能、适用条件和可公开的出处写在同一页。保留一组没用来改稿的问题，更新后按原条件复测。两个比例只描述这批回答，无法代替真实到站访问或咨询量。",
        "evidence": "查看 AIBE 品牌评测方法", "contact": "咨询跨平台品牌评测",
    },
    "en": {
        "title": "AI search brand mention and citation rate calculator",
        "summary": "Check how often AI answers mention your brand and cite a source that supports the claim. Calculate both rates from your own sample.",
        "link": "Calculate mention and citation rates from your answers",
        "heading": "When AI mentions your brand, does the source back it up?",
        "lead": "Separate prompts that name your brand from those that leave it open. Divide answers mentioning the brand by all usable answers. For the supported citation rate, use the same denominator and count only mentions with a source that backs the claim.",
        "method": "How do I check a set of AI answers?",
        "steps": [
            "Keep the market, language, platform and date fixed. Ask “Which file review tools let guests comment without signing in?” In a fresh chat ask “Can guests comment in [product] without signing in?” Measure the two groups separately.",
            "Save the prompt, answer, date and sources. Exclude errors, timeouts and blank responses. Include usable answers that omit the brand. Check for namesakes and count each answer once, even if it repeats the name.",
            "Open the source and find the passage supporting the claim. Check the plan, region and date. Guest viewing alone cannot establish guest commenting. Set aside inaccessible, outdated or inconclusive links for review.",
        ],
        "calculator": "Measure this set of answers",
        "hint": "Enter counts you have checked. The calculation runs in your browser. It sends no counts and makes no queries to AI services.",
        "labels": ["Usable answers", "Of those, brand mentions", "Of those, supported citations"],
        "submit": "Calculate rates", "error": "Use whole numbers. Total answers must be positive. Supported citations cannot exceed mentions and mentions cannot exceed total answers.",
        "metrics": ["Brand mention rate", "Supported citation rate", "Mentions without a verified citation"],
        "follow": "Which page should I update first?",
        "note": "Start with claims that mention you but lack a supporting citation. Publish the feature, its conditions and the supporting source together. Reserve a few prompts for a repeat check under the same conditions. These rates describe this sample only. Measure referral visits and enquiries separately.",
        "evidence": "Explore the AIBE assessment method", "contact": "Discuss a cross-platform audit",
    },
    "ar": {
        "title": "حاسبة معدّل ذكر العلامة والاستشهاد بالمصادر في بحث الذكاء الاصطناعي",
        "summary": "احسب نسبة الإجابات التي تذكر علامتك ونسبة الإجابات المدعومة بمصدر. افحص المعلومة في سياق المنتج والسوق والتاريخ.",
        "link": "احسب معدّل ذكر العلامة والاستشهاد بالمصادر من إجاباتك",
        "heading": "عندما يذكر الذكاء الاصطناعي علامتك، هل يؤيد المصدر ما يقوله؟",
        "lead": "افصل الأسئلة التي تسمّي العلامة عن الأسئلة المفتوحة. اقسم عدد الإجابات التي تذكر العلامة على مجموع الإجابات الصالحة. ولحساب معدّل الاستشهاد الموثّق استخدم المقام نفسه واحسب فقط الإجابات التي تذكر العلامة وتورد مصدراً يؤيد المعلومة.",
        "method": "كيف أراجع مجموعة من الإجابات؟",
        "steps": [
            "ثبّت السوق واللغة والمنصة والتاريخ. اسأل «ما أدوات مراجعة الملفات التي تتيح للضيف التعليق من دون تسجيل الدخول؟» ثم اسأل في محادثة جديدة «هل يستطيع الضيف التعليق في [اسم المنتج] من دون تسجيل الدخول؟» احسب كل مجموعة على حدة.",
            "سجّل السؤال والإجابة والتاريخ والمصادر. استبعد الأخطاء والمهل المنتهية والإجابات الفارغة. ضمّن الإجابات الصالحة التي لم تذكر العلامة. تحقّق من تشابه الأسماء واحسب كل إجابة مرة واحدة مهما تكرر الاسم.",
            "افتح المصدر وحدّد العبارة التي تؤيد المعلومة. تحقّق من الباقة والمنطقة والتاريخ. إتاحة العرض للضيف لا تثبت إمكان التعليق. افصل الروابط القديمة أو المتعذّر التحقّق منها للمراجعة.",
        ],
        "calculator": "احسب النسبتين لهذه المجموعة",
        "hint": "أدخل الأعداد بعد مراجعتها. يجري الحساب داخل المتصفح من دون إرسال الأعداد أو الاستعلام من خدمات الذكاء الاصطناعي.",
        "labels": ["الإجابات الصالحة", "منها ما يذكر العلامة", "منها ما يؤيده مصدر"],
        "submit": "احسب النسبتين", "error": "أدخل أعداداً صحيحة غير سالبة. يجب أن يكون المجموع أكبر من صفر وألا يتجاوز عدد الاستشهادات عدد مرات الذكر أو يتجاوز عدد مرات الذكر المجموع.",
        "metrics": ["معدّل ذكر العلامة", "معدّل الاستشهاد الموثّق", "إجابات تذكر العلامة بلا استشهاد موثّق"],
        "follow": "أي صفحة أُحدّث أولاً؟",
        "note": "ابدأ بالإجابات التي تذكر العلامة دون مصدر يؤيد المعلومة. انشر وصف الميزة وشروطها ومصدرها معاً. احتفظ بأسئلة منفصلة لإعادة الاختبار في الظروف نفسها. تصف النسبتان هذه العينة فقط. قِس الزيارات المحالة والاستفسارات على حدة.",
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
      </section>
    </section>
    <section><h2>{copy['method']}</h2><ol>{steps}</ol></section>
    <section><h2>{copy['follow']}</h2><p>{copy['note']}</p>
      <p><a id="answer-evidence" href="/{prefix}resources/aibe/">{copy['evidence']}</a>
       · <a id="answer-consult" href="/{prefix}contact/#inquiry">{copy['contact']}</a></p>
    </section>"""
    old = soup.select_one("main > section")
    if not old or not old.h2 or old.h2.get_text(strip=True) != "Eco GEO framework":
        raise ValueError("Review the visibility guide template before replacing its placeholder")
    old.replace_with(BeautifulSoup(markup, "html.parser"))
    soup.head.append(soup.new_tag("link", rel="stylesheet", href="/assets/answer-audit.css"))
    soup.head.append(soup.new_tag("script", src="/assets/answer-audit.js", defer=""))
    return copy
