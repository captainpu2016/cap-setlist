'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isVenueType, type VenueType } from '@/lib/venue-type';
import { optionalNumber, optionalText, requireUuid, requiredText } from '@/lib/validate';
import { revalidatePublicData } from '@/lib/revalidate';

async function requireSession() {
  const supabase = createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) throw new Error('UNAUTHORIZED');
  return supabase;
}

export async function upsertVenue(formData: FormData) {
  const supabase = await requireSession();

  const id = formData.get('id') as string;
  const name = requiredText(formData.get('name'), '場地名稱', 100);
  const city = optionalText(formData.get('city'), '城市', 40);
  const latitude = optionalNumber(formData.get('latitude'), '緯度', -90, 90);
  const longitude = optionalNumber(formData.get('longitude'), '經度', -180, 180);
  if ((latitude === null) !== (longitude === null)) throw new Error('緯度與經度要一起填，或兩個都留空');

  // 場地類型：還沒執行 0009 migration 時表單沒有這個欄位，就不要動這一欄
  let venueType: VenueType | null | undefined;
  if (formData.has('venue_type')) {
    const raw = (formData.get('venue_type') as string)?.trim();
    if (raw && !isVenueType(raw)) throw new Error('場地類型不正確');
    venueType = raw && isVenueType(raw) ? raw : null;
  }

  const payload = {
    name,
    city,
    latitude,
    longitude,
    ...(venueType !== undefined ? { venue_type: venueType } : {})
  };

  if (id && id !== 'new') {
    requireUuid(id, '場地 ID');
    const { error } = await supabase.from('venues').update(payload).eq('id', id);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from('venues').insert(payload);
    if (error) throw new Error(error.message);
  }

  revalidatePublicData();
  revalidatePath('/admin/venues');
  revalidatePublicData();
  revalidatePath('/admin/shows');
  redirect('/admin/venues');
}

/** 場地列表上直接改場地類型 */
export async function updateVenueType(id: string, venueType: string) {
  const supabase = await requireSession();
  if (venueType && !isVenueType(venueType)) throw new Error('場地類型不正確');
  const { error } = await supabase.from('venues').update({ venue_type: isVenueType(venueType) ? venueType : null }).eq('id', id);
  if (error) throw new Error(error.message);
  revalidatePublicData();
  revalidatePath('/admin/venues');
  revalidatePublicData();
  revalidatePath('/tour');
}

export async function deleteVenue(formData: FormData) {
  const supabase = await requireSession();
  const id = formData.get('id') as string;
  // 刪除場地不會刪場次，shows.venue_id 會因為 FK 設定 on delete set null 自動變回「未指定」
  const { error } = await supabase.from('venues').delete().eq('id', id);
  if (error) throw new Error(error.message);
  revalidatePublicData();
  revalidatePath('/admin/venues');
  revalidatePublicData();
  revalidatePath('/admin/shows');
  redirect('/admin/venues');
}
