import React, { useState, useEffect, useCallback } from 'react';
import { TenantRecord } from '../../types/mua';
import { buildAuthHeaders } from '../../lib/authSession';
import {
  CreditCard,
  RefreshCw,
  ShieldAlert,
  CheckCircle2,
  Calendar,
  Building2,
  DollarSign,
  Search,
  X,
  Pencil,
  Check,
} from 'lucide-react';

interface PlatformSubscriptionPanelProps {
  authToken: string;
}

const PLAN_PRICING: Record<string, number> = {
  starter: 150000,
  pro: 350000,
  enterprise: 750000,
};

export const PlatformSubscriptionPanel: React.FC<PlatformSubscriptionPanelProps> = ({ authToken }) => {
  const [tenants, setTenants] = useState<TenantRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [planFilter, setPlanFilter] = useState<string>('all');
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Edit subscription modal
  const [modalTenant, setModalTenant] = useState<TenantRecord | null>(null);
  const [editPlan, setEditPlan] = useState<string>('pro');
  const [editStatus, setEditStatus] = useState<'active' | 'suspended'>('active');
  const [editExpiresAt, setEditExpiresAt] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);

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
        setBanner({ type: 'err', text: String(data?.error || 'Gagal memuat data langganan tenant.') });
        return;
      }
      setTenants(Array.isArray(data?.tenants) ? (data.tenants as TenantRecord[]) : []);
    } catch {
      setBanner({ type: 'err', text: 'Gagal menghubungi server untuk memuat langganan.' });
    } finally {
      setIsLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    loadTenants();
  }, [loadTenants]);

  const filteredTenants = tenants.filter((t) => {
    if (planFilter !== 'all' && t.plan !== planFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return t.name.toLowerCase().includes(q) || t.slug.toLowerCase().includes(q) || (t.ownerEmail || '').toLowerCase().includes(q);
  });

  const totalMonthlyRevenue = tenants.reduce((sum, t) => {
    if (t.status !== 'active') return sum;
    const rate = PLAN_PRICING[t.plan] || PLAN_PRICING['pro'];
    return sum + rate;
  }, 0);

  const openEditModal = (t: TenantRecord) => {
    setModalTenant(t);
    setEditPlan(t.plan || 'pro');
    setEditStatus(t.status || 'active');
    setEditExpiresAt(t.subscriptionExpiresAt ? t.subscriptionExpiresAt.split('T')[0] : '2027-12-31');
  };

  const handleSaveSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalTenant) return;
    setIsSaving(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/tenants/${encodeURIComponent(modalTenant.id)}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
        body: JSON.stringify({
          plan: editPlan,
          status: editStatus,
          subscriptionExpiresAt: editExpiresAt ? new Date(editExpiresAt).toISOString() : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: 'err', text: String(data?.error || 'Gagal memperbarui langganan studio.') });
        return;
      }
      setModalTenant(null);
      setBanner({ type: 'ok', text: `Langganan studio "${modalTenant.name}" berhasil diperbarui.` });
      await loadTenants();
    } catch {
      setBanner({ type: 'err', text: 'Terjadi kesalahan jaringan saat menyimpan langganan.' });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-6xl space-y-5">
      {/* Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-xs space-y-1">
          <div className="text-xs text-slate-500 font-medium">Total Studio Aktif</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums">
            {tenants.filter((t) => t.status === 'active').length}
          </div>
          <div className="text-[11px] text-[#389E0D]">Semua tenant operasional normal</div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-xs space-y-1">
          <div className="text-xs text-slate-500 font-medium">Estimasi Pendapatan Bulanan (MRR)</div>
          <div className="text-2xl font-bold text-[#1677FF] tabular-nums">
            Rp {totalMonthlyRevenue.toLocaleString('id-ID')}
          </div>
          <div className="text-[11px] text-slate-500">Berdasarkan paket SaaS aktif</div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-xs space-y-1">
          <div className="text-xs text-slate-500 font-medium">Studio Berlangganan Enterprise</div>
          <div className="text-2xl font-bold text-slate-900 tabular-nums">
            {tenants.filter((t) => t.plan === 'enterprise').length}
          </div>
          <div className="text-[11px] text-[#D48806]">Prioritas dukungan penuh</div>
        </div>
      </div>

      {/* Header & Controls */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-slate-900 font-semibold text-base">
            <CreditCard className="w-4 h-4 text-[#1677FF]" />
            <span>Manajemen Langganan &amp; Billing Platform</span>
          </div>
          <p className="text-xs text-slate-600">
            Kelola tier paket langganan (Starter, Pro, Enterprise), masa aktif, dan status tagihan tiap studio MUA.
          </p>
        </div>

        <button
          type="button"
          onClick={loadTenants}
          disabled={isLoading}
          className="h-9 px-3.5 text-xs text-slate-700 bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg inline-flex items-center gap-1.5 transition-colors shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Muat Ulang</span>
        </button>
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
          <button type="button" onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search & Filter */}
      <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari studio berdasarkan nama atau email owner..."
            className="w-full h-9 pl-9 pr-3 text-xs border border-[#E6EBF1] rounded-lg bg-[#FAFAFA] focus:bg-white focus:outline-none focus:border-[#1677FF] text-slate-800"
          />
        </div>

        <div className="flex items-center gap-2 text-xs">
          <select
            value={planFilter}
            onChange={(e) => setPlanFilter(e.target.value)}
            className="h-9 px-3 border border-[#E6EBF1] rounded-lg bg-white text-slate-700 text-xs focus:outline-none focus:border-[#1677FF]"
            aria-label="Filter Paket Langganan"
          >
            <option value="all">Semua Paket ({tenants.length})</option>
            <option value="starter">Starter (Rp 150rb/bln)</option>
            <option value="pro">Pro (Rp 350rb/bln)</option>
            <option value="enterprise">Enterprise (Rp 750rb/bln)</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px] text-slate-800">
            <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-slate-500 font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="p-3.5">Studio &amp; Owner</th>
                <th className="p-3.5">Paket SaaS</th>
                <th className="p-3.5">Biaya / Bulan</th>
                <th className="p-3.5">Status &amp; Masa Aktif</th>
                <th className="p-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F0F0]">
              {filteredTenants.map((t) => {
                const monthlyRate = PLAN_PRICING[t.plan] || PLAN_PRICING['pro'];
                return (
                  <tr key={t.id} className="hover:bg-[#FAFAFA] transition-colors">
                    <td className="p-3.5">
                      <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <Building2 className="w-4 h-4 text-[#1677FF] shrink-0" />
                        <span>{t.name}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        slug: {t.slug} {t.ownerEmail ? `· ${t.ownerEmail}` : ''}
                      </div>
                    </td>
                    <td className="p-3.5">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded text-[11px] font-semibold uppercase ${
                          t.plan === 'enterprise'
                            ? 'bg-purple-50 text-purple-700 border border-purple-200'
                            : t.plan === 'starter'
                            ? 'bg-slate-100 text-slate-700 border border-slate-200'
                            : 'bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF]'
                        }`}
                      >
                        {t.plan || 'pro'}
                      </span>
                    </td>
                    <td className="p-3.5 font-mono tabular-nums text-slate-800 font-medium">
                      Rp {monthlyRate.toLocaleString('id-ID')}
                    </td>
                    <td className="p-3.5">
                      <div className="space-y-1">
                        <div>
                          {t.status === 'active' ? (
                            <span className="text-[#389E0D] text-[11px] font-medium inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Aktif</span>
                            </span>
                          ) : (
                            <span className="text-[#CF1322] text-[11px] font-medium inline-flex items-center gap-1">
                              <ShieldAlert className="w-3.5 h-3.5" />
                              <span>Suspended</span>
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          Berlaku s/d: {t.subscriptionExpiresAt ? t.subscriptionExpiresAt.split('T')[0] : '2027-12-31'}
                        </div>
                      </div>
                    </td>
                    <td className="p-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => openEditModal(t)}
                        className="h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg inline-flex items-center gap-1 transition-colors"
                      >
                        <Pencil className="w-3 h-3 text-slate-500" />
                        <span>Kelola Langganan</span>
                      </button>
                    </td>
                  </tr>
                );
              })}

              {filteredTenants.length === 0 && !isLoading && (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-xs text-slate-400">
                    Tidak ada studio tenant yang cocok dengan filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Edit Subscription Modal */}
      {modalTenant && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full shadow-2xl border border-[#E6EBF1] overflow-hidden text-xs">
            <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[#1677FF]" />
                <h4 className="font-sans text-base font-semibold text-slate-900">
                  Kelola Langganan: {modalTenant.name}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setModalTenant(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-900 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSubscription} className="p-6 space-y-4">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Paket SaaS Studio</label>
                <select
                  value={editPlan}
                  onChange={(e) => setEditPlan(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 bg-white focus:outline-none focus:border-[#1677FF]"
                >
                  <option value="starter">Starter (Rp 150rb/bln)</option>
                  <option value="pro">Pro (Rp 350rb/bln)</option>
                  <option value="enterprise">Enterprise (Rp 750rb/bln)</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Status Studio</label>
                <select
                  value={editStatus}
                  disabled={modalTenant.id === 'default'}
                  onChange={(e) => setEditStatus(e.target.value as 'active' | 'suspended')}
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 bg-white disabled:bg-slate-100 focus:outline-none focus:border-[#1677FF]"
                >
                  <option value="active">Aktif</option>
                  <option value="suspended">Suspended (Nonaktif Sementara)</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Masa Aktif Langganan Berakhir</label>
                <input
                  type="date"
                  value={editExpiresAt}
                  onChange={(e) => setEditExpiresAt(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 bg-white focus:outline-none focus:border-[#1677FF]"
                />
              </div>

              <div className="pt-3 border-t border-[#F0F0F0] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalTenant(null)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] disabled:opacity-60 text-white rounded-lg font-medium"
                >
                  {isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
