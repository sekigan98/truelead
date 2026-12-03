import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { analyzeProof, normalizeProofAnalysis, proofAnalysisEnabled } from '../src/services/proofAnalysis.service.js';
test('validates OCR data without inferring amount or payment approval', () => {
  assert.deepEqual(normalizeProofAnalysis({ isReceipt: true, amount: '100', currency: 'ars', status: 'approved' }), { isReceipt: true, amount: null, currency: 'ARS', date: '', recipient: '', reference: '' });
});
test('OCR paid entitlement, size limit and advisory extraction', async () => {
  process.env.PROOF_GEMINI_API_KEY = 'test';
  process.env.PROOF_GEMINI_MODEL = 'test-model';
  const oldFetch = global.fetch;
  let requests = 0;
  global.fetch = async (url, options) => {
    requests++;
    assert.equal(options.headers['x-goog-api-key'], 'test');
    assert.equal(JSON.parse(options.body).contents[0].parts[1].inlineData.mimeType, 'application/pdf');
    return { ok: true, json: async () => ({ candidates: [{content: {parts: [{text: '{"isReceipt":true,"amount":4500,"currency":"ARS"}'}]}}] }) };
  };
  try {
    const input = { agency: { id: 'agency1', status: 'active', plan: 'starter' }, mimeType: 'application/pdf', loadStream: async () => Readable.from([Buffer.from('mock')]) };
    for (const agency of [null, {status:'active',plan:'free'}, {status:'active',plan:'unknown'}, {status:'suspended',plan:'pro'}, {status:'active',plan:'pro',expiresAt:'2000-01-01'}]) {
      assert.equal((await analyzeProof({...input, agency})).status, 'disabled');
    }
    for (const plan of ['starter','pro','agency','enterprise']) assert.equal(proofAnalysisEnabled({status:'active',plan}), true);
    delete process.env.PROOF_GEMINI_MODEL;
    assert.equal(proofAnalysisEnabled(input.agency), false);
    process.env.PROOF_GEMINI_MODEL = 'test-model';
    assert.equal((await analyzeProof({...input, declaredSize: 6000000})).status, 'unsupported');
    const result = await analyzeProof(input);
    assert.equal(result.status, 'review');
    assert.equal(result.amount, 4500);
    assert.equal(requests, 1);
  } finally { global.fetch = oldFetch; delete process.env.PROOF_GEMINI_API_KEY; delete process.env.PROOF_GEMINI_MODEL; }
});
