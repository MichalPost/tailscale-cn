import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { copyText } from "@/lib/errorReport";

/**
 * 卸载安全的剪贴板反馈 Hook：
 * 自动清理前一次或卸载时尚未到期的定时器，根除快速切页时的 setTimeout 泄漏与卸载后 setState 告警。
 */
export function useCopyFeedback<K extends string = "copied">(durationMs = 1600) {
  const [copiedKey, setCopiedKey] = useState<K | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const copyWithFeedback = useCallback(
    async (text: string, key: K, successToast?: string) => {
      const ok = await copyText(text);
      if (ok) {
        if (timerRef.current !== null) {
          window.clearTimeout(timerRef.current);
        }
        setCopiedKey(key);
        if (successToast) {
          toast.success(successToast);
        }
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          setCopiedKey(null);
        }, durationMs);
      } else {
        toast.error("复制到剪贴板失败");
      }
      return ok;
    },
    [durationMs],
  );

  return { copiedKey, copyWithFeedback };
}
