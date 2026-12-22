import { useState, type ReactNode } from 'react';
import type { FinancialProduct } from '../domain/models';

export function OkanameCardArtwork({ product, fallback }: { product: FinancialProduct; fallback: ReactNode }) {
  const [failedUrl, setFailedUrl] = useState<string>();
  const url = product.type === 'credit-card' && product.source === 'okaname' ? product.artworkUrl : undefined;
  if (!url || url === failedUrl) return fallback;

  return <img className="okaname-card-artwork" src={url} alt="" loading="lazy" referrerPolicy="no-referrer"
    onError={() => setFailedUrl(url)}/>;
}
