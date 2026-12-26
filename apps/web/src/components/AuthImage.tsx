import { USER_ID_HEADER } from '@qi/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { getApiUser } from '../api/client';

/**
 * <img> can't send our auth header, so the photo is fetched with it and shown from a blob URL.
 */
export function AuthImage({
  src,
  alt,
  className,
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const { data: blob, isError } = useQuery({
    queryKey: ['image', src],
    queryFn: async () => {
      const userId = getApiUser();
      const res = await fetch(src, { headers: userId ? { [USER_ID_HEADER]: userId } : {} });
      if (!res.ok) throw new Error(`Image failed (${res.status})`);
      return res.blob();
    },
    staleTime: Infinity, // photos never change
  });

  const imgRef = useRef<HTMLImageElement>(null);

  // Create and revoke the object URL inside one effect, so each mount gets its own live URL.
  // (A memoised URL breaks when an effect re-runs, e.g. under StrictMode: it gets revoked
  // and never recreated, and a cached photo then shows as broken.)
  useEffect(() => {
    if (!blob || !imgRef.current) return;
    const url = URL.createObjectURL(blob);
    imgRef.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  if (isError) return <div className={`${className ?? ''} image-placeholder`}>No image</div>;
  if (!blob) return <div className={`${className ?? ''} image-placeholder`} aria-busy="true" />;
  return <img ref={imgRef} alt={alt} className={className} />;
}
