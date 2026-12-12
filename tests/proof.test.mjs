import test from 'node:test';
import assert from 'node:assert/strict';
import { solvePow, challengeUrl, proofFor } from '../assets/proof.js';

async function sha256Hex(t) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

test('challengeUrl بياخد أصل السيرفر مهما كان المسار', () => {
  assert.equal(challengeUrl('https://p.example/v1'), 'https://p.example/challenge');
  assert.equal(challengeUrl('https://p.example/v1/'), 'https://p.example/challenge');
  assert.equal(challengeUrl('مش لينك'), null);
});

test('solvePow بيرجّع nonce صحيح', async () => {
  const ch = 'abcdef0123456789abcdef0123456789';
  const nonce = await solvePow(ch, 2);
  const h = await sha256Hex(ch + '.' + nonce);
  assert.ok(h.startsWith('00'), 'الهاش مش بيبدأ بأصفار: ' + h);
});

test('proofFor بيرجّع تحدي محلول لما البروكسي موجود', async () => {
  const ch = 'ffffffffffffffffffffffffffffffff';
  const fake = async (url) => {
    assert.equal(url, 'https://p.example/challenge');
    return { ok: true, json: async () => ({ challenge: ch, difficulty: 2 }) };
  };
  const proof = await proofFor('https://p.example/v1', fake);
  assert.ok(proof.startsWith(ch + '.'));
  const h = await sha256Hex(proof);
  assert.ok(h.startsWith('00'));
});

test('proofFor بيرجّع null لو السيرفر مش بروكسي (404)', async () => {
  const fake = async () => ({ ok: false, status: 404, json: async () => ({}) });
  assert.equal(await proofFor('https://api.groq.com/openai/v1', fake), null);
});

test('proofFor بيرجّع null لو الشبكة وقعت', async () => {
  const fake = async () => { throw new Error('boom'); };
  assert.equal(await proofFor('https://p.example/v1', fake), null);
});