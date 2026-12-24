import type { YouTubeVideoItem, YouTubeViewData } from '../src/types.js';
import { fetchSafeUrl } from './security.js';

function readText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const obj = node as { simpleText?: string; runs?: Array<{ text?: string }> };
  if (typeof obj.simpleText === 'string') return obj.simpleText;
  if (Array.isArray(obj.runs)) {
    return obj.runs.map((r) => r.text || '').join('');
  }
  return '';
}

function collectVideoRenderers(obj: unknown, out: YouTubeVideoItem[], seen: Set<string>, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 14 || out.length >= 24) return;
  if (Array.isArray(obj)) {
    for (const item of obj) {
      collectVideoRenderers(item, out, seen, depth + 1);
      if (out.length >= 24) return;
    }
    return;
  }

  const record = obj as Record<string, unknown>;
  if (record.videoRenderer && typeof record.videoRenderer === 'object') {
    const vr = record.videoRenderer as Record<string, unknown>;
    const videoId = typeof vr.videoId === 'string' ? vr.videoId : '';
    if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId) && !seen.has(videoId)) {
      seen.add(videoId);
      const title = readText(vr.title);
      const channel = readText(vr.ownerText) || readText(vr.longBylineText) || readText(vr.shortBylineText);
      const views = readText(vr.shortViewCountText) || readText(vr.viewCountText);
      const published = readText(vr.publishedTimeText);
      const duration = readText(vr.lengthText);
      const description = readText(vr.descriptionSnippet) || readText(
        (vr.detailedMetadataSnippets as Array<{ snippetText?: unknown }> | undefined)?.[0]?.snippetText
      );
      if (title) {
        out.push({
          videoId,
          title,
          channel,
          views,
          published,
          duration,
          thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          description,
        });
      }
    }
    return;
  }

  for (const key of Object.keys(record)) {
    if (key === 'frameworkUpdates' || key === 'responseContext' || key === 'topbar') continue;
    collectVideoRenderers(record[key], out, seen, depth + 1);
    if (out.length >= 24) return;
  }
}

export function extractYouTubeVideoId(url: URL): string | null {
  const host = url.hostname.toLowerCase();
  if (host === 'youtu.be') {
    const id = url.pathname.slice(1).split('/')[0];
    return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
  }
  if (!host.endsWith('youtube.com')) return null;
  if (url.pathname === '/watch') {
    const v = url.searchParams.get('v') || '';
    return /^[a-zA-Z0-9_-]{11}$/.test(v) ? v : null;
  }
  const shortsMatch = url.pathname.match(/^\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{11})/);
  return shortsMatch ? shortsMatch[1] : null;
}

export function isYouTubeHost(url: URL): boolean {
  const host = url.hostname.toLowerCase();
  return host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be';
}

function parseVideosFromHtml(html: string): YouTubeVideoItem[] {
  const match = html.match(/var ytInitialData = (\{.+?\});<\/script>/);
  if (!match) return [];
  try {
    const data = JSON.parse(match[1]);
    const videos: YouTubeVideoItem[] = [];
    const seen = new Set<string>();
    collectVideoRenderers(data, videos, seen);
    return videos;
  } catch {
    return [];
  }
}

export async function fetchYouTubePrivacyView(url: URL, pageHtml?: string): Promise<YouTubeViewData> {
  const watchId = extractYouTubeVideoId(url);
  if (watchId) {
    let activeTitle = '';
    let activeChannel = '';

    // Fetch exact title & channel via YouTube official oEmbed API
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${watchId}`)}&format=json`;
    const oembedRes = await fetchSafeUrl(oembedUrl, { accept: 'application/json', timeoutMs: 5000 }).catch(() => null);
    if (oembedRes?.response.ok) {
      try {
        const oe = JSON.parse(oembedRes.bodyText) as { title?: string; author_name?: string };
        activeTitle = oe.title || '';
        activeChannel = oe.author_name || '';
      } catch {
        // ignore JSON parse errors
      }
    }

    if (!activeTitle && pageHtml) {
      const ogTitle = pageHtml.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i);
      const titleTag = pageHtml.match(/<title>([^<]+)<\/title>/i);
      activeTitle = (ogTitle?.[1] || titleTag?.[1] || '').replace(/\s*-?\s*YouTube$/i, '').trim();
    }

    const relatedQuery = activeTitle ? activeTitle.slice(0, 40) : '인기 뉴스';
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(relatedQuery)}`;
    const fetched = await fetchSafeUrl(searchUrl, { timeoutMs: 9000 }).catch(() => null);
    const videos = fetched ? parseVideosFromHtml(fetched.bodyText).filter((v) => v.videoId !== watchId) : [];

    return {
      mode: 'watch',
      query: relatedQuery,
      activeVideoId: watchId,
      activeTitle: activeTitle || 'YouTube 동영상',
      activeChannel: activeChannel || undefined,
      videos: videos.slice(0, 12),
    };
  }

  const searchQuery = url.searchParams.get('search_query')?.trim() || '인기 뉴스 음악';
  const targetSearchUrl = url.pathname === '/results' && url.searchParams.get('search_query')
    ? url.toString()
    : `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`;

  let videos: YouTubeVideoItem[] = [];
  if (pageHtml && url.pathname === '/results') {
    videos = parseVideosFromHtml(pageHtml);
  }
  if (videos.length === 0) {
    const fetched = await fetchSafeUrl(targetSearchUrl, { timeoutMs: 10000 }).catch(() => null);
    if (fetched) {
      videos = parseVideosFromHtml(fetched.bodyText);
    }
  }

  return {
    mode: 'feed',
    query: searchQuery,
    videos: videos.slice(0, 21),
  };
}
