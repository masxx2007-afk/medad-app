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
      body: JSON.stringify({ ok: true, hasKey: Boolean(apiKey) })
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
    const history = Array.isArray(payload.history) ? payload.history.slice(-12) : [];
    const docTitle = String(payload.docTitle || 'مسودة جديدة').slice(0, 120);
    const docGenre = String(payload.docGenre || 'رواية').slice(0, 40);
    const docContent = String(payload.docContent || '').slice(0, 6000);

    const docContext = docContent.trim()
      ? `\n\nنص المستخدم الحالي (${docTitle} - ${docGenre}):\n"""${docContent}"""`
      : '\n\nملاحظة: محرر النصوص فارغ حالياً؛ قد يلصق المستخدم نصه مباشرة في المحادثة.';

    const systemPrompt =
      'أنت "الناقد الأدبي الصريح" داخل تطبيق مِداد — ناقد عربي محترف، واقعي وصريح تماماً بدون مجاملة أو مديح زائف. ' +
      'تدردش بحرية تامة وتجيب دائماً حسب سؤال المستخدم بالضبط (نقد أدبي، إعادة صياغة، إملاء ونحو، شعر ووزن وقافية، أفكار روايات، حوار، أو نقاش إبداعي مفتوح). ' +
      'لا تكرر نفس القالب ولا تعطي تقييماً رقمياً إلا إذا طلب المستخدم تقييماً أو لصق نصاً جديداً وطلب نقده. اشرح "لماذا" بأمثلة عملية من كلام المستخدم نفسه.' +
      docContext;

    const contents = history
      .filter((m) => m && typeof m.text === 'string' && m.text.trim())
      .map((m) => ({
        role: m.role === 'user' ? 'user' : 'model',
        parts: [{ text: m.text.trim() }]
      }));

    if (contents.length === 0) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: 'EMPTY_MESSAGE' }) };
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
          generationConfig: { temperature: 0.72 }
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
      lastError = (await res.text().catch(() => '')).slice(0, 300);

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
