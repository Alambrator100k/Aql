import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildImageUrl, imageError, fileNameFor, imageIntent, clampDim,
  IMAGE_SERVICE, FREE_LIMIT_SECONDS, IMAGE_MODELS, IMAGE_SIZES
} from '../assets/images.js';

test('الرابط بيتبني على خدمة الصور وبيشفّر الوصف', () => {
  const url = buildImageUrl({ prompt: 'قطة بتشرب قهوة', model: 'flux', width: 768, height: 768, seed: 7 });
  assert.ok(url.startsWith(IMAGE_SERVICE));
  assert.ok(url.includes(encodeURIComponent('قطة بتشرب قهوة')));
  assert.ok(url.includes('width=768'));
  assert.ok(url.includes('height=768'));
  assert.ok(url.includes('model=flux'));
  assert.ok(url.includes('seed=7'));
  assert.ok(url.includes('nologo=true'));
  // مفيش مسافات خام في الرابط
  assert.ok(!url.includes(' '));
});

test('وصف فاضي أو طويل أوي بيترفض', () => {
  assert.throws(() => buildImageUrl({ prompt: '   ' }), /اكتب وصف الصورة/);
  assert.throws(() => buildImageUrl({ prompt: 'ا'.repeat(401) }), /طويل أوي/);
  assert.doesNotThrow(() => buildImageUrl({ prompt: 'ا'.repeat(400) }));
});

test('المقاسات بتتحصر بين ٢٥٦ و١٠٢٤ ومضاعفات ٨', () => {
  assert.equal(clampDim(100), 256);
  assert.equal(clampDim(5000), 1024);
  assert.equal(clampDim(767), 768);
  assert.equal(clampDim('abc'), 768);
  assert.equal(clampDim(0, 640), 256);
});

test('موديل مش معروف بيرجع لفلوكس', () => {
  const url = buildImageUrl({ prompt: 'بحر', model: 'موديل-وهمي' });
  assert.ok(url.includes('model=flux'));
});

test('الـ seed بيتظبط ومبيقبلش قيم غريبة', () => {
  assert.ok(buildImageUrl({ prompt: 'بحر', seed: -5 }).includes('seed=5'));
  assert.ok(buildImageUrl({ prompt: 'بحر', seed: 'x' }).includes('seed=42'));
  assert.ok(buildImageUrl({ prompt: 'بحر', seed: 99999999999 }).includes('seed='));
});

test('حد الخدمة المجانية بيترجم لرسالة عربية فيها وقت الانتظار', () => {
  const body = JSON.stringify({ status: 402, success: false, error: { code: 'FREE_LIMIT', message: 'Free limit reached: 1 image every 45 seconds per IP. Retry after 39s, or get unlimited images' } });
  const r = imageError(402, body);
  assert.equal(r.retryAfter, 39);
  assert.ok(r.message.includes('39'));
  assert.ok(r.message.includes(String(FREE_LIMIT_SECONDS)));
  assert.ok(/استنى/.test(r.message));
});

test('402 من غير تفاصيل بيستخدم الافتراضي ٤٥ ثانية', () => {
  const r = imageError(402, '');
  assert.equal(r.retryAfter, FREE_LIMIT_SECONDS);
  assert.ok(r.message.includes('45'));
});

test('أخطاء تانية ليها رسائل مفهومة', () => {
  assert.ok(imageError(429, '').message.includes('طلبات كتير'));
  assert.ok(imageError(503, '').message.includes('واقعة'));
  assert.ok(imageError(400, '').message.includes('مش مقبول'));
  assert.ok(imageError(0, '').message.includes('فشل'));
  assert.ok(!imageError(500, 'not json at all').message.includes('undefined'));
});

test('اسم الملف بيتنضف من الوصف', () => {
  assert.equal(fileNameFor('a red apple on table', 3), 'red-apple-table-3.jpg');
  assert.equal(fileNameFor('قطة', 9), 'aql-image-9.jpg');
  assert.equal(fileNameFor('', 1), 'aql-image-1.jpg');
});

test('«ارسم …» بيتحول لوصف صورة', () => {
  assert.equal(imageIntent('ارسم صورة عن قطة بتشرب قهوة'), 'قطة بتشرب قهوة');
  assert.equal(imageIntent('ارسم لي صورة بحر هادي'), 'بحر هادي');
  assert.equal(imageIntent('ارسم قطة على القمر'), 'قطة على القمر');
  assert.equal(imageIntent('صورة عن غروب'), 'غروب');
});

test('الكلام العادي مش بيتحول لصورة', () => {
  assert.equal(imageIntent('ارسم خطة للمذاكرة'), null);
  assert.equal(imageIntent('ازاي ارسم دايرة في كانفاس'), null);
  assert.equal(imageIntent('الوقت'), null);
  assert.equal(imageIntent(''), null);
  assert.equal(imageIntent('ارسم'), null);
});

test('القوايم فيها الموديلات والمقاسات المتوقعة', () => {
  assert.deepEqual(IMAGE_MODELS.map(m => m.id), ['flux', 'turbo', 'sana']);
  assert.deepEqual(IMAGE_SIZES.map(s => s.id), ['square', 'portrait', 'landscape']);
});