const profiles = Object.freeze({
  mvp: Object.freeze({
    localLibrary: { maxPly: 160, minRating: 0, occurrenceCap: 25, maxBytes: 700_000_000 },
    minRating: 2300, maxPly: 60, occurrenceCap: 25,
    vectorMinPly: 10, vectorMaxPly: 60, annCandidateLimit: 1000,
    benchmarkRecallSubset: 5000, maxDbBytes: 700_000_000, classicalMinMinutes: 60, planningBytesPerGame: 22_800,
  }),
  scale: Object.freeze({
    localLibrary: { maxPly: 255, minRating: 0, occurrenceCap: 100, maxBytes: 3_500_000_000 },
    minRating: 2100, maxPly: 160, occurrenceCap: 100,
    vectorMinPly: 6, vectorMaxPly: 160, annCandidateLimit: 1000,
    benchmarkRecallSubset: 20000, maxDbBytes: 50_000_000_000, classicalMinMinutes: 60, planningBytesPerGame: null,
  }),
});

function storageProfile(name = process.env.STORAGE_PROFILE || 'mvp') {
  if (!Object.hasOwn(profiles, name)) throw new Error(`Unknown storage profile: ${name}`);
  return profiles[name];
}

module.exports = { storageProfile };
