import {
  createContext, createElement, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type ComponentPropsWithoutRef, type KeyboardEvent, type PointerEvent, type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { isTextClipped, placeOverflowPreview } from '../utils/overflowPreview';

type PreviewMode = 'hover' | 'focus' | 'pinned';
type Preview = {
  anchor: HTMLElement;
  returnFocus: HTMLElement;
  text: string;
  mode: PreviewMode;
  focusCard: boolean;
};
type Timer = ReturnType<typeof setTimeout>;

const PreviewContext = createContext<{
  show: (preview: Preview) => void;
  leave: (anchor: HTMLElement) => void;
  close: (anchor?: HTMLElement) => void;
} | null>(null);

export function OverflowPreviewProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<Preview | null>(null);
  const [position, setPosition] = useState<ReturnType<typeof placeOverflowPreview> | null>(null);
  const activeRef = useRef<Preview | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const opening = useRef<{ anchor: HTMLElement; timer: Timer } | null>(null);
  const closing = useRef<Timer | undefined>(undefined);
  const restoredFocus = useRef<HTMLElement | null>(null);

  const cancelOpening = useCallback(() => {
    if (opening.current) clearTimeout(opening.current.timer);
    opening.current = null;
  }, []);

  const close = useCallback((anchor?: HTMLElement) => {
    if (!anchor || opening.current?.anchor === anchor) cancelOpening();
    if (!anchor || activeRef.current?.anchor === anchor) {
      clearTimeout(closing.current);
      activeRef.current = null;
      setActive(null);
      setPosition(null);
    }
  }, [cancelOpening]);

  const leave = useCallback((anchor: HTMLElement) => {
    if (opening.current?.anchor === anchor) cancelOpening();
    const current = activeRef.current;
    if (current?.anchor !== anchor || current.mode === 'pinned') return;
    clearTimeout(closing.current);
    // 留出从文字移到浮层的时间,方便滚动或选择全文。
    closing.current = setTimeout(() => close(anchor), 180);
  }, [cancelOpening, close]);

  const show = useCallback((preview: Preview) => {
    const current = activeRef.current;
    if (preview.mode === 'focus' && restoredFocus.current === preview.anchor) return;
    if (current?.mode === 'pinned' && preview.mode !== 'pinned') return;
    if (current?.anchor === preview.anchor && current.mode === 'pinned' && !preview.focusCard) {
      close(preview.anchor);
      return;
    }
    cancelOpening();
    const activate = () => {
      if (!preview.anchor.isConnected) return;
      clearTimeout(closing.current);
      activeRef.current = preview;
      setActive(preview);
    };
    if (preview.mode === 'hover' && current?.anchor !== preview.anchor) {
      opening.current = {
        anchor: preview.anchor,
        timer: setTimeout(() => {
          opening.current = null;
          activate();
        }, 160),
      };
    } else {
      activate();
    }
  }, [cancelOpening, close]);
  const controller = useMemo(() => ({ show, leave, close }), [show, leave, close]);

  useEffect(() => () => {
    cancelOpening();
    clearTimeout(closing.current);
  }, [cancelOpening]);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!active || !card) return;
    const updatePosition = () => {
      const anchor = active.anchor.getBoundingClientRect();
      const viewport = { width: document.documentElement.clientWidth, height: window.innerHeight };
      if (anchor.bottom <= 0 || anchor.top >= viewport.height || anchor.right <= 0 || anchor.left >= viewport.width) {
        close(active.anchor);
        return;
      }
      const next = placeOverflowPreview(anchor, {
        width: card.offsetWidth,
        height: card.scrollHeight + card.offsetHeight - card.clientHeight,
      }, viewport);
      setPosition((prev) => prev?.left === next.left && prev.top === next.top && prev.maxHeight === next.maxHeight ? prev : next);
    };
    // Tab 跳到视口外的文字时浏览器会滚动到焦点,让预览随这个滚动重新定位。
    const followFocus = () => {
      if (active.mode === 'focus' && document.activeElement === active.returnFocus) updatePosition();
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', followFocus, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', followFocus, true);
    };
  }, [active, close]);

  useEffect(() => {
    if (position && active?.focusCard) cardRef.current?.focus({ preventScroll: true });
  }, [active, position]);

  useEffect(() => {
    if (!active) return;
    const restore = () => {
      if (!cardRef.current?.contains(document.activeElement) || !active.returnFocus.isConnected) return;
      restoredFocus.current = active.anchor;
      active.returnFocus.focus({ preventScroll: true });
      restoredFocus.current = null;
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      restore();
      close(active.anchor);
    };
    const onOutside = (event: globalThis.PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (!active.anchor.contains(event.target) && !cardRef.current?.contains(event.target)) close(active.anchor);
    };
    const onScroll = (event: Event) => {
      if ((event.target instanceof Node && cardRef.current?.contains(event.target))
        || (active.mode === 'focus' && document.activeElement === active.returnFocus)) return;
      restore();
      close(active.anchor);
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('pointerdown', onOutside, true);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('pointerdown', onOutside, true);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [active, close]);

  return (
    <PreviewContext.Provider value={controller}>
      {children}
      {active && createPortal(
        <div
          ref={cardRef}
          role={active.mode === 'pinned' ? 'dialog' : 'tooltip'}
          aria-label={active.mode === 'pinned' ? '全文预览' : undefined}
          tabIndex={active.mode === 'pinned' ? -1 : undefined}
          className="fixed z-[60] w-max overflow-y-auto overscroll-contain whitespace-pre-wrap rounded-xl border border-slate-200/90 bg-slate-50 px-3.5 py-3 text-[12px] leading-relaxed text-slate-800 shadow-lg shadow-slate-900/10 outline-none"
          style={{ ...position, maxWidth: 'min(28rem, calc(100vw - 16px))', overflowWrap: 'anywhere', visibility: position ? 'visible' : 'hidden' }}
          onPointerEnter={() => { clearTimeout(closing.current); cancelOpening(); }}
          onPointerLeave={() => leave(active.anchor)}
        >
          {active.text}
        </div>,
        document.body,
      )}
    </PreviewContext.Provider>
  );
}

const sizeListeners = new Map<Element, () => void>();
let sizeObserver: ResizeObserver | undefined;

function measureAll() {
  sizeListeners.forEach((measure) => measure());
}

function observeTextSize(element: HTMLElement, measure: () => void) {
  if (sizeListeners.size === 0) {
    document.fonts?.addEventListener('loadingdone', measureAll);
    if (typeof ResizeObserver === 'undefined') window.addEventListener('resize', measureAll);
  }
  sizeListeners.set(element, measure);
  if (typeof ResizeObserver !== 'undefined') {
    sizeObserver ??= new ResizeObserver((entries) => {
      entries.forEach(({ target }) => sizeListeners.get(target)?.());
    });
    sizeObserver.observe(element);
  }
  return () => {
    sizeListeners.delete(element);
    sizeObserver?.unobserve(element);
    if (sizeListeners.size === 0) {
      document.fonts?.removeEventListener('loadingdone', measureAll);
      window.removeEventListener('resize', measureAll);
    }
  };
}

type TextTag = 'span' | 'p' | 'div' | 'h1' | 'h2' | 'h3' | 'a';
type OverflowTextProps<Tag extends TextTag> = Omit<ComponentPropsWithoutRef<Tag>, 'children' | 'title'> & {
  as?: Tag;
  text: string;
  displayText?: string;
  /** 保留所在链接或可点击行的短按行为。 */
  preserveAction?: boolean;
};

export function OverflowText<Tag extends TextTag = 'span'>({
  as, text, displayText = text, preserveAction, className = '', ...props
}: OverflowTextProps<Tag>) {
  const controller = useContext(PreviewContext);
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [clipped, setClipped] = useState(false);
  const touch = useRef<{ x: number; y: number; timer: Timer } | null>(null);
  const longPressed = useRef(false);
  const parentControl = element?.parentElement?.closest<HTMLElement>('a[href], button, [role="button"]') ?? null;
  const keepAction = Boolean(preserveAction || parentControl || as === 'a' || props.onClick);
  const shortened = displayText !== text;

  const cancelTouch = useCallback(() => {
    if (touch.current) clearTimeout(touch.current.timer);
    touch.current = null;
  }, []);

  useLayoutEffect(() => {
    if (!element) return;
    const measure = () => {
      const overflow = Boolean(text && isTextClipped(element, shortened));
      setClipped(overflow);
      if (!overflow) controller?.close(element);
    };
    measure();
    const unobserve = observeTextSize(element, measure);
    return () => {
      unobserve();
      cancelTouch();
      controller?.close(element);
    };
  }, [element, text, shortened, displayText, controller, cancelTouch]);

  const show = useCallback((mode: PreviewMode, focusCard = false) => {
    if (!controller || !element || !text || !isTextClipped(element, shortened)) return false;
    controller.show({ anchor: element, returnFocus: parentControl ?? element, text, mode, focusCard });
    return true;
  }, [controller, element, parentControl, text, shortened]);

  const onKeyDown = useCallback((event: KeyboardEvent<HTMLElement> | globalThis.KeyboardEvent) => {
    if (event.key === 'ArrowDown' || (!keepAction && (event.key === 'Enter' || event.key === ' '))) {
      if (show('pinned', true)) event.preventDefault();
    }
  }, [keepAction, show]);

  useEffect(() => {
    if (!parentControl || !element) return;
    const focus = () => show('focus');
    const blur = () => controller?.leave(element);
    parentControl.addEventListener('focus', focus);
    parentControl.addEventListener('blur', blur);
    parentControl.addEventListener('keydown', onKeyDown);
    return () => {
      parentControl.removeEventListener('focus', focus);
      parentControl.removeEventListener('blur', blur);
      parentControl.removeEventListener('keydown', onKeyDown);
    };
  }, [parentControl, element, controller, onKeyDown, show]);

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    cancelTouch();
    longPressed.current = false;
    if (!keepAction || !element || event.pointerType !== 'touch' || !isTextClipped(element, shortened)) return;
    touch.current = {
      x: event.clientX,
      y: event.clientY,
      timer: setTimeout(() => { longPressed.current = show('pinned'); }, 430),
    };
  };

  return createElement(as ?? 'span', {
    ...props,
    ref: setElement,
    className: `${className}${clipped ? ' focus-visible:outline-2 focus-visible:outline-blue-500' : ''}${clipped && !keepAction ? ' cursor-help' : ''}`,
    tabIndex: clipped && !parentControl && as !== 'a' ? 0 : props.tabIndex,
    'aria-label': shortened ? text : props['aria-label'],
    onFocus: () => show('focus'),
    onBlur: () => { if (element) controller?.leave(element); },
    onKeyDown,
    onPointerEnter: (event: PointerEvent<HTMLElement>) => { if (event.pointerType === 'mouse') show('hover'); },
    onPointerLeave: () => {
      cancelTouch();
      if (element && document.activeElement !== (parentControl ?? element)) controller?.leave(element);
    },
    onPointerDown,
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const start = touch.current;
      if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) cancelTouch();
    },
    onPointerUp: cancelTouch,
    onPointerCancel: cancelTouch,
    onContextMenu: (event: React.MouseEvent<HTMLElement>) => { if (longPressed.current) event.preventDefault(); },
    onClickCapture: (event: React.MouseEvent<HTMLElement>) => {
      if (longPressed.current) {
        longPressed.current = false;
        event.preventDefault();
        event.stopPropagation();
      } else if (keepAction && element) {
        controller?.close(element);
      }
    },
    ...(keepAction ? {} : { onClick: () => show('pinned') }),
  }, displayText);
}
