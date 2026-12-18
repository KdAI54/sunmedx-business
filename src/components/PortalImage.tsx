import React, { useState } from 'react';
import { Activity } from 'lucide-react';

interface PortalImageProps {
  src: string;
  alt: string;
  fallbackTitle: string;
  className?: string;
}

export const PortalImage: React.FC<PortalImageProps> = ({
  src,
  alt,
  fallbackTitle,
  className = '',
}) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#1F1F6B] to-[#11133F] p-6 text-center text-white ${className}`}
      >
        <Activity className="h-10 w-10 text-[#D9232D]" aria-hidden="true" />
        <span className="mt-3 text-sm font-medium text-white/90">{fallbackTitle}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
