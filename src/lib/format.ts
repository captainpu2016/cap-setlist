/** 秒數轉 mm:ss，null 時回傳 undefined 讓呼叫端決定要不要顯示 */
export function formatDuration(seconds: number | null | undefined): string | undefined {
  // 空值、NaN、無限大、負數都當作「沒有時長」，不要顯示成「-1:-5」這種怪字
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return undefined;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/** 整份歌單總長度（秒），忽略沒有時長資料的曲目 */
export function sumDuration(seconds: (number | null)[]): number {
  return seconds.reduce((total: number, s) => total + (typeof s === 'number' && Number.isFinite(s) && s > 0 ? s : 0), 0);
}

export function formatShowDate(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' });
}

/** 從場地欄位解析出城市，依慣例是空白鍵前的第一個詞，例如「高雄 LIVE WAREHOUSE 小庫」→「高雄」 */
export function getCity(venue: string | null): string | null {
  if (!venue) return null;
  const trimmed = venue.trim();
  if (!trimmed) return null;
  return trimmed.split(/\s+/)[0];
}

/** 卡片用的精簡日期格式，例如 2026/6/19（五），資料跨多年時不會混淆 */
export function formatShowDateShort(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00');
  const weekday = d.toLocaleDateString('zh-TW', { weekday: 'short' }).replace('週', '');
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}（${weekday}）`;
}

/** 從 Spotify 網址（open.spotify.com/track/{id}）解析出純 track ID */
export function parseSpotifyTrackId(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  // 允許使用者直接貼純 ID
  if (/^[a-zA-Z0-9]{15,25}$/.test(trimmed) && !trimmed.includes('/')) return trimmed;
  const match = trimmed.match(/track\/([a-zA-Z0-9]+)/);
  return match ? match[1] : null;
}

/**
 * 把 Dropbox 分享連結轉成可以直接串流播放的網址。
 * 不是用 ?dl=1（那個參數會強制觸發瀏覽器的下載提示，<audio> 標籤讀不到），
 * 而是換成 dl.dropboxusercontent.com 這個 Dropbox 官方提供、專門給網頁內嵌/
 * 直接引用用的網域，會直接回傳檔案內容本身，才能被 <audio src="..."> 正常播放。
 */
export function toDropboxDirectUrl(url: string): string {
  try {
    const u = new URL(url);
    if (u.hostname.includes('dropbox.com')) {
      u.hostname = 'dl.dropboxusercontent.com';
      u.searchParams.delete('dl');
    }
    return u.toString();
  } catch {
    return url;
  }
}

/** slug 化：中文保留、空白轉 -、移除特殊符號，供場次網址使用 */
export function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}


/** 網站所有「幾點幾分」一律以台灣時間為準，避免伺服器（UTC）和瀏覽器時區不同造成時間跑掉 */
export const SITE_TIME_ZONE = 'Asia/Taipei';

/** 顯示用：例如 2026年10月30日 20:00（台灣時間） */
export function formatDateTimeTW(iso: string): string {
  return new Date(iso).toLocaleString('zh-TW', {
    timeZone: SITE_TIME_ZONE,
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
}

/** 把 ISO 時間轉成 <input type="datetime-local"> 要的格式，內容是台灣時間 */
export function toTaipeiInputValue(iso: string | null): string {
  if (!iso) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SITE_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

/** 把 datetime-local 的輸入（視為台灣時間，UTC+8，無夏令時間）轉成 ISO 字串 */
export function taipeiInputToIso(value: string): string | null {
  const m = value.trim().match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
  if (!m) return null;
  const d = new Date(`${m[1]}T${m[2]}:00+08:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** 台灣時間的今天，格式 YYYY-MM-DD（跟 shows.show_date 直接比較大小） */
export function todayTaipei(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: SITE_TIME_ZONE });
}

/**
 * 演出是不是已經結束。
 * 資料庫沒有「結束時間」欄位，所以用兩個條件判斷：
 * 1. 演出日期已經過了；
 * 2. 後台有設定「歌單公開時間」（通常訂在演出結束之後），而且那個時間已到、也不早於演出當天 0 點。
 * 符合任一個，前台就當作已結束：不再顯示「即將開演／倒數／購票」，場次歸入歷史場次。
 */
export function isShowEnded(
  show: { show_date: string; setlist_reveal_at?: string | null },
  now: Date = new Date()
): boolean {
  const today = now.toLocaleDateString('en-CA', { timeZone: SITE_TIME_ZONE });
  if (show.show_date < today) return true;
  if (!show.setlist_reveal_at) return false;
  const reveal = new Date(show.setlist_reveal_at).getTime();
  return reveal <= now.getTime() && reveal >= new Date(`${show.show_date}T00:00:00+08:00`).getTime();
}
