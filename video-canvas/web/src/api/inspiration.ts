import service from "@/utils/requests/service";

export type Entry = {
  key: string;
  name: string;
  category: string;
  tags: string;
  prompt: string;
  subject: string;
  author: string;
  source: string;
  cover: string;
  sort: number;
  slot: number;
  status: string;
  views: number;
  remixes: number;
  favorites?: number;
};
const path = "/inspiration";
const adminPath = "/admin/settings/inspiration";
export const listEntries = (admin = false) =>
  service.get<Entry[]>(admin ? adminPath : path, undefined);
export const loadCover = (key: string, admin = false) =>
  service.get<string>(admin ? adminPath : path, { cover: key });
export const changeEntries = (
  action: string,
  body: { items?: Entry[]; keys?: string[]; slot?: number; authorized?: boolean },
) => service.post<number>(adminPath, { action, ...body });
export const getSaved = () => service.get<string[]>(path + "/favorites", undefined);
export const saveEntry = (key: string, save: boolean) =>
  service.post<number>(path + "/favorites", { action: save ? "save" : "unsave", keys: [key] });
export const logEntry = (key: string, action: "view" | "remix") =>
  service.post<number>(path + "/events", { action, keys: [key] }).catch(() => undefined);
