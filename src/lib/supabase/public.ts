import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import { PUBLIC_DATA_TAG } from '@/lib/revalidate';

/**
 * 公開資料快取秒數。每次快取過期、重新向資料庫要資料，都會消耗 Supabase 的流量額度（免費方案每月 5 GB），
 * 所以拉長到 30 分鐘：就算網站一天 24 小時都有人看，一天最多重新抓 48 次。
 * 後台改資料時會呼叫 revalidatePath，相關頁面的快取會立刻更新，不用等這 30 分鐘。
 */
const REVALIDATE_SECONDS = 1800;

/**
 * 給「前台公開頁面」讀資料用的 Supabase client。
 *
 * 跟 server.ts 的差別：不讀 cookies，所以頁面可以被 Next.js 快取（ISR），
 * 而且每個查詢都會進 Next.js 的 Data Cache，不必每次都跨洋問資料庫。
 * 只能讀到 RLS 對匿名訪客開放的資料；後台頁面請繼續用 server.ts。
 */
export function createPublicClient() {
  return createSupabaseClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(15_000), next: { revalidate: REVALIDATE_SECONDS, tags: [PUBLIC_DATA_TAG] } })
      }
    }
  );
}
