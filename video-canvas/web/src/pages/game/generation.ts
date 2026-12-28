import type { AssetDto } from "@/api/asset/type";
import type { ModelInfo } from "@/api/model/type";
import type { CreateTaskRequest } from "@/api/generation-task/type";
import type { ComposerRef, SendState } from "@/utils/conversation/submission";
import { currentOp, opToAcceptSource, refUploadError } from "@/utils/tasks/capabilities";
import { taskGraph, type Tool } from "./catalog";

type Asset = Pick<AssetDto, "kind" | "id" | "url" | "byteSize" | "fileName">;
export function paramsForRefs(
  model: ModelInfo,
  params: Record<string, unknown>,
  refs: ComposerRef[],
) {
  const caps = model.capabilities;
  const updated = { ...params };
  const hasImage = refs.some((ref) => ref.kind === "image");
  for (const ref of refs) {
    const next = opToAcceptSource(caps, currentOp(caps, updated, hasImage), ref.kind);
    if (next) updated.op = next;
  }
  return updated;
}

export function appendAssets(model: ModelInfo, current: ComposerRef[], assets: Asset[]) {
  const next = [...current];
  for (const asset of assets) {
    if (!Number.isSafeInteger(Number(asset.id)) || Number(asset.id) <= 0)
      throw new Error("素材编号无效");
    if (next.some((ref) => ref.assetId === asset.id)) throw new Error("该素材已添加");
    const error = refUploadError(
      model.capabilities.refs?.[asset.kind],
      asset.kind,
      { size: asset.byteSize },
      next.filter((ref) => ref.kind === asset.kind).length,
    );
    if (error) throw new Error(error);
    next.push({
      kind: asset.kind,
      id: asset.id,
      assetId: asset.id,
      url: asset.url,
      name: asset.fileName || `素材 ${asset.id}`,
      status: "done",
    });
  }
  return next;
}

type Submitted = { task?: { id: string | number }; error?: { message: string }; node_id: string };
export async function runGeneration(
  {
    tool,
    title,
    studio = "游戏",
    model,
    send,
    refs,
  }: {
    tool: Tool;
    title: string;
    studio?: "游戏" | "音效";
    model: ModelInfo;
    send: SendState;
    refs: ComposerRef[];
  },
  create: (data: { title: string; graph: ReturnType<typeof taskGraph> }) => Promise<{ id: string }>,
  submit: (request: CreateTaskRequest) => Promise<Submitted[]>,
) {
  if (!send.canSend || send.count < 1) throw new Error(send.hint || "当前无法生成");
  const node = crypto.randomUUID();
  const { prompt, ...params } = send.input;
  const graph = taskGraph(tool, String(prompt ?? ""), model.key, node);
  const paramAssets = Object.fromEntries(
    refs
      .filter((ref) => ref.assetId && ref.url)
      .map((ref) => [ref.assetId, { url: ref.url!, fileName: ref.name, mediaType: ref.kind }]),
  );
  Object.assign(graph.nodes[0].data, { params, paramAssets });
  const canvas = await create({ title: `${studio} · ${title || tool.name}`, graph });
  try {
    const items = await submit({
      canvas_id: canvas.id,
      node_id: node,
      node_ids: Array.from({ length: send.count }, () => node),
      kind: model.kind,
      model_id: model.key,
      input: send.input,
    });
    const ids = items.flatMap((item) => (item.task ? [String(item.task.id)] : []));
    const errors = items.flatMap((item) => (item.error ? [item.error.message] : []));
    if (!ids.length && !errors.length) errors.push("没有返回任务，请检查生成画布");
    return { canvas: canvas.id, ids, errors };
  } catch (error) {
    return {
      canvas: canvas.id,
      ids: [],
      errors: [error instanceof Error ? error.message : "提交失败，请检查生成画布"],
    };
  }
}
