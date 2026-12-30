import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { detectLanguage, routeIntentDeterministic } from '../server/intentRouter.ts';

describe('Toki AI intent router — language detection', () => {
  it('detects Bengali script as bn', () => {
    assert.equal(detectLanguage('আজকের বাংলাদেশের খবর বলো'), 'bn');
    assert.equal(detectLanguage('মন খারাপ, কিছু বলো'), 'bn');
  });

  it('detects Banglish phrases accurately', () => {
    assert.equal(detectLanguage('ajker khobor bolo bhai'), 'banglish');
    assert.equal(detectLanguage('bhai khub bore lagche'), 'banglish');
    assert.equal(detectLanguage('cholo ekta game kheli'), 'banglish');
  });

  it('detects pure English as en', () => {
    assert.equal(detectLanguage('Tell me something interesting about space'), 'en');
  });
});

describe('Toki AI intent router — Bangladesh news requests', () => {
  const newsCases = [
    'আজকের বাংলাদেশের খবর বলো',
    'বাংলাদেশের সর্বশেষ খবর শোনাও',
    'ব্রেকিং নিউজ দাও',
    'আজকের প্রধান শিরোনাম কী?',
    'ঢাকার খবর বলো তো',
    'ক্রিকেটের খবর কী আজকে?',
    'ajker khobor bolo',
    'bangladesh latest news dao',
    'bd breaking news update',
    'prothom alo headline bolo',
    'desher khobor ki?',
  ];

  for (const sample of newsCases) {
    it(`routes "${sample}" -> news`, () => {
      const result = routeIntentDeterministic({ message: sample, mode: 'auto' });
      assert.equal(result.intent, 'news');
      assert.equal(result.source, 'pattern');
      assert.equal(result.confidence, 'high');
    });
  }
});

describe('Toki AI intent router — casual banter & boredom buster requests', () => {
  const banterCases = [
    'মন খারাপ, কিছু বলো',
    'চলো একটা গেম খেলি',
    'খুব বোর লাগছে আজকে',
    'একটা মজার ধাঁধা ধরো',
    'আমাকে একটা জোক বলো',
    'ঘুম আসছে না, গল্প শোনাও',
    'কেমন আছো বন্ধু?',
    'bhai khub bore lagche',
    'cholo ekta game kheli',
    'mon kharap kisu mojar kotha bolo',
    'ekta joke bolo hasao amake',
    'dhadha dhoro ekta',
  ];

  for (const sample of banterCases) {
    it(`routes "${sample}" -> banter`, () => {
      const result = routeIntentDeterministic({ message: sample, mode: 'auto' });
      assert.equal(result.intent, 'banter');
      assert.equal(result.source, 'pattern');
      assert.equal(result.confidence, 'high');
    });
  }
});

describe('Toki AI intent router — manual mode overrides', () => {
  it('forces news mode even on casual banter text', () => {
    const res = routeIntentDeterministic({
      message: 'মন খারাপ, একটা জোক বলো',
      mode: 'news',
    });
    assert.equal(res.intent, 'news');
    assert.equal(res.source, 'manual');
  });

  it('forces banter mode even on explicit news request', () => {
    const res = routeIntentDeterministic({
      message: 'আজকের বাংলাদেশের খবর বলো',
      mode: 'banter',
    });
    assert.equal(res.intent, 'banter');
    assert.equal(res.source, 'manual');
  });
});

describe('Toki AI intent router — active session context preservation', () => {
  it('keeps news intent on short Bangla follow-up', () => {
    const res = routeIntentDeterministic({
      message: 'আরো বিস্তারিত বলো',
      mode: 'auto',
      history: [
        { role: 'user', text: 'আজকের বাংলাদেশের খবর বলো', intent: 'news' },
        { role: 'assistant', text: 'আজকের প্রধান শিরোনামগুলো...', intent: 'news' },
      ],
    });
    assert.equal(res.intent, 'news');
    assert.equal(res.source, 'context');
  });

  it('keeps banter intent on short game reply follow-up', () => {
    const res = routeIntentDeterministic({
      message: 'আরেকটা ধরো',
      mode: 'auto',
      history: [
        { role: 'user', text: 'একটা ধাঁধা ধরো', intent: 'banter' },
        { role: 'assistant', text: 'বলো তো কোন জিনিসের দাঁত আছে...', intent: 'banter' },
      ],
    });
    assert.equal(res.intent, 'banter');
    assert.equal(res.source, 'context');
  });

  it('marks conflicting mixed message as ambiguous for Gemini tie-break', () => {
    const res = routeIntentDeterministic({
      message: 'মন খারাপ, আজকের খবর নাকি একটা জোক বলো',
      mode: 'auto',
    });
    assert.equal(res.confidence, 'ambiguous');
  });

  it('switches cleanly from banter to news when user explicitly asks for headlines', () => {
    const res = routeIntentDeterministic({
      message: 'আচ্ছা এবার আজকের বাংলাদেশের খবর বলো',
      mode: 'auto',
      history: [
        { role: 'user', text: 'bhai khub bore lagche', intent: 'banter' },
        { role: 'assistant', text: 'Boredom bhaganor jonno ekta dhadha dhori!', intent: 'banter' },
      ],
    });
    assert.equal(res.intent, 'news');
    assert.equal(res.source, 'pattern');
  });
});
