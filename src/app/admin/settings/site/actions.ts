'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { optionalSiteImageUrl, optionalText } from '@/lib/validate';
import { revalidatePublicData } from '@/lib/revalidate';

async function requireSession() {
  const supabase = createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) throw new Error('UNAUTHORIZED');
  return supabase;
}

export async function updateSiteContent(formData: FormData) {
  const supabase = await requireSession();

  const eyebrow = optionalText(formData.get('eyebrow'), '眉標', 100);
  const tagline = optionalText(formData.get('tagline'), '標語', 1000);
  const bgImageUrl = optionalSiteImageUrl(formData.get('bg_image_url'), '首頁背景圖片');
  const cardBadgeImageUrl = optionalSiteImageUrl(formData.get('card_badge_image_url'), '卡片徽章圖片');

  const { error } = await supabase.from('site_settings').upsert(
    [
      { key: 'homepage_eyebrow', value: eyebrow || null },
      { key: 'homepage_tagline', value: tagline || null },
      { key: 'homepage_bg_image_url', value: bgImageUrl || null },
      { key: 'card_badge_image_url', value: cardBadgeImageUrl || null }
    ],
    { onConflict: 'key' }
  );

  if (error) throw new Error(error.message);

  revalidatePublicData();
  revalidatePath('/');
  revalidatePublicData();
  revalidatePath('/admin/settings/site');
  revalidatePublicData();
  revalidatePath('/show', 'layout');
}