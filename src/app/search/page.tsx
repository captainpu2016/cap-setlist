import { createPublicClient } from '@/lib/supabase/public';
import PageHeader from '@/components/PageHeader';
import BackLink from '@/components/BackLink';
import JsonLd from '@/components/JsonLd';
import { breadcrumbJsonLd } from '@/lib/seo';
import { getArchive } from '@/lib/archive';
import { getCity } from '@/lib/format';
import { admissionLabel, categoryLabel } from '@/lib/show-category';
import SongSearch, { type SearchSong, type SearchShow } from './song-search';

export const metadata = {
  alternates: { canonical: '/search' },
  title: '搜尋歌曲與場次｜普通隊長',
  description: '搜尋普通隊長的歌名、場地、城市、年份，找出唱過哪些歌、去過哪些地方。'
};

interface AlbumRow {
  id: string;
  album: { title: string } | null;
}

export default async function SearchPage({ searchParams }: { searchParams: { q?: string } }) {
  const supabase = createPublicClient();
  // 歌曲與「唱過哪些場次」直接用 getArchive 的整份公開資料算（已經只含已上架、歌單已公開的場次，不會提前洩漏），
  // 不另外查一次「歌曲＋全部歌單項目＋場次」（那個查詢約 350 KB，是 Supabase 流量的大宗）；只多查每首歌的專輯名稱（很小）
  const [archive, { data: albumRows }] = await Promise.all([
    getArchive(),
    supabase.from('songs').select('id, album:albums(title)').returns<AlbumRow[]>()
  ]);
  const albumBySong = new Map((albumRows ?? []).map((r) => [r.id, r.album?.title ?? null]));

  const songs: SearchSong[] = archive.songs
    .filter((song) => song.shows.length > 0)
    .map((song) => ({
      id: song.id,
      title: song.title,
      album: albumBySong.get(song.id) ?? null,
      shows: song.shows.map((s) => ({ id: s.slug, slug: s.slug, title: s.title, date: s.date, venue: s.venue }))
    }));

  // 場次一律只給公開資訊（標題、日期、場地、分類）；關鍵字比對用的字串在這裡先組好
  const shows: SearchShow[] = archive.shows.map((sh) => {
    const city = getCity(sh.venue);
    const tags = [categoryLabel(sh.category), admissionLabel(sh.admission)].filter((t): t is string => Boolean(t));
    return {
      slug: sh.slug,
      title: sh.title,
      date: sh.date,
      venue: sh.venue,
      city,
      series: sh.series,
      tags,
      haystack: [sh.title, sh.venue, city, sh.series, sh.date, sh.date.replace(/-/g, '.'), ...tags].filter(Boolean).join(' ').toLowerCase()
    };
  });

  return (
    <main className="min-h-screen bg-noise bg-halftone px-6 py-14 sm:px-10">
      <JsonLd data={breadcrumbJsonLd([{ name: '首頁', path: '/' }, { name: '搜尋', path: '/search' }])} />
      <div className="mx-auto max-w-2xl">
        <BackLink />

        <div className="mt-6">
          <PageHeader eyebrow="Search" title="搜尋" description="輸入歌名、場地、城市或年份，找歌曲、也找演出。可以一次輸入多個字，例如「高雄 2023」。" />
        </div>

        <SongSearch songs={songs} shows={shows} initialQuery={searchParams.q?.trim() ?? ''} />
      </div>
    </main>
  );
}
