import { revalidateTag } from 'next/cache';

/** 前台公開資料（createPublicClient 的所有查詢）共用的快取標籤 */
export const PUBLIC_DATA_TAG = 'public-data';

/**
 * 後台儲存資料之後呼叫：讓前台所有公開資料的快取立刻失效，下一次有人瀏覽時就會抓到最新資料。
 * 前台資料快取拉長到 30 分鐘（為了省 Supabase 流量）之後，靠這個才能讓後台的修改馬上出現在前台。
 */
export function revalidatePublicData() {
  revalidateTag(PUBLIC_DATA_TAG);
}
