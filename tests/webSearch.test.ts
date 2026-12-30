import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  cleanSearchSummary,
  extractWebCitations,
  parseGoogleNewsRssItems,
} from '../server/webSearch.ts';

describe('webSearch — grounded citation extraction & sanitization', () => {
  it('extracts valid public url_citation annotations and strips tracking params for dedupe', () => {
    const steps = [
      {
        type: 'model_output',
        content: [
          {
            type: 'text',
            text: 'Latest update from multiple sources.',
            annotations: [
              {
                type: 'url_citation',
                title: 'BBC News — Tech Update',
                url: 'https://www.bbc.com/news/tech-123?utm_source=feed',
              },
              {
                type: 'url_citation',
                title: 'Duplicate BBC Link',
                url: 'https://www.bbc.com/news/tech-123',
              },
              {
                type: 'url_citation',
                title: 'Reuters Report',
                url: 'https://www.reuters.com/world/sample-story',
              },
            ],
          },
        ],
      },
    ];

    const sources = extractWebCitations(steps);
    assert.equal(sources.length, 2);
    assert.equal(sources[0].domain, 'bbc.com');
    assert.equal(sources[0].title, 'BBC News — Tech Update');
    assert.equal(sources[1].domain, 'reuters.com');
  });

  it('drops unsafe javascript, localhost, and private IP URLs', () => {
    const steps = [
      {
        type: 'model_output',
        content: [
          {
            type: 'text',
            text: 'Mixed links.',
            annotations: [
              { type: 'url_citation', title: 'Bad JS', url: 'javascript:alert(1)' },
              { type: 'url_citation', title: 'Local', url: 'http://localhost:8080/admin' },
              { type: 'url_citation', title: 'Private', url: 'http://192.168.1.1/secret' },
              { type: 'url_citation', title: 'Safe', url: 'https://example.org/news' },
            ],
          },
        ],
      },
    ];

    const sources = extractWebCitations(steps);
    assert.equal(sources.length, 1);
    assert.equal(sources[0].url, 'https://example.org/news');
  });

  it('caps extracted sources at 8 unique citations', () => {
    const annotations = Array.from({ length: 12 }, (_, idx) => ({
      type: 'url_citation',
      title: `Source ${idx + 1}`,
      url: `https://news${idx + 1}.example.com/article`,
    }));
    const steps = [{ type: 'model_output', content: [{ type: 'text', text: 'x', annotations }] }];

    const sources = extractWebCitations(steps);
    assert.equal(sources.length, 8);
  });

  it('cleans markdown headings, bullets, bold markers, and inline URL links into plain prose', () => {
    const raw =
      '## Latest Updates\n- **AI launch**: Read more at [Example News](https://example.com/a).\n* Second point here.';
    const cleaned = cleanSearchSummary(raw);
    assert.equal(cleaned, 'Latest Updates AI launch: Read more at Example News. Second point here.');
    assert.ok(!cleaned.includes('https://'));
    assert.ok(!cleaned.includes('**'));
  });

  it('parses Google News RSS items safely, strips source suffix, and drops unsafe links', () => {
    const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0"><channel>
        <item>
          <title>New Space Mission Launches - BBC News</title>
          <link>https://news.google.com/rss/articles/abc123?utm_source=x</link>
          <source>BBC News</source>
          <pubDate>${new Date().toUTCString()}</pubDate>
        </item>
        <item>
          <title>Duplicate Link - BBC News</title>
          <link>https://news.google.com/rss/articles/abc123</link>
          <source>BBC News</source>
        </item>
        <item>
          <title>Unsafe Item</title>
          <link>javascript:alert(1)</link>
          <source>Bad</source>
        </item>
      </channel></rss>`;

    const items = parseGoogleNewsRssItems(sampleXml, 'en');
    assert.equal(items.length, 1);
    assert.equal(items[0].title, 'New Space Mission Launches');
    assert.equal(items[0].domain, 'BBC News');
    assert.ok(items[0].publishedLabel);
  });
});
