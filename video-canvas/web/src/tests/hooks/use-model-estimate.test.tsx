import { expect, spyOn, test } from "bun:test";
import { useModelEstimate } from "@/hooks/use-model-estimate";
import { installDom } from "@/tests/helpers/dom";
import service from "@/utils/requests/service";
import { GatewayLinks } from "@/components/payment/gateway-links";

function Preview({ model }: { model: string }) {
  const estimate = useModelEstimate(model, { prompt: "test" }, 2);
  return (
    <>
      <output>{estimate ?? "—"}</output>
      <GatewayLinks />
    </>
  );
}

test("平台预估防抖、切换模型清空旧金额，失败可回退；非平台不请求", async () => {
  const dom = await installDom();

  const host = document.createElement("div");
  const view = dom.createRoot(host);
  const render = (model: string) => dom.act(async () => view.render(<Preview model={model} />));
  const post = spyOn(service, "post")
    .mockResolvedValueOnce({ credits: 25000 })
    .mockRejectedValueOnce(new Error("unsupported"));
  const gateway = process.env.VITE_OMWAI_GATEWAY_URL?.trim();
  const platform = gateway && process.env.VITE_OMWAI_PLATFORM_ENABLED === "true";
  try {
    await render("first");
    await render("second");
    await dom.flush(420);
    if (!platform) {
      expect(post).not.toHaveBeenCalled();
      return;
    }
    expect(post).toHaveBeenCalledTimes(1);
    expect(host.querySelector("output")?.textContent).toBe("50000");
    expect([...host.querySelectorAll("a")].map((a) => a.href)).toEqual(
      ["/wallet", "/usage-logs"].map((path) => new URL(path, gateway).href),
    );
    await render("unsupported");
    expect(host.querySelector("output")?.textContent).toBe("—");
    await dom.flush(420);
    expect(post).toHaveBeenCalledTimes(2);
    expect(host.querySelector("output")?.textContent).toBe("—");
  } finally {
    await dom.act(async () => view.unmount());
    post.mockRestore();
    dom.restore();
  }
});
