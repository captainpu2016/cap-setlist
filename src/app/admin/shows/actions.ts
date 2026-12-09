'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isAdmission, isShowCategory, type ShowCategory } from '@/lib/show-category';
import { slugify, taipeiInputToIso } from '@/lib/format';
import { optionalSiteImageUrl, optionalText, requireIsoDate, requireSlug, requireUuid, requiredText } from '@/lib/validate';
import { revalidatePublicData } from '@/lib/revalidate';

async function requireSession() {
  const supabase = createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) throw new Error('UNAUTHORIZED');
  return supabase;
}

export async function createShow(formData: FormData) {
  const supabase = await requireSession();

  const title = requiredText(formData.get('title'), '場次名稱', 200);
  const showDate = requireIsoDate(formData.get('show_date'), '演出日期');
  const venueIdRaw = optionalText(formData.get('venue_id'), '場地', 64);
  const venueId = venueIdRaw ? requireUuid(venueIdRaw, '場地') : null;
  const slugRaw = optionalText(formData.get('slug'), 'slug', 80);
  const slug = requireSlug(slugRaw ?? slugify(title));

  let venueText: string | null = null;
  if (venueId) {
    const { data: venueRow } = await supabase.from('venues').select('name, city').eq('id', venueId).single();
    if (venueRow) venueText = venueRow.city ? `${venueRow.city} ${venueRow.name}` : venueRow.name;
  }

  const { data, error } = await supabase
    .from('shows')
    .insert({ title, show_date: showDate, venue: venueText, venue_id: venueId, slug, status: 'draft' })
    .select('id')
    .single();

  if (error) throw new Error(error.message);

  revalidatePublicData();
  revalidatePath('/admin/shows');
  redirect(`/admin/shows/${data.id}/setlist`);
}

