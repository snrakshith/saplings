import { useMemo } from 'react';

const getYouTubeEmbedUrl = (url) => {
  try {
    const parsed = new URL(url);

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;

    if (parsed.hostname === 'youtu.be') {
      return `https://www.youtube.com/embed/${parsed.pathname.slice(1).split('/')[0]}`;
    }

    if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(parsed.hostname)) {
      const videoId = parsed.searchParams.get('v');
      if (videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId)) {
        return `https://www.youtube.com/embed/${videoId}`;
      }

      if (/^\/embed\/[A-Za-z0-9_-]{11}$/.test(parsed.pathname)) {
        return `https://www.youtube.com${parsed.pathname}`;
      }
    }
  } catch (_error) {
    // ignore invalid URLs
  }

  return null;
};

export const MediaPreview = ({ url, type }) => {
  const sanitizedUrl = useMemo(() => {
    if (!url) {
      return null;
    }

    if (type === 'video') {
      const ytEmbed = getYouTubeEmbedUrl(url);
      if (ytEmbed) {
        return ytEmbed;
      }
    }

    try {
      const parsed = new URL(url, window.location.origin);
      return ['https:', 'http:'].includes(parsed.protocol) ? parsed.href : null;
    } catch {
      return null;
    }
  }, [type, url]);

  if (!sanitizedUrl) {
    return null;
  }

  if (type === 'video') {
    const parsed = new URL(sanitizedUrl);
    const isYouTube = parsed.hostname === 'www.youtube.com' && parsed.pathname.startsWith('/embed/');

    return (
      <div className="mt-4 flex flex-col gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Video preview</p>
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900/5">
          {isYouTube ? (
            <iframe
              src={sanitizedUrl}
              className="aspect-video w-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              title="Course video"
            />
          ) : (
            <video controls className="w-full" src={sanitizedUrl} preload="metadata">
              Your browser does not support the video tag.
            </video>
          )}
        </div>
        <a
          href={sanitizedUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs font-medium text-primary-600 hover:text-primary-700"
        >
          Open video in new tab
        </a>
      </div>
    );
  }

  if (type === 'pdf') {
    return (
      <div className="mt-4 flex flex-col gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">PDF preview</p>
        <div className="overflow-hidden rounded-xl border border-slate-200">
          <iframe
            src={`${sanitizedUrl}#toolbar=0`}
            className="h-96 w-full"
            title="Course PDF preview"
          />
        </div>
        <a
          href={sanitizedUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs font-medium text-primary-600 hover:text-primary-700"
        >
          Open PDF in new tab
        </a>
      </div>
    );
  }

  return null;
};
