exports.handler = async (event) => {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  const apiKey = process.env.GEMINI_API_KEY;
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
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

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

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: { temperature: 0.72 }
      })
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      return {
        statusCode: res.status,
        headers,
        body: JSON.stringify({ error: 'UPSTREAM_ERROR', detail: errText.slice(0, 300) })
      };
    }

    const data = await res.json();
    const reply = (data?.candidates?.[0]?.content?.parts || [])
      .map((p) => p.text || '')
      .join('')
      .trim();

    if (!reply) {
      return { statusCode: 502, headers, body: JSON.stringify({ error: 'EMPTY_REPLY' }) };
    }

    return { statusCode: 200, headers, body: JSON.stringify({ reply }) };
  } catch (err) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'SERVER_ERROR', message: String(err.message || err) })
    };
  }
};
