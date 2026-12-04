import React, { useState } from 'react';
import { Check, Package } from 'lucide-react';
import type { ChatProductCard } from '../../types';
import { getChatProductImageUrl } from '../../services/chatProductService';

interface ProductCardsProps {
    tenantId: string;
    products: ChatProductCard[];
    /** Visitor tapped a product's button. */
    onSelect: (product: ChatProductCard) => void;
    /** No new messages can be sent (reply in progress or chat ended). */
    disabled?: boolean;
    /** The product the visitor chose: its button shows "Selected" and can't be tapped again; the others stay tappable. */
    selectedProductId?: string;
}

const focusRing =
    'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-le-accent';

/** Image area: the uploaded product image, or a soft theme-tinted placeholder when there is none (or it fails to load). */
const ProductImage: React.FC<{ tenantId: string; product: ChatProductCard }> = ({ tenantId, product }) => {
    const [failed, setFailed] = useState(false);
    const showImage = !!product.imageId && !failed;

    return (
        <div className="relative h-[120px] overflow-hidden rounded-[13px] bg-gradient-to-br from-le-tint-1 to-le-tint-2">
            {showImage ? (
                <img
                    src={getChatProductImageUrl(tenantId, product.imageId!)}
                    alt={product.title}
                    loading="lazy"
                    onError={() => setFailed(true)}
                    className="h-full w-full object-cover"
                />
            ) : (
                <div className="flex h-full w-full items-center justify-center" aria-hidden="true">
                    <Package className="h-[34px] w-[34px] text-le-link" strokeWidth={1.3} />
                </div>
            )}
        </div>
    );
};

/** Horizontally scrolling product cards under a bot message (Recommend design). */
const ProductCards: React.FC<ProductCardsProps> = ({ tenantId, products, onSelect, disabled, selectedProductId }) => {
    if (!products.length) return null;

    return (
        <div
            role="list"
            aria-label="Products"
            className="-mr-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-1 pr-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
            {products.map((product, index) => {
                const isSelected = product.productId === selectedProductId;
                // The first card is emphasised only until a product is chosen; then the choice is the focus
                const isPrimary = index === 0 && !selectedProductId;
                return (
                    <article
                        key={product.productId}
                        role="listitem"
                        className="w-[208px] flex-none snap-start rounded-[18px] border border-white/95 bg-white/80 p-2 shadow-le-card"
                    >
                        <ProductImage tenantId={tenantId} product={product} />
                        <div className="px-1.5 pb-1 pt-2.5">
                            <h3 className="text-sm font-medium text-le-ink">{product.title}</h3>
                            {product.price && (
                                <p className="mt-0.5 truncate text-[13px] font-semibold text-le-link" title={product.price}>
                                    {product.price}
                                </p>
                            )}
                            {product.description && (
                                <p className="mt-0.5 line-clamp-3 text-xs leading-[1.4] text-le-muted">{product.description}</p>
                            )}
                            <button
                                type="button"
                                onClick={() => {
                                    if (!isSelected) onSelect(product);
                                }}
                                disabled={disabled || isSelected}
                                aria-pressed={isSelected}
                                aria-label={isSelected ? `${product.title} selected` : `I'm interested in ${product.title}`}
                                className={`mt-2.5 flex h-8 w-full items-center justify-center rounded-full text-[13px] font-medium transition-opacity ${focusRing} ${
                                    isSelected
                                        ? 'cursor-default gap-1.5 border border-le-selected-border bg-le-selected-bg text-le-selected-text'
                                        : `disabled:cursor-not-allowed disabled:opacity-50 ${
                                              isPrimary
                                                  ? 'bg-le-btn text-le-on-btn hover:opacity-95'
                                                  : 'border border-le-border bg-white text-le-selected-text hover:bg-le-selected-bg'
                                          }`
                                }`}
                            >
                                {isSelected && <Check size={13} strokeWidth={2.2} className="flex-shrink-0" aria-hidden="true" />}
                                {isSelected ? 'Selected' : "I'm interested"}
                            </button>
                        </div>
                    </article>
                );
            })}
        </div>
    );
};

export default ProductCards;
