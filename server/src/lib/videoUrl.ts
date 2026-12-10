export type ExternalVideoPlatform = 'youtube' | 'instagram';

export interface ParsedExternalVideo {
    platform: ExternalVideoPlatform;
    id: string;
    canonicalUrl: string;
    isVertical: boolean;
}

const YOUTUBE_HOSTS = new Set([
    'youtube.com',
    'www.youtube.com',
    'm.youtube.com',
    'youtu.be',
    'www.youtu.be',
    'youtube-nocookie.com',
    'www.youtube-nocookie.com',
]);

const INSTAGRAM_HOSTS = new Set([
    'instagram.com',
    'www.instagram.com',
    'm.instagram.com',
]);

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const INSTAGRAM_CODE_RE = /^[a-zA-Z0-9_-]{5,40}$/;

/**
 * Strictly parses and validates a YouTube or Instagram video/reel URL.
 * Returns null for any unsupported host, invalid path, or malformed ID.
 */
export const parseExternalVideoUrl = (rawUrl: string): ParsedExternalVideo | null => {
    const trimmed = rawUrl.trim();
    if (!trimmed) return null;

    let parsed: URL;
    try {
        parsed = new URL(trimmed);
    } catch {
        return null;
    }

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return null;
    }

    const host = parsed.hostname.toLowerCase();
    const segments = parsed.pathname.split('/').filter(Boolean);

    if (YOUTUBE_HOSTS.has(host)) {
        let videoId: string | null = null;
        let isShort = false;

        if (host === 'youtu.be' || host === 'www.youtu.be') {
            videoId = segments[0] ?? null;
        } else if (segments[0] === 'watch') {
            videoId = parsed.searchParams.get('v');
        } else if (segments[0] === 'shorts' && segments[1]) {
            videoId = segments[1];
            isShort = true;
        } else if ((segments[0] === 'embed' || segments[0] === 'live' || segments[0] === 'v') && segments[1]) {
            videoId = segments[1];
        }

        if (!videoId || !YOUTUBE_ID_RE.test(videoId)) return null;

        return {
            platform: 'youtube',
            id: videoId,
            canonicalUrl: isShort
                ? `https://www.youtube.com/shorts/${videoId}`
                : `https://www.youtube.com/watch?v=${videoId}`,
            isVertical: isShort,
        };
    }

    if (INSTAGRAM_HOSTS.has(host)) {
        // Support /reel/{code}, /reels/{code}, /p/{code}, /tv/{code},
        // and username-prefixed /{username}/reel/{code} or /{username}/p/{code}
        let kind: string | undefined;
        let code: string | undefined;

        if (segments.length >= 2 && ['reel', 'reels', 'p', 'tv'].includes(segments[0].toLowerCase())) {
            kind = segments[0].toLowerCase();
            code = segments[1];
        } else if (segments.length >= 3 && ['reel', 'reels', 'p', 'tv'].includes(segments[1].toLowerCase())) {
            kind = segments[1].toLowerCase();
            code = segments[2];
        }

        if (!kind || !code || !INSTAGRAM_CODE_RE.test(code)) return null;

        const normalizedKind = kind === 'reels' ? 'reel' : kind;
        return {
            platform: 'instagram',
            id: code,
            canonicalUrl: `https://www.instagram.com/${normalizedKind}/${code}/`,
            isVertical: true,
        };
    }

    return null;
};
