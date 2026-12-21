// Versioned URLs let the CDN cache each piece independently of app deployments.
export const archive = {
  sha256: 'e130b644dedabd69db1c47400d52ff94205e0cfa981aefd3b70156b0f2ccb901',
  games: 1183712,
  bytes: 2114646033,
  file: 'ChessTrace-2026-11.ctdb',
  asset: 'chesstrace.ctdb.gz',
  bucketsPerIndex: 4,
  release: 'games-2026-11-v1',
  blockBytes: 65536,
};
export const archivePath = '/broadcast/' + archive.sha256.slice(0, 12) + '-v3';
