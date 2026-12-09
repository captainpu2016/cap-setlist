'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { parseSpotifyTrackId } from '@/lib/format';
import { optionalHttpUrl, optionalInt, optionalText, requireUuid, requiredText } from '@/lib/validate';
import { revalidatePublicData } from '@/lib/revalidate';

async function requireSession() {
  const supabase = createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) throw new Error('UNAUTHORIZED');
  return supabase;
}

export async function upsertSong(formData: FormData) {
  const supabase = await requireSession();

  const id = formData.get('id') as string;
  const title = requiredText(formData.get('title'), '歌名', 200);
  const duration = optionalInt(formData.get('duration_seconds'), '歌曲時長（秒）', 0, 7200);
  const spotifyUrlRaw = optionalText(formData.get('spotify_input'), 'Spotify 連結', 500);
  const appleMusicUrl = optionalHttpUrl(formData.get('apple_music_url'), 'Apple Music 連結');
  const youtubeUrl = optionalHttpUrl(formData.get('youtube_url'), 'YouTube 連結');
  const dropboxUrl = optionalHttpUrl(formData.get('dropbox_url'), 'Dropbox 連結');
  const albumIdRaw = optionalText(formData.get('album_id'), '專輯', 64);
  const albumId = albumIdRaw ? requireUuid(albumIdRaw, '專輯') : null;
  const trackNumber = optionalInt(formData.get('track_number'), '曲序', 1, 999);
  const lyrics = optionalText(formData.get('lyrics'), '歌詞', 30000);
  // 還沒執行 0004 migration 時表單不會有這個欄位，就不要動這一欄
  const hasDescription = formData.has('description');
  const description = optionalText(formData.get('description'), '歌曲說明', 10000);

  let spotifyTrackId: string | null = null;
  if (spotifyUrlRaw) {
    spotifyTrackId = parseSpotifyTrackId(spotifyUrlRaw);
    if (!spotifyTrackId) throw new Error('Spotify 連結格式不正確（請貼歌曲的分享連結，或直接貼歌曲 ID）');
  }

  const payload = {
    title,
    duration_seconds: duration,
    spotify_track_id: spotifyTrackId,
    apple_music_url: appleMusicUrl,
    youtube_url: youtubeUrl,
    dropbox_url: dropboxUrl,
    album_id: albumId,
    track_number: trackNumber,
    lyrics,
    ...(hasDescription ? { description } : {})
  };

  if (id && id !== 'new') {
    requireUuid(id, '歌曲 ID');
    const { error } = await supabase.from('songs').update(payload).eq('id', id);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from('songs').insert(payload);
    if (error) throw new Error(error.message);
  }

  revalidatePublicData();
  revalidatePath('/admin/songs');
  redirect('/admin/songs');
}

export async function deleteSong(formData: FormData) {
  const supabase = await requireSession();
  const id = requireUuid(formData.get('id'), '歌曲 ID');
  const { error } = await supabase.from('songs').delete().eq('id', id);
  if (error) throw new Error(error.message);
  revalidatePublicData();
  revalidatePath('/admin/songs');
  redirect('/admin/songs');
}
