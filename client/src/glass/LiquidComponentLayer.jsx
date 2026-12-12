import { useEffect, useMemo } from 'react';
import { useTheme } from '../hooks/useTheme.jsx';
import {
  startLiquidComponents,
  stopLiquidComponents,
  updateLiquidComponents,
} from './runtime.js';

/**
 * Bật/tắt Liquid mode toàn site. Chỉ mutation khi customization thay đổi; các
 * slider trong Theme Studio không làm remount runtime.
 */
export default function LiquidComponentLayer() {
  const { customization } = useTheme();
  const liquid = customization?.material === 'liquid';
  const config = customization?.glassComponents;
  const signature = useMemo(() => JSON.stringify(config || {}), [config]);

  useEffect(() => {
    if (!liquid) {
      stopLiquidComponents();
      return undefined;
    }
    startLiquidComponents(config);
    return () => stopLiquidComponents();
    // Config thay đổi được xử lý ở effect dưới, không restart runtime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liquid]);

  useEffect(() => {
    if (!liquid) return;
    updateLiquidComponents(config);
    // Signature đủ để phát hiện thay đổi object config.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liquid, signature]);

  return null;
}
