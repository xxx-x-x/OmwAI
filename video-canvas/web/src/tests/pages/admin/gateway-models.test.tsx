import { expect, spyOn, test } from "bun:test";
import { installDom } from "@/tests/helpers/dom";
import service from "@/utils/requests/service";

test("网关模型可重新上线；编辑能力不写入渠道、定价和未修改的展示配置", async () => {
  const dom = await installDom();
  const { MemoryRouter } = await import("react-router");
  const { default: Page } = await import("@/pages/admin/ai/models/gateway-models");
  const item = {
    key: "image-a",
    kind: "image",
    label: "Example",
    vendor: "openai",
    sort: 0,
    enabled: false,
    overridden: true,
    pricing: { unit: 12 },
    capabilities: { ops: ["t2i"], prompt: { max_length: 1000 } },
  };
  const get = spyOn(service, "get").mockImplementation(async () => [{ ...item }]);
  const put = spyOn(service, "put").mockImplementation(async (_, body) => {
    Object.assign(item, body);
  });
  const { container, unmount } = await dom.mount(
    <MemoryRouter>
      <Page />
    </MemoryRouter>,
  );
  try {
    expect(get.mock.calls[0]?.[0]).toBe("/admin/ai/gateway-models");
    await dom.click(container.querySelector('[role="switch"]'));
    expect(put.mock.calls[0]).toEqual(["/admin/ai/gateway-models/image-a", { enabled: true }]);
    expect(container.querySelector('[role="switch"]')?.getAttribute("aria-checked")).toBe("true");
    const button = (text: string) =>
      [...document.querySelectorAll("button")].find((b) => b.textContent === text);
    expect(container.textContent).toContain("New API");
    expect(container.textContent).not.toContain("新增渠道");
    await dom.click(container.querySelector('tr[data-model="image-a"]'));
    expect(document.querySelector("#model-key")?.hasAttribute("readonly")).toBe(true);
    await dom.click(document.querySelector("#model-vendor"));
    await dom.click(document.querySelector('button[title="DeepSeek"]'));
    await dom.click(button("积分定价"));
    expect(document.querySelector('[role="tabpanel"] input')).toBeNull();
    await dom.click(button("能力与参数"));
    expect(get.mock.calls.every(([url]) => url === "/admin/ai/gateway-models")).toBe(true);
    expect(document.querySelector('[data-slot="test-node"]')).not.toBeNull();
    expect(document.querySelector("#model-deadline")).toBeNull();
    await dom.type(document.querySelector("#model-prompt-length"), "2000");
    await dom.click(button("保存"));
    const changes = put.mock.calls[1]?.[1];
    expect(Object.keys(changes as object)).toEqual(["vendor", "capabilities"]);
    expect(changes).toMatchObject({ vendor: "deepseek" });
    expect(changes).toMatchObject({ capabilities: { ops: ["t2i"], prompt: { max_length: 2000 } } });
  } finally {
    await unmount();
    get.mockRestore();
    put.mockRestore();
    dom.restore();
  }
});