export async function updateShowInfo(formData: FormData) {
  const supabase = await requireSession();

  const id = requireUuid(formData.get('id'), '場次 ID');
  const title = requiredText(formData.get('title'), '場次名稱', 200);
  const showDate = requireIsoDate(formData.get('show_date'), '演出日期');
  const venueIdRaw = optionalText(formData.get('venue_id'), '場地', 64);
  const venueId = venueIdRaw ? requireUuid(venueIdRaw, '場地') : null;
  const slug = requireSlug(formData.get('slug'));
  const statusRaw = formData.get('status');
  if (statusRaw !== 'draft' && statusRaw !== 'published') throw new Error('上架狀態不正確');
  const status: 'draft' | 'published' = statusRaw;
  const coverImageUrl = optionalSiteImageUrl(formData.get('cover_image_url'), '封面圖片');
  const setlistRevealRaw = (formData.get('setlist_reveal_at') as string)?.trim();
  const setlistRevealAt = setlistRevealRaw ? taipeiInputToIso(setlistRevealRaw) : null;

  let venueText: string | null = null;
  if (venueId) {
    const { data: venueRow } = await supabase.from('venues').select('name, city').eq('id', venueId).single();
    if (venueRow) venueText = venueRow.city ? `${venueRow.city} ${venueRow.name}` : venueRow.name;
  }

  // 售票連結與開演時間：只有表單帶了這兩個欄位（資料庫已有欄位）才更新
  const extra: { ticket_url?: string | null; start_time?: string | null } = {};
  if (formData.has('ticket_url')) {
    const raw = (formData.get('ticket_url') as string)?.trim();
    if (raw && !/^https?:\/\//i.test(raw)) throw new Error('售票連結必須是 http 或 https 開頭的網址');
    extra.ticket_url = raw || null;
  }
  if (formData.has('start_time')) {
    const raw = (formData.get('start_time') as string)?.trim();
    if (raw && !/^\d{2}:\d{2}$/.test(raw)) throw new Error('開演時間格式不正確');
    extra.start_time = raw || null;
  }

  // 分類與系列：同樣只有表單帶了欄位（資料庫已有欄位）才更新
  const classify: { category?: ShowCategory | null; series?: string | null } = {};
  if (formData.has('category')) {
    const raw = (formData.get('category') as string)?.trim();
    if (raw && !isShowCategory(raw)) throw new Error('演出分類不正確');
    classify.category = raw && isShowCategory(raw) ? raw : null;
  }
  if (formData.has('series')) {
    classify.series = optionalText(formData.get('series'), '系列名稱', 100);
  }

  if (formData.has('admission')) {
    const raw = (formData.get('admission') as string)?.trim();
    (classify as { admission?: 'paid' | 'free' | 'private' | null }).admission = isAdmission(raw) ? raw : null;
  }

  const { error } = await supabase
    .from('shows')
    .update({
      title,
      show_date: showDate,
      venue: venueText,
      venue_id: venueId,
      slug,
      status,
      cover_image_url: coverImageUrl,
      setlist_reveal_at: setlistRevealAt,
      ...extra,
      ...classify
    })
    .eq('id', id);

  if (error) throw new Error(error.message);

  revalidatePublicData();
  revalidatePath('/admin/shows');
  revalidatePublicData();
  revalidatePath(`/admin/shows/${id}/setlist`);
  revalidatePublicData();
  revalidatePath(`/show/${slug}`);
  revalidatePublicData();
  revalidatePath(`/show/${slug}/card`);
  revalidatePublicData();
  revalidatePath('/tour');
  revalidatePublicData();
  revalidatePath('/');
  revalidatePublicData();
  revalidatePath('/calendar.ics');
}

/** 場次列表上直接改分類與系列：只動這兩個欄位，不影響其他資料 */
export async function updateShowClassification(id: string, category: string, series: string, admission?: string) {
  const supabase = await requireSession();
  requireUuid(id, '場次 ID');
  if (category && !isShowCategory(category)) throw new Error('演出分類不正確');
  const { data, error } = await supabase
    .from('shows')
    .update({
      category: category ? (category as ShowCategory) : null,
      series: optionalText(series, '系列名稱', 100),
      ...(admission !== undefined ? { admission: isAdmission(admission) ? admission : null } : {})
    })
    .eq('id', id)
    .select('slug')
    .single<{ slug: string }>();
  if (error) throw new Error(error.message);

  revalidatePublicData();
  revalidatePath('/admin/shows');
  revalidatePublicData();
  revalidatePath('/shows');
  revalidatePublicData();
  revalidatePath('/stats');
  revalidatePublicData();
  revalidatePath(`/show/${data.slug}`);
}

export async function deleteShow(formData: FormData) {
  const supabase = await requireSession();
  const id = requireUuid(formData.get('id'), '場次 ID');
  const { error } = await supabase.from('shows').delete().eq('id', id);
  if (error) throw new Error(error.message);
  revalidatePublicData();
  revalidatePath('/admin/shows');
  redirect('/admin/shows');
}

// ---------------------------------------------------------------------
// 歌單項目
// ---------------------------------------------------------------------

export async function addSetlistItem(formData: FormData) {
  const supabase = await requireSession();

  const showId = requireUuid(formData.get('show_id'), '場次 ID');
  const songIdRaw = formData.get('song_id') as string | null;
  const songId = songIdRaw ? requireUuid(songIdRaw, '歌曲 ID') : null;
  const isPlaceholder = formData.get('is_placeholder') === '1';

  const { data: existing } = await supabase
    .from('setlist_items')
    .select('position')
    .eq('show_id', showId)
    .order('position', { ascending: false })
    .limit(1);

  const nextPosition = (existing?.[0]?.position ?? -1) + 1;

  const { error } = await supabase.from('setlist_items').insert({
    show_id: showId,
    song_id: isPlaceholder ? null : songId,
    is_placeholder: isPlaceholder,
    position: nextPosition
  });

  if (error) throw new Error(error.message);
  revalidatePublicData();
  revalidatePath(`/admin/shows/${showId}/setlist`);
}

export async function removeSetlistItem(formData: FormData) {
  const supabase = await requireSession();
  const id = requireUuid(formData.get('id'), '歌單項目 ID');
  const showId = requireUuid(formData.get('show_id'), '場次 ID');

  const { error } = await supabase.from('setlist_items').delete().eq('id', id);
  if (error) throw new Error(error.message);
  revalidatePublicData();
  revalidatePath(`/admin/shows/${showId}/setlist`);
}

export async function updateSetlistItemNotes(formData: FormData) {
  const supabase = await requireSession();
  const id = requireUuid(formData.get('id'), '歌單項目 ID');
  const showId = requireUuid(formData.get('show_id'), '場次 ID');
  const notes = optionalText(formData.get('notes'), '備註', 500);

  const { error } = await supabase.from('setlist_items').update({ notes }).eq('id', id);
  if (error) throw new Error(error.message);
  revalidatePublicData();
  revalidatePath(`/admin/shows/${showId}/setlist`);
}

/** 拖曳排序後，前端把新的順序（item id 陣列）一次送過來覆寫 position */
export async function reorderSetlistItems(showId: string, orderedIds: string[]) {
  'use server';
  const supabase = await requireSession();
  requireUuid(showId, '場次 ID');
  if (!Array.isArray(orderedIds) || orderedIds.length > 300) throw new Error('排序資料不正確');
  orderedIds.forEach((id) => requireUuid(id, '歌單項目 ID'));

  // 只改這一場自己的項目（.eq('show_id')），並且檢查每一筆的結果，任何一筆失敗都要讓管理者知道
  const results = await Promise.all(
    orderedIds.map((id, index) => supabase.from('setlist_items').update({ position: index }).eq('id', id).eq('show_id', showId))
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) throw new Error(`儲存排序失敗：${failed.error.message}（請重新整理後再試一次）`);

  revalidatePublicData();
  revalidatePath(`/admin/shows/${showId}/setlist`);
}

// ---------------------------------------------------------------------
// 批次匯入／複製歌單
// ---------------------------------------------------------------------

export type ImportRow = {
  /** 貼上的原始歌名（已去掉開頭的序號） */
  title: string;
  /** 對到資料庫現有歌曲就有值；null 代表找不到 */
  songId: string | null;
  matchedTitle: string | null;
  /** 這一行是「敬請期待」之類的占位 */
  placeholder: boolean;
};

/** 比對用的正規化：全半形統一、大小寫統一、去掉空白與標點 */
function normalizeTitle(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s　.,!?'"`~:;()\[\]{}<>\-_/\\|＆&·・、，。！？：；「」『』（）]/g, '');
}

/** 去掉開頭的序號，如「1.」「02、」「3)」，但保留像「100 秒的紅燈」這種以數字開頭的歌名 */
function stripNumbering(line: string): string {
  return line.replace(/^\s*\d{1,2}\s*[.、)）:：\-]\s*/, '').trim();
}

