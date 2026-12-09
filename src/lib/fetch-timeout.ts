/** 外部服務呼叫的預設逾時（毫秒）。對方卡住時，不要讓頁面或函式一直等到平台把它砍掉 */
export const DEFAULT_TIMEOUT_MS = 10_000;

/**
 * 有逾時的 fetch：超過時間就中止請求，並丟出看得懂的錯誤訊息。
 * 呼叫端原本的 catch／錯誤顯示不用改；已經自己帶 signal 的呼叫會維持原樣。
 */
export async function fetchWithTimeout(input: string | URL, init: RequestInit = {}, ms: number = DEFAULT_TIMEOUT_MS): Promise<Response> {
  try {
    return await fetch(input, { ...init, signal: init.signal ?? AbortSignal.timeout(ms) });
  } catch (err) {
    if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      const host = (() => {
        try {
          return new URL(String(input)).host;
        } catch {
          return String(input).slice(0, 60);
        }
      })();
      throw new Error(`外部服務沒有在 ${Math.round(ms / 1000)} 秒內回應（${host}），請稍後再試。`);
    }
    throw err;
  }
}
