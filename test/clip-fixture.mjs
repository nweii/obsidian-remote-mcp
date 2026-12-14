// ABOUTME: Offline two-call clipping comparison, including UTF-8 JSON argument sizes.
import assert from 'node:assert/strict';
import { registerClipTool } from '../src/clip.ts';

const url = 'https://example.org/article';
const template = {
  name: 'Article', triggers: ['https://example.org/'], properties: [],
  noteNameFormat: '{{title}}', noteContentFormat: '{{"Summarize"|upper}}\n\n{{content}}',
};
const settings = process.env.WEB_CLIPPER_SETTINGS_PATH;
await Bun.write(settings, JSON.stringify({
  template_article: template,
  template_plain: { ...template, name: 'Plain', noteContentFormat: '{{content}}' },
  interpreter_settings: { providers: [{ apiKey: 'PRIVATE_KEY' }] },
}));

let requests = 0;
globalThis.fetch = async (target, init) => {
  assert.equal(target, url);
  assert.equal(init.body, undefined);
  requests++;
  return new Response('<html><head><title>JavaScript is not available</title></head><body>Shell</body></html>');
};
let call;
await registerClipTool({
  registerTool(name, def, handler) {
    assert.equal(name, 'vault_clip_url');
    call = (args) => handler(def.inputSchema.parse(args));
  },
}, process.env.VAULT_PATH);
async function run(args) {
  const result = await call(args);
  assert.ok(!result.isError, result.content[0].text.slice(0, 120));
  return JSON.parse(result.content[0].text);
}
const bytes = value => Buffer.byteLength(JSON.stringify(value));
const content = 'PRIVATE_BODY — A synthetic paragraph about a long walk.\n\n'.repeat(2000);
const original = { url, variable_overrides: { title: 'PRIVATE_TITLE', content } };
const compact = { url, slots_only: true };
const plan = await run(compact);
assert.equal(plan.status, 'slots_only');
assert.deepEqual(Object.keys(plan).sort(), ['status', 'template', 'unresolved_slots']);
assert.ok(!JSON.stringify(plan).includes('PRIVATE_'));
assert.deepEqual((await run({ ...compact, template_name: 'Plain' })).unresolved_slots, []);
for (const option of [{ save: true }, { use_server_interpreter: true }, original, { slot_overrides: {} }]) {
  const failure = await call({ ...compact, ...option });
  assert.ok(failure.isError);
  assert.ok(!JSON.stringify(failure).includes('PRIVATE_'));
}
assert.equal(requests, 0);
const previous = await run(original);
assert.equal(previous.page_content.body, content);
assert.equal(previous.prepared_state.defuddleResult, null);
assert.ok(!JSON.stringify(previous.prepared_state).includes('PRIVATE_'));
assert.deepEqual(plan.unresolved_slots, previous.unresolved_slots);
assert.equal(plan.unresolved_slots.length, 1);
function finish(first) {
  return { ...original, template_name: first.template, slot_overrides: { [first.unresolved_slots[0].key]: 'PRIVATE_answer' } };
}
const before = await run(finish(previous));
const after = await run(finish(plan));
assert.equal(requests, 3);
assert.equal(after.status, 'rendered');
assert.ok(after.content.includes(content.trim()));
assert.ok(after.content.includes('PRIVATE_ANSWER'));
assert.deepEqual(after, before);
assert.ok(bytes(compact) < 100);
assert.ok(bytes(plan) < 500);
assert.ok(bytes(original) - bytes(compact) >= Buffer.byteLength(content));
console.log({ article: Buffer.byteLength(content), original: bytes(original), compact: bytes(compact),
  second: bytes(finish(plan)), previousResponse: bytes(previous), compactResponse: bytes(plan),
  prepared: bytes(previous.prepared_state) });
await Bun.write(settings, '{"PRIVATE_KEY":invalid}');
const failure = await call(compact);
assert.ok(failure.isError);
assert.ok(!JSON.stringify(failure).includes('PRIVATE_'));
