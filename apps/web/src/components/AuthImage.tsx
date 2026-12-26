import { USER_ID_HEADER } from '@qi/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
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

  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  if (isError) return <div className={`${className ?? ''} image-placeholder`}>No image</div>;
  if (!url) return <div className={`${className ?? ''} image-placeholder`} aria-busy="true" />;
  return <img src={url} alt={alt} className={className} />;
}
