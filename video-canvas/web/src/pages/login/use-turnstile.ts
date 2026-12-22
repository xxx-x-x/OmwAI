import { useEffect, useRef } from "react";

/** Turnstile 显式渲染接口，只在开启验证时加载。 */
interface Turnstile {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      size: "flexible";
      callback: (token: string) => void;
      "error-callback": () => void;
      "expired-callback": () => void;
      "timeout-callback": () => void;
      retry: "never";
    },
  ) => string;
  remove: (id: string) => void;
}

let script: Promise<Turnstile> | undefined;

function loadTurnstile() {
  const host = window as Window & { turnstile?: Turnstile };
  if (host.turnstile) return Promise.resolve(host.turnstile);
  return (script ??= new Promise<Turnstile>((resolve, reject) => {
    const tag = document.createElement("script");
    const fail = () => {
      tag.remove();
      script = undefined;
      reject(new Error("Turnstile unavailable"));
    };
    const timeout = window.setTimeout(fail, 15000);
    tag.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    tag.onload = () => {
      window.clearTimeout(timeout);
      if (host.turnstile) resolve(host.turnstile);
      else fail();
    };
    tag.onerror = () => {
      window.clearTimeout(timeout);
      fail();
    };
    document.head.append(tag);
  }));
}

/** 每次请求都重新渲染，避免发码、注册和重试复用一次性令牌。 */
export function useTurnstile(sitekey?: string) {
  const container = useRef<HTMLDivElement>(null);
  const cancel = useRef<() => void>(undefined);
  useEffect(() => () => cancel.current?.(), [sitekey]);

  const verify = async () => {
    if (!sitekey) return {};
    const element = container.current;
    const api = await loadTurnstile();
    if (!element || element !== container.current) throw new Error("Form closed");
    let id: string | undefined;
    try {
      const turnstile = await new Promise<string>((resolve, reject) => {
        const fail = () => reject(new Error("Turnstile failed"));
        cancel.current = fail;
        id = api.render(element, {
          sitekey,
          size: "flexible",
          retry: "never",
          callback: resolve,
          "error-callback": fail,
          "expired-callback": fail,
          "timeout-callback": fail,
        });
        element.scrollIntoView?.({ block: "nearest" });
      });
      return { turnstile };
    } finally {
      cancel.current = undefined;
      if (id) api.remove(id);
    }
  };
  return { container, verify };
}
