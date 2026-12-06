const BASE_ORIGIN = 'https://signova-6e929.web.app';

export const PANEL_SEO_META = {
  chats: {
    title: 'Signova — Accessible Messaging & Sign Video Calls',
    description: 'Chat and make accessible video calls with real-time sign language captions and voice translation.',
    path: '/',
  },
  translate: {
    title: 'Live Sign Translator — Signova',
    description: 'Translate hand signs into live captions and spoken audio in real time.',
    path: '/translate',
  },
  learn: {
    title: 'Signova Learn — 3D Sign Language Coach (ISL & ASL)',
    description: 'Practise ISL and ASL words and sentences with an interactive 3D signing coach and instant feedback.',
    path: '/learn',
  },
  library: {
    title: 'Signova Library — Interactive Alphabet, Word & Sentence Sign Books',
    description: 'Browse interactive sign language books for A-Z alphabets, daily vocabulary, and full sentences.',
    path: '/library',
  },
  drive: {
    title: 'Learning Progress & Analytics — Signova',
    description: 'Track your daily sign practice time, streaks, book completion, and skill analytics.',
    path: '/progress',
  },
  community: {
    title: 'Signova Community — Sign Creators, Reels & Topics',
    description: 'Discover sign language creators, watch reels, and share verified ISL and ASL demonstrations.',
    path: '/community',
  },
  communityGroups: {
    title: 'Signova Groups — Sign Language Communities',
    description: 'Join sign language learning groups and practise together.',
    path: '/community/groups',
  },
  communityCreate: {
    title: 'Create Verified Sign — Signova Studio',
    description: 'Record and publish verified sign language demonstrations for the Signova community.',
    path: '/community/create',
  },
  profile: {
    title: 'Your Profile & Community Hub — Signova',
    description: 'Manage your Signova profile, privacy preferences, and Community Hub identity.',
    path: '/profile',
  },
  publicProfile: {
    title: 'Creator Profile — Signova Community',
    description: 'View published sign demonstrations and creator categories on Signova.',
    path: '/creator',
  },
  settings: {
    title: 'Settings & Accessibility — Signova',
    description: 'Customize sign language, display contrast, subtitle size, and privacy settings.',
    path: '/settings',
  },
  contacts: {
    title: 'Contacts — Signova',
    description: 'Connect with friends, interpreters, and sign language learners.',
    path: '/contacts',
  },
};

export function syncPageSeo(activePanel) {
  if (typeof document === 'undefined') return;
  const meta = PANEL_SEO_META[activePanel] || PANEL_SEO_META.chats;
  document.title = meta.title;

  const descTag = document.querySelector('meta[name="description"]');
  if (descTag) {
    descTag.setAttribute('content', meta.description);
  }

  const canonicalTag = document.querySelector('link[rel="canonical"]');
  if (canonicalTag) {
    canonicalTag.setAttribute('href', `${BASE_ORIGIN}${meta.path}`);
  }
}
