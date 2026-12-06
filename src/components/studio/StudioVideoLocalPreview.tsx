import { useEffect, useState } from 'react';
import { Loader2, Volume2 } from 'lucide-react';

interface StudioVideoLocalPreviewProps {
  file: File;
  kind?: 'image' | 'video' | 'audio';
  alt: string;
}

export function StudioVideoLocalPreview({
  file,
  kind = 'image',
  alt,
}: StudioVideoLocalPreviewProps) {
  const [previewUrl, setPreviewUrl] = useState('');

  useEffect(() => {
    const nextUrl = URL.createObjectURL(file);
    setPreviewUrl(nextUrl);
    return () => URL.revokeObjectURL(nextUrl);
  }, [file]);

  if (!previewUrl) {
    return (
      <span className="video-pro-media-placeholder">
        <Loader2 className="is-spinning" size={16} />
      </span>
    );
  }

  if (kind === 'video') {
    return <video src={previewUrl} muted playsInline preload="metadata" aria-label={alt} />;
  }

  if (kind === 'audio') {
    return (
      <span className="video-pro-audio-preview" role="img" aria-label={alt}>
        <Volume2 size={20} />
      </span>
    );
  }

  return <img src={previewUrl} alt={alt} />;
}
