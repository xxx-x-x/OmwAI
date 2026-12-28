type Sample = { key: string; rank: number; poster: string; video: string };

export const videoEdition: RadarEdition | undefined = undefined;

export interface RadarEdition {
  source: { url: string; name: string; date: string; task: string };
  prompt: string;
  samples: Sample[];
}

export function radarEntries<Model extends { key: string }>(
  available: Model[],
  edition?: RadarEdition,
) {
  const entries: { model: Model; sample?: Sample }[] = [];
  if (edition) {
    for (const sample of edition.samples) {
      const model = available.find((item) => item.key === sample.key);
      if (model) entries.push({ model, sample });
      if (entries.length === 3) break;
    }
  }
  const source = entries.length ? edition?.source : undefined;
  if (!entries.length) for (const model of available.slice(0, 3)) entries.push({ model });
  const prompt =
    entries.length > 1 && entries.every((entry) => entry.sample?.video && entry.sample.poster)
      ? edition?.prompt
      : undefined;
  return { entries, source, prompt };
}
