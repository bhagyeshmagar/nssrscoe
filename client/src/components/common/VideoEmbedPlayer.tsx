import { useState } from 'react';
import { Play, Youtube, Instagram, Video } from 'lucide-react';
import { resolveVideoEmbed } from '../../utils/videoEmbed';
import { uploadAPI } from '../../services/api';

interface VideoEmbedPlayerProps {
    url: string;
    title?: string;
    /** When true, loads the iframe immediately (useful for modals and admin previews). */
    eager?: boolean;
    /** Optional override for container height/aspect classes. */
    className?: string;
    /** Compact mode for small admin preview tiles. */
    compact?: boolean;
}

export const VideoEmbedPlayer = ({
    url,
    title = 'NSS Activity Video',
    eager = false,
    className,
    compact = false,
}: VideoEmbedPlayerProps) => {
    const [playing, setPlaying] = useState(eager);
    const embed = resolveVideoEmbed(url);

    if (!embed) {
        return (
            <div className={`w-full aspect-video bg-gray-900 text-gray-400 flex flex-col items-center justify-center p-4 text-center ${className || ''}`}>
                <Video className="w-8 h-8 mb-2 opacity-60" />
                <p className="text-xs">Unsupported video link</p>
            </div>
        );
    }

    // Direct legacy video file fallback
    if (embed.platform === 'direct') {
        const src = uploadAPI.getFullUrl(embed.embedUrl);
        return (
            <div className={`relative w-full bg-black ${className || 'aspect-video'}`}>
                <video
                    src={src}
                    controls
                    autoPlay={eager}
                    playsInline
                    className="w-full h-full object-contain bg-black"
                />
            </div>
        );
    }

    // Active embedded stream (no redirect — plays directly inside the page)
    if (playing) {
        const iframeSrc = eager ? embed.embedUrl : embed.autoplayEmbedUrl;
        const activeSizing = className
            ? className
            : embed.platform === 'instagram'
                ? compact ? 'h-64' : 'h-[500px]'
                : embed.isVertical
                    ? compact ? 'h-64' : 'h-[480px]'
                    : 'aspect-video';

        return (
            <div className={`relative w-full bg-black overflow-hidden ${activeSizing}`}>
                <iframe
                    src={iframeSrc}
                    title={title}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                    loading="lazy"
                    referrerPolicy="strict-origin-when-cross-origin"
                />
            </div>
        );
    }

    // Lightweight click-to-stream preview card (zero heavy iframe overhead until clicked)
    return (
        <button
            type="button"
            onClick={() => setPlaying(true)}
            aria-label={`Play ${title}`}
            className={`relative w-full block overflow-hidden group text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-nss-blue ${className || 'aspect-video'} ${
                embed.platform === 'instagram'
                    ? 'bg-gradient-to-br from-[#833ab4] via-[#fd1d1d] to-[#fcb045]'
                    : 'bg-gray-950'
            }`}
        >
            {embed.thumbnailUrl ? (
                <img
                    src={embed.thumbnailUrl}
                    alt={title}
                    loading="lazy"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
            ) : (
                <div className="w-full h-full flex flex-col items-center justify-center px-6 text-center text-white">
                    <div className="w-14 h-14 rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center mb-3 border border-white/25">
                        <Instagram className="w-7 h-7 text-white" />
                    </div>
                    <p className="font-semibold text-base line-clamp-2 drop-shadow-sm">{title}</p>
                    <span className="mt-1.5 text-xs text-white/85">Tap to stream Reel inline</span>
                </div>
            )}

            {/* Subtle dark scrim + centered play button */}
            <div className="absolute inset-0 bg-black/30 group-hover:bg-black/45 transition-colors flex items-center justify-center">
                <div className="w-16 h-16 rounded-full bg-white/95 text-gray-900 shadow-xl flex items-center justify-center transition-transform duration-200 group-hover:scale-110">
                    <Play className="w-7 h-7 ml-1" fill="currentColor" />
                </div>
            </div>

            {/* Platform label */}
            <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold text-white bg-black/75 backdrop-blur-sm">
                {embed.platform === 'youtube' ? (
                    <Youtube className="w-3.5 h-3.5 text-red-500" />
                ) : (
                    <Instagram className="w-3.5 h-3.5 text-pink-400" />
                )}
                {embed.label}
            </span>
        </button>
    );
};

export default VideoEmbedPlayer;