const PLACEHOLDER_WORDS = new Set(['敬請期待', 'tbd', '待定', '???', '？？？']);

/** 第一步：解析貼上的文字，並對照歌曲資料庫，回傳預覽用的結果（不寫入任何資料） */
export async function previewSetlistImport(text: string): Promise<ImportRow[]> {
  const supabase = await requireSession();
  const lines = text
    .split(/\r?\n/)
    .map(stripNumbering)
    .filter(Boolean)
    .slice(0, 80);

  const { data: songs } = await supabase.from('songs').select('id, title').returns<{ id: string; title: string }[]>();
  const index = new Map<string, { id: string; title: string }>();
  for (const s of songs ?? []) {
    const key = normalizeTitle(s.title);
    if (key && !index.has(key)) index.set(key, s);
  }

  return lines.map((title) => {
    if (PLACEHOLDER_WORDS.has(title.toLowerCase())) {
      return { title, songId: null, matchedTitle: null, placeholder: true };
    }
    const hit = index.get(normalizeTitle(title));
    return { title, songId: hit?.id ?? null, matchedTitle: hit?.title ?? null, placeholder: false };
  });
}

async function showSlug(supabase: Awaited<ReturnType<typeof requireSession>>, showId: string) {
  const { data } = await supabase.from('shows').select('slug').eq('id', showId).single<{ slug: string }>();
  return data?.slug ?? null;
}

function refreshPublicPages(showId: string, slug: string | null) {
  revalidatePublicData();
  revalidatePath(`/admin/shows/${showId}/setlist`);
  revalidatePublicData();
  revalidatePath('/');
  revalidatePublicData();
  revalidatePath('/shows');
  revalidatePublicData();
  revalidatePath('/search');
  revalidatePublicData();
  revalidatePath('/stats');
  if (slug) {
    revalidatePublicData();
    revalidatePath(`/show/${slug}`);
    revalidatePublicData();
    revalidatePath(`/show/${slug}/card`);
  }
}

/**
 * 第二步：確認後寫入。找不到的歌會自動新增到歌曲資料庫（只有歌名，串流連結之後再補）。
 * mode = 'replace' 會先清空這場原有的歌單。
 */
