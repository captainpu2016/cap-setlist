'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { optionalIsoDate, requireUuid, requiredText } from '@/lib/validate';
import { revalidatePublicData } from '@/lib/revalidate';

async function requireSession() {
  const supabase = createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) throw new Error('UNAUTHORIZED');
  return supabase;
}

export async function upsertAlbum(formData: FormData) {
  const supabase = await requireSession();

  const id = formData.get('id') as string;
  const title = requiredText(formData.get('title'), '專輯名稱', 200);
  const releaseDate = optionalIsoDate(formData.get('release_date'), '發行日');
  const isCover = formData.get('is_cover') === '1';

  const payload = { title, release_date: releaseDate, is_cover: isCover };

  if (id && id !== 'new') {
    requireUuid(id, '專輯 ID');
    const { error } = await supabase.from('albums').update(payload).eq('id', id);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from('albums').insert(payload);
    if (error) throw new Error(error.message);
  }

  revalidatePublicData();
  revalidatePath('/admin/albums');
  revalidatePublicData();
  revalidatePath('/admin/songs');
  redirect('/admin/albums');
}

export async function deleteAlbum(formData: FormData) {
  const supabase = await requireSession();
  const id = formData.get('id') as string;
  // 刪除專輯不會刪歌曲，songs.album_id 會因為 FK 設定 on delete set null 自動變回「未分類」
  const { error } = await supabase.from('albums').delete().eq('id', id);
  if (error) throw new Error(error.message);
  revalidatePublicData();
  revalidatePath('/admin/albums');
  revalidatePublicData();
  revalidatePath('/admin/songs');
  redirect('/admin/albums');
}
