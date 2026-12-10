export type VideoPlatform = 'youtube' | 'instagram' | 'direct';

export interface ParsedVideoEmbed {
    platform: VideoPlatform;
    id: string;
    embedUrl: string;
    autoplayEmbedUrl: string;
    thumbnailUrl: string | null;
    canonicalUrl: string;
    isVertical: boolean;
    label: string;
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
 * Safely parses a YouTube or Instagram link into a strictly reconstructed embed descriptor.
 * Never passes untrusted raw URLs into an iframe src.
 */
export const parseExternalVideoLink = (rawUrl: string): ParsedVideoEmbed | null => {
    const trimmed = (rawUrl || '').trim();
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

        const baseEmbed = `https://www.youtube-nocookie.com/embed/${videoId}`;
        return {
            platform: 'youtube',
            id: videoId,
            embedUrl: `${baseEmbed}?rel=0&modestbranding=1`,
            autoplayEmbedUrl: `${baseEmbed}?autoplay=1&rel=0&modestbranding=1`,
            thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            canonicalUrl: isShort
                ? `https://www.youtube.com/shorts/${videoId}`
                : `https://www.youtube.com/watch?v=${videoId}`,
            isVertical: isShort,
            label: isShort ? 'YouTube Short' : 'YouTube',
        };
    }

    if (INSTAGRAM_HOSTS.has(host)) {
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
        const embedUrl = `https://www.instagram.com/${normalizedKind}/${code}/embed/`;
        return {
            platform: 'instagram',
            id: code,
            embedUrl,
            autoplayEmbedUrl: embedUrl,
            thumbnailUrl: null,
            canonicalUrl: `https://www.instagram.com/${normalizedKind}/${code}/`,
            isVertical: true,
            label: normalizedKind === 'reel' ? 'Instagram Reel' : 'Instagram',
        };
    }

    return null;
};

/**
 * Resolves any gallery video URL: YouTube, Instagram, or legacy direct file upload.
 */
export const resolveVideoEmbed = (rawUrl: string): ParsedVideoEmbed | null => {
    const external = parseExternalVideoLink(rawUrl);
    if (external) return external;

    const trimmed = (rawUrl || '').trim();
    if (!trimmed) return null;

    if (trimmed.startsWith('/uploads/') || /^https?:\/\//i.test(trimmed)) {
        return {
            platform: 'direct',
            id: trimmed,
            embedUrl: trimmed,
            autoplayEmbedUrl: trimmed,
            thumbnailUrl: null,
            canonicalUrl: trimmed,
            isVertical: false,
            label: 'Video',
        };
    }

    return null;
};