export async function importSetlist(showId: string, rows: ImportRow[], mode: 'append' | 'replace') {
  const supabase = await requireSession();
  requireUuid(showId, '場次 ID');
  if (mode !== 'append' && mode !== 'replace') throw new Error('匯入方式不正確');
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('沒有可匯入的歌曲');
  if (rows.length > 80) throw new Error('一次最多匯入 80 首');
  for (const r of rows) {
    requiredText(r.title, '歌名', 200);
    if (r.songId != null) requireUuid(r.songId, '歌曲 ID');
  }

  // 先建立缺少的歌曲（同一個歌名只建一次）
  const missing = Array.from(new Set(rows.filter((r) => !r.placeholder && !r.songId).map((r) => r.title.trim())));
  const created = new Map<string, string>();
  if (missing.length > 0) {
    const { data, error } = await supabase
      .from('songs')
      .insert(missing.map((title) => ({ title })))
      .select('id, title')
      .returns<{ id: string; title: string }[]>();
    if (error) throw new Error(`新增歌曲失敗：${error.message}`);
    for (const s of data ?? []) created.set(s.title, s.id);
  }

  await writeSetlist(
    supabase,
    showId,
    rows.map((r) => ({
      song_id: r.placeholder ? null : r.songId ?? created.get(r.title.trim()) ?? null,
      notes: null,
      is_placeholder: r.placeholder
    })),
    mode
  );

  refreshPublicPages(showId, await showSlug(supabase, showId));
  return { imported: rows.length, createdSongs: created.size };
}

type NewItem = { song_id: string | null; notes: string | null; is_placeholder: boolean };

/**
 * 把一批歌單項目寫進某一場。
 * replace 模式的順序是「先寫入新的、成功之後才刪舊的」：寫入失敗時，原本的歌單完好無缺，
 * 不會像「先刪再寫」那樣在中途失敗時整份歌單消失。寫完再把順序重新編成 0、1、2…。
 */
async function writeSetlist(supabase: Awaited<ReturnType<typeof requireSession>>, showId: string, items: NewItem[], mode: 'append' | 'replace') {
  const { data: existing, error: existingError } = await supabase
    .from('setlist_items')
    .select('id, position')
    .eq('show_id', showId)
    .order('position', { ascending: true })
    .returns<{ id: string; position: number }[]>();
  if (existingError) throw new Error(existingError.message);
  const old = existing ?? [];
  const start = old.length ? Math.max(...old.map((o) => o.position)) + 1 : 0;

  const { data: inserted, error } = await supabase
    .from('setlist_items')
    .insert(items.map((it, i) => ({ show_id: showId, ...it, position: start + i })))
    .select('id, position')
    .returns<{ id: string; position: number }[]>();
  if (error) throw new Error(error.message);

  if (mode === 'replace' && old.length > 0) {
    const { error: delError } = await supabase.from('setlist_items').delete().in('id', old.map((o) => o.id));
    if (delError) throw new Error(`新的歌單已寫入，但刪除舊歌單失敗：${delError.message}（請重新整理，手動刪除舊的項目）`);
    // 舊的刪掉後，新項目的順序從 0 開始重新編號（失敗也沒關係，順序本身仍然正確）
    const ordered = [...(inserted ?? [])].sort((a, b) => a.position - b.position);
    await Promise.all(ordered.map((it, i) => (it.position === i ? null : supabase.from('setlist_items').update({ position: i }).eq('id', it.id))));
  }
}

/** 把另一場的歌單複製過來（常用於同一個巡迴的連續場次） */
export async function copySetlist(showId: string, sourceShowId: string, mode: 'append' | 'replace') {
  const supabase = await requireSession();
  requireUuid(showId, '場次 ID');
  requireUuid(sourceShowId, '來源場次 ID');
  if (mode !== 'append' && mode !== 'replace') throw new Error('複製方式不正確');
  if (showId === sourceShowId) throw new Error('不能複製自己的歌單');

  const { data: source, error: srcError } = await supabase
    .from('setlist_items')
    .select('song_id, notes, is_placeholder, position')
    .eq('show_id', sourceShowId)
    .order('position', { ascending: true })
    .returns<{ song_id: string | null; notes: string | null; is_placeholder: boolean; position: number }[]>();
  if (srcError) throw new Error(srcError.message);
  if (!source || source.length === 0) throw new Error('來源場次沒有歌單可以複製');

  await writeSetlist(
    supabase,
    showId,
    source.map((s) => ({ song_id: s.song_id, notes: s.notes, is_placeholder: s.is_placeholder })),
    mode
  );

  refreshPublicPages(showId, await showSlug(supabase, showId));
  return { copied: source.length };
}
