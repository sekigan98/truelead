import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProtocolVersion, extractWebVersion, resolveProtocolVersion, reconnectDelay } from '../src/services/whatsappProtocol.service.js';

const revision = 1056616254;
const version = [2, 3000, revision];
const reply = text => ({ ok: true, text: async () => text });

test('lee client_revision normal y escapado, no confunde otras claves', () => {
  assert.deepEqual(extractWebVersion(`{"client_revision":${revision}}`), version);
  assert.deepEqual(extractWebVersion(`{\\"client_revision\\":${revision}}`), version);
  assert.equal(extractWebVersion('{"revision":123}'), null);
  assert.equal(parseProtocolVersion('2.3000.0'), null);
  assert.equal(parseProtocolVersion('2.3000.9999999999999999999'), null);
});
test('prefiere revisión web, sin consultar el manifiesto', async () => {
  const result = await resolveProtocolVersion({ fetchWeb: async (url, options) => {
    assert.equal(url, 'https://web.whatsapp.com/sw.js');
    assert.ok(options.signal instanceof AbortSignal);
    return reply(`{"client_revision":${revision}}`);
  }, fetchManifest: async () => assert.fail('no debe consultarse') });
  assert.deepEqual(result, { version, source: 'WhatsApp Web' });
});
test('override válido tiene prioridad sin llamadas externas; inválido falla sin reconexión', async () => {
  const fail = async () => assert.fail('no debe consultarse');
  assert.deepEqual(await resolveProtocolVersion({ override: version.join('.'), fetchWeb: fail, fetchManifest: fail }), { version, source: 'configured' });
  await assert.rejects(resolveProtocolVersion({ override: '2.3000.', fetchWeb: fail, fetchManifest: fail }), error => error.permanent === true);
});
test('fallback al manifiesto identifica la fuente y error original', async () => {
  const result = await resolveProtocolVersion({ fetchWeb: async () => ({ ok: false, status: 503 }), fetchManifest: async ({ timeout }) => { assert.equal(timeout, 8000); return { version, isLatest: true }; } });
  assert.deepEqual(result, { version, source: 'Baileys manifest (no verificado)', webError: 'HTTP 503' });
});
test('no usa la versión embebida obsoleta si fallan ambas fuentes', async () => {
  await assert.rejects(resolveProtocolVersion({ fetchWeb: async () => reply('html sin revisión'), fetchManifest: async () => ({ isLatest: false, version }) }), /No se pudo obtener la versión/);
});
test('reintentos con backoff y límite de cinco minutos', () => {
  assert.equal(reconnectDelay(1), 5000);
  assert.equal(reconnectDelay(2), 10000);
  assert.equal(reconnectDelay(100), 300000);
  assert.equal(reconnectDelay(1, 1000), 1000);
});
