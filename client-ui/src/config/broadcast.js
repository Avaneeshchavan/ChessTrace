// Versioned URLs let the CDN cache each piece independently of app deployments.
export const archive = {
  sha256: '041d709c988a523c5806e3a94fc4be7dcc929b7bfac8746a4bbac28b5ee4f087',
  games: 1183554,
  bytes: 2114387741,
  file: 'Lichess-2020-2026.ctdb',
  asset: 'lichess-2020-2026.ctdb.gz',
  bucketsPerIndex: 4,
  release: 'broadcast-2020-2026-v1',
  blockBytes: 65536,
};
export const archivePath = '/broadcast/' + archive.sha256.slice(0, 12) + '-v3';
