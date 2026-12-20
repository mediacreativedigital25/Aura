import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { TenantRecord, TenantStatus } from '../../types/mua';
import { buildAuthHeaders } from '../../lib/authSession';
import {
  Building2,
  CheckCircle2,
  ExternalLink,
  Globe,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  X,
  ArrowRightLeft,
  Copy,
  Check,
  Info,
} from 'lucide-react';

interface TenantManagementPanelProps {
  authToken: string;
  activeTenantId: string;
  onSwitchTenant: (tenantId: string) => void | Promise<void>;
  onTenantsChanged?: (tenants: TenantRecord[]) => void;
}

function slugifyStudioName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

function normalizeTenantCodeInput(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

function suggestNextTenantCode(existing: TenantRecord[]): string {
  const used = new Set<string>(['01']);
  for (const t of existing) {
    if (t.tenantCode) used.add(t.tenantCode.trim().toUpperCase());
  }
  let n = 2;
  while (used.has(String(n).padStart(2, '0'))) {
    n += 1;
  }
  return String(n).padStart(2, '0');
}

export const TenantManagementPanel: React.FC<TenantManagementPanelProps> = ({
  authToken,
  activeTenantId,
  onSwitchTenant,
  onTenantsChanged,
}) => {
  const [tenants, setTenants] = useState<TenantRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TenantStatus>('all');
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTenant, setEditingTenant] = useState<TenantRecord | null>(null);
  const [formName, setFormName] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [formTenantCode, setFormTenantCode] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [formDomainsText, setFormDomainsText] = useState('');
  const [formPrimaryDomain, setFormPrimaryDomain] = useState('');
  const [formPlan, setFormPlan] = useState<'starter' | 'pro' | 'enterprise'>('pro');
  const [formStatus, setFormStatus] = useState<TenantStatus>('active');
  const [formOwnerEmail, setFormOwnerEmail] = useState('');
  const [formNotes, setFormNotes] = useState('');
  // Optional initial Owner account on create
  const [formOwnerName, setFormOwnerName] = useState('');
  const [formOwnerUsername, setFormOwnerUsername] = useState('');
  const [formOwnerPassword, setFormOwnerPassword] = useState('');
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<TenantRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadTenants = useCallback(async () => {
    if (!authToken) return;
    setIsLoading(true);
    try {
      const res = await fetch('/api/tenants', {
        credentials: 'same-origin',
        headers: buildAuthHeaders({}, authToken),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({
          type: 'err',
          text: String(data?.error || 'Gagal memuat daftar tenant studio.'),
        });
        return;
      }
      const list = Array.isArray(data?.tenants) ? (data.tenants as TenantRecord[]) : [];
      setTenants(list);
      onTenantsChanged?.(list);
    } catch {
      setBanner({
        type: 'err',
        text: 'Gagal menghubungi server untuk memuat daftar tenant.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [authToken, onTenantsChanged]);

  useEffect(() => {
    loadTenants();
  }, [loadTenants]);

  const filteredTenants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenants.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      const inName = t.name.toLowerCase().includes(q);
      const inSlug = t.slug.toLowerCase().includes(q);
      const inCode = (t.tenantCode || '').toLowerCase().includes(q);
      const inOwner = (t.ownerEmail || '').toLowerCase().includes(q);
      const inDomain =
        (t.primaryDomain || '').toLowerCase().includes(q) ||
        t.domains.some((d) => d.toLowerCase().includes(q));
      return inName || inSlug || inCode || inOwner || inDomain;
    });
  }, [tenants, search, statusFilter]);

  const openCreateModal = () => {
    setEditingTenant(null);
    setFormName('');
    setFormSlug('');
    setFormTenantCode(suggestNextTenantCode(tenants));
    setSlugTouched(false);
    setFormDomainsText('');
    setFormPrimaryDomain('');
    setFormPlan('pro');
    setFormStatus('active');
    setFormOwnerEmail('');
    setFormNotes('');
    setFormOwnerName('');
    setFormOwnerUsername('');
    setFormOwnerPassword('');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (t: TenantRecord) => {
    setEditingTenant(t);
    setFormName(t.name);
    setFormSlug(t.slug);
    setFormTenantCode(t.tenantCode || (t.id === 'default' ? '01' : ''));
    setSlugTouched(true);
    setFormDomainsText(t.domains.join('\n'));
    setFormPrimaryDomain(t.primaryDomain || '');
    setFormPlan(
      t.plan === 'starter' || t.plan === 'enterprise' ? t.plan : 'pro'
    );
    setFormStatus(t.status || 'active');
    setFormOwnerEmail(t.ownerEmail || '');
    setFormNotes(t.notes || '');
    setFormOwnerName('');
    setFormOwnerUsername('');
    setFormOwnerPassword('');
    setFormError('');
    setModalOpen(true);
  };

  const handleSaveTenant = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setBanner(null);

    const parsedDomains = formDomainsText
      .split(/[\n,]+/)
      .map((d) => d.trim().toLowerCase())
      .filter(Boolean);

    if (!formName.trim()) {
      setFormError('Nama studio wajib diisi.');
      return;
    }

    const cleanSlug = slugifyStudioName(formSlug || formName);
    if (!cleanSlug) {
      setFormError('Slug studio tidak valid. Gunakan huruf kecil, angka, atau tanda hubung.');
      return;
    }

    const cleanCodeRaw = normalizeTenantCodeInput(formTenantCode);
    const cleanCode =
      /^\d$/.test(cleanCodeRaw) ? `0${cleanCodeRaw}` : cleanCodeRaw;
    if (!cleanCode || !/^[A-Z0-9]{2,6}$/.test(cleanCode)) {
      setFormError('Kode tenant harus 2-6 karakter angka atau huruf (contoh: 01, 02).');
      return;
    }

    if (!editingTenant && formOwnerUsername.trim() && !formOwnerEmail.trim()) {
      setFormError('Email Owner wajib diisi jika ingin membuat akun Owner awal sekaligus.');
      return;
    }

    setIsSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: formName.trim(),
        slug: cleanSlug,
        tenantCode: cleanCode,
        domains: parsedDomains,
        primaryDomain: formPrimaryDomain.trim().toLowerCase(),
        plan: formPlan,
        status: formStatus,
        ownerEmail: formOwnerEmail.trim().toLowerCase(),
        notes: formNotes.trim(),
      };

      if (!editingTenant && formOwnerUsername.trim() && formOwnerPassword.trim()) {
        payload.ownerName = formOwnerName.trim() || `${formName.trim()} Owner`;
        payload.ownerUsername = formOwnerUsername.trim().toLowerCase();
        payload.ownerPassword = formOwnerPassword;
      }

      const url = editingTenant
        ? `/api/tenants/${encodeURIComponent(editingTenant.id)}`
        : '/api/tenants';
      const method = editingTenant ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(String(data?.error || 'Gagal menyimpan data studio tenant.'));
        return;
      }

      setModalOpen(false);
      setBanner({
        type: 'ok',
        text: editingTenant
          ? `Studio "${formName.trim()}" berhasil diperbarui.`
          : `Studio "${formName.trim()}" (${cleanSlug}) berhasil dibuat.`,
      });
      await loadTenants();
    } catch {
      setFormError('Gagal menghubungi server saat menyimpan studio.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleteTarget.id === 'default') return;
    setIsDeleting(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/tenants/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: buildAuthHeaders({}, authToken),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({
          type: 'err',
          text: String(data?.error || 'Gagal menghapus tenant studio.'),
        });
        return;
      }
      if (activeTenantId === deleteTarget.id) {
        await onSwitchTenant('default');
      }
      setDeleteTarget(null);
      setBanner({
        type: 'ok',
        text: `Studio "${deleteTarget.name}" dan data terkait telah dihapus.`,
      });
      await loadTenants();
    } catch {
      setBanner({
        type: 'err',
        text: 'Gagal menghubungi server saat menghapus tenant.',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const getTenantPreviewUrl = (t: TenantRecord): string => {
    if (typeof window === 'undefined') return `/?tenant=${t.slug}`;
    if (t.primaryDomain) {
      return `https://${t.primaryDomain}`;
    }
    return t.slug === 'default'
      ? `${window.location.origin}/`
      : `${window.location.origin}/?tenant=${encodeURIComponent(t.slug)}`;
  };

  const handleCopyPreviewLink = (t: TenantRecord) => {
    const url = getTenantPreviewUrl(t);
    navigator.clipboard.writeText(url);
    setCopiedSlug(t.slug);
    setTimeout(() => setCopiedSlug(null), 2000);
  };

  return (
    <div className="max-w-6xl space-y-5">
      {/* Header & Summary */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[#262626] font-sans text-base font-semibold tracking-tight">
            <Layers className="w-4 h-4 text-[#1677FF]" />
            <span>Manajemen Tenant Studio &amp; Multi-Domain</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            Kelola isolasi database per studio MUA, binding custom domain/subdomain, status langganan, dan perpindahan konteks kerja Super Admin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadTenants}
            disabled={isLoading}
            className="h-9 px-3 text-xs text-[#595959] hover:text-[#1677FF] bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Muat Ulang</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="h-9 px-4 text-xs font-medium text-white bg-[#1677FF] hover:bg-[#0958D9] rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Studio Tenant</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            banner.type === 'ok'
              ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#237804]'
              : 'bg-[#FFF1F0] border-[#FFA39E] text-[#A8071A]'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-[#389E0D] shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-[#CF1322] shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="opacity-70 hover:opacity-100"
            aria-label="Tutup notifikasi"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 text-[#8C8C8C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama studio, slug, domain, atau email owner..."
            className="w-full h-9 pl-9 pr-3 text-xs border border-[#E6EBF1] rounded-lg bg-[#FAFAFA] focus:bg-white focus:outline-none focus:border-[#1677FF] text-slate-800"
          />
        </div>

        <div className="flex items-center gap-2 text-xs">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | TenantStatus)}
            className="h-9 px-3 border border-[#E6EBF1] rounded-lg bg-white text-slate-700 text-xs focus:outline-none focus:border-[#1677FF]"
            aria-label="Filter Status Tenant"
          >
            <option value="all">Semua Status ({tenants.length})</option>
            <option value="active">Aktif</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>
      </div>

      {/* Tenant Directory Table */}
      <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px] text-slate-800">
            <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-[#595959] font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="p-3.5">Studio &amp; Identitas</th>
                <th className="p-3.5">Domain &amp; URL Akses</th>
                <th className="p-3.5">Paket &amp; Status</th>
                <th className="p-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F0F0]">
              {filteredTenants.map((t) => {
                const isActiveContext = activeTenantId === t.id;
                const previewUrl = getTenantPreviewUrl(t);
                return (
                  <tr
                    key={t.id}
                    className={`transition-colors ${
                      isActiveContext ? 'bg-[#F0F7FF]/60' : 'hover:bg-[#FAFAFA]'
                    }`}
                  >
                    <td className="p-3.5 align-top">
                      <div className="flex flex-wrap items-center gap-2">
                        <Building2 className="w-4 h-4 text-[#1677FF] shrink-0" />
                        <span className="font-semibold text-[#262626]">{t.name}</span>
                        <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF]">
                          Kode {t.tenantCode || '01'}
                        </span>
                        {t.id === 'default' && (
                          <span className="text-[10px] font-medium text-[#8C8C8C]">
                            · Studio Utama
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#8C8C8C]">
                        <span className="font-mono text-slate-700">?tenant={t.slug}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-slate-500">
                          SO{t.tenantCode || '01'}...
                        </span>
                        {t.ownerEmail && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{t.ownerEmail}</span>
                          </>
                        )}
                      </div>
                      {t.notes && (
                        <p className="mt-1 text-[11px] text-slate-500 line-clamp-1">{t.notes}</p>
                      )}
                    </td>

                    <td className="p-3.5 align-top">
                      <div className="space-y-1 text-xs">
                        {t.primaryDomain ? (
                          <div className="inline-flex items-center gap-1.5 font-medium text-[#262626]">
                            <Globe className="w-3.5 h-3.5 text-[#389E0D] shrink-0" />
                            <span>{t.primaryDomain}</span>
                          </div>
                        ) : (
                          <span className="text-[11px] text-[#8C8C8C]">
                            Belum ada domain kustom
                          </span>
                        )}
                        {t.domains.filter((d) => d !== t.primaryDomain).length > 0 && (
                          <div className="text-[11px] text-slate-500">
                            Alias:{' '}
                            {t.domains.filter((d) => d !== t.primaryDomain).join(', ')}
                          </div>
                        )}
                        <div className="flex items-center gap-2 pt-0.5 text-[11px]">
                          <a
                            href={previewUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[#1677FF] hover:underline"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Buka Halaman</span>
                          </a>
                          <span className="text-[#D9D9D9]" aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => handleCopyPreviewLink(t)}
                            className="inline-flex items-center gap-1 text-slate-600 hover:text-[#1677FF]"
                          >
                            {copiedSlug === t.slug ? (
                              <>
                                <Check className="w-3 h-3 text-[#389E0D]" />
                                <span className="text-[#389E0D]">Tersalin</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Salin URL</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </td>

                    <td className="p-3.5 align-top">
                      <div className="space-y-1 text-xs">
                        <div className="font-semibold text-[#262626] uppercase tracking-wide text-[11px]">
                          Paket {t.plan || 'pro'}
                        </div>
                        <div className="inline-flex items-center gap-1 font-medium text-[11px]">
                          {t.status === 'active' ? (
                            <span className="text-[#389E0D] inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Aktif</span>
                            </span>
                          ) : (
                            <span className="text-[#CF1322] inline-flex items-center gap-1">
                              <ShieldAlert className="w-3.5 h-3.5" />
                              <span>Suspended</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="p-3.5 align-top text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSwitchTenant(t.id)}
                          disabled={isActiveContext}
                          className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                            isActiveContext
                              ? 'bg-[#F6FFED] text-[#389E0D] border border-[#B7EB8F] cursor-default'
                              : 'bg-[#E6F4FF] hover:bg-[#BAE0FF] text-[#1677FF] border border-[#91CAFF]'
                          }`}
                        >
                          <ArrowRightLeft className="w-3 h-3" />
                          <span>{isActiveContext ? 'Sedang Aktif' : 'Kelola Studio Ini'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(t)}
                          className="h-8 px-2.5 text-xs text-slate-700 bg-[#F5F5F5] hover:bg-[#E6EBF1] rounded-lg inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                          title="Edit tenant & domain"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        {t.id !== 'default' && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(t)}
                            className="h-8 w-8 text-[#8C8C8C] hover:text-[#CF1322] hover:bg-[#FFF1F0] rounded-lg inline-flex items-center justify-center transition-colors"
                            title="Hapus tenant"
                            aria-label={`Hapus ${t.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredTenants.length === 0 && !isLoading && (
                <tr>
                  <td colSpan={4} className="p-8 text-center text-xs text-[#8C8C8C]">
                    Tidak ada studio tenant yang cocok dengan pencarian Anda.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Multi-Domain Routing & DNS Guide */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-2.5 text-xs text-slate-600">
        <div className="flex items-center gap-2 text-[#262626] font-semibold text-sm">
          <Info className="w-4 h-4 text-[#1677FF]" />
          <span>Panduan Menghubungkan Custom Domain &amp; Subdomain Studio</span>
        </div>
        <ol className="list-decimal list-inside space-y-1 leading-relaxed text-[11px]">
          <li>
            Tambahkan domain kustom studio (mis. <code className="font-mono text-slate-800">riaspengantin-a.com</code> atau <code className="font-mono text-slate-800">studioa.domainanda.com</code>) ke daftar domain tenant di atas.
          </li>
          <li>
            Pada DNS provider / Cloudflare pemilik studio, arahkan record <strong className="text-slate-800">CNAME</strong> ke domain deployment utama aplikasi dan aktifkan Custom Hostname / Custom Domain di Cloudflare Pages.
          </li>
          <li>
            Untuk pengujian instan tanpa DNS, gunakan parameter query <code className="font-mono text-slate-800">?tenant=&lt;slug&gt;</code> atau ganti studio aktif langsung dari header dashboard Super Admin.
          </li>
        </ol>
      </div>

      {/* Create / Edit Tenant Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl max-w-xl w-full shadow-2xl border border-[#E6EBF1] overflow-hidden text-xs my-auto">
            <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#1677FF]" />
                <h4 className="font-sans text-base font-semibold tracking-tight text-[#262626]">
                  {editingTenant ? `Edit Studio: ${editingTenant.name}` : 'Tambah Studio Tenant Baru'}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] transition-colors shrink-0"
                aria-label="Tutup modal tenant"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTenant} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-[#FFF1F0] border border-[#FFA39E] text-[#CF1322] flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Nama Studio MUA *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Kirana Bridal Studio"
                    value={formName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormName(val);
                      if (!editingTenant && !slugTouched) {
                        setFormSlug(slugifyStudioName(val));
                      }
                    }}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none focus:border-[#1677FF]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Slug Unik (Subdomain / Query) *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={editingTenant?.id === 'default'}
                    placeholder="kirana-bridal"
                    value={formSlug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setFormSlug(slugifyStudioName(e.target.value));
                    }}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-mono disabled:bg-[#F5F5F5] disabled:text-[#8C8C8C] focus:outline-none focus:border-[#1677FF]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Kode Tenant (Prefix Nomor Dokumen) *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    placeholder="01 / 02"
                    value={formTenantCode}
                    onChange={(e) => setFormTenantCode(normalizeTenantCodeInput(e.target.value))}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-mono uppercase focus:outline-none focus:border-[#1677FF]"
                  />
                  <p className="mt-1 text-[11px] text-[#8C8C8C]">
                    Format nomor otomatis:{' '}
                    <span className="font-mono font-semibold text-[#1677FF]">
                      SO{(/^\d$/.test(formTenantCode) ? `0${formTenantCode}` : formTenantCode) || '01'}2026120001
                    </span>
                    {' · '}
                    <span className="font-mono text-slate-600">
                      BL{(/^\d$/.test(formTenantCode) ? `0${formTenantCode}` : formTenantCode) || '01'}...
                    </span>
                    {' · '}
                    <span className="font-mono text-slate-600">
                      IN{(/^\d$/.test(formTenantCode) ? `0${formTenantCode}` : formTenantCode) || '01'}...
                    </span>
                  </p>
                </div>

                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Domain Utama (Primary Domain)
                  </label>
                  <input
                    type="text"
                    placeholder="kiranabridal.com"
                    value={formPrimaryDomain}
                    onChange={(e) => setFormPrimaryDomain(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-mono focus:outline-none focus:border-[#1677FF]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Email Owner Studio
                  </label>
                  <input
                    type="email"
                    placeholder="owner@kiranabridal.com"
                    value={formOwnerEmail}
                    onChange={(e) => setFormOwnerEmail(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none focus:border-[#1677FF]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Paket SaaS</label>
                  <select
                    value={formPlan}
                    onChange={(e) =>
                      setFormPlan(e.target.value as 'starter' | 'pro' | 'enterprise')
                    }
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] bg-white focus:outline-none focus:border-[#1677FF]"
                  >
                    <option value="starter">Starter</option>
                    <option value="pro">Pro</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Status Studio</label>
                  <select
                    value={formStatus}
                    disabled={editingTenant?.id === 'default'}
                    onChange={(e) => setFormStatus(e.target.value as TenantStatus)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] bg-white disabled:bg-[#F5F5F5] focus:outline-none focus:border-[#1677FF]"
                  >
                    <option value="active">Aktif</option>
                    <option value="suspended">Suspended (Nonaktif Sementara)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#595959] mb-1">
                  Daftar Domain &amp; Subdomain Terhubung (1 domain per baris atau pisah koma)
                </label>
                <textarea
                  rows={2}
                  placeholder={'kiranabridal.com\nwww.kiranabridal.com\nkirana.platformanda.com'}
                  value={formDomainsText}
                  onChange={(e) => setFormDomainsText(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-mono focus:outline-none focus:border-[#1677FF]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#595959] mb-1">Catatan Internal</label>
                <input
                  type="text"
                  placeholder="Catatan kontrak, jatuh tempo langganan, atau PIC studio..."
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none focus:border-[#1677FF]"
                />
              </div>

              {!editingTenant && (
                <div className="p-3.5 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1] space-y-3">
                  <div className="font-semibold text-[#262626]">
                    Buat Akun Owner Studio Sekaligus (Opsional)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="text"
                      placeholder="Nama Owner"
                      value={formOwnerName}
                      onChange={(e) => setFormOwnerName(e.target.value)}
                      className="px-3 py-2 border border-[#E6EBF1] rounded-lg bg-white text-[#262626] focus:outline-none focus:border-[#1677FF]"
                    />
                    <input
                      type="text"
                      placeholder="Username Owner"
                      value={formOwnerUsername}
                      onChange={(e) => setFormOwnerUsername(e.target.value)}
                      className="px-3 py-2 border border-[#E6EBF1] rounded-lg bg-white text-[#262626] focus:outline-none focus:border-[#1677FF]"
                    />
                    <input
                      type="password"
                      placeholder="Password Owner (min 6)"
                      minLength={6}
                      value={formOwnerPassword}
                      onChange={(e) => setFormOwnerPassword(e.target.value)}
                      className="px-3 py-2 border border-[#E6EBF1] rounded-lg bg-white text-[#262626] focus:outline-none focus:border-[#1677FF]"
                    />
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-[#F0F0F0] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg font-medium transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] disabled:opacity-60 text-white rounded-lg font-medium transition-colors"
                >
                  {isSaving
                    ? 'Menyimpan...'
                    : editingTenant
                    ? 'Simpan Perubahan Studio'
                    : 'Buat Studio Tenant'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full shadow-2xl border border-[#E6EBF1] p-6 space-y-4 text-xs">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#FFF1F0] border border-[#FFA39E] text-[#CF1322] flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-semibold text-[#262626]">
                  Hapus Studio Tenant &quot;{deleteTarget.name}&quot;?
                </h4>
                <p className="text-slate-600 leading-relaxed">
                  Seluruh data pesanan, paket, transaksi kas, portofolio, dan akun tim milik tenant{' '}
                  <span className="font-mono text-slate-800">{deleteTarget.slug}</span> akan ikut terhapus secara permanen.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 border border-[#D9D9D9] rounded-lg text-[#595959] hover:bg-[#F5F5F5] font-medium"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="px-3.5 py-2 bg-[#CF1322] hover:bg-[#A8071A] disabled:opacity-60 text-white rounded-lg font-medium"
              >
                {isDeleting ? 'Menghapus...' : 'Ya, Hapus Studio'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
