export type UiLanguage = 'bn' | 'en';

export interface UiCopy {
  nav: {
    studio: string;
    transcript: string;
    news: string;
    web: string;
    messages: string;
    settings: string;
    voiceMobile: string;
    openSettingsAria: string;
    homeAria: string;
    switchLangLabel: string;
    switchLangAria: string;
  };
  hero: {
    eyebrow: string;
    titleStart: string;
    titleAccent: string;
    subtitle: string;
    messageBtn: string;
    connectEyebrow: string;
    connectTitleStart: string;
    connectTitleAccent: string;
    backToAssistant: string;
  };
  modes: {
    auto: { label: string; hint: string };
    news: { label: string; hint: string };
    banter: { label: string; hint: string };
  };
  status: {
    offline: string;
    liveConnected: string;
    hybridReady: string;
    ready: string;
    noApiKey: string;
    connecting: string;
    micGranted: string;
    micDenied: string;
    micUnavailable: string;
    micPrompt: string;
    listeningLive: string;
    listeningHybrid: string;
    connectingLive: string;
    processing: string;
    speakingLive: string;
    speakingHybrid: string;
    quotaError: string;
    rateLimitError: string;
    genericError: string;
    briefingPaused: string;
    briefingLoading: string;
    briefingMuted: string;
    briefingPlaying: string;
    lastNews: string;
    lastBanter: string;
    hybridEngine: string;
    defaultLangBadge: string;
    standbyListening: string;
    standbyTapOnly: string;
  };
  controls: {
    mute: string;
    unmute: string;
    pause: string;
    resume: string;
    stopAudio: string;
    endSession: string;
    hybridMode: string;
    shortcutPrefix: string;
    shortcutSuffix: string;
    dismissNotice: string;
    standby: string;
    wake: string;
    changeVoice: string;
    prevVoice: string;
    voiceLabel: string;
    changeShort: string;
    undoShort: string;
    trySaying: string;
  };
  orb: {
    stopListeningAria: string;
    stopSpeakingAria: string;
    cancelConnectAria: string;
    talkAria: string;
    wakeAria: string;
    muted: string;
    tapToStop: string;
    speaking: string;
    thinking: string;
    connecting: string;
    retry: string;
    talk: string;
    sleeping: string;
  };
  transcript: {
    title: string;
    subtitle: string;
    clear: string;
    clearAria: string;
    readingNow: string;
    paused: string;
    emptyLead: string;
    emptyTip: string;
    you: string;
    newsTag: string;
    banterTag: string;
    manualTag: string;
    contextTag: string;
    replay: string;
    copy: string;
    copied: string;
    listening: string;
    inputLabel: string;
    placeholder: string;
    sendAria: string;
    starters: {
      auto: string[];
      news: string[];
      banter: string[];
    };
  };
  news: {
    title: string;
    subtitleFallback: string;
    updatedPrefix: string;
    storiesUnit: string;
    sourcesUnit: string;
    refresh: string;
    refreshing: string;
    retry: string;
    emptyTitle: string;
    emptyBody: string;
    reload: string;
    staleFallback: string;
    preparing: string;
    readingNow: string;
    paused: string;
    spokenSummary: string;
    listenAll: string;
    resume: string;
    pause: string;
    nextAria: string;
    stop: string;
    sourcePrefix: string;
    mutedNote: string;
    sourcesHealth: string;
    sourcesActive: string;
    unavailable: string;
    playing: string;
    playFromHere: string;
    pauseHere: string;
    engineBrowser: string;
    engineGemini: string;
  };
  webSearch: {
    title: string;
    subtitle: string;
    inputLabel: string;
    placeholder: string;
    searchBtn: string;
    searching: string;
    emptyTitle: string;
    emptyBody: string;
    suggestedLabel: string;
    recentLabel: string;
    clearRecent: string;
    suggestions: string[];
    listen: string;
    stopAudio: string;
    copy: string;
    copied: string;
    sourcesTitle: string;
    groundedNote: string;
    ungroundedNote: string;
    updatedPrefix: string;
    noSummary: string;
    errorFallback: string;
    retry: string;
  };
  settings: {
    title: string;
    closeAria: string;
    voiceEngine: string;
    engines: {
      auto: { label: string; desc: string };
      live: { label: string; desc: string };
      hybrid: { label: string; desc: string };
    };
    voicePersona: string;
    personaNotes: Record<'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir', string>;
    audioPrefs: string;
    autoSpeak: string;
    preferBrowserTts: string;
    speechRate: string;
    languageTitle: string;
    languageDesc: string;
    newsSources: string;
    newsSourcesHint: string;
    banglaLabel: string;
    englishTranslatedLabel: string;
    serverStatus: string;
    geminiService: string;
    connected: string;
    notConfigured: string;
    chatStorage: string;
    chatStorageValue: string;
    serverKeyNote: string;
    tagline: string;
    subTagline: string;
    aboutBody: string;
  };
  footer: {
    tagline: string;
    subTagline: string;
  };
}

