import React, { useState } from 'react';
import { Package } from 'lucide-react';

interface ProductImageProps {
  src?: string;
  alt: string;
  sizeClass?: string;
}

export const ProductImage: React.FC<ProductImageProps> = ({
  src,
  alt,
  sizeClass = 'w-10 h-10',
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${sizeClass} rounded-md bg-slate-100 border border-[#E2E8F0] flex items-center justify-center text-[#64748B] shrink-0`}
        title={alt}
      >
        <Package className="w-4 h-4" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} rounded-md object-cover bg-slate-100 border border-[#E2E8F0] shrink-0`}
    />
  );
};
