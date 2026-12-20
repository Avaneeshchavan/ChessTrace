// Versioned URLs let the CDN cache each piece independently of app deployments.
export const archive = {
  sha256: '6b61b2f159b7c671c560727b72ca7eedc01801c18b330b4754ef5057478c8840',
  games: 336935,
  release: 'broadcast-2026-11-v1',
  blockBytes: 65536,
};
export const archivePath = '/broadcast/' + archive.sha256.slice(0, 12) + '-v2';
