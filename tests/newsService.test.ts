import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  canonicalizeArticleUrl,
  deduplicateArticles,
  normalizeHeadline,
  parsePublishedTimestamp,
  parseRssOrAtomXml,
} from '../server/newsService.ts';

describe('Bangladesh RSS aggregator — headline normalization & dates', () => {
  it('strips trailing outlet suffixes and HTML tags cleanly', () => {
    assert.equal(
      normalizeHeadline('ঢাকায় নতুন মেট্রো স্টেশন চালু | প্রথম আলো'),
      'ঢাকায় নতুন মেট্রো স্টেশন চালু'
    );
    assert.equal(
      normalizeHeadline('<b>Bangladesh exports rise</b> - The Daily Star'),
      'Bangladesh exports rise'
    );
  });

  it('never fabricates missing or invalid future timestamps', () => {
    assert.equal(parsePublishedTimestamp(''), null);
    assert.equal(parsePublishedTimestamp('not-a-real-date'), null);
    assert.equal(parsePublishedTimestamp('2099-01-01T00:00:00Z'), null);
    assert.ok(parsePublishedTimestamp('2026-12-22T05:00:00Z'));
  });

  it('strips tracking query params when canonicalizing article URLs', () => {
    assert.equal(
      canonicalizeArticleUrl('https://www.prothomalo.com/bangladesh/abc/?utm_source=rss&fbclid=123#top'),
      'https://www.prothomalo.com/bangladesh/abc'
    );
  });
});

describe('Bangladesh RSS aggregator — RSS 2.0, Atom & RDF parsing', () => {
  it('parses RSS 2.0 feeds safely and drops javascript: URLs', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0"><channel><title>Test</title>
        <item>
          <title><![CDATA[পদ্মা সেতুতে নতুন রেকর্ড | প্রথম আলো]]></title>
          <link>https://www.thedailystar.net/news/story-1</link>
          <description><![CDATA[<p>আজ সকাল থেকে যানবাহন চলাচল বেড়েছে।</p>]]></description>
          <pubDate>Tue, 22 Dec 2026 06:00:00 GMT</pubDate>
        </item>
        <item>
          <title>Unsafe Link Item</title>
          <link>javascript:alert(1)</link>
          <description>Should be skipped</description>
        </item>
      </channel></rss>`;

    const result = parseRssOrAtomXml(xml, {
      id: 'daily-star',
      name: 'The Daily Star',
      language: 'en',
      priority: 1,
    });
    assert.equal(result.format, 'rss');
    assert.equal(result.articles.length, 1);
    assert.equal(result.articles[0].title, 'পদ্মা সেতুতে নতুন রেকর্ড');
    assert.equal(result.articles[0].snippet, 'আজ সকাল থেকে যানবাহন চলাচল বেড়েছে।');
    assert.ok(result.articles[0].publishedAt);
  });

  it('parses Atom feeds and chooses alternate link', () => {
    const atom = `<?xml version="1.0" encoding="UTF-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry>
          <title>শীতের সকালের খবর</title>
          <link rel="self" href="https://www.prothomalo.com/feed/1" />
          <link rel="alternate" href="https://www.prothomalo.com/bangladesh/story-2" />
          <summary>উত্তরাঞ্চলে শীত বেড়েছে।</summary>
          <updated>2026-12-22T07:00:00Z</updated>
        </entry>
      </feed>`;

    const result = parseRssOrAtomXml(atom, {
      id: 'prothom-alo',
      name: 'Prothom Alo',
      language: 'bn',
      priority: 2,
    });
    assert.equal(result.format, 'atom');
    assert.equal(result.articles.length, 1);
    assert.equal(result.articles[0].url, 'https://www.prothomalo.com/bangladesh/story-2');
  });

  it('deduplicates similar headlines and preserves source diversity', () => {
    const dupes = [
      {
        title: 'ঢাকায় আজ মেট্রোরেলের সময়সূচি বাড়ানো হলো',
        originalTitle: 'ঢাকায় আজ মেট্রোরেলের সময়সূচি বাড়ানো হলো',
        snippet: 'সকাল থেকে রাত পর্যন্ত চলবে।',
        url: 'https://a.example.com/1',
        sourceId: 'bbc-bangla',
        sourceName: 'BBC Bangla',
        language: 'bn' as const,
        publishedAt: '2026-12-22T08:00:00Z',
        priority: 1,
      },
      {
        title: 'ঢাকায় আজ মেট্রোরেলের সময়সূচি বাড়ানো হলো নতুন সিদ্ধান্তে',
        originalTitle: 'ঢাকায় আজ মেট্রোরেলের সময়সূচি বাড়ানো হলো নতুন সিদ্ধান্তে',
        snippet: 'যাত্রীদের সুবিধা বাড়বে।',
        url: 'https://b.example.com/2',
        sourceId: 'prothom-alo',
        sourceName: 'Prothom Alo',
        language: 'bn' as const,
        publishedAt: '2026-12-22T07:50:00Z',
        priority: 2,
      },
      {
        title: 'চট্টগ্রাম বন্দরে নতুন টার্মিনাল চালু',
        originalTitle: 'চট্টগ্রাম বন্দরে নতুন টার্মিনাল চালু',
        snippet: 'আমদানি-রপ্তানি গতি পাবে।',
        url: 'https://c.example.com/3',
        sourceId: 'jagonews24',
        sourceName: 'Jago News 24',
        language: 'bn' as const,
        publishedAt: '2026-12-22T07:00:00Z',
        priority: 3,
      },
    ];

    const selected = deduplicateArticles(dupes, 6);
    assert.equal(selected.length, 2);
    assert.equal(selected[0].sourceId, 'bbc-bangla');
    assert.equal(selected[1].sourceId, 'jagonews24');
  });

  it('extracts headlines wrapped inside nested anchor tags (The Daily Star RSS format)', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
      <rss version="2.0"><channel><title>The Daily Star</title>
        <item>
          <title><a href="/news/bangladesh/story-436" hreflang="en">Karnaphuli tunnel nighttime traffic diversions</a></title>
          <link>https://www.thedailystar.net/news/bangladesh/story-436</link>
          <description><p>Diversions will run from December 26 to 31.</p></description>
          <pubDate>Tue, 22 Dec 2026 14:00:00 +0600</pubDate>
        </item>
      </channel></rss>`;

    const result = parseRssOrAtomXml(xml, {
      id: 'daily-star',
      name: 'The Daily Star',
      language: 'en',
      priority: 3,
    });
    assert.equal(result.articles.length, 1);
    assert.equal(result.articles[0].title, 'Karnaphuli tunnel nighttime traffic diversions');
    assert.equal(result.articles[0].snippet, 'Diversions will run from December 26 to 31.');
  });
});