export const UI_COPY: Record<UiLanguage, UiCopy> = {
  bn: {
    nav: {
      studio: 'ভয়েস স্টুডিও',
      transcript: 'ট্রান্সক্রিপ্ট',
      news: 'আজকের খবর',
      web: 'ওয়েব',
      messages: 'মেসেজ',
      settings: 'সেটিংস',
      voiceMobile: 'ভয়েস',
      openSettingsAria: 'সেটিংস খুলুন',
      homeAria: 'Toki AI হোম',
      switchLangLabel: 'EN',
      switchLangAria: 'Switch language to English',
    },
    hero: {
      eyebrow: 'Your Voice. Your Everyday Companion.',
      titleStart: 'কথা বলো।',
      titleAccent: 'শুনছি আমি।',
      subtitle: 'Listen. Talk. Discover. · খবর জানো, গল্প করো, একঘেয়েমি দূর করো।',
      messageBtn: 'মেসেজ',
      connectEyebrow: 'প্রাইভেট সার্কেল · সর্বোচ্চ ৩ জন বন্ধু',
      connectTitleStart: 'Voice',
      connectTitleAccent: 'Connect',
      backToAssistant: 'Toki AI-তে ফিরে যাও',
    },
    modes: {
      auto: { label: 'অটো মোড', hint: 'নিজেই বুঝে নেবে খবর না আড্ডা' },
      news: { label: 'খবর মোড', hint: 'আজকের বাংলাদেশের খবর ব্রিফিং' },
      banter: { label: 'আড্ডা মোড', hint: 'মজার গল্প, গেম ও একঘেয়েমি তাড়ানো' },
    },
    status: {
      offline: 'অফলাইন',
      liveConnected: 'Gemini Live সংযুক্ত',
      hybridReady: 'হাইব্রিড প্রস্তুত',
      ready: 'প্রস্তুত',
      noApiKey: 'API key নেই',
      connecting: 'সংযোগ হচ্ছে…',
      micGranted: 'মাইক্রোফোন চালু',
      micDenied: 'মাইক অনুমতি বন্ধ',
      micUnavailable: 'মাইক পাওয়া যায়নি',
      micPrompt: 'মাইক অনুমতি প্রস্তুত',
      listeningLive: 'শুনছি — সরাসরি কথা বলো',
      listeningHybrid: 'শুনছি — বাংলা বা বাংলিশে বলো',
      connectingLive: 'রিয়েল-টাইম ভয়েস সংযোগ তৈরি হচ্ছে…',
      processing: 'উত্তর তৈরি করছি…',
      speakingLive: 'Toki AI বলছে — মাঝে কথা বলে বা বোতাম চেপে থামাও',
      speakingHybrid: 'Toki AI বলছে — থামাতে বা বাধা দিতে চাপো',
      quotaError: 'API কোটা শেষ — কিছুক্ষণ পর চেষ্টা করো',
      rateLimitError: 'একাধিক লাইভ সেশন চলছে',
      genericError: 'একটা ছোট সমস্যা হয়েছে',
      briefingPaused: 'খবর পাঠে বিরতি',
      briefingLoading: 'পরের খবর প্রস্তুত হচ্ছে',
      briefingMuted: 'মিউট অবস্থায় খবর চলছে',
      briefingPlaying: 'খবর পাঠ চলছে',
      lastNews: 'শেষ: খবর',
      lastBanter: 'শেষ: আড্ডা',
      hybridEngine: 'হাইব্রিড ভয়েস',
      defaultLangBadge: 'বাংলা · Banglish',
      standbyListening: 'শুনছি — শুরু করতে "Hey Toki!" বলো',
      standbyTapOnly: 'শুরু করতে মাইক অনুমতি দাও বা অর্বে ট্যাপ করো',
    },
    controls: {
      mute: 'মিউট',
      unmute: 'আনমিউট',
      pause: 'বিরতি',
      resume: 'চালিয়ে যাও',
      stopAudio: 'থামাও',
      endSession: 'শেষ করো',
      hybridMode: 'হাইব্রিড মোড',
      shortcutPrefix: 'শর্টকাট:',
      shortcutSuffix: 'চেপে কথা বলো',
      dismissNotice: 'বন্ধ করুন',
      standby: 'ঘুম',
      wake: 'জাগাও',
      changeVoice: 'ভয়েস বদলাও',
      prevVoice: 'আগের ভয়েস',
      voiceLabel: 'কণ্ঠ',
      changeShort: 'বদলাও',
      undoShort: 'আগেরটা',
      trySaying: 'বলো: "Search AI news" · "রহিমকে মেসেজ পাঠাও" · "আজকের খবর শোনাও"',
    },
    orb: {
      stopListeningAria: 'শোনা বন্ধ করুন',
      stopSpeakingAria: 'কথা থামান',
      cancelConnectAria: 'সংযোগ বাতিল করুন',
      talkAria: 'কথা বলতে চাপুন',
      wakeAria: 'Toki AI জাগাতে চাপুন',
      muted: 'মিউট আছে',
      tapToStop: 'থামাতে চাপো',
      speaking: 'কথা বলছে…',
      thinking: 'ভাবছি…',
      connecting: 'সংযোগ হচ্ছে',
      retry: 'আবার চেষ্টা',
      talk: 'কথা বলো',
      sleeping: 'Hey Toki!',
    },
    transcript: {
      title: 'লাইভ কথোপকথন',
      subtitle: 'বাংলা বা বাংলিশে বলো অথবা লিখে পাঠাও',
      clear: 'মুছুন',
      clearAria: 'কথোপকথন পরিষ্কার করুন',
      readingNow: 'পড়া হচ্ছে',
      paused: 'বিরতি',
      emptyLead: 'শুরু করতে মাইকে চাপো অথবা একটা বেছে নাও:',
      emptyTip: 'টিপস: বাংলায় বললে বাংলায়, আর বাংলিশে বললে বাংলিশেই উত্তর দেবে Toki AI।',
      you: 'তুমি',
      newsTag: 'খবর',
      banterTag: 'আড্ডা',
      manualTag: '(ম্যানুয়াল)',
      contextTag: '(প্রসঙ্গ)',
      replay: 'আবার শোনো',
      copy: 'কপি',
      copied: 'কপি হয়েছে',
      listening: 'শুনছি…',
      inputLabel: 'বাংলা বা বাংলিশে বার্তা লিখুন',
      placeholder: 'লিখেও বলতে পারো (বাংলা / Banglish)…',
      sendAria: 'বার্তা পাঠাও',
      starters: {
        auto: [
          'আজকের বাংলাদেশের খবর বলো',
          'মন খারাপ, কিছু মজার কথা বলো',
          'চলো একটা গেম খেলি',
        ],
        news: [
          'আজকের প্রধান ৫টি খবর শোনাও',
          'খবরগুলোর মূল কথা সহজ করে বলো',
          'কোন সোর্স থেকে খবর এনেছো?',
        ],
        banter: [
          'bhai khub bore lagche',
          'একটা মজার ধাঁধা ধরো',
          'চলো "এই নাকি ওই" খেলি',
        ],
      },
    },
    news: {
      title: 'বাংলাদেশ নিউজ ব্রিফ',
      subtitleFallback: 'যাচাইকৃত RSS/Atom ফিড থেকে সরাসরি',
      updatedPrefix: 'আপডেট',
      storiesUnit: 'টি খবর',
      sourcesUnit: 'সোর্স',
      refresh: 'রিফ্রেশ',
      refreshing: 'আনছে…',
      retry: 'আবার চেষ্টা করো',
      emptyTitle: 'এই মুহূর্তে কোনো তাজা খবর পাওয়া যায়নি',
      emptyBody: 'RSS সোর্সগুলো সাময়িকভাবে সাড়া দিচ্ছে না। কিছুক্ষণ পর আবার রিফ্রেশ করো।',
      reload: 'আবার লোড করো',
      staleFallback: 'সংগৃহীত খবরগুলো পুরোনো হতে পারে। নতুন খবরের জন্য রিফ্রেশ করো।',
      preparing: 'প্রস্তুত হচ্ছে…',
      readingNow: 'এখন পড়া হচ্ছে',
      paused: 'বিরতি',
      spokenSummary: 'কথ্য সারসংক্ষেপ',
      listenAll: 'সব খবর শোনাও',
      resume: 'চালিয়ে যাও',
      pause: 'বিরতি',
      nextAria: 'পরের খবর শোনাও',
      stop: 'থামাও',
      sourcePrefix: 'সূত্র:',
      mutedNote: 'মিউট অবস্থায় চলছে — ট্রান্সক্রিপ্ট ও শিরোনাম সচল আছে',
      sourcesHealth: 'সোর্স অবস্থা',
      sourcesActive: 'সচল',
      unavailable: 'পাওয়া যায়নি',
      playing: 'চলছে',
      playFromHere: 'এখান থেকে শোনাও',
      pauseHere: 'বিরতি দাও',
      engineBrowser: 'ব্রাউজার ভয়েস ফলব্যাক',
      engineGemini: 'Gemini বাংলা ভয়েস',
    },
    webSearch: {
      title: 'ওয়েব সার্চ ও নতুন খবর',
      subtitle: 'ইন্টারনেট ঘুরে যেকোনো বিষয়ের সর্বশেষ তথ্য ও সূত্র জানো',
      inputLabel: 'যেকোনো বিষয় লিখে ইন্টারনেটে খুঁজুন',
      placeholder: 'যেমন: AI এর সর্বশেষ খবর, ক্রিকেট স্কোর, সোনার দাম…',
      searchBtn: 'খুঁজুন',
      searching: 'খুঁজছে…',
      emptyTitle: 'বাংলাদেশের বাইরের যেকোনো খবর খুঁজে নাও',
      emptyBody: 'প্রযুক্তি, খেলা, বিশ্ব সংবাদ, আবহাওয়া বা যেকোনো বিষয়ের তাজা তথ্য সরাসরি ইন্টারনেট থেকে সূত্রসহ জেনে নাও।',
      suggestedLabel: 'জনপ্রিয় বিষয়',
      recentLabel: 'সাম্প্রতিক অনুসন্ধান',
      clearRecent: 'মুছুন',
      suggestions: [
        'সর্বশেষ AI প্রযুক্তির খবর',
        'আজকের আন্তর্জাতিক ক্রিকেট আপডেট',
        'বাংলাদেশে আজকের সোনার দাম',
        'বিশ্বের প্রধান ব্রেকিং নিউজ',
      ],
      listen: 'শুনে নাও',
      stopAudio: 'থামাও',
      copy: 'কপি',
      copied: 'কপি হয়েছে',
      sourcesTitle: 'যাচাইকৃত ওয়েব সূত্র',
      groundedNote: 'Google Search থেকে সংগৃহীত',
      ungroundedNote: 'কোনো সরাসরি ওয়েব লিংক ফেরত আসেনি',
      updatedPrefix: 'সার্চ',
      noSummary: 'এই বিষয়ে স্পষ্ট কোনো তথ্য পাওয়া যায়নি। ভিন্নভাবে লিখে আবার চেষ্টা করো।',
      errorFallback: 'ইন্টারনেট থেকে তথ্য আনা যায়নি। একটু পর আবার চেষ্টা করো।',
      retry: 'আবার চেষ্টা করো',
    },
    settings: {
      title: 'সেটিংস',
      closeAria: 'সেটিংস বন্ধ করুন',
      voiceEngine: 'ভয়েস ইঞ্জিন',
      engines: {
        auto: { label: 'অটো', desc: 'Gemini Live আগে, প্রয়োজনে হাইব্রিড ফলব্যাক' },
        live: { label: 'Gemini Live', desc: 'সরাসরি রিয়েল-টাইম অডিও স্ট্রিমিং' },
        hybrid: { label: 'হাইব্রিড', desc: 'Web Speech + Gemini TTS/ব্রাউজার ভয়েস' },
      },
      voicePersona: 'কণ্ঠস্বর',
      personaNotes: {
        Zephyr: 'সাবলীল ও উষ্ণ',
        Kore: 'স্পষ্ট ও প্রাণবন্ত',
        Puck: 'চটপটে ও মজার',
        Charon: 'গম্ভীর সংবাদপাঠ',
        Fenrir: 'দৃঢ় ও গভীর',
      },
      audioPrefs: 'অডিও পছন্দ',
      autoSpeak: 'উত্তর স্বয়ংক্রিয়ভাবে পড়ে শোনাও',
      preferBrowserTts: 'ব্রাউজার ভয়েস (ফাস্ট ফলব্যাক) ব্যবহার করো',
      speechRate: 'কথার গতি',
      languageTitle: 'পেজের ভাষা',
      languageDesc: 'বাটন ও লেখা বাংলা অথবা ইংরেজিতে দেখো',
      newsSources: 'নিউজ সোর্স (RSS)',
      newsSourcesHint: 'সর্বনিম্ন একটি সোর্স চালু রাখতে হবে।',
      banglaLabel: 'বাংলা',
      englishTranslatedLabel: 'ইংরেজি (বাংলায় অনূদিত)',
      serverStatus: 'সার্ভার অবস্থা',
      geminiService: 'Gemini ভয়েস সার্ভিস:',
      connected: 'সংযুক্ত',
      notConfigured: 'কনফিগার করা হয়নি',
      chatStorage: 'চ্যাট ও পছন্দ সংরক্ষণ:',
      chatStorageValue: 'লোকাল ব্রাউজার সেশন',
      serverKeyNote: 'সব API key নিরাপদে সার্ভারে সংরক্ষিত থাকে; ব্রাউজারে কখনো পাঠানো হয় না।',
      tagline: 'Your Voice. Your Everyday Companion.',
      subTagline: 'Listen. Talk. Discover.',
      aboutBody: 'বাংলা ও বাংলিশে প্রতিদিনের খবর ব্রিফিং ও স্বতঃস্ফূর্ত কথোপকথনের জন্য তৈরি AI ভয়েস সহকারী।',
    },
    footer: {
      tagline: 'Your Voice. Your Everyday Companion.',
      subTagline: 'Listen. Talk. Discover.',
    },
  },
  en: {
    nav: {
      studio: 'Studio',
      transcript: 'Transcript',
      news: 'News',
      web: 'Web',
      messages: 'Messages',
      settings: 'Settings',
      voiceMobile: 'Voice',
      openSettingsAria: 'Open settings',
      homeAria: 'Toki AI home',
      switchLangLabel: 'বাংলা',
      switchLangAria: 'Switch language to Bangla',
    },
    hero: {
      eyebrow: 'Your Voice. Your Everyday Companion.',
      titleStart: 'Speak freely.',
      titleAccent: 'I am listening.',
      subtitle: 'Listen. Talk. Discover. · Daily briefings, quick banter, and private voice messaging.',
      messageBtn: 'Messages',
      connectEyebrow: 'Private Circle · Max 3 Friends',
      connectTitleStart: 'Voice',
      connectTitleAccent: 'Connect',
      backToAssistant: 'Back to Toki AI',
    },
    modes: {
      auto: { label: 'Auto Mode', hint: 'Automatically switches between news and chat' },
      news: { label: 'News Mode', hint: "Today's verified Bangladesh briefing" },
      banter: { label: 'Chat Mode', hint: 'Stories, games, and friendly conversation' },
    },
    status: {
      offline: 'Offline',
      liveConnected: 'Gemini Live',
      hybridReady: 'Hybrid ready',
      ready: 'Ready',
      noApiKey: 'API key missing',
      connecting: 'Connecting…',
      micGranted: 'Mic ready',
      micDenied: 'Mic blocked',
      micUnavailable: 'No microphone',
      micPrompt: 'Mic permission ready',
      listeningLive: 'Listening — speak naturally',
      listeningHybrid: 'Listening — speak Bangla, Banglish, or English',
      connectingLive: 'Opening real-time voice session…',
      processing: 'Thinking…',
      speakingLive: 'Toki AI is speaking — interrupt anytime',
      speakingHybrid: 'Toki AI is speaking — tap to stop',
      quotaError: 'API quota reached — try again shortly',
      rateLimitError: 'Too many active sessions',
      genericError: 'Something went wrong',
      briefingPaused: 'Briefing paused',
      briefingLoading: 'Preparing next story',
      briefingMuted: 'Briefing muted',
      briefingPlaying: 'Reading news briefing',
      lastNews: 'Last: News',
      lastBanter: 'Last: Chat',
      hybridEngine: 'Hybrid voice',
      defaultLangBadge: 'EN · বাংলা · Banglish',
      standbyListening: 'Listening — say "Hey Toki!" to begin',
      standbyTapOnly: 'Allow mic for "Hey Toki!" or tap the orb',
    },
    controls: {
      mute: 'Mute',
      unmute: 'Unmute',
      pause: 'Pause',
      resume: 'Resume',
      stopAudio: 'Stop',
      endSession: 'End',
      hybridMode: 'Hybrid Mode',
      shortcutPrefix: 'Shortcut:',
      shortcutSuffix: 'to talk',
      dismissNotice: 'Dismiss',
      standby: 'Standby',
      wake: 'Wake',
      changeVoice: 'Random voice',
      prevVoice: 'Previous voice',
      voiceLabel: 'Voice',
      changeShort: 'Change',
      undoShort: 'Undo',
      trySaying: 'Try: "Send a message to [friend]" · "Search AI news" · "Read news"',
    },
    orb: {
      stopListeningAria: 'Stop listening',
      stopSpeakingAria: 'Stop speaking',
      cancelConnectAria: 'Cancel connection',
      talkAria: 'Tap to speak',
      wakeAria: 'Tap to wake Toki AI',
      muted: 'Muted',
      tapToStop: 'Tap to stop',
      speaking: 'Speaking…',
      thinking: 'Thinking…',
      connecting: 'Connecting',
      retry: 'Try again',
      talk: 'Speak',
      sleeping: 'Hey Toki!',
    },
    transcript: {
      title: 'Live Conversation',
      subtitle: 'Speak or type in English, Bangla, or Banglish',
      clear: 'Clear',
      clearAria: 'Clear conversation',
      readingNow: 'Reading',
      paused: 'Paused',
      emptyLead: 'Tap the mic to talk or try a quick prompt:',
      emptyTip: 'Tip: Toki AI replies naturally in whichever language you speak or type.',
      you: 'You',
      newsTag: 'News',
      banterTag: 'Chat',
      manualTag: '(manual)',
      contextTag: '(context)',
      replay: 'Replay',
      copy: 'Copy',
      copied: 'Copied',
      listening: 'Listening…',
      inputLabel: 'Type a message in English, Bangla, or Banglish',
      placeholder: 'Write a message (English / Bangla / Banglish)…',
      sendAria: 'Send message',
      starters: {
        auto: [
          "Give me today's top Bangladesh news",
          'Tell me something fun, I feel bored',
          "Let's play a quick riddle game",
        ],
        news: [
          'Summarize the top 5 headlines today',
          'Explain the main story simply',
          'Which sources are these headlines from?',
        ],
        banter: [
          'bhai khub bore lagche',
          'Tell me a clever riddle',
          "Let's play 'this or that'",
        ],
      },
    },
    news: {
      title: 'Bangladesh News Brief',
      subtitleFallback: 'Live from verified RSS/Atom feeds',
      updatedPrefix: 'Updated',
      storiesUnit: 'stories',
      sourcesUnit: 'sources',
      refresh: 'Refresh',
      refreshing: 'Refreshing…',
      retry: 'Try again',
      emptyTitle: 'No fresh headlines available right now',
      emptyBody: 'The RSS feeds are temporarily unreachable. Try refreshing shortly.',
      reload: 'Reload',
      staleFallback: 'Cached stories may be older. Refresh for the latest headlines.',
      preparing: 'Preparing…',
      readingNow: 'Reading now',
      paused: 'Paused',
      spokenSummary: 'Spoken Summary',
      listenAll: 'Play All',
      resume: 'Resume',
      pause: 'Pause',
      nextAria: 'Next story',
      stop: 'Stop',
      sourcePrefix: 'Source:',
      mutedNote: 'Muted — transcript and active headline remain visible',
      sourcesHealth: 'Source health',
      sourcesActive: 'active',
      unavailable: 'Unavailable',
      playing: 'Playing',
      playFromHere: 'Play from here',
      pauseHere: 'Pause',
      engineBrowser: 'Browser voice fallback',
      engineGemini: 'Gemini Bangla voice',
    },
    webSearch: {
      title: 'Web Search & Latest News',
      subtitle: 'Browse the live internet for verified updates on any topic',
      inputLabel: 'Search the web for any topic or latest news',
      placeholder: 'e.g. Latest AI news, cricket scores, gold price today…',
      searchBtn: 'Search',
      searching: 'Searching…',
      emptyTitle: 'Discover the latest news on anything else',
      emptyBody: 'Look up live world news, tech launches, sports, markets, or any topic with grounded web citations you can listen to aloud.',
      suggestedLabel: 'Try a topic',
      recentLabel: 'Recent searches',
      clearRecent: 'Clear',
      suggestions: [
        'Latest AI technology news today',
        'Today international cricket updates',
        'Gold price in Bangladesh today',
        'Top global breaking news right now',
      ],
      listen: 'Listen',
      stopAudio: 'Stop',
      copy: 'Copy',
      copied: 'Copied',
      sourcesTitle: 'Verified Web Sources',
      groundedNote: 'Grounded via Google Search',
      ungroundedNote: 'No direct web links returned for this query',
      updatedPrefix: 'Searched',
      noSummary: 'No clear information was returned for that query. Try rephrasing it.',
      errorFallback: 'Could not browse the web right now. Please try again shortly.',
      retry: 'Try again',
    },
    settings: {
      title: 'Settings',
      closeAria: 'Close settings',
      voiceEngine: 'Voice Engine',
      engines: {
        auto: { label: 'Auto', desc: 'Gemini Live first, hybrid fallback when needed' },
        live: { label: 'Gemini Live', desc: 'Direct real-time audio streaming' },
        hybrid: { label: 'Hybrid', desc: 'Web Speech + Gemini TTS / browser voice' },
      },
      voicePersona: 'Voice Persona',
      personaNotes: {
        Zephyr: 'Warm & smooth',
        Kore: 'Clear & lively',
        Puck: 'Playful & quick',
        Charon: 'Calm news style',
        Fenrir: 'Deep & steady',
      },
      audioPrefs: 'Audio Preferences',
      autoSpeak: 'Auto-read assistant replies aloud',
      preferBrowserTts: 'Prefer browser speech (fast fallback)',
      speechRate: 'Speech speed',
      languageTitle: 'Interface Language',
      languageDesc: 'Convert page labels between English and Bangla',
      newsSources: 'News Sources (RSS)',
      newsSourcesHint: 'Keep at least one news source enabled.',
      banglaLabel: 'Bangla',
      englishTranslatedLabel: 'English (summarized in Bangla)',
      serverStatus: 'Server Status',
      geminiService: 'Gemini voice service:',
      connected: 'Connected',
      notConfigured: 'Not configured',
      chatStorage: 'Preferences storage:',
      chatStorageValue: 'Local browser session',
      serverKeyNote: 'All API keys remain securely on the server and are never exposed to the browser.',
      tagline: 'Your Voice. Your Everyday Companion.',
      subTagline: 'Listen. Talk. Discover.',
      aboutBody: 'An everyday AI voice companion for briefings, natural conversation, and private messaging.',
    },
    footer: {
      tagline: 'Your Voice. Your Everyday Companion.',
      subTagline: 'Listen. Talk. Discover.',
    },
  },
};
