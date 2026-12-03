import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';

/**
 * 全局二次确认弹窗(替换原生 window.confirm)
 *
 * 用法:
 *   const confirm = useConfirm();
 *   if (!(await confirm({ title: '删除案件', message: '...', danger: true, confirmText: '删除' }))) return;
 *
 * 需在 App 根部 <ConfirmProvider> 内使用。danger 操作确认键为红色且默认聚焦取消键(防回车误触);
 * Esc 与点击遮罩均视为取消。层级 z-[70],可盖过普通模态(z-50)内触发的确认。
 */

export interface ConfirmOptions {
  /** 弹窗标题(缺省时只显示正文) */
  title?: string;
  /** 正文(支持换行) */
  message: string;
  /** 确认键文案,默认「确认」 */
  confirmText?: string;
  /** 取消键文案,默认「取消」 */
  cancelText?: string;
  /** 危险操作(删除/撤回/覆盖): 确认键红色,默认聚焦取消键 */
  danger?: boolean;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

/** 获取全局确认弹窗调用器;true = 用户确认,false = 取消/关闭 */
export function useConfirm(): ConfirmFn {
  const fn = useContext(ConfirmContext);
  if (!fn) {
    throw new Error('useConfirm 需在 <ConfirmProvider> 内使用');
  }
  return fn;
}

interface PendingState extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

export const ConfirmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [pending, setPending] = useState<PendingState | null>(null);
  const pendingRef = useRef<PendingState | null>(null);
  pendingRef.current = pending;

  const confirm = useCallback<ConfirmFn>((options) => {
    return new Promise<boolean>((resolve) => {
      setPending((cur) => {
        // 已有弹窗未答复时按取消结算,避免叠加
        cur?.resolve(false);
        return { ...options, resolve };
      });
    });
  }, []);

  const settle = useCallback((ok: boolean) => {
    setPending((cur) => {
      cur?.resolve(ok);
      return null;
    });
  }, []);

  // 卸载兜底: 未答复的请求按取消结算,避免悬挂 Promise
  useEffect(() => () => pendingRef.current?.resolve(false), []);

  // Esc = 取消
  useEffect(() => {
    if (!pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') settle(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pending, settle]);

  const danger = pending?.danger === true;

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-label={pending.title || '二次确认'}
          onClick={() => settle(false)}
        >
          <div
            className="bg-white rounded-xl shadow-lg w-full max-w-sm p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              {pending.title && (
                <h3 className="flex items-center gap-2 text-[14px] font-bold text-slate-900">
                  {danger && (
                    <span className="w-7 h-7 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                      <AlertTriangle className="w-4 h-4" />
                    </span>
                  )}
                  {pending.title}
                </h3>
              )}
              <p className={`text-[12.5px] text-slate-600 leading-relaxed whitespace-pre-line ${pending.title ? '' : 'pt-0.5'}`}>
                {pending.message}
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                autoFocus={danger}
                onClick={() => settle(false)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-[12px] font-semibold cursor-pointer transition-colors"
              >
                {pending.cancelText || '取消'}
              </button>
              <button
                type="button"
                autoFocus={!danger}
                onClick={() => settle(true)}
                className={`px-3.5 py-1.5 rounded-lg text-white text-[12px] font-semibold cursor-pointer transition-colors ${
                  danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-[#2563EB] hover:bg-blue-700'
                }`}
              >
                {pending.confirmText || '确认'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
};
