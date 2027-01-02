// Every setting of the website. Fill a value in, save, upload. An empty value shows "coming soon".
export default {
  // Full address of the APK file, for example a GitHub Releases link ending in .apk
  apkUrl: 'https://github.com/alexis2005-echon/DriftLine/releases/download/0.9.6_beta-driftline/DRIFTLINE-0.9.6.apk',

  // Version shown on the page. Empty = the version in the game's export_presets.cfg (set by tools/refresh.py)
  apkVersion: '0.9.6',

  // APK size in megabytes, as a number. Empty = measured from the game's apk/ folder by tools/refresh.py
  apkSizeMB: 107,

  // Oldest Android version the game runs on
  minAndroid: '7.0',

  // A YouTube link, or the address of an .mp4 file. It loads only when the visitor taps play
  trailerUrl: '',

  // Contact links. email is a plain address, the others are full https:// links
  contact: {
    email: '',
    facebook: '',
    discord: '',
    github: '',
  },

  // Address of your comment service. The page GETs the approved comments from it, as
  // [{ "kind": "Idea", "message": "..." }], and POSTs { kind, message } to it. Empty = form switched off
  feedbackUrl: '',

  // The "Version" list in the Install chapter. Update it when you release
  whatsNew: [
    'New story events',
    'Lessons for gutter runs, blind attack and losing the police',
    'Grass, sand and gravel now slow each car differently',
  ],
  comingNext: ['A livery for every car', 'Online mode, coming later'],
};
