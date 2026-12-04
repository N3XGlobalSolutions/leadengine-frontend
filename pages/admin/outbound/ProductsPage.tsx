import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Plus, Edit2, Trash2, CheckCircle2, ShieldAlert, Package, FileText, Images, X, Loader2 } from 'lucide-react';
import { AdminLayout } from '../../../components/admin/AdminLayout';
import { OutboundTabs } from '../../../components/admin/outbound/OutboundTabs';
import { useAdminTheme } from '../../../contexts/AdminThemeContext';
import { useAdminAuth } from '../../../contexts/AdminAuthContext';
import { listProducts, createProduct, updateProduct, deleteProduct, OutboundProduct } from '../../../services/outboundAIService';
import {
  PageContainer, PageHeader, Mark, Card, Field, Input, Textarea, Select, Button, StatusPill, SearchField, FilterChip,
  EmptyState, IconButton, Hint, tone,
} from '../../../components/admin/ui/kit';
import { cn } from '../../../utils/cn';

/** Success / error banner in the kit's status colours. */
const Notice: React.FC<{ isDark: boolean; kind: 'success' | 'error'; children: React.ReactNode }> = ({ isDark, kind, children }) => (
  <div role={kind === 'error' ? 'alert' : 'status'}
    className={cn('flex items-center gap-2.5 px-4 py-3 rounded-xl border text-sm font-semibold',
      kind === 'success'
        ? (isDark ? 'bg-green-500/10 border-green-500/30 text-green-300' : 'bg-[#DCFCE7] border-[#BBF7D0] text-[#166534]')
        : (isDark ? 'bg-red-500/10 border-red-500/30 text-red-300' : 'bg-[#FEE2E2] border-[#FECACA] text-[#991B1B]'))}>
    {kind === 'success' ? <CheckCircle2 size={18} className="flex-none" /> : <ShieldAlert size={18} className="flex-none" />}
    <span>{children}</span>
  </div>
);

/** All photo URLs of a product: main images first, then gallery. */
const productPhotos = (p: OutboundProduct) => [...(p.images || []), ...(p.gallery || [])].filter(Boolean);

/** 16:10 cover photo; neutral placeholder when there is no photo or it fails to load. Key it by url so a new photo resets the error. */
const ProductCover: React.FC<{ isDark: boolean; url?: string; name: string; extra: number }> = ({ isDark, url, name, extra }) => {
  const [failed, setFailed] = useState(false);
  const showImage = !!url && !failed;
  return (
    <div className={cn('relative w-full aspect-[16/10] overflow-hidden border-b', tone(isDark).border, tone(isDark).subtle)}>
      {showImage ? (
        <img src={url} alt={name} loading="lazy" onError={() => setFailed(true)} className="w-full h-full object-cover" />
      ) : (
        <div className={cn('w-full h-full flex flex-col items-center justify-center gap-1.5', tone(isDark).hint)}>
          <Package size={32} strokeWidth={1.5} aria-hidden="true" />
          <span className="text-[11.5px] font-bold tracking-[0.06em] uppercase">{url ? 'Photo unavailable' : 'No photo'}</span>
        </div>
      )}
      {showImage && extra > 0 && (
        <span className={cn('absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 h-6 px-2 rounded-full text-[11.5px] font-bold',
          isDark ? 'bg-black/75 text-white' : 'bg-white/90 text-[#0A0A0A] shadow-[0_1px_2px_rgba(0,0,0,.15)]')}>
          <Images size={12} aria-hidden="true" /> +{extra} photo{extra === 1 ? '' : 's'}
        </span>
      )}
    </div>
  );
};

type StatusFilter = 'all' | 'ACTIVE' | 'INACTIVE';

