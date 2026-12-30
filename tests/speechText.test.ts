import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildNewsItemSpeechText,
  estimateReadingDurationMs,
  formatBriefingCounterBn,
  hasBengaliScript,
  sanitizeTextForSpeech,
  toBengaliNumber,
} from '../src/utils/speechText.ts';

describe('speechText — URL stripping & natural Bangla TTS sanitization', () => {
  it('removes https, http, www URLs and preserves surrounding Bangla copy', () => {
    const input =
      'ঢাকায় মেট্রোরেলের সময়সূচি বদলেছে। বিস্তারিত দেখুন https://www.bbc.com/bengali/articles/c123456 এবং www.prothomalo.com/bangladesh।';
    const out = sanitizeTextForSpeech(input);
    assert.ok(!out.includes('http'), `Expected no http in: ${out}`);
    assert.ok(!out.includes('www.'), `Expected no www in: ${out}`);
    assert.ok(!out.includes('bbc.com'), `Expected no domain in: ${out}`);
    assert.ok(!out.includes('prothomalo.com'), `Expected no domain in: ${out}`);
    assert.ok(out.includes('ঢাকায় মেট্রোরেলের সময়সূচি বদলেছে।'));
  });

  it('keeps markdown link label when readable and drops label when it is a URL', () => {
    const readable = sanitizeTextForSpeech('বিস্তারিত [প্রথম আলো](https://www.prothomalo.com/news) প্রতিবেদনে।');
    assert.ok(readable.includes('প্রথম আলো'));
    assert.ok(!readable.includes('https://'));

    const urlLabel = sanitizeTextForSpeech('দেখুন [https://example.com/a](https://example.com/a) এখানে।');
    assert.ok(!urlLabel.includes('example.com'));
    assert.ok(urlLabel.includes('এখানে।'));
  });

  it('strips bare domain paths, emails, HTML tags, and markdown punctuation', () => {
    const input =
      '<b>সর্বশেষ আপডেট</b>: **বাজেট আলোচনা** — যোগাযোগ info@example.com বা thedailystar.net/news/bangladesh';
    const out = sanitizeTextForSpeech(input);
    assert.ok(!out.includes('<b>'));
    assert.ok(!out.includes('**'));
    assert.ok(!out.includes('info@example.com'));
    assert.ok(!out.includes('thedailystar.net'));
    assert.ok(out.includes('সর্বশেষ আপডেট'));
    assert.ok(out.includes('বাজেট আলোচনা'));
  });

  it('detects Bengali script accurately', () => {
    assert.equal(hasBengaliScript('আজকের খবর'), true);
    assert.equal(hasBengaliScript('Today Bangladesh news'), false);
  });

  it('builds sequential Bangla news narration with ordinal, source, and zero URLs', () => {
    const spoken = buildNewsItemSpeechText(
      {
        title: 'ঢাকায় নতুন ফ্লাইওভার উদ্বোধন https://example.com/flyover',
        summary: 'যানজট কমাতে আজ থেকে চলাচল শুরু হয়েছে। বিস্তারিত www.news.com/123',
        sourceName: 'BBC Bangla',
      },
      1,
      6
    );
    assert.ok(spoken.startsWith('দ্বিতীয় খবর।'));
    assert.ok(spoken.includes('ঢাকায় নতুন ফ্লাইওভার উদ্বোধন'));
    assert.ok(spoken.includes('যানজট কমাতে আজ থেকে চলাচল শুরু হয়েছে।'));
    assert.ok(spoken.includes('সূত্র: BBC Bangla।'));
    assert.ok(!spoken.includes('https://'));
    assert.ok(!spoken.includes('www.'));
    assert.ok(!spoken.includes('example.com'));
  });

  it('formats Bengali counters and estimates bounded silent reading durations', () => {
    assert.equal(toBengaliNumber(12), '১২');
    assert.equal(formatBriefingCounterBn(0, 6), '১/৬');
    assert.equal(formatBriefingCounterBn(5, 6), '৬/৬');
    const ms = estimateReadingDurationMs('আজকের বাংলাদেশের গুরুত্বপূর্ণ খবর এখানে দেওয়া হলো।', 1.0);
    assert.ok(ms >= 2400 && ms <= 14000);
  });
});
