import { openDB, type DBSchema } from "idb";
import { applyEnvelope, envelope } from "./envelope";
import type { ArrangementTrack, ClipTrack } from "@waveform-playlist/core";
import type { ActiveEffect } from "@waveform-playlist/browser/tone";

export type Preset = Pick<ActiveEffect, "effectId" | "params" | "bypassed">;
export type Strip = Pick<ClipTrack, "volume" | "pan" | "muted" | "soloed">;
export function snapshot(
  tracks: readonly ArrangementTrack[],
  mixer: ReadonlyMap<string, Strip>,
  sources: ReadonlyMap<AudioBuffer, Blob>,
  effects: (id: string) => Preset[],
  snap: boolean,
) {
  return {
    snap,
    master: effects(""),
    tracks: tracks.map((track) => ({
      ...track,
      ...mixer.get(track.id),
      fx: effects(track.id),
      clips: track.clips.map((clip) => {
        if (!("audioBuffer" in clip) || !clip.audioBuffer) throw new Error("音源未加载");
        const { audioBuffer, ...data } = clip;
        const { source, points } = envelope(audioBuffer);
        const blob = sources.get(source);
        if (!blob) throw new Error("缺少工程音源");
        return { ...data, blob, points };
      }),
    })),
  };
}
export type SessionData = ReturnType<typeof snapshot>;
export async function restoreTracks(
  data: SessionData,
  decode: (blob: Blob) => Promise<AudioBuffer>,
) {
  const buffers = new Map<Blob, AudioBuffer>();
  const sources = new Map<AudioBuffer, Blob>();
  const tracks: ClipTrack[] = [];
  for (const { fx: _, clips, ...track } of data.tracks) {
    const restored: ClipTrack["clips"][number][] = [];
    for (const { blob, points, ...clip } of clips) {
      const audioBuffer = buffers.get(blob) ?? (await decode(blob));
      buffers.set(blob, audioBuffer);
      sources.set(audioBuffer, blob);
      restored.push({ ...clip, audioBuffer: applyEnvelope(audioBuffer, points ?? []) });
    }
    tracks.push({ ...track, clips: restored });
  }
  return { tracks, sources };
}
type Version = { updated: number; data: SessionData };
export type Project = Version & { id: string; name: string; history: Version[] };
interface Library extends DBSchema {
  projects: { key: string; value: Project };
  catalog: { key: string; value: Pick<Project, "id" | "name" | "updated"> };
}
export async function projects(owner: string) {
  const db = await openDB<Library>(`omwai:sound:projects:${owner}`, 1, {
    upgrade(database) {
      database.createObjectStore("projects");
      database.createObjectStore("catalog");
    },
  });
  return {
    close: () => db.close(),
    async list() {
      return (await db.getAll("catalog")).sort((first, second) => second.updated - first.updated);
    },
    async read(id: string) {
      const project = await db.get("projects", id);
      if (!project) throw new Error("工程不存在");
      return project;
    },
    async save(id: string, name: string, data: SessionData, checkpoint = false, expected?: number) {
      const transaction = db.transaction(["projects", "catalog"], "readwrite");
      const store = transaction.objectStore("projects");
      const previous = await store.get(id);
      if (previous?.updated !== expected) throw new Error("工程已在其他页面修改，请另存副本");
      const updated = Math.max(Date.now(), (expected ?? 0) + 1);
      const history = previous?.history.slice() ?? [];
      if (checkpoint) history.unshift({ data, updated });
      const project = { id, name, updated, data, history: history.slice(0, 5) };
      await Promise.all([
        store.put(project, id),
        transaction.objectStore("catalog").put({ id, name, updated }, id),
        transaction.done,
      ]);
      return project;
    },
    async remove(id: string, expected?: number) {
      const transaction = db.transaction(["projects", "catalog"], "readwrite");
      const entry = await transaction.objectStore("catalog").get(id);
      if (entry?.updated !== expected) throw new Error("工程已变更，请重新打开后删除");
      await Promise.all([
        transaction.objectStore("projects").delete(id),
        transaction.objectStore("catalog").delete(id),
        transaction.done,
      ]);
    },
  };
}