export const ProductsPage: React.FC = () => {
  const { clientId } = useParams<{ clientId: string }>();
  const navigate = useNavigate();
  const { isDark } = useAdminTheme();
  const { user } = useAdminAuth();
  const t = tone(isDark);

  const [products, setProducts] = useState<OutboundProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editProduct, setEditProduct] = useState<OutboundProduct | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    short_description: '',
    price: 0,
    currency: 'USD',
    category: '',
    status: 'ACTIVE',
    tags: '',
    search_keywords: '',
    brochure_pdf: '',
    features: '',
    benefits: '',
    images: '',
  });

  const fetchProducts = useCallback(async () => {
    if (!clientId) return;
    setLoading(true);
    try {
      const data = await listProducts(clientId);
      setProducts(data);
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Failed to load products');
    }
    setLoading(false);
  }, [clientId]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  // Escape closes the product dialog.
  useEffect(() => {
    if (!isModalOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setIsModalOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isModalOpen]);

  const handleOpenCreate = () => {
    setEditProduct(null);
    setFormData({
      name: '',
      description: '',
      short_description: '',
      price: 0,
      currency: 'USD',
      category: '',
      status: 'ACTIVE',
      tags: '',
      search_keywords: '',
      brochure_pdf: '',
      features: '',
      benefits: '',
      images: '',
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (p: OutboundProduct) => {
    setEditProduct(p);
    setFormData({
      name: p.name,
      description: p.description,
      short_description: p.short_description,
      price: p.price,
      currency: p.currency,
      category: p.category,
      status: p.status,
      tags: p.tags.join(', '),
      search_keywords: p.search_keywords.join(', '),
      brochure_pdf: p.brochure_pdf || '',
      features: p.features.join(', '),
      benefits: p.benefits.join(', '),
      images: p.images.join(', '),
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId) return;
    setError('');
    setSuccess('');

    const formattedPayload = {
      name: formData.name,
      description: formData.description,
      short_description: formData.short_description,
      price: Number(formData.price),
      currency: formData.currency,
      category: formData.category,
      status: formData.status as 'ACTIVE' | 'INACTIVE',
      tags: formData.tags.split(',').map(s => s.trim()).filter(Boolean),
      search_keywords: formData.search_keywords.split(',').map(s => s.trim()).filter(Boolean),
      brochure_pdf: formData.brochure_pdf.trim() || null,
      features: formData.features.split(',').map(s => s.trim()).filter(Boolean),
      benefits: formData.benefits.split(',').map(s => s.trim()).filter(Boolean),
      images: formData.images.split(',').map(s => s.trim()).filter(Boolean),
    };

    try {
      if (editProduct) {
        await updateProduct(clientId, editProduct.product_id, formattedPayload);
        setSuccess(`Product '${formattedPayload.name}' updated successfully!`);
      } else {
        await createProduct(clientId, formattedPayload);
        setSuccess(`Product '${formattedPayload.name}' added successfully!`);
      }
      setIsModalOpen(false);
      fetchProducts();
      setTimeout(() => setSuccess(''), 4000);
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Failed to save product');
    }
  };

  const handleDelete = async (productId: string, name: string) => {
    if (!clientId) return;
    if (!confirm(`Are you sure you want to delete '${name}'?`)) return;
    setError('');
    setSuccess('');
    try {
      await deleteProduct(clientId, productId);
      setSuccess(`Product '${name}' deleted successfully.`);
      fetchProducts();
      setTimeout(() => setSuccess(''), 4000);
    } catch (e: any) {
      setError(e?.response?.data?.detail || 'Failed to delete product');
    }
  };

  const goBack = () => {
    if (user?.role === 'client_admin') {
      navigate(`/${clientId}/dashboard`);
    } else {
      navigate(`/admin/clients/${clientId}`);
    }
  };

  const counts = useMemo(() => ({
    all: products.length,
    ACTIVE: products.filter((p) => p.status === 'ACTIVE').length,
    INACTIVE: products.filter((p) => p.status !== 'ACTIVE').length,
  }), [products]);

  const visibleProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (statusFilter === 'ACTIVE' && p.status !== 'ACTIVE') return false;
      if (statusFilter === 'INACTIVE' && p.status === 'ACTIVE') return false;
      if (!q) return true;
      return [p.name, p.category, p.short_description, ...(p.tags || [])].some((v) => (v || '').toLowerCase().includes(q));
    });
  }, [products, search, statusFilter]);

  const imageUrls = formData.images.split(',').map((u) => u.trim()).filter(Boolean);

  return (
    <AdminLayout>
      <PageContainer>
        <PageHeader
          isDark={isDark}
          eyebrow="Outbound · WhatsApp"
          badge={!loading ? <StatusPill isDark={isDark} tone="out">{products.length} total</StatusPill> : undefined}
          title={<>Product <Mark isDark={isDark}>catalog</Mark></>}
          description="Products the AI sales agent can recommend, quote prices for, and send photos and brochures of on WhatsApp."
          actions={
            <>
              <Button isDark={isDark} variant="secondary" onClick={goBack}>
                <ArrowLeft size={16} /> Back to client
              </Button>
              <Button isDark={isDark} variant="primary" onClick={handleOpenCreate}>
                <Plus size={16} /> New product
              </Button>
            </>
          }
        />

        <OutboundTabs />

        {success && <Notice isDark={isDark} kind="success">{success}</Notice>}
        {error && <Notice isDark={isDark} kind="error">{error}</Notice>}

        {loading ? (
          <div className={cn('flex items-center justify-center gap-2 py-20 text-sm font-semibold', t.muted)}>
            <Loader2 size={18} className="animate-spin" /> Loading products...
          </div>
        ) : products.length === 0 ? (
          <EmptyState
            isDark={isDark}
            icon={<Package size={20} />}
            title="No products yet"
            description="Add products so the outbound AI agent can recommend them, discuss pricing and share specifications during conversations."
            action={<Button isDark={isDark} variant="primary" onClick={handleOpenCreate}><Plus size={16} /> Create first product</Button>}
          />
        ) : (
          <>
            <Card isDark={isDark} className="p-3.5 flex-row flex-wrap items-center justify-between gap-3">
              <div role="tablist" aria-label="Filter by status" className="flex flex-wrap gap-2">
                <FilterChip isDark={isDark} selected={statusFilter === 'all'} onClick={() => setStatusFilter('all')} count={counts.all}>All</FilterChip>
                <FilterChip isDark={isDark} selected={statusFilter === 'ACTIVE'} onClick={() => setStatusFilter('ACTIVE')} count={counts.ACTIVE}>Active</FilterChip>
                <FilterChip isDark={isDark} selected={statusFilter === 'INACTIVE'} onClick={() => setStatusFilter('INACTIVE')} count={counts.INACTIVE}>Inactive</FilterChip>
              </div>
              <SearchField isDark={isDark} value={search} onChange={setSearch} label="Search products"
                placeholder="Search name, category or tag" className="w-full sm:w-[300px]" />
            </Card>

            {visibleProducts.length === 0 ? (
              <EmptyState isDark={isDark} title="No products match" description="Try a different search or status filter." />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {visibleProducts.map((p) => {
                  const photos = productPhotos(p);
                  return (
                    <article key={p.product_id} className={cn('rounded-2xl border overflow-hidden flex flex-col transition-colors',
                      t.card, isDark ? 'hover:border-neutral-600' : 'hover:border-[#D4D4D4]')}>
                      <ProductCover key={photos[0] || 'none'} isDark={isDark} url={photos[0]} name={p.name} extra={Math.max(photos.length - 1, 0)} />

                      <div className="p-[18px] flex flex-col gap-3 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex flex-col gap-1 min-w-0">
                            <h3 className={cn('m-0 text-[16px] font-extrabold tracking-[-0.01em] truncate', t.text)} title={p.name}>{p.name}</h3>
                            {p.category && <span className={cn('text-xs font-bold tracking-[0.06em] uppercase truncate', t.hint)}>{p.category}</span>}
                          </div>
                          <StatusPill isDark={isDark} tone={p.status === 'ACTIVE' ? 'green' : 'grey'} className="h-6 text-[11.5px]">
                            {p.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                          </StatusPill>
                        </div>

                        <p className={cn('m-0 text-sm leading-[1.5] line-clamp-2 min-h-[42px]', t.muted)}>
                          {p.short_description || p.description}
                        </p>

                        <div className={cn('mt-auto pt-3 border-t flex items-center justify-between gap-3', t.border)}>
                          <div className="flex flex-col gap-1 min-w-0">
                            <span className={cn('text-[20px] font-extrabold tracking-[-0.02em] leading-none', t.text)}>
                              {p.currency} {Number(p.price).toLocaleString()}
                            </span>
                            {p.brochure_pdf && (
                              <span className={cn('inline-flex items-center gap-1 text-[11.5px] font-semibold', t.hint)}>
                                <FileText size={12} aria-hidden="true" /> Brochure attached
                              </span>
                            )}
                          </div>
                          <div className="flex gap-2">
                            <IconButton isDark={isDark} label={`Edit ${p.name}`} size={36} onClick={() => handleOpenEdit(p)}>
                              <Edit2 size={15} />
                            </IconButton>
                            <IconButton isDark={isDark} label={`Delete ${p.name}`} size={36} onClick={() => handleDelete(p.product_id, p.name)}
                              className={isDark ? 'hover:bg-red-500/10 hover:text-red-300' : 'hover:bg-[#FEE2E2] hover:text-[#B91C1C]'}>
                              <Trash2 size={15} />
                            </IconButton>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </PageContainer>

      {/* Create / edit dialog */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm font-jakarta"
          role="dialog" aria-modal="true" aria-labelledby="product-dialog-title">
          <div className={cn('w-full max-w-3xl max-h-[calc(100vh-24px)] rounded-2xl border shadow-2xl flex flex-col overflow-hidden', t.card)}>
            <div className={cn('flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b', t.border)}>
              <div className="flex items-start gap-3 min-w-0">
                <span className={cn('w-11 h-11 flex-none rounded-xl flex items-center justify-center', isDark ? 'bg-white text-black' : 'bg-[#111111] text-white')}>
                  <Package size={20} />
                </span>
                <div className="flex flex-col gap-1 min-w-0 pt-0.5">
                  <h2 id="product-dialog-title" className={cn('m-0 text-[18px] font-extrabold tracking-[-0.02em] truncate', t.text)}>
                    {editProduct ? `Edit product: ${editProduct.name}` : 'New product'}
                  </h2>
                  <p className={cn('m-0 text-[13px]', t.hint)}>The AI uses these details when customers ask about this product.</p>
                </div>
              </div>
              <IconButton isDark={isDark} label="Close" size={36} onClick={() => setIsModalOpen(false)}
                className={cn('border-transparent bg-transparent', isDark ? 'hover:bg-neutral-800' : 'hover:bg-[#F2F2F2]')}>
                <X size={18} />
              </IconButton>
            </div>

            <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0">
              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 flex flex-col gap-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Field isDark={isDark} label="Product name" htmlFor="prod-name" required>
                    <Input id="prod-name" isDark={isDark} type="text" required value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder="e.g. LeadEngine Enterprise CRM" />
                  </Field>
                  <Field isDark={isDark} label="Category" htmlFor="prod-category" required>
                    <Input id="prod-category" isDark={isDark} type="text" required value={formData.category}
                      onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                      placeholder="e.g. Software, Services, Automation" />
                  </Field>
                  <Field isDark={isDark} label="Price" htmlFor="prod-price" required>
                    <Input id="prod-price" isDark={isDark} type="number" required min={0} value={formData.price}
                      onChange={(e) => setFormData({ ...formData, price: Number(e.target.value) })} />
                  </Field>
                  <Field isDark={isDark} label="Currency" htmlFor="prod-currency" required>
                    <Input id="prod-currency" isDark={isDark} type="text" required value={formData.currency}
                      onChange={(e) => setFormData({ ...formData, currency: e.target.value })} />
                  </Field>
                </div>

                <Field isDark={isDark} label="Short description" htmlFor="prod-short" required>
                  <Input id="prod-short" isDark={isDark} type="text" required value={formData.short_description}
                    onChange={(e) => setFormData({ ...formData, short_description: e.target.value })}
                    placeholder="One-sentence summary shown to the agent" />
                </Field>

                <Field isDark={isDark} label="Full description" htmlFor="prod-desc" required>
                  <Textarea id="prod-desc" isDark={isDark} rows={3} required value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Complete specification details..." className="resize-none" />
                </Field>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Field isDark={isDark} label="Features" hint="Comma-separated" htmlFor="prod-features">
                    <Input id="prod-features" isDark={isDark} type="text" value={formData.features}
                      onChange={(e) => setFormData({ ...formData, features: e.target.value })}
                      placeholder="Auto dialer, Analytics, Lead Capture" />
                  </Field>
                  <Field isDark={isDark} label="Benefits" hint="Comma-separated" htmlFor="prod-benefits">
                    <Input id="prod-benefits" isDark={isDark} type="text" value={formData.benefits}
                      onChange={(e) => setFormData({ ...formData, benefits: e.target.value })}
                      placeholder="Save 20 hours/week, 2x Conversion" />
                  </Field>
                  <Field isDark={isDark} label="Tags / keywords" hint="Comma-separated" htmlFor="prod-tags">
                    <Input id="prod-tags" isDark={isDark} type="text" value={formData.tags}
                      onChange={(e) => setFormData({ ...formData, tags: e.target.value })}
                      placeholder="crm, outbound, automation" />
                  </Field>
                  <Field isDark={isDark} label="Status" htmlFor="prod-status">
                    <Select id="prod-status" isDark={isDark} value={formData.status} className="w-full h-[46px]"
                      onChange={(e) => setFormData({ ...formData, status: e.target.value })}>
                      <option value="ACTIVE">Active</option>
                      <option value="INACTIVE">Inactive</option>
                    </Select>
                  </Field>
                </div>

                <Field isDark={isDark} label="Brochure PDF link" optional htmlFor="prod-brochure"
                  hint="Sent to customers as a PDF on WhatsApp when they ask for a brochure. Must be a public link that opens the PDF directly (max 100 MB).">
                  <Input id="prod-brochure" isDark={isDark} type="url" value={formData.brochure_pdf}
                    onChange={(e) => setFormData({ ...formData, brochure_pdf: e.target.value })}
                    placeholder="https://example.com/brochures/crm.pdf" />
                </Field>

                <Field isDark={isDark} label="Photo links" optional htmlFor="prod-images"
                  hint={'Comma-separated URLs. The first photo is the cover. Sent as real photos on WhatsApp when a customer asks for pictures (up to 3 per request). Use public, direct JPG/PNG links (max 5 MB each); Google Drive "share" pages won\'t work.'}>
                  <Input id="prod-images" isDark={isDark} type="text" value={formData.images}
                    onChange={(e) => setFormData({ ...formData, images: e.target.value })}
                    placeholder="https://example.com/img1.jpg, https://example.com/img2.png" />
                </Field>
                {imageUrls.length > 0 && (
                  <div className="flex flex-col gap-2 -mt-2">
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {imageUrls.slice(0, 6).map((url, i) => (
                        <div key={url} className={cn('relative aspect-square rounded-[10px] overflow-hidden border', t.border, t.subtle)}>
                          <img src={url} alt="" className="w-full h-full object-cover"
                            onError={(e) => { (e.currentTarget as HTMLImageElement).style.opacity = '0.25'; (e.currentTarget as HTMLImageElement).title = 'Image could not be loaded - WhatsApp will fail to send it'; }} />
                          {i === 0 && (
                            <span className={cn('absolute top-1.5 left-1.5 h-5 px-1.5 rounded-full text-[10px] font-extrabold uppercase tracking-[0.06em] flex items-center',
                              isDark ? 'bg-white text-black' : 'bg-[#0A0A0A] text-white')}>Cover</span>
                          )}
                        </div>
                      ))}
                    </div>
                    <Hint isDark={isDark}>Faded thumbnails could not be loaded, so WhatsApp will not be able to send them either.</Hint>
                  </div>
                )}
              </div>

              <div className={cn('flex justify-end gap-3 px-5 sm:px-6 py-4 border-t', t.border)}>
                <Button isDark={isDark} variant="secondary" onClick={() => setIsModalOpen(false)}>Cancel</Button>
                <Button isDark={isDark} variant="primary" type="submit">Save product</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
};
