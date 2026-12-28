const { timingSafeEqual, randomUUID } = require('node:crypto');

function matches(value, secret) {
  if (typeof value !== 'string') return false;
  const a = Buffer.from(value), b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function telegram(token, method, params = {}) {
  const response = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params), signal: AbortSignal.timeout(6000)
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error('Telegram API');
  return result.result;
}

let cachedBot;
async function getBot(token) {
  if (!cachedBot) cachedBot = await telegram(token, 'getMe');
  return cachedBot;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const { BOT_TOKEN: token, WEBHOOK_SECRET: secret, VERCEL_PROJECT_PRODUCTION_URL: host } = process.env;
  if (req.method !== 'POST') return res.status(405).end();
  if (!token || !/^[A-Za-z0-9_-]{24,256}$/.test(secret || ''))
    return res.status(503).send('Проверьте BOT_TOKEN и WEBHOOK_SECRET в Vercel.');
  const setup = req.query.setup === '1';
  if (!matches(setup ? req.body?.secret : req.headers['x-telegram-bot-api-secret-token'], secret))
    return res.status(403).send('Неверный секрет.');
  try {
    if (setup) {
      if (!host || process.env.VERCEL_ENV !== 'production')
        return res.status(400).send('Откройте страницу на основном домене Vercel.');
      const bot = await getBot(token);
      if (!bot.supports_inline_queries) return res.status(400).send('Сначала включите /setinline в BotFather.');
      const origin = 'https://' + host;
      await telegram(token, 'setWebhook', {
        url: origin + '/api/telegram', secret_token: secret,
        allowed_updates: ['inline_query', 'message']
      });
      return res.status(200).send('Подключён @' + bot.username + '. Адрес Main Mini App — ' + origin);
    }
    const { inline_query: q, message: m } = req.body || {};
    if (q) {
      const text = q.query.trim() ? q.query : 'Для тебя';
      const username = (await getBot(token)).username;
      const article = {
        type: 'article', id: randomUUID(), title: 'Отправить ромашку', description: text,
        input_message_content: { message_text: text, link_preview_options: { is_disabled: true } },
        reply_markup: { inline_keyboard: [[{ text: 'Открыть', url: 'https://t.me/' + username + '?startapp' }]] }
      };
      await telegram(token, 'answerInlineQuery', {
        inline_query_id: q.id, results: q.offset ? [] : [article], is_personal: true, cache_time: 0
      });
    } else if (m?.chat?.type === 'private' && /^\/start(?:\s|$)/.test(m.text || '')) {
      const username = (await getBot(token)).username;
      await telegram(token, 'sendMessage', {
        chat_id: m.chat.id,
        text: 'В любом чате набери @' + username + ' и через пробел напиши сообщение. Выбери «Отправить ромашку».',
        reply_markup: { inline_keyboard: [[{ text: 'Выбрать чат', switch_inline_query: '' }]] }
      });
    }
    return res.status(200).end();
  } catch {
    return res.status(502).send('Telegram не подтвердил запрос. Проверьте токен и доступность домена.');
  }
};
