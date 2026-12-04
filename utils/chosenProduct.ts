/**
 * The product a visitor picked in the website chat ("I'm interested" on a product card).
 *
 * Stored on the lead's metadata by the backend (last click wins):
 *   selected_product     = { label: "Chosen product", answer: "<product title>", order: 0, product_id: "<id>" }
 *   products_of_interest = { label: "Products of interest", answer: "Title A, Title B", order: 0 }  (only when 2+ distinct products were clicked)
 *
 * Leads created before this feature have neither key, so every getter here returns null for them.
 */

export const SELECTED_PRODUCT_KEY = 'selected_product';
export const PRODUCTS_OF_INTEREST_KEY = 'products_of_interest';

/** Metadata keys that hold product titles (shown verbatim; never run through text clean-up). */
export const PRODUCT_METADATA_KEYS: ReadonlySet<string> = new Set([SELECTED_PRODUCT_KEY, PRODUCTS_OF_INTEREST_KEY]);

export interface ChosenProduct {
    title: string;
    productId?: string;
}

const asText = (value: unknown): string =>
    typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '';

/** Reads a `{ answer }` metadata entry, or a plain string value; '' when missing or malformed. */
const readAnswer = (raw: unknown): string => {
    if (typeof raw === 'string') return raw.trim();
    if (raw && typeof raw === 'object') return asText((raw as Record<string, unknown>).answer);
    return '';
};

/** The visitor's chosen product (lead.metadata.selected_product), or null. */
export const getChosenProduct = (lead: unknown): ChosenProduct | null => {
    const raw = (lead as { metadata?: Record<string, unknown> } | null | undefined)?.metadata?.[SELECTED_PRODUCT_KEY];
    const title = readAnswer(raw);
    if (!title) return null;
    const productId = raw && typeof raw === 'object' ? asText((raw as Record<string, unknown>).product_id) : '';
    return productId ? { title, productId } : { title };
};

/** "Title A, Title B" when the visitor showed interest in 2+ products (lead.metadata.products_of_interest), or null. */
export const getProductsOfInterest = (lead: unknown): string | null => {
    const raw = (lead as { metadata?: Record<string, unknown> } | null | undefined)?.metadata?.[PRODUCTS_OF_INTEREST_KEY];
    return readAnswer(raw) || null;
};
