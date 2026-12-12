import { forwardRef, useCallback, useEffect, useRef } from 'react';
import clsx from 'clsx';
import { DEFAULT_GLASS_OPTICS } from './config.js';
import { attachGlass } from './engine.js';
import { attachContrast } from './contrast.js';

/**
 * Wrapper React mỏng quanh attachGlass.
 *
 * <Glass as="nav" variant="regular" optics={{ bezel: 12 }}>
 *   …
 * </Glass>
 *
 * Chỉ truyền optics khi surface cần nhỏ/khác mặc định. Variant đổi qua
 * data-lg-variant, không hard-code alpha/blur trong component.
 */
const Glass = forwardRef(function Glass(
  {
    as: Tag = 'div',
    variant = 'regular',
    optics,
    className,
    children,
    contrast = false,
    ...rest
  },
  forwardedRef,
) {
  const innerRef = useRef(null);
  const handleRef = useRef(null);
  const mountedRef = useRef(false);
  const opticsSignature = JSON.stringify(optics || {});

  const setRef = useCallback(
    (node) => {
      innerRef.current = node;
      if (typeof forwardedRef === 'function') forwardedRef(node);
      else if (forwardedRef) forwardedRef.current = node;
    },
    [forwardedRef],
  );

  useEffect(() => {
    const element = innerRef.current;
    if (!element) return undefined;

    handleRef.current = attachGlass(element, optics || {});
    return () => {
      handleRef.current?.destroy();
      handleRef.current = null;
    };
    // `Tag` thay đổi làm DOM node đổi; optics được xử lý ở effect dưới.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Tag]);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    handleRef.current?.update({ ...DEFAULT_GLASS_OPTICS, ...(optics || {}) });
    // Signature đủ để phát hiện thay đổi nông của object optics.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opticsSignature]);

  useEffect(() => {
    if (!contrast) return undefined;
    const element = innerRef.current;
    if (!element) return undefined;
    return attachContrast(element).destroy;
  }, [contrast]);

  return (
    <Tag
      {...rest}
      ref={setRef}
      className={clsx('lg', className)}
      data-lg-variant={variant}
    >
      {children}
    </Tag>
  );
});

export default Glass;
