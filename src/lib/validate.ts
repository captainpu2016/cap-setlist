/**
 * 後台表單與 Server Action 共用的輸入驗證（純函式，瀏覽器與伺服器都能用）。
 * 驗證失敗一律丟出帶中文說明的 Error，後台會把訊息顯示給管理者。
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID_RE.test(v);
}

/** 必須是 UUID，否則丟錯 */
export function requireUuid(v: unknown, label = 'ID'): string {
  if (!isUuid(v)) throw new Error(`${label}格式不正確`);
  return v;
}

/** 文字：去頭尾空白，超過長度就丟錯；空字串回傳 null */
export function optionalText(raw: unknown, label: string, max: number): string | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (s.length > max) throw new Error(`${label}最多 ${max} 個字（目前 ${s.length} 個字）`);
  return s;
}

export function requiredText(raw: unknown, label: string, max: number): string {
  const s = optionalText(raw, label, max);
  if (!s) throw new Error(`${label}為必填`);
  return s;
}

/** 整數：空白回傳 null；不是整數或超出範圍就丟錯 */
export function optionalInt(raw: unknown, label: string, min: number, max: number): number | null {
  const s = raw == null ? '' : String(raw).trim();
  if (!s) return null;
  const n = Number(s);
  if (!Number.isInteger(n)) throw new Error(`${label}必須是整數`);
  if (n < min || n > max) throw new Error(`${label}必須介於 ${min} 到 ${max} 之間`);
  return n;
}

/** 數字（可含小數）：空白回傳 null；不是有限數字或超出範圍就丟錯 */
export function optionalNumber(raw: unknown, label: string, min: number, max: number): number | null {
  const s = raw == null ? '' : String(raw).trim();
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) throw new Error(`${label}必須是數字`);
  if (n < min || n > max) throw new Error(`${label}必須介於 ${min} 到 ${max} 之間`);
  return n;
}

/** YYYY-MM-DD，而且是真的存在的日期（例如 2026-02-31 不行） */
export function requireIsoDate(raw: unknown, label = '日期'): string {
  const s = raw == null ? '' : String(raw).trim();
  if (!ISO_DATE_RE.test(s)) throw new Error(`${label}格式不正確，請用 YYYY-MM-DD`);
  const d = new Date(s + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) throw new Error(`${label}不是有效的日期`);
  return s;
}

export function optionalIsoDate(raw: unknown, label = '日期'): string | null {
  const s = raw == null ? '' : String(raw).trim();
  return s ? requireIsoDate(s, label) : null;
}

/** http／https 網址（擋掉 javascript:、data: 等會被拿來做 XSS 的協定）；空白回傳 null */
export function optionalHttpUrl(raw: unknown, label: string, max = 2000): string | null {
  const s = optionalText(raw, label, max);
  if (!s) return null;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new Error(`${label}不是有效的網址`);
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error(`${label}必須是 http 或 https 開頭的網址`);
  return s;
}

/** 本站圖片網址：必須是自己的 Supabase Storage（或 Spotify 圖床）網域，因為 Next.js 圖片最佳化只允許這幾個網域，其他網域會讓頁面出錯 */
export function optionalSiteImageUrl(raw: unknown, label: string): string | null {
  const s = optionalHttpUrl(raw, label);
  if (!s) return null;
  const host = new URL(s).hostname;
  let own: string | null = null;
  try {
    own = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').hostname;
  } catch {
    own = null;
  }
  if (host !== own && host !== 'i.scdn.co') {
    throw new Error(`${label}只能使用本站圖片庫的圖片，請用「選擇圖片並上傳」，不要貼其他網站的網址`);
  }
  return s;
}

/** 場次網址代碼：中英文、數字、連字號、底線，不能有空白或斜線，最長 80 字 */
export function requireSlug(raw: unknown): string {
  const s = raw == null ? '' : String(raw).trim();
  if (!s) throw new Error('slug 為必填');
  if (s.length > 80) throw new Error('slug 最多 80 個字');
  if (!/^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u.test(s)) throw new Error('slug 只能用文字、數字、連字號（-）與底線（_），不能有空白或斜線');
  return s;
}

/** 登入後要導回的後台路徑：只接受 /admin 開頭的站內路徑，其他（外部網址、// 開頭）一律回到後台首頁，避免被拿來導去釣魚網站 */
export function safeAdminRedirect(raw: string | null | undefined): string {
  if (!raw) return '/admin';
  if (!raw.startsWith('/admin')) return '/admin';
  if (raw.startsWith('//') || raw.includes('\\') || /[\u0000-\u001f]/.test(raw)) return '/admin';
  return raw;
}
