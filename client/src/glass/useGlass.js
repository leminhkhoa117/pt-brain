import { useCallback, useEffect, useState } from 'react';
import { getGlassMode } from './mode.js';

function snapshot(controller) {
  return {
    settings: controller?.getSettings?.() || {},
    mode: controller?.getMode?.() || 'frost',
    supported: Boolean(controller?.supported),
  };
}

/** Đọc/ghi settings Liquid Glass đã persist trong localStorage. */
export function useGlassSettings() {
  const controller = getGlassMode();
  const [state, setState] = useState(() => snapshot(controller));

  useEffect(() => {
    if (!controller) return undefined;
    setState(snapshot(controller));
    return controller.subscribe(() => setState(snapshot(controller)));
  }, [controller]);

  const setSettings = useCallback(
    (partial) => controller?.setSettings(partial),
    [controller],
  );
  const resetSettings = useCallback(() => controller?.resetSettings(), [controller]);

  return {
    ...state,
    setSettings,
    resetSettings,
  };
}
