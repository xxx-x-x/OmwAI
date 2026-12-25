import type { Entry } from "@/api/inspiration";

export function parseCases(data: unknown): Entry[] {
  if (!data || typeof data !== "object" || !("cases" in data) || !Array.isArray(data.cases))
    throw new Error("缺少案例索引");
  const rows = new Map<number, Entry>();
  for (const item of data.cases) {
    if (
      !Number.isSafeInteger(item?.id) ||
      item.id <= 0 ||
      typeof item.image !== "string" ||
      !/^\/images\/[\w.-]+\.(png|jpe?g)$/i.test(item.image) ||
      ![item.title, item.prompt, item.category].every(
        (value) => typeof value === "string" && value.trim(),
      )
    )
      throw new Error(`无效案例 #${item?.id}`);
    const source = [item.sourceUrl, item.githubUrl].find(
      (value) => typeof value === "string" && value.startsWith("https://"),
    );
    rows.set(item.id, {
      key: `awesome:${item.id}`,
      name: item.title,
      category: item.category,
      prompt: item.prompt,
      subject: "",
      cover: item.image,
      source:
        source ||
        `https://github.com/freestylefly/awesome-gpt-image-2/blob/main/docs/gallery-part-${item.id <= 165 ? 1 : 2}.md#case-${item.id}`,
      author: String(item.sourceLabel ?? ""),
      tags: [...(item.styles ?? []), ...(item.scenes ?? [])].join(", "),
      status: "pending",
      slot: 0,
      sort: -item.id,
      views: 0,
      remixes: 0,
    });
  }
  return [...rows.values()];
}

export async function compressCover(file: File) {
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const ratio = Math.min(1, 1440 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * ratio));
    canvas.height = Math.max(1, Math.round(image.height * ratio));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("无法处理图片");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const cover = canvas.toDataURL("image/webp", 0.86);
    return cover.length > 1000000 ? canvas.toDataURL("image/webp", 0.65) : cover;
  } finally {
    image.close();
  }
}
