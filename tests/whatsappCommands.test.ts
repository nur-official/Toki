import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  isValidLinkCode,
  maskPhoneNumber,
  normalizePhoneDigits,
  parseWhatsAppCommand,
} from '../src/utils/whatsappCommands.ts';
import { verifyMetaWebhookSignature } from '../server/whatsappBridge.ts';

test('normalizePhoneDigits accepts international digits and rejects invalid values', () => {
  assert.equal(normalizePhoneDigits('+880 1711-223344'), '8801711223344');
  assert.equal(normalizePhoneDigits('14155552671'), '14155552671');
  assert.equal(normalizePhoneDigits('12345'), '');
  assert.equal(normalizePhoneDigits('12345678901234567'), '');
  assert.equal(normalizePhoneDigits(null), '');
  assert.equal(normalizePhoneDigits(''), '');
});

test('maskPhoneNumber hides middle digits safely', () => {
  const masked = maskPhoneNumber('+8801711223344');
  assert.match(masked, /^\+880•+3344$/);
  assert.equal(maskPhoneNumber('bad'), '');
});

test('isValidLinkCode validates TOKI-XXXXXX format', () => {
  assert.equal(isValidLinkCode('TOKI-AB12CD'), true);
  assert.equal(isValidLinkCode('toki-99zz00'), true);
  assert.equal(isValidLinkCode('TOKI-1234'), false);
  assert.equal(isValidLinkCode('HELLO-123456'), false);
  assert.equal(isValidLinkCode(undefined), false);
});

test('parseWhatsAppCommand parses linking, system, music, volume, and chat fallback', () => {
  assert.deepEqual(parseWhatsAppCommand('LINK TOKI-AB12CD'), {
    kind: 'link',
    rawText: 'LINK TOKI-AB12CD',
    code: 'TOKI-AB12CD',
  });

  assert.deepEqual(parseWhatsAppCommand('toki-9a8b7c'), {
    kind: 'link',
    rawText: 'toki-9a8b7c',
    code: 'TOKI-9A8B7C',
  });

  assert.equal(parseWhatsAppCommand('unlink').kind, 'unlink');
  assert.equal(parseWhatsAppCommand('/help').kind, 'help');
  assert.equal(parseWhatsAppCommand('status').kind, 'status');
  assert.equal(parseWhatsAppCommand('what is playing').kind, 'status');
  assert.equal(parseWhatsAppCommand('wake').kind, 'wake');
  assert.equal(parseWhatsAppCommand('hey toki').kind, 'wake');
  assert.equal(parseWhatsAppCommand('হে টকি').kind, 'wake');

  const playCmd = parseWhatsAppCommand('/play Shape of You');
  assert.equal(playCmd.kind, 'voice_command');
  assert.equal(playCmd.voiceCommand?.type, 'play_music');
  if (playCmd.voiceCommand?.type === 'play_music') {
    assert.match(playCmd.voiceCommand.query, /Shape of You/i);
  }

  const nextCmd = parseWhatsAppCommand('next');
  assert.equal(nextCmd.kind, 'voice_command');
  assert.deepEqual(nextCmd.voiceCommand, { type: 'music_next' });

  const prevCmd = parseWhatsAppCommand('prev');
  assert.equal(prevCmd.kind, 'voice_command');
  assert.deepEqual(prevCmd.voiceCommand, { type: 'music_previous' });

  const volCmd = parseWhatsAppCommand('volume 65');
  assert.equal(volCmd.kind, 'voice_command');
  assert.deepEqual(volCmd.voiceCommand, { type: 'volume_set', level: 65 });

  const sleepCmd = parseWhatsAppCommand('sleep');
  assert.equal(sleepCmd.kind, 'voice_command');
  assert.deepEqual(sleepCmd.voiceCommand, { type: 'sleep' });

  const newsCmd = parseWhatsAppCommand('read news');
  assert.equal(newsCmd.kind, 'voice_command');
  assert.deepEqual(newsCmd.voiceCommand, { type: 'play_news' });

  const banglaMusicCmd = parseWhatsAppCommand('গান বাজাও');
  assert.equal(banglaMusicCmd.kind, 'voice_command');
  assert.equal(banglaMusicCmd.voiceCommand?.type, 'play_music');

  const chatCmd = parseWhatsAppCommand('Tell me a short funny joke');
  assert.equal(chatCmd.kind, 'chat');
  assert.equal(chatCmd.rawText, 'Tell me a short funny joke');
});

test('verifyMetaWebhookSignature enforces valid HMAC-SHA256 signature', () => {
  const secret = 'test-webhook-secret-123';
  const payload = Buffer.from(JSON.stringify({ object: 'whatsapp_business_account', entry: [] }), 'utf8');
  const sigHex = crypto.createHmac('sha256', secret).update(payload).digest('hex');

  assert.equal(verifyMetaWebhookSignature(payload, `sha256=${sigHex}`, secret), true);
  assert.equal(verifyMetaWebhookSignature(payload, `sha256=${sigHex}`, 'wrong-secret'), false);

  const tampered = Buffer.from(JSON.stringify({ object: 'tampered', entry: [] }), 'utf8');
  assert.equal(verifyMetaWebhookSignature(tampered, `sha256=${sigHex}`, secret), false);
  assert.equal(verifyMetaWebhookSignature(payload, undefined, secret), false);
  assert.equal(verifyMetaWebhookSignature(payload, `sha1=${sigHex}`, secret), false);
  assert.equal(verifyMetaWebhookSignature(undefined, `sha256=${sigHex}`, secret), false);
});
