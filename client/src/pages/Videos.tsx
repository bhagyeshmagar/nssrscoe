import { useState, useEffect, useMemo } from 'react';
import { Play, Maximize2, X, Youtube, Instagram } from 'lucide-react';
import { galleryAPI, settingsAPI } from '../services/api';
import VideoEmbedPlayer from '../components/common/VideoEmbedPlayer';
import { resolveVideoEmbed } from '../utils/videoEmbed';

interface VideoItem {
    id: number;
    title?: string;
    description?: string;
    url: string;
    type: string;
    createdAt?: string;
}

const DescriptionText = ({ text }: { text: string }) => {
    const [expanded, setExpanded] = useState(false);
    if (!text) return null;

    if (text.length <= 100) {
        return <p className="mt-2 text-sm text-gray-300">{text}</p>;
    }

    return (
        <div className="mt-2 text-sm text-gray-300">
            {expanded ? text : `${text.substring(0, 100)}... `}
            <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setExpanded(!expanded); }}
                className="text-blue-400 hover:text-blue-300 font-medium"
            >
                {expanded ? 'Show less' : 'more'}
            </button>
        </div>
    );
};

const Videos = () => {
    const [videos, setVideos] = useState<VideoItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedVideo, setSelectedVideo] = useState<VideoItem | null>(null);
    const [platformFilter, setPlatformFilter] = useState<'all' | 'youtube' | 'instagram'>('all');
    const [youtubeUrl, setYoutubeUrl] = useState<string>('https://www.youtube.com/@NSSRSCOE');

    const fetchSettings = async () => {
        try {
            const res = await settingsAPI.get();
            if (res.data.data?.socialYoutube) {
                setYoutubeUrl(res.data.data.socialYoutube);
            }
        } catch (error) {
            console.error('Error fetching settings:', error);
        }
    };

    const fetchVideos = async () => {
        try {
            const response = await galleryAPI.getAll();
            const videoItems = (response.data.data || []).filter((item: VideoItem) => item.type === 'video');
            setVideos(videoItems);
        } catch (error) {
            console.error('Error fetching videos:', error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchVideos();
        fetchSettings();
    }, []);

    useEffect(() => {
        if (!selectedVideo) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setSelectedVideo(null);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [selectedVideo]);

    const platformCounts = useMemo(() => {
        let youtube = 0;
        let instagram = 0;
        for (const v of videos) {
            const parsed = resolveVideoEmbed(v.url);
            if (parsed?.platform === 'youtube') youtube++;
            else if (parsed?.platform === 'instagram') instagram++;
        }
        return { youtube, instagram };
    }, [videos]);

    const filteredVideos = useMemo(() => {
        if (platformFilter === 'all') return videos;
        return videos.filter((v) => resolveVideoEmbed(v.url)?.platform === platformFilter);
    }, [videos, platformFilter]);

    const selectedEmbed = selectedVideo ? resolveVideoEmbed(selectedVideo.url) : null;

    if (loading) {
        return (
            <div className="max-w-7xl mx-auto px-4 py-16">
                <h1 className="text-4xl font-bold text-nss-blue mb-8 text-center">Videos & Reels</h1>
                <div className="flex justify-center py-12">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-nss-blue"></div>
                </div>
            </div>
        );
    }

    return (
        <div className="max-w-7xl mx-auto px-4 py-16">
            <h1 className="text-4xl font-bold text-nss-blue mb-4 text-center">Videos & Reels</h1>
            <p className="text-center text-gray-600 mb-8">
                Watch our NSS activities, YouTube videos, and Instagram Reels directly here
            </p>

            {videos.length > 0 && (platformCounts.youtube > 0 || platformCounts.instagram > 0) && (
                <div className="flex flex-wrap items-center justify-center gap-2 mb-8">
                    <button
                        type="button"
                        onClick={() => setPlatformFilter('all')}
                        className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
                            platformFilter === 'all'
                                ? 'bg-nss-blue text-white shadow-sm'
                                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                        }`}
                    >
                        All ({videos.length})
                    </button>
                    {platformCounts.youtube > 0 && (
                        <button
                            type="button"
                            onClick={() => setPlatformFilter('youtube')}
                            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition ${
                                platformFilter === 'youtube'
                                    ? 'bg-red-600 text-white shadow-sm'
                                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                            }`}
                        >
                            <Youtube className="w-4 h-4" />
                            YouTube ({platformCounts.youtube})
                        </button>
                    )}
                    {platformCounts.instagram > 0 && (
                        <button
                            type="button"
                            onClick={() => setPlatformFilter('instagram')}
                            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition ${
                                platformFilter === 'instagram'
                                    ? 'bg-pink-600 text-white shadow-sm'
                                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                            }`}
                        >
                            <Instagram className="w-4 h-4" />
                            Instagram Reels ({platformCounts.instagram})
                        </button>
                    )}
                </div>
            )}

            {filteredVideos.length === 0 ? (
                <div className="text-center py-16">
                    <span className="text-6xl block mb-4">🎬</span>
                    <h2 className="text-2xl font-semibold text-gray-700 mb-2">No Videos Yet</h2>
                    <p className="text-gray-500">Check back later for amazing NSS activity videos and reels!</p>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 items-start">
                    {filteredVideos.map((video) => (
                        <div
                            key={video.id}
                            className="bg-gray-900 rounded-xl overflow-hidden shadow-lg hover:shadow-2xl transition-shadow flex flex-col"
                        >
                            {/* Click directly on the video to stream inline — zero redirects */}
                            <VideoEmbedPlayer
                                url={video.url}
                                title={video.title || 'NSS Activity Video'}
                            />

                            <div className="p-4 flex-1 flex flex-col">
                                <div className="flex items-start justify-between gap-2">
                                    <h3 className="text-white font-bold text-lg line-clamp-2">
                                        {video.title || 'NSS Activity Video'}
                                    </h3>
                                    <button
                                        type="button"
                                        onClick={() => setSelectedVideo(video)}
                                        title="Open Theater View"
                                        aria-label={`Expand ${video.title || 'video'} in theater view`}
                                        className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-gray-800 transition"
                                    >
                                        <Maximize2 className="w-4 h-4" />
                                    </button>
                                </div>
                                <DescriptionText text={video.description || ''} />
                                <p className="text-gray-500 text-xs mt-3 pt-2 border-t border-gray-800">
                                    {video.createdAt ? new Date(video.createdAt).toLocaleDateString('en-IN', {
                                        year: 'numeric',
                                        month: 'long',
                                        day: 'numeric'
                                    }) : 'NSS RSCOE'}
                                </p>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* Theater Mode Modal (streams directly inside modal without leaving the app) */}
            {selectedVideo && (
                <div
                    className="fixed inset-0 bg-black/90 z-50 flex flex-col items-center justify-center p-4"
                    onClick={() => setSelectedVideo(null)}
                >
                    <button
                        type="button"
                        onClick={() => setSelectedVideo(null)}
                        aria-label="Close video player"
                        className="absolute top-4 right-4 text-white p-2 rounded-full bg-white/10 hover:bg-white/20 transition z-50"
                    >
                        <X className="w-6 h-6" />
                    </button>
                    <div
                        className={`w-full flex flex-col bg-gray-950 rounded-xl overflow-hidden shadow-2xl border border-gray-800 ${
                            selectedEmbed?.isVertical ? 'max-w-md' : 'max-w-4xl'
                        }`}
                        onClick={(e) => e.stopPropagation()}
                    >
                        {selectedVideo.title && (
                            <div className="px-5 py-3.5 bg-gray-900 border-b border-gray-800">
                                <h2 className="text-white text-lg font-bold truncate">
                                    {selectedVideo.title}
                                </h2>
                            </div>
                        )}
                        <VideoEmbedPlayer
                            key={`modal-${selectedVideo.id}`}
                            url={selectedVideo.url}
                            title={selectedVideo.title || 'NSS Activity Video'}
                            eager
                            className={
                                selectedEmbed?.platform === 'instagram'
                                    ? 'h-[75vh] max-h-[640px]'
                                    : selectedEmbed?.isVertical
                                        ? 'aspect-[9/16] max-h-[78vh]'
                                        : 'aspect-video'
                            }
                        />
                    </div>
                </div>
            )}

            {/* YouTube Channel CTA */}
            <div className="mt-16 text-center">
                <div className="bg-gradient-to-r from-red-600 to-red-700 rounded-2xl p-8 max-w-2xl mx-auto">
                    <h2 className="text-white text-2xl font-bold mb-3">Want More Videos?</h2>
                    <p className="text-red-100 mb-6">Subscribe to our YouTube channel for more NSS activities and events</p>
                    <a
                        href={youtubeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 bg-white text-red-600 px-8 py-3 rounded-full font-bold hover:bg-gray-100 transition"
                    >
                        <Play className="w-5 h-5" fill="currentColor" />
                        Visit Our YouTube Channel
                    </a>
                </div>
            </div>
        </div>
    );
};

export default Videos;
