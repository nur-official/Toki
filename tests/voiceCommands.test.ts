import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ALL_VOICE_PERSONAS,
  findMatchingFriend,
  formatSpokenIncomingMessage,
  isCancelPhrase,
  isWakePhrase,
  parseVoiceCommand,
  pickRandomPersona,
} from '../src/utils/voiceCommands.ts';

describe('voiceCommands — voice tone switching', () => {
  it('detects random voice change requests in English, Banglish, and Bangla', () => {
    assert.deepEqual(parseVoiceCommand('Change your voice tone'), { type: 'voice_random' });
    assert.deepEqual(parseVoiceCommand('Please switch her voice'), { type: 'voice_random' });
    assert.deepEqual(parseVoiceCommand('Give me a random voice'), { type: 'voice_random' });
    assert.deepEqual(parseVoiceCommand('voice change koro'), { type: 'voice_random' });
    assert.deepEqual(parseVoiceCommand('tomar voice bodlao'), { type: 'voice_random' });
    assert.deepEqual(parseVoiceCommand('ভয়েস পরিবর্তন করো'), { type: 'voice_random' });
    assert.deepEqual(parseVoiceCommand('অন্য কণ্ঠ দাও'), { type: 'voice_random' });
  });

  it('detects previous voice requests before random voice checks', () => {
    assert.deepEqual(parseVoiceCommand('Go back to previous voice'), { type: 'voice_previous' });
    assert.deepEqual(parseVoiceCommand('Previous tone please'), { type: 'voice_previous' });
    assert.deepEqual(parseVoiceCommand('Revert your voice'), { type: 'voice_previous' });
    assert.deepEqual(parseVoiceCommand('ager voice e jao'), { type: 'voice_previous' });
    assert.deepEqual(parseVoiceCommand('আগের ভয়েসে ফিরে যাও'), { type: 'voice_previous' });
  });

  it('pickRandomPersona always returns a valid persona different from current', () => {
    for (const current of ALL_VOICE_PERSONAS) {
      const next = pickRandomPersona(current, () => 0.35);
      assert.ok(ALL_VOICE_PERSONAS.includes(next));
      assert.notEqual(next, current);
    }
  });
});

