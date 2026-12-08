// The fixed vocabularies of the Daily Drift. The validator only accepts these,
// and the pages use them for sigils, colours and filters.

// Omen themes → sigil + a restrained accent colour.
export const THEMES = {
  transformation: { label: 'transformation', symbol: 'spiral', accent: '#c9b8e8' },
  'self-acceptance': { label: 'self-acceptance', symbol: 'mirror', accent: '#e3c3cf' },
  grief: { label: 'grief', symbol: 'candle', accent: '#a9a6c4' },
  healing: { label: 'healing', symbol: 'feather', accent: '#b9d0cc' },
  boundaries: { label: 'boundaries', symbol: 'thorn', accent: '#c4a4ac' },
  grace: { label: 'grace', symbol: 'chalice', accent: '#d8c9e6' },
  darkness: { label: 'darkness', symbol: 'moon', accent: '#9b93b4' },
  beauty: { label: 'beauty', symbol: 'rose', accent: '#e2bccd' },
  rest: { label: 'rest', symbol: 'hourglass', accent: '#a8b4cf' },
  identity: { label: 'identity', symbol: 'eye', accent: '#d7cfe6' },
  becoming: { label: 'becoming', symbol: 'moth', accent: '#cbb7e3' },
  courage: { label: 'courage', symbol: 'flame', accent: '#e0a8a0' },
  imperfection: { label: 'imperfection', symbol: 'bowl', accent: '#d8c39c' },
  compassion: { label: 'compassion', symbol: 'sun', accent: '#e6cfa8' },
  independence: { label: 'independence', symbol: 'key', accent: '#bfc7d9' },
  'letting-go': { label: 'letting go', symbol: 'wave', accent: '#bcc6d4' },
  joy: { label: 'joy', symbol: 'bell', accent: '#ead6a6' },
  growth: { label: 'suffering & growth', symbol: 'sprout', accent: '#b6c9ae' },
};

export const CATEGORIES = [
  'Sound Design', 'Music Creation', 'Field Recording', 'Sampling', 'Electronic Instruments',
  'Creative Writing', 'Visual Experiments', 'Improvisation', 'Creative Limits', 'Accidents & Chance',
  'Texture & Atmosphere', 'Unconventional Arrangement', 'Silence & Minimalism', 'Reinterpreting',
  'Creative Observation', 'Making Without a Goal', 'Unfamiliar Techniques', 'Beautiful Mistakes',
];

export const DIFFICULTY = ['Gentle', 'Curious', 'Deep'];

// What an experiment asks for.
export const NEEDS = {
  nothing: 'nothing but attention',
  everyday: 'everyday things',
  gear: 'an instrument or recorder',
};

export const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/[’']/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
