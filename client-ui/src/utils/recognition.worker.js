import { classifyTheme, locateGrid, rankThemes } from './recognitionCore';

const base = '/recognition/v1/';
async function atlas(name) {
  const response = await fetch(base + name + '.bin');
  if (!response.ok) throw new Error('Recognition templates could not be loaded.');
  return new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

self.onmessage = async ({ data }) => {
  try {
    if (data.kind === 'locate') {
      self.postMessage({ result: locateGrid(data.pixels, data.width, data.height) });
      return;
    }
    const response = await fetch(base + 'themes.json');
    if (!response.ok) throw new Error('Recognition templates could not be loaded.');
    const themes = await response.json();
    const coarse = await atlas('coarse');
    if (coarse.length !== themes.length * 36 * 12 * 12 * 4) throw new Error('Invalid recognition atlas.');
    const candidates = rankThemes(data.coarse, coarse, themes.length);
    const scores = await Promise.all(candidates.map(async index => {
      const templates = await atlas(index);
      if (templates.length !== 156 * 24 * 24 * 4) throw new Error('Invalid recognition atlas.');
      return { ...classifyTheme(data.detail, templates), theme: themes[index] };
    }));
    self.postMessage({ result: scores.sort((a,b) => b.score-a.score)[0] });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
