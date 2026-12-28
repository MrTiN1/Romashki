const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('./api/telegram');
test('Telegram webhook and inline card', async t => {
  const secret = 'a'.repeat(32);
  Object.assign(process.env,{BOT_TOKEN:'test',WEBHOOK_SECRET:secret,VERCEL_ENV:'production',VERCEL_PROJECT_PRODUCTION_URL:'example.vercel.app'});
  const calls = [];
  t.mock.method(global,'fetch',async (url, opts) => {
    calls.push([url.split('/').pop(), JSON.parse(opts.body)]);
    return Response.json({ok:true,result:{username:'ExampleBot',supports_inline_queries:true}});
  });
  async function send(body, key=secret, query={}) {
    const res={setHeader(){},status(n){this.code=n;return this},send(){},end(){}};
    await handler({body,method:'POST',query,headers:{'x-telegram-bot-api-secret-token':key}},res);
    return res.code;
  }
  assert.equal(await send({},'wrong'),403);
  assert.equal(calls.length,0);
  assert.equal(await send({secret},'',{setup:'1'}),200);
  assert.equal(calls.at(-1)[1].url,'https://example.vercel.app/api/telegram');
  for(const query of ['Для тебя <3 & *','', 'Привет 🌼']) {
    assert.equal(await send({inline_query:{id:'1',query,offset:''}}),200);
    const [method,data]=calls.at(-1);
    assert.equal(method,'answerInlineQuery');
    assert.equal(data.results[0].input_message_content.message_text,query||'Для тебя');
    assert.equal(data.results[0].reply_markup.inline_keyboard[0][0].url,'https://t.me/ExampleBot?startapp');
  }
  await send({message:{chat:{type:'private',id:42},text:'/start'}});
  assert.equal(calls.at(-1)[0],'sendMessage');
});