describe('voiceCommands — standby sleep & Hey Toki wake word', () => {
  it('detects sleep/off commands in English, Banglish, and Bangla', () => {
    assert.deepEqual(parseVoiceCommand('Be off for now'), { type: 'sleep' });
    assert.deepEqual(parseVoiceCommand('Go to sleep Toki'), { type: 'sleep' });
    assert.deepEqual(parseVoiceCommand('Sleep'), { type: 'sleep' });
    assert.deepEqual(parseVoiceCommand('Sleep now'), { type: 'sleep' });
    assert.deepEqual(parseVoiceCommand('Enter standby'), { type: 'sleep' });
    assert.deepEqual(parseVoiceCommand('Goodbye Toki'), { type: 'sleep' });
    assert.deepEqual(parseVoiceCommand('ekhon bondho thako'), { type: 'sleep' });
    assert.deepEqual(parseVoiceCommand('off hoye jao'), { type: 'sleep' });
    assert.deepEqual(parseVoiceCommand('এখন বন্ধ থাকো'), { type: 'sleep' });
    assert.deepEqual(parseVoiceCommand('বিদায় টকি'), { type: 'sleep' });
  });

  it('does not trigger commands on regular conversation, lyrics, or general news questions', () => {
    assert.equal(parseVoiceCommand("What is today's Bangladesh news?"), null);
    assert.equal(parseVoiceCommand('Tell me a funny joke'), null);
    assert.equal(parseVoiceCommand('I need to take a break from studying'), null);
    assert.equal(parseVoiceCommand("I can't sleep tonight"), null);
    assert.equal(parseVoiceCommand('Stop for now'), null);
  });

  it('detects web search voice commands in English and Bangla', () => {
    assert.deepEqual(parseVoiceCommand('Search latest AI news'), {
      type: 'web_search',
      query: 'latest AI news',
    });
    assert.deepEqual(parseVoiceCommand('Search the web for gold price today'), {
      type: 'web_search',
      query: 'gold price today',
    });
    assert.deepEqual(parseVoiceCommand('Google cricket score live'), {
      type: 'web_search',
      query: 'cricket score live',
    });
    assert.deepEqual(parseVoiceCommand('ইন্টারনেটে AI খবর খুঁজো'), {
      type: 'web_search',
      query: 'AI খবর',
    });
    assert.deepEqual(parseVoiceCommand('Can you search for iPhone 17?'), {
      type: 'web_search',
      query: 'iPhone 17',
    });
    assert.deepEqual(parseVoiceCommand('What is the latest news about SpaceX?'), {
      type: 'web_search',
      query: 'SpaceX',
    });
    assert.deepEqual(parseVoiceCommand('Check the internet for gold price please'), {
      type: 'web_search',
      query: 'gold price',
    });
    assert.deepEqual(parseVoiceCommand('amake cricket score google e search koro'), {
      type: 'web_search',
      query: 'cricket score',
    });
  });

  it('detects navigation, news playback, language, and audio voice commands', () => {
    assert.deepEqual(parseVoiceCommand('Open messages'), { type: 'open_tab', tab: 'connect' });
    assert.deepEqual(parseVoiceCommand('Open web search'), { type: 'open_tab', tab: 'web' });
    assert.deepEqual(parseVoiceCommand('Go home'), { type: 'open_tab', tab: 'voice' });
    assert.deepEqual(parseVoiceCommand('Read today\'s news'), { type: 'play_news' });
    assert.deepEqual(parseVoiceCommand('আজকের খবর শোনাও'), { type: 'play_news' });
    assert.deepEqual(parseVoiceCommand('Switch to English'), { type: 'set_language', language: 'en' });
    assert.deepEqual(parseVoiceCommand('বাংলায় করো'), { type: 'set_language', language: 'bn' });
    assert.deepEqual(parseVoiceCommand('Unmute'), { type: 'unmute' });
    assert.deepEqual(parseVoiceCommand('Mute'), { type: 'mute' });
    assert.deepEqual(parseVoiceCommand('Pause'), { type: 'pause' });
    assert.deepEqual(parseVoiceCommand('Stop talking'), { type: 'stop_audio' });
  });

  it('recognizes Hey Toki wake phrase variants in English and Bangla', () => {
    assert.equal(isWakePhrase('Hey Toki!'), true);
    assert.equal(isWakePhrase('hey toki wake up'), true);
    assert.equal(isWakePhrase('Hi Toki'), true);
    assert.equal(isWakePhrase('হে টকি'), true);
    assert.equal(isWakePhrase('হেই টকি'), true);
    assert.equal(isWakePhrase('what is the weather today'), false);
  });

  it('parses two-step and one-shot send_message commands safely', () => {
    assert.deepEqual(parseVoiceCommand('Send a message to Rahim'), {
      type: 'send_message',
      recipient: 'Rahim',
    });
    assert.deepEqual(parseVoiceCommand('Hey Toki, message Karim'), {
      type: 'send_message',
      recipient: 'Karim',
    });
    assert.deepEqual(parseVoiceCommand('Send a message to Rahim saying I will be late'), {
      type: 'send_message',
      recipient: 'Rahim',
      message: 'I will be late',
    });
    assert.deepEqual(parseVoiceCommand('Tell Sara that I am home'), {
      type: 'send_message',
      recipient: 'Sara',
      message: 'I am home',
    });
    assert.deepEqual(parseVoiceCommand('রহিম কে মেসেজ পাঠাও'), {
      type: 'send_message',
      recipient: 'রহিম',
    });
    assert.deepEqual(parseVoiceCommand('Rahim ke message pathao'), {
      type: 'send_message',
      recipient: 'Rahim',
    });
    assert.deepEqual(parseVoiceCommand('Send Rahim a message'), {
      type: 'send_message',
      recipient: 'Rahim',
    });
    assert.deepEqual(parseVoiceCommand('Send Rahim a message saying hello'), {
      type: 'send_message',
      recipient: 'Rahim',
      message: 'hello',
    });
    assert.deepEqual(parseVoiceCommand('ami Rahim ke message pathate chai'), {
      type: 'send_message',
      recipient: 'Rahim',
    });
    assert.deepEqual(parseVoiceCommand('message send koro Rahim ke'), {
      type: 'send_message',
      recipient: 'Rahim',
    });
    assert.deepEqual(parseVoiceCommand('রহিমকে মেসেজ দাও'), {
      type: 'send_message',
      recipient: 'রহিম',
    });
    // Must not misclassify normal chat or news requests as send_message
    assert.equal(parseVoiceCommand('Tell me a funny joke'), null);
    assert.equal(parseVoiceCommand('Tell me about space'), null);
    assert.deepEqual(parseVoiceCommand('Tell me the news'), { type: 'play_news' });
  });

  it('matches spoken friend names accurately including minor typos', () => {
    const friends = [
      { displayName: 'Rahim Ahmed', tokiId: 'TOKI-AAA111' },
      { displayName: 'Sara Islam', tokiId: 'TOKI-BBB222' },
    ];
    assert.equal(findMatchingFriend('rahim', friends)?.displayName, 'Rahim Ahmed');
    assert.equal(findMatchingFriend('Rahem', friends)?.displayName, 'Rahim Ahmed');
    assert.equal(findMatchingFriend('Sara Islam', friends)?.displayName, 'Sara Islam');
    assert.equal(findMatchingFriend('Unknown', friends), null);
  });

  it('detects cancel phrases and formats spoken incoming messages', () => {
    assert.equal(isCancelPhrase('Cancel'), true);
    assert.equal(isCancelPhrase('never mind'), true);
    assert.equal(isCancelPhrase('বাদ দাও'), true);
    assert.equal(isCancelPhrase('See you at 5pm'), false);

    assert.equal(
      formatSpokenIncomingMessage('Rahim', 'Hello brother', 'en'),
      'Rahim tells you that Hello brother'
    );
    assert.equal(
      formatSpokenIncomingMessage('Rahim', 'কেমন আছো', 'bn'),
      'Rahim আপনাকে বলেছেন: কেমন আছো'
    );
  });

  it('parses music, volume, and full-app voice commands cleanly', () => {
    assert.deepEqual(parseVoiceCommand('Play music'), { type: 'play_music', query: 'music' });
    assert.deepEqual(parseVoiceCommand('Play Shape of You'), {
      type: 'play_music',
      query: 'Shape of You',
    });
    assert.deepEqual(parseVoiceCommand('গান বাজাও'), { type: 'play_music', query: 'music' });
    assert.deepEqual(parseVoiceCommand('Pause music'), { type: 'music_pause' });
    assert.deepEqual(parseVoiceCommand('Resume music'), { type: 'music_resume' });
    assert.deepEqual(parseVoiceCommand('Stop music'), { type: 'music_stop' });
    assert.deepEqual(parseVoiceCommand('Next song'), { type: 'music_next' });
    assert.deepEqual(parseVoiceCommand('Previous song'), { type: 'music_previous' });

    assert.deepEqual(parseVoiceCommand('Volume up'), { type: 'volume_up' });
    assert.deepEqual(parseVoiceCommand('Volume down'), { type: 'volume_down' });
    assert.deepEqual(parseVoiceCommand('Set volume to 50%'), { type: 'volume_set', level: 50 });
    assert.deepEqual(parseVoiceCommand('ভলিউম ৩০ করো'), { type: 'volume_set', level: 30 });
    assert.deepEqual(parseVoiceCommand('sound barao'), { type: 'volume_up' });
    assert.deepEqual(parseVoiceCommand('sound komao'), { type: 'volume_down' });

    assert.deepEqual(parseVoiceCommand('Open settings'), { type: 'open_settings' });
    assert.deepEqual(parseVoiceCommand('Close settings'), { type: 'close_settings' });
    assert.deepEqual(parseVoiceCommand('Refresh news'), { type: 'refresh_news' });
    assert.deepEqual(parseVoiceCommand('Next news'), { type: 'news_next' });
    assert.deepEqual(parseVoiceCommand('Clear chat'), { type: 'clear_chat' });
    assert.deepEqual(parseVoiceCommand('Switch to news mode'), { type: 'set_mode', mode: 'news' });
    assert.deepEqual(parseVoiceCommand('Banter mode'), { type: 'set_mode', mode: 'banter' });
    assert.deepEqual(parseVoiceCommand('Read latest message'), { type: 'read_notification' });
    assert.deepEqual(parseVoiceCommand('Add friend'), {
      type: 'open_connect_subtab',
      subtab: 'friends',
    });
    assert.deepEqual(parseVoiceCommand('Copy my Toki ID'), { type: 'copy_toki_id' });
    // "Play the news" must remain play_news, not play_music
    assert.deepEqual(parseVoiceCommand('Play the news'), { type: 'play_news' });
  });
});
