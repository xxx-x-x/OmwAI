import { expect, spyOn, test } from "bun:test";
import { installDom } from "@/tests/helpers/dom";
import service from "@/utils/requests/service";

test("智能体配置保留目录外模型；移除默认项回到自动，空子集不能误存成全部", async () => {
  const dom = await installDom();
  const { MemoryRouter } = await import("react-router");
  const { default: Page } = await import("@/pages/admin/agent-config");
  const config = {
    enabled: true,
    default_model: "legacy",
    allowed_models: ["legacy"],
    system_prompt: "old",
    models: [{ key: "new", name: "New Model" }],
  };
  const get = spyOn(service, "get").mockResolvedValue(config);
  const put = spyOn(service, "put").mockImplementation(async (_, body) => ({
    ...config,
    ...(body as object),
    system_prompt: "saved",
  }));
  const { container, unmount } = await dom.mount(
    <MemoryRouter>
      <Page />
    </MemoryRouter>,
  );
  try {
    expect(get.mock.calls[0]?.[0]).toBe("/admin/agent/config");
    const button = (text: string) =>
      [...container.querySelectorAll("button")].find((b) => b.textContent?.includes(text));
    expect(button("legacy")?.getAttribute("aria-pressed")).toBe("true");
    await dom.click(button("legacy"));
    expect(button("保存")?.disabled).toBe(true);
    await dom.click(button("New Model"));
    await dom.click(container.querySelector('[role="switch"]'));
    const prompt = container.querySelector("textarea");
    await dom.type(prompt, "字".repeat(4001));
    expect(prompt?.value.length).toBe(4000);
    await dom.type(prompt, "new prompt");
    await dom.click(button("保存"));
    expect(put.mock.calls[0]).toEqual([
      "/admin/agent/config",
      { enabled: false, default_model: "", allowed_models: ["new"], system_prompt: "new prompt" },
    ]);
    expect(container.querySelector("textarea")?.value).toBe("saved");
    await dom.click(button("全部"));
    await dom.click(button("保存"));
    expect(put.mock.calls[1]?.[1]).toMatchObject({ allowed_models: [] });
  } finally {
    await unmount();
    get.mockRestore();
    put.mockRestore();
    dom.restore();
  }
});
