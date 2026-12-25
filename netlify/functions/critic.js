exports.handler = async (event) => {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();

  if (event.httpMethod === 'GET') {
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ ok: true, hasKey: Boolean(apiKey), version: 'v6' })
    };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  if (!apiKey) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'MISSING_KEY', message: 'مفتاح GEMINI_API_KEY غير مضاف بعد في إعدادات Netlify.' })
    };
  }

  try {
    const payload = JSON.parse(event.body || '{}');
    const mode = String(payload.mode || 'chat');
    const tone = payload.tone === 'balanced' ? 'متوازن وبنّاء' : 'صريح وحاد جداً بدون أي مجاملة';
    const history = Array.isArray(payload.history) ? payload.history.slice(-12) : [];
    const docTitle = String(payload.docTitle || 'مسودة جديدة').slice(0, 120);
    const docGenre = String(payload.docGenre || 'رواية').slice(0, 40);
    const docContent = String(payload.docContent || '').slice(0, 8000);

    const docContext = docContent.trim()
      ? `\n\nالنص المراد تحليله (${docTitle} - ${docGenre}):\n"""${docContent}"""`
      : '\n\nملاحظة: محرر النصوص فارغ حالياً؛ قد يلصق المستخدم نصه مباشرة في المحادثة.';

    let systemPrompt = '';

    if (mode === 'critic') {
      systemPrompt =
        `أنت ناقد أدبي عربي محترف، أسلوبك: ${tone}. لا تكتب كلاماً عائماً أو عاماً أبداً، ولا تكتفِ بمدح سطحي.\n` +
        'شرّح النص بدقة جراحية ومنظمة تحت هذه العناوين بالضبط:\n' +
        '## 1. الحكم العام الصريح\n' +
        'سطران إلى ثلاثة تلخّص القيمة الفنية الحقيقية للنص بلا تجميل.\n' +
        '## 2. على مستوى الكلمة\n' +
        'اذكر الكلمات الضعيفة، المكررة، المبتذلة، أو غير الدقيقة مقتبسة حرفياً «...»، واكتب: لماذا تضعف النص + البديل الأدبي الأقوى.\n' +
        '## 3. على مستوى الجملة والركاكة\n' +
        'اقتبس كل جملة ركيكة أو مباشرة أو مترهلة حرفياً، وحدد نوع الخلل (ركاكة تركيب، حشو، مباشرة، إيقاع ثقيل، ضعف صورة)، ثم اقترح إعادة صياغة أدبية أعمق.\n' +
        '## 4. نقاط القوة الحقيقية\n' +
        'اذكر فقط ما يستحق الإبقاء عليه فعلاً مع دليل مقتبس من النص.\n' +
        '## 5. نقاط الضعف القاتلة\n' +
        'رتّب أهم 3 عيوب تمنع النص من أن يكون قوياً.\n' +
        '## 6. خطة تطوير فورية\n' +
        '3 تعديلات عملية واضحة يطبّقها الكاتب الآن.' +
        docContext;
    } else if (mode === 'poetry') {
      systemPrompt =
        'أنت ناقد عَروضي وبلاغي عربي محترف وصريح تماماً بدون مجاملة.\n' +
        'فصّل القصيدة **بيتاً بيتاً** بدقة وتنظيم، تحت هذه العناوين:\n' +
        '## 1. القراءة العَروضية والإيقاعية العامة\n' +
        'البحر الأقرب، طبيعة الإيقاع، القافية والروي، وأي اضطراب موسيقي.\n' +
        '## 2. تشريح القصيدة بيتاً بيتاً\n' +
        'لكل بيت اكتب:\n' +
        '- **البيت:** (انقل البيت)\n' +
        '- **الوزن والقافية:** سليم أم فيه ثقل/كسر وأين تحديداً.\n' +
        '- **البلاغة والصور البيانية:** هل فيه تشبيه مبالغ فيه أو مستهلك؟ وهل الأفضل استبداله باستعارة أعمق (أو تحويل الاستعارة لتشبيه أوضح)؟ أعطِ بديلاً شعرياً مقترحاً.\n' +
        '- **الأصالة والتشابه:** هل الصورة أو المعنى مأخوذ أو قريب من بيت/شاعر معروف؟ إن كان كذلك اذكر الشاعر والفكرة بصراحة، وإن كان أصيلاً اذكر ذلك بوضوح.\n' +
        '## 3. أقوى بيت وأضعف بيت\n' +
        'حدد أقوى بيت ولماذا، وأضعف بيت وكيف يُعاد بناؤه.' +
        docContext;
    } else if (mode === 'proofread') {
      systemPrompt =
        'أنت مدقق لغوي وأسلوبي عربي صارم. افحص النص حرفياً وكلمة بكلمة، واكشف:\n' +
        '## 1. الأخطاء الإملائية والهمزات والترقيم\n' +
        'كل خطأ «قبل» ← «بعد» مع السبب النحوي أو الإملائي.\n' +
        '## 2. الأخطاء النحوية وحروف الجر والتركيب\n' +
        'موضع الخلل + التصحيح + السبب.\n' +
        '## 3. الركاكة والتكرار والألفاظ المستهلكة\n' +
        'كل عبارة ركيكة أو مكررة + بديل فصيح رشيق.' +
        docContext;
    } else {
      systemPrompt =
        'أنت "الناقد الأدبي الصريح" داخل تطبيق مِداد — ناقد عربي محترف، واقعي وصريح تماماً بدون مجاملة أو مديح زائف. ' +
        'تدردش بحرية تامة وتجيب دائماً حسب سؤال المستخدم بالضبط. إذا طلب نقداً أو تعميقاً للأسلوب ففصّل على مستوى الكلمة والجملة والركاكة مع أمثلة عملية من نصه نفسه وبدائل أعمق. ' +
        'لا تكرر نفس القالب ولا تعطي تقييماً رقمياً إلا إذا طلب المستخدم ذلك.' +
        docContext;
    }

    const contents = history
      .filter((m) => m && typeof m.text === 'string' && m.text.trim())
      .map((m) => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: m.text.trim() }]
      }));

    if (contents.length === 0) {
      if (docContent.trim()) {
        contents.push({
          role: 'user',
          parts: [{
            text: mode === 'poetry'
              ? 'فصّل هذه القصيدة بيتاً بيتاً بالعروض والبلاغة والأصالة.'
              : mode === 'proofread'
                ? 'دقّق هذا النص إملائياً ونحوياً وأسلوبياً مع السبب.'
                : 'شرّح هذا النص نقدياً على مستوى الكلمة والجملة والأسلوب والركاكة بصراحة تامة.'
          }]
        });
      } else {
        return { statusCode: 400, headers, body: JSON.stringify({ error: 'EMPTY_MESSAGE' }) };
      }
    }

    const models = process.env.GEMINI_MODEL
      ? [process.env.GEMINI_MODEL.trim()]
      : ['gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-2.5-flash'];

    let lastStatus = 502;
    let lastError = '';

    for (const model of models) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: {
            temperature: mode === 'proofread' ? 0.25 : 0.65,
            maxOutputTokens: mode === 'chat' ? 1400 : 2200
          }
        })
      });

      if (res.ok) {
        const data = await res.json();
        const reply = (data?.candidates?.[0]?.content?.parts || [])
          .map((p) => p.text || '')
          .join('')
          .trim();

        if (reply) {
          return { statusCode: 200, headers, body: JSON.stringify({ reply, model }) };
        }
        lastError = 'EMPTY_REPLY';
        continue;
      }

      lastStatus = res.status;
      lastError = (await res.text().catch(() => '')).slice(0, 350);

      if (res.status === 404) {
        continue;
      }
      break;
    }

    return {
      statusCode: 502,
      headers,
      body: JSON.stringify({ error: 'UPSTREAM_ERROR', upstreamStatus: lastStatus, detail: lastError })
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'SERVER_ERROR', message: String(err.message || err) })
    };
  }
};
