import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { getBranding } from "@/api/admin/settings";
import { applyBranding, useBranding } from "@/store/branding";

const initialBrand = useBranding.getState();
void getBranding()
  .then((brand) => {
    if (useBranding.getState() === initialBrand) applyBranding(brand);
  })
  .catch(() => undefined);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
