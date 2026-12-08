// 動画を差し替えるときは、immutable キャッシュのためファイル名の版を上げる。
const h264 = { src: '/videos/pplale-intro-v1.h264.mp4', type: 'video/mp4; codecs="avc1.640028, mp4a.40.2"' };

export const introVideo = {
  path: '/intro-movie/',
  title: 'ぷぷりえーる 紹介ムービー',
  description: 'VRChatから生まれたカードゲーム「お菓子争奪戦争ぷぷりえーる」の紹介ムービー。キャラクターやカード、対戦の様子を約1分で紹介します。',
  poster: '/images/home/movie-poster.webp',
  sources: [
    { src: '/videos/pplale-intro-v1.av1.mp4', type: 'video/mp4; codecs="av01.0.05M.08, mp4a.40.2"' },
    h264,
  ],
  contentPath: h264.src,
  uploadDate: '2026-11-05T02:44:08+09:00',
  durationSeconds: 59,
};
