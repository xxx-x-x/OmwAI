import { create } from "zustand";
import type { Branding } from "@/api/admin/settings/type";

export const defaultBranding: Branding = {
  name: "",
  title: "",
  description: "",
  logo: "",
  dark_logo: "",
  icon: "",
};
export const useBranding = create<Branding>(() => defaultBranding);
export const brandName = (brand: Branding) => brand.name || "连镜";
export const brandTitle = (brand: Branding) => brand.title || brandName(brand);

export function applyBranding(brand: Branding) {
  const previous = brandTitle(useBranding.getState());
  useBranding.setState(brand);
  if (document.title === previous || document.title.endsWith(` - ${previous}`)) {
    document.title = document.title.slice(0, -previous.length) + brandTitle(brand);
  }
  let description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (!description) {
    description = document.createElement("meta");
    description.name = "description";
    document.head.append(description);
  }
  description.content = brand.description;
  document
    .querySelectorAll<HTMLLinkElement>('link[rel="icon"],link[rel="apple-touch-icon"]')
    .forEach((link) => {
      link.dataset.originalHref ??= link.href;
      link.dataset.originalType ??= link.type;
      link.href = brand.icon || link.dataset.originalHref;
      link.type = brand.icon ? "image/png" : link.dataset.originalType;
    });
}
