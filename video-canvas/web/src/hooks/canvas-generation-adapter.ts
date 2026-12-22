import { createContext, createElement, useContext, useMemo, type ReactNode } from "react";
import type { CanvasGenerationAdapter } from "@/components/canvas-workbench/canvas-session";

export const personalCanvasGeneration: CanvasGenerationAdapter = {
  prepare: async () => ({}),
};

const unavailable = async () => null;

const CanvasGenerationContext = createContext({
  ...personalCanvasGeneration,
  canGenerate: true,
});

export function CanvasGenerationProvider({
  adapter,
  allowed,
  children,
}: {
  adapter?: CanvasGenerationAdapter;
  allowed: boolean;
  children?: ReactNode;
}) {
  const epoch = adapter?.epoch;
  const canGenerate = allowed && !!adapter;
  const prepare = canGenerate ? adapter.prepare : unavailable;
  const value = useMemo(() => ({ canGenerate, epoch, prepare }), [canGenerate, epoch, prepare]);
  return createElement(CanvasGenerationContext.Provider, { value }, children);
}

export function useCanvasGeneration() {
  return useContext(CanvasGenerationContext);
}
