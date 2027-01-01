'use client';

import { useParams, useSearchParams } from 'next/navigation';
import ShopChat from '@/components/chat/ShopChat';

/**
 * The chat inside widget.js on another website. Anybody else who opens this
 * address is sent on to the shop page (next.config.js).
 */
export default function WidgetPage() {
  const { slug } = useParams();
  const productId = useSearchParams().get('product');
  return <ShopChat slug={slug} productId={productId} embedded />;
}
