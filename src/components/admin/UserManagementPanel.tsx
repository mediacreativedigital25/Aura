import React, { useState, useEffect, useCallback } from 'react';
import { AuthUser, TenantRecord, UserRole } from '../../types/mua';
import { uploadMediaAsset } from '../../lib/imageUpload';
import { buildAuthHeaders, updateAuthUser } from '../../lib/authSession';
import { useConfirm, useToast } from '../common/ConfirmDialog';
import {
  AdminFilterToolbar,
  AdminPaginationFooter,
  ADMIN_SELECT_CLS,
  paginateList,
  PageSizeOption,
} from './AdminFilterToolbar';
import {
  Users,
  UserPlus,
  Trash2,
  KeyRound,
  Shield,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Camera,
  Upload,
  Sparkles,
  Lock,
  Phone,
  X,
  ArrowRight,
  Key,
  MessageCircle,
  Copy,
  Check,
} from 'lucide-react';
import { renderMessageTemplate, DEFAULT_MESSAGE_TEMPLATES } from '../../lib/messageTemplates';
import { normalizeIndonesianPhone, sendFonnteMessage } from '../../lib/fonnte';

interface UserManagementPanelProps {
  authToken: string;
  currentUser: AuthUser;
  showUserDirectory: boolean;
  activeTenantId?: string;
  tenants?: TenantRecord[];
  onProfileUpdated?: (updatedUser: AuthUser) => void;
  onOpenAccountSecurity?: () => void;
}

const ROLE_BADGE_STYLES: Record<UserRole, string> = {
  'Super Admin': 'bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF]',
  Owner: 'bg-[#FFFBE6] text-[#AD6800] border border-[#FFE58F]',
  Admin: 'bg-[#F6FFED] text-[#389E0D] border border-[#B7EB8F]',
  Client: 'bg-[#F5F5F5] text-[#595959] border border-[#E6EBF1]',
};

const DEFAULT_FALLBACK_TENANT: TenantRecord = {
  id: 'default',
  tenantCode: '01',
  slug: 'default',
  name: 'Aura Atelier Makeup',
  domains: ['aura.zyvora.my.id'],
  primaryDomain: 'aura.zyvora.my.id',
  status: 'active',
  plan: 'Enterprise',
  createdAt: '',
};

export const UserManagementPanel: React.FC<UserManagementPanelProps> = ({
  authToken,
  currentUser,
  showUserDirectory,
  activeTenantId,
  tenants,
  onProfileUpdated,
  onOpenAccountSecurity,
}) => {
  const confirm = useConfirm();
  const toast = useToast();
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createModalError, setCreateModalError] = useState('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Own Profile Edit Form State (username & email are locked)
  const [profileName, setProfileName] = useState(currentUser.name);
  const [profileWhatsapp, setProfileWhatsapp] = useState(currentUser.whatsapp || '');
  const [profileAvatar, setProfileAvatar] = useState(currentUser.avatar || '');
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileStatus, setProfileStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Add User Form
  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('Admin');
  const [newTenantId, setNewTenantId] = useState<string>(activeTenantId || 'default');
  const [isCreating, setIsCreating] = useState(false);
  const [createdUserCredentialData, setCreatedUserCredentialData] = useState<{
    user: AuthUser;
    password: string;
  } | null>(null);
  const [copiedUserMsg, setCopiedUserMsg] = useState(false);

  // Users Directory Filter & Pagination
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | UserRole>('all');
  const [userTenantFilter, setUserTenantFilter] = useState<string>('all');
  const [userPageSize, setUserPageSize] = useState<PageSizeOption>(10);
  const [userPage, setUserPage] = useState(1);

  // Password Reset Modal for specific user
  const [resetTarget, setResetTarget] = useState<AuthUser | null>(null);
  const [resetPasswordInput, setResetPasswordInput] = useState('');

  // Send WhatsApp Login Details Modal for any user
  const [sendWaModalUser, setSendWaModalUser] = useState<AuthUser | null>(null);
  const [waTargetPhone, setWaTargetPhone] = useState('');
  const [copiedWaMsg, setCopiedWaMsg] = useState(false);
  const [isSendingWa, setIsSendingWa] = useState(false);
  const [waSendStatus, setWaSendStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Own Password Change Form
  const [currentPassword, setCurrentPassword] = useState('');
  const [myNewPassword, setMyNewPassword] = useState('');
  const [confirmMyPassword, setConfirmMyPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  const canManageAllRoles = currentUser.role === 'Super Admin';
  const assignableRoles: UserRole[] = canManageAllRoles
    ? ['Super Admin', 'Owner', 'Admin', 'Client']
    : ['Admin', 'Client'];

  const tenantOptions: TenantRecord[] =
    tenants && tenants.length > 0 ? tenants : [DEFAULT_FALLBACK_TENANT];

  const getTenantLabel = (tenantId?: string): string => {
    const tid = tenantId || 'default';
    const found = tenantOptions.find((t) => t.id === tid);
    if (!found) return tid;
    const code = found.tenantCode || (found.id === 'default' ? '01' : '');
    const domain = found.primaryDomain || found.domains?.[0] || '';
    return `${code ? `[${code}] ` : ''}${found.name}${domain ? ` (${domain})` : ''}`;
  };

  const formatTenantOption = (t: TenantRecord): string => {
    const code = t.tenantCode || (t.id === 'default' ? '01' : '');
    const domain = t.primaryDomain || t.domains?.[0] || '';
    const statusSuffix = t.status === 'suspended' ? ' • Suspended' : '';
    return `${code ? `[${code}] ` : ''}${t.name}${domain ? ` (${domain})` : ''}${statusSuffix}`;
  };

  const fetchUsers = useCallback(async () => {
    if (!showUserDirectory) return;
    setIsLoading(true);
    try {
      const endpoint = canManageAllRoles ? '/api/users?scope=all' : '/api/users';
      const res = await fetch(endpoint, {
        credentials: 'same-origin',
        headers: buildAuthHeaders({}, authToken),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusBanner({
          type: 'error',
          message: data.error || 'Gagal memuat daftar akun.',
        });
        return;
      }
      setUsers(Array.isArray(data.users) ? data.users : []);
    } catch {
      setStatusBanner({
        type: 'error',
        message: 'Gagal terhubung ke server autentikasi.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [authToken, showUserDirectory, activeTenantId, canManageAllRoles]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  // Handle Avatar Image Upload
  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingAvatar(true);
    setProfileStatus(null);
    try {
      const uploaded = await uploadMediaAsset(file, {
        folder: 'misc',
        authToken,
      });
      if (uploaded?.url) {
        setProfileAvatar(uploaded.url);
        setProfileStatus({
          type: 'success',
          message: 'Foto profil berhasil diunggah. Klik Simpan Perubahan untuk menerapkan.',
        });
      } else {
        throw new Error('Gagal mengunggah gambar.');
      }
    } catch (err: any) {
      setProfileStatus({
        type: 'error',
        message: err?.message || 'Gagal mengunggah foto profil.',
      });
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  // Handle Save Own Profile (Name & Avatar only; username and email are locked)
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileStatus(null);
    const ok = await confirm({
      title: 'Simpan Perubahan Profil?',
      description: 'Perubahan nama, nomor WhatsApp, dan foto profil akan disimpan ke akun Anda.',
      confirmLabel: 'Ya, Simpan',
      cancelLabel: 'Tidak',
      variant: 'primary',
    });
    if (!ok) return;
    setIsSavingProfile(true);
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'POST',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
        body: JSON.stringify({
          name: profileName,
          whatsapp: profileWhatsapp,
          avatar: profileAvatar,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || 'Gagal memperbarui profil.';
        setProfileStatus({
          type: 'error',
          message: msg,
        });
        toast.error(msg);
        return;
      }
      setProfileStatus({
        type: 'success',
        message: 'Profil berhasil diperbarui.',
      });
      toast.success('Profil akun berhasil disimpan.');
      if (data.user) {
        updateAuthUser(data.user);
        if (onProfileUpdated) {
          onProfileUpdated(data.user);
        }
      }
    } catch {
      const msg = 'Terjadi kesalahan jaringan saat menyimpan profil.';
      setProfileStatus({
        type: 'error',
        message: msg,
      });
      toast.error(msg);
    } finally {
      setIsSavingProfile(false);
    }
  };

  const openCreateModal = () => {
    setCreateModalError('');
    setNewName('');
    setNewUsername('');
    setNewEmail('');
    setNewPassword('');
    setNewRole('Admin');
    setNewTenantId(activeTenantId || 'default');
    setIsCreateModalOpen(true);
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusBanner(null);
    setCreateModalError('');
    const ok = await confirm({
      title: `Simpan Akun Baru "${newName.trim() || newUsername.trim()}"?`,
      description: `Akun baru dengan role ${newRole} akan dibuat dan dapat langsung digunakan untuk login.`,
      confirmLabel: 'Ya, Simpan',
      cancelLabel: 'Tidak',
      variant: 'primary',
    });
    if (!ok) return;
    setIsCreating(true);
    try {
      const payload: Record<string, string> = {
        name: newName,
        username: newUsername,
        email: newEmail,
        password: newPassword,
        role: newRole,
      };
      if (canManageAllRoles) {
        payload.tenantId = newRole === 'Super Admin' ? 'default' : newTenantId;
      }
      const res = await fetch('/api/users', {
        method: 'POST',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || 'Gagal menambahkan akun.';
        setCreateModalError(msg);
        toast.error(msg);
        return;
      }
      setUsers((prev) => [...prev, data.user]);
      const savedPassword = newPassword;
      setNewName('');
      setNewUsername('');
      setNewEmail('');
      setNewPassword('');
      setIsCreateModalOpen(false);
      if (data?.user && (data.user.role === 'Admin' || data.user.role === 'Client')) {
        setCreatedUserCredentialData({
          user: data.user,
          password: savedPassword,
        });
      }
      const assignedLabel =
        canManageAllRoles && data.user.role !== 'Super Admin'
          ? ` di ${getTenantLabel(data.user.tenantId)}`
          : '';
      const successMsg = `Akun ${data.user.name} (${data.user.role}) berhasil ditambahkan${assignedLabel}.`;
      setStatusBanner({
        type: 'success',
        message: successMsg,
      });
      toast.success(successMsg);
    } catch {
      const msg = 'Terjadi kesalahan jaringan saat membuat akun.';
      setCreateModalError(msg);
      toast.error(msg);
    } finally {
      setIsCreating(false);
    }
  };

  const handleUpdateRole = async (target: AuthUser, nextRole: UserRole) => {
    setStatusBanner(null);
    try {
      const res = await fetch(`/api/users/${target.id}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
        body: JSON.stringify({ role: nextRole }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusBanner({
          type: 'error',
          message: data.error || 'Gagal memperbarui role akun.',
        });
        return;
      }
      setUsers((prev) => prev.map((u) => (u.id === target.id ? data.user : u)));
      setStatusBanner({
        type: 'success',
        message: `Role ${data.user.name} diperbarui menjadi ${data.user.role}.`,
      });
    } catch {
      setStatusBanner({
        type: 'error',
        message: 'Gagal menghubungi server untuk mengubah role.',
      });
    }
  };

  const handleUpdateTenant = async (target: AuthUser, nextTenantId: string) => {
    if (!canManageAllRoles) return;
    setStatusBanner(null);
    try {
      const res = await fetch(`/api/users/${target.id}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
        body: JSON.stringify({ tenantId: nextTenantId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusBanner({
          type: 'error',
          message: data.error || 'Gagal memindahkan tenant akun.',
        });
        return;
      }
      setUsers((prev) => prev.map((u) => (u.id === target.id ? data.user : u)));
      setStatusBanner({
        type: 'success',
        message: `Penempatan tenant untuk ${data.user.name} diperbarui ke ${getTenantLabel(data.user.tenantId)}.`,
      });
    } catch {
      setStatusBanner({
        type: 'error',
        message: 'Gagal menghubungi server untuk memindahkan tenant akun.',
      });
    }
  };

  const handleResetUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setStatusBanner(null);
    const ok = await confirm({
      title: `Simpan Password Baru untuk "${resetTarget.name}"?`,
      description: `Password akun ${resetTarget.email} akan diperbarui.`,
      confirmLabel: 'Ya, Simpan',
      cancelLabel: 'Tidak',
      variant: 'primary',
    });
    if (!ok) return;
    try {
      const res = await fetch(`/api/users/${resetTarget.id}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
        body: JSON.stringify({ password: resetPasswordInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || 'Gagal mereset password pengguna.';
        setStatusBanner({
          type: 'error',
          message: msg,
        });
        toast.error(msg);
        return;
      }
      const successMsg = `Password untuk ${resetTarget.email} berhasil diperbarui.`;
      setStatusBanner({
        type: 'success',
        message: successMsg,
      });
      toast.success(successMsg);
      setResetTarget(null);
      setResetPasswordInput('');
    } catch {
      const msg = 'Gagal menghubungi server.';
      setStatusBanner({
        type: 'error',
        message: msg,
      });
      toast.error(msg);
    }
  };

  const handleSendWaFonnte = async () => {
    if (!sendWaModalUser || !waTargetPhone.trim()) {
      setWaSendStatus({
        type: 'error',
        message: 'Harap masukkan nomor WhatsApp tujuan.',
      });
      return;
    }
    setIsSendingWa(true);
    setWaSendStatus(null);
    try {
      const message = renderMessageTemplate(
        DEFAULT_MESSAGE_TEMPLATES.user_created_credential.content,
        {},
        { atelierName: getTenantLabel(sendWaModalUser.tenantId) },
        {
          userName: sendWaModalUser.name,
          userEmail: sendWaModalUser.email,
          username: sendWaModalUser.username,
          userPassword: '(Rahasia - Gunakan Fitur Reset Password jika lupa)',
          role: sendWaModalUser.role,
          loginUrl: `${typeof window !== 'undefined' ? window.location.origin : ''}/auth/login?tenant=${encodeURIComponent(sendWaModalUser.tenantId || 'default')}`,
        }
      );
      const res = await sendFonnteMessage(authToken, waTargetPhone, message);
      if (res.status) {
        setWaSendStatus({
          type: 'success',
          message: 'Pesan info login berhasil dikirim otomatis via Fonnte WhatsApp!',
        });
        setTimeout(() => {
          setSendWaModalUser(null);
          setWaSendStatus(null);
        }, 1500);
      } else {
        setWaSendStatus({
          type: 'error',
          message: res.message || 'Gagal mengirim pesan WhatsApp melalui Fonnte.',
        });
      }
    } catch (err: any) {
      setWaSendStatus({
        type: 'error',
        message: err?.message || 'Terjadi kesalahan jaringan saat mengirim via Fonnte.',
      });
    } finally {
      setIsSendingWa(false);
    }
  };

  const handleDeleteUser = async (target: AuthUser) => {
    const ok = await confirm({
      title: `Hapus Akun "${target.name}"?`,
      description: `Akun ${target.email} (${target.role}) akan dihapus permanen dan tidak bisa login kembali.`,
      confirmLabel: 'Ya, Hapus',
      cancelLabel: 'Tidak',
      variant: 'danger',
    });
    if (!ok) return;
    setStatusBanner(null);
    try {
      const res = await fetch(`/api/users/${target.id}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: buildAuthHeaders({}, authToken),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || 'Gagal menghapus akun.';
        setStatusBanner({
          type: 'error',
          message: msg,
        });
        toast.error(msg);
        return;
      }
      setUsers((prev) => prev.filter((u) => u.id !== target.id));
      setStatusBanner({
        type: 'success',
        message: `Akun ${target.name} berhasil dihapus.`,
      });
      toast.success(`Akun ${target.name} berhasil dihapus.`);
    } catch {
      const msg = 'Terjadi kesalahan saat menghapus akun.';
      setStatusBanner({
        type: 'error',
        message: msg,
      });
      toast.error(msg);
    }
  };

  const handleChangeMyPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordStatus(null);
    if (myNewPassword !== confirmMyPassword) {
      setPasswordStatus({
        type: 'error',
        message: 'Konfirmasi password baru tidak cocok.',
      });
      return;
    }

    const ok = await confirm({
      title: 'Simpan Password Baru?',
      description: 'Password akun Anda akan diperbarui. Pastikan Anda mengingat password baru ini.',
      confirmLabel: 'Ya, Simpan',
      cancelLabel: 'Tidak',
      variant: 'primary',
    });
    if (!ok) return;

    setIsChangingPassword(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
        body: JSON.stringify({
          currentPassword,
          newPassword: myNewPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || 'Gagal mengganti password.';
        setPasswordStatus({
          type: 'error',
          message: msg,
        });
        toast.error(msg);
        return;
      }
      setCurrentPassword('');
      setMyNewPassword('');
      setConfirmMyPassword('');
      setPasswordStatus({
        type: 'success',
        message: 'Password akun Anda berhasil diperbarui.',
      });
      toast.success('Password akun berhasil diperbarui.');
    } catch {
      const msg = 'Gagal menghubungi server autentikasi.';
      setPasswordStatus({
        type: 'error',
        message: msg,
      });
      toast.error(msg);
    } finally {
      setIsChangingPassword(false);
    }
  };

  const canModifyTarget = (target: AuthUser): boolean => {
    if (currentUser.role === 'Super Admin') return true;
    if (currentUser.role === 'Owner') {
      return target.role === 'Admin' || target.role === 'Client';
    }
    return false;
  };

  // Smart Recommendations calculation
  const recommendations = [
    {
      title: profileAvatar ? 'Foto Profil Terpasang' : 'Rekomendasi Foto Profil',
      desc: profileAvatar
        ? 'Foto profil Anda sudah diatur dengan baik untuk branding profesional.'
        : 'Unggah foto profil agar tim dan klien lebih mudah mengenali Anda saat berinteraksi.',
      done: Boolean(profileAvatar),
    },
    {
      title: 'Identitas Akun Terverifikasi',
      desc: `Username (${currentUser.username}) dan email terdaftar bersifat permanen untuk menjaga integritas log dan akses sistem.`,
      done: true,
    },
    {
      title: 'Keamanan Password Berkala',
      desc: 'Disarankan memperbarui password secara berkala setiap 3-6 bulan untuk menjaga kerahasiaan data atelier.',
      done: false,
    },
    {
      title: profileWhatsapp.trim().length >= 8 ? 'Nomor WhatsApp Terdaftar' : 'Lengkapi Nomor WhatsApp',
      desc:
        profileWhatsapp.trim().length >= 8
          ? 'Nomor WhatsApp Anda telah tersimpan untuk keperluan koordinasi cepat tim dan pelanggan.'
          : 'Tambahkan nomor WhatsApp aktif Anda agar koordinasi jadwal dan notifikasi internal lebih lancar.',
      done: profileWhatsapp.trim().length >= 8,
    },
  ];

  return (
    <div className="max-w-5xl space-y-4">
      {/* Status Banner */}
      {statusBanner && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
            statusBanner.type === 'success'
              ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#389E0D]'
              : 'bg-[#FFF1F0] border-[#FFA39E] text-[#CF1322]'
          }`}
        >
          {statusBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{statusBanner.message}</span>
        </div>
      )}

      {/* VIEW A: PROFIL & KEAMANAN AKUN PRIBADI (menu Profil Akun / Keamanan Akun) */}
      {!showUserDirectory && (
        <>
          {/* SECTION 1: PROFIL PENGGUNA & FOTO PROFIL */}
          <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-4">
        <div className="flex items-center justify-between border-b border-[#F0F0F0] pb-3">
          <div className="text-xs text-[#595959] font-medium">
            Akun aktif: <strong className="text-[#262626]">{currentUser.username}</strong>
            <span className="mx-2 text-[#D9D9D9]">•</span>
            <span>{currentUser.email}</span>
          </div>
          <span
            className={`px-2.5 py-1 rounded text-xs font-semibold ${ROLE_BADGE_STYLES[currentUser.role]}`}
          >
            {currentUser.role}
          </span>
        </div>

        {profileStatus && (
          <div
            className={`p-3 rounded-lg text-xs border ${
              profileStatus.type === 'success'
                ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#389E0D]'
                : 'bg-[#FFF1F0] border-[#FFA39E] text-[#CF1322]'
            }`}
          >
            {profileStatus.message}
          </div>
        )}

        <form onSubmit={handleSaveProfile} className="space-y-6 text-xs">
          {/* Avatar Section */}
          <div className="flex flex-col sm:flex-row items-center gap-5">
            <div className="relative group">
              <div className="w-24 h-24 rounded-2xl bg-[#F5F5F5] border-2 border-[#E6EBF1] overflow-hidden flex items-center justify-center shadow-inner">
                {profileAvatar ? (
                  <img
                    src={profileAvatar}
                    alt={profileName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Users className="w-10 h-10 text-[#8C8C8C]" />
                )}
              </div>
              <label
                htmlFor="avatar-upload"
                className="absolute inset-0 bg-slate-900/45 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white rounded-2xl cursor-pointer text-[10px] font-medium"
              >
                <Camera className="w-5 h-5 mb-0.5" />
                <span>Ganti Foto</span>
              </label>
              <input
                id="avatar-upload"
                type="file"
                accept="image/*"
                onChange={handleAvatarFileChange}
                disabled={isUploadingAvatar}
                className="hidden"
              />
            </div>

            <div className="flex-1 space-y-2 text-center sm:text-left">
              <h4 className="font-semibold text-[#262626] text-sm">Foto Profil Atelier</h4>
              <p className="text-xs text-[#8C8C8C] leading-relaxed">
                Unggah foto terbaik Anda (format PNG atau JPG maks 5MB). Foto ini akan tampil pada header dashboard dan log aktivitas sistem.
              </p>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                <label
                  htmlFor="avatar-upload"
                  className="px-3.5 py-2 bg-[#F5F5F5] hover:bg-[#E6EBF1] text-slate-800 rounded-lg font-medium transition-colors cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Upload className={`w-3.5 h-3.5 ${isUploadingAvatar ? 'animate-bounce' : ''}`} />
                  <span>{isUploadingAvatar ? 'Mengunggah...' : 'Pilih Gambar File'}</span>
                </label>
                {profileAvatar && (
                  <button
                    type="button"
                    onClick={() => setProfileAvatar('')}
                    className="px-3 py-2 text-[#CF1322] hover:bg-[#FFF1F0] rounded-lg transition-colors"
                  >
                    Hapus Foto
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div>
              <label className="block font-semibold text-[#595959] mb-1">
                Nama Lengkap *
              </label>
              <input
                type="text"
                required
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-[#E6EBF1] rounded-xl text-[#262626] focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#595959] mb-1">
                Nomor WhatsApp
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-[#8C8C8C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="tel"
                  placeholder="Contoh: 081234567890 atau 6281234567890"
                  value={profileWhatsapp}
                  onChange={(e) => setProfileWhatsapp(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2.5 border border-[#E6EBF1] rounded-xl text-[#262626] font-sans focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                />
              </div>
            </div>

            <div>
              <label className="flex items-center justify-between font-semibold text-[#595959] mb-1">
                <span>Username</span>
                <span className="inline-flex items-center gap-1 text-[10px] font-normal text-[#8C8C8C]">
                  <Lock className="w-3 h-3" />
                  Permanen
                </span>
              </label>
              <input
                type="text"
                readOnly
                disabled
                value={currentUser.username}
                title="Username tidak dapat diubah"
                className="w-full px-3.5 py-2.5 border border-[#E6EBF1] rounded-xl bg-[#F5F5F5] text-[#8C8C8C] font-sans cursor-not-allowed select-none"
              />
            </div>

            <div>
              <label className="flex items-center justify-between font-semibold text-[#595959] mb-1">
                <span>Email Terdaftar</span>
                <span className="inline-flex items-center gap-1 text-[10px] font-normal text-[#8C8C8C]">
                  <Lock className="w-3 h-3" />
                  Permanen
                </span>
              </label>
              <input
                type="email"
                readOnly
                disabled
                value={currentUser.email}
                title="Email tidak dapat diubah"
                className="w-full px-3.5 py-2.5 border border-[#E6EBF1] rounded-xl bg-[#F5F5F5] text-[#8C8C8C] cursor-not-allowed select-none"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={isSavingProfile}
              className="px-5 py-2.5 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-xl font-medium transition-colors shadow-xs disabled:opacity-60"
            >
              {isSavingProfile ? 'Menyimpan...' : 'Simpan Perubahan Profil'}
            </button>
          </div>
        </form>
      </div>

      {/* SECTION 2: KEAMANAN AKUN & GANTI PASSWORD */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-3.5">
        <div className="flex items-center gap-2 text-[#262626] font-sans text-base font-semibold tracking-tight">
          <KeyRound className="w-4 h-4 text-[#595959]" />
          <span>Keamanan Akun &amp; Ganti Password</span>
        </div>
        <p className="text-xs text-slate-600">
          Pastikan Anda menggunakan password yang kuat minimal 6 karakter kombinasi huruf dan angka.
        </p>

        {passwordStatus && (
          <div
            className={`p-3 rounded-lg text-xs border ${
              passwordStatus.type === 'success'
                ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#389E0D]'
                : 'bg-[#FFF1F0] border-[#FFA39E] text-[#CF1322]'
            }`}
          >
            {passwordStatus.message}
          </div>
        )}

        <form
          onSubmit={handleChangeMyPassword}
          className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
        >
          <div>
            <label className="block font-semibold text-[#595959] mb-1">
              Password Saat Ini *
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 border border-[#E6EBF1] rounded-xl text-[#262626] focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#595959] mb-1">
              Password Baru *
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={myNewPassword}
              onChange={(e) => setMyNewPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 border border-[#E6EBF1] rounded-xl text-[#262626] focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#595959] mb-1">
              Ulangi Password Baru *
            </label>
            <div className="flex gap-2">
              <input
                type="password"
                required
                minLength={6}
                value={confirmMyPassword}
                onChange={(e) => setConfirmMyPassword(e.target.value)}
                className="flex-1 px-3.5 py-2.5 border border-[#E6EBF1] rounded-xl text-[#262626] focus:outline-none"
              />
              <button
                type="submit"
                disabled={isChangingPassword}
                className="px-4 py-2.5 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-xl font-medium whitespace-nowrap transition-colors disabled:opacity-60"
              >
                {isChangingPassword ? 'Menyimpan...' : 'Ganti Password'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* SECTION 3: REKOMENDASI PENGELOLAAN PROFIL & KEAMANAN */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-3.5">
        <div className="flex items-center gap-2 text-[#262626] font-sans text-base font-semibold tracking-tight">
          <Sparkles className="w-4 h-4 text-[#D48806]" />
          <span>Rekomendasi Profil &amp; Keamanan Sistem</span>
        </div>
        <p className="text-xs text-slate-600">
          Rekomendasi otomatis untuk memastikan akun atelier dan keamanan operasional Anda selalu optimal.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          {recommendations.map((rec, i) => (
            <div
              key={i}
              className={`p-3 rounded-xl border transition-colors flex items-start gap-2.5 ${
                rec.done
                  ? 'bg-emerald-50/50 border-[#B7EB8F] text-[#237804]'
                  : 'bg-[#FAFAFA] border-[#E6EBF1] text-slate-800'
              }`}
            >
              <div
                className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                  rec.done ? 'bg-[#D9F7BE] text-[#389E0D]' : 'bg-[#E6EBF1] text-[#595959]'
                }`}
              >
                {rec.done ? '✓' : 'i'}
              </div>
              <div className="space-y-1">
                <h5 className="font-semibold">{rec.title}</h5>
                <p className="text-[11px] text-slate-600 leading-relaxed">{rec.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
        </>
      )}

      {/* VIEW B: MANAJEMEN AKUN TIM & ROLE (Super Admin & Owner only, tanpa tab) */}
      {showUserDirectory && (
        <div className="space-y-4">
          {(() => {
            const q = userSearch.trim().toLowerCase();
            const filteredUsers = users.filter((u) => {
              if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
              if (canManageAllRoles && userTenantFilter !== 'all') {
                if ((u.tenantId || 'default') !== userTenantFilter) return false;
              }
              if (q) {
                const matchName = u.name.toLowerCase().includes(q);
                const matchUser = u.username.toLowerCase().includes(q);
                const matchEmail = u.email.toLowerCase().includes(q);
                if (!matchName && !matchUser && !matchEmail) return false;
              }
              return true;
            });
            const pagedUsers = paginateList(filteredUsers, userPageSize, userPage);
            const hasUserFilters = Boolean(
              userSearch.trim() ||
                userRoleFilter !== 'all' ||
                (canManageAllRoles && userTenantFilter !== 'all')
            );

            return (
              <div className="space-y-4">
                <AdminFilterToolbar
                  searchValue={userSearch}
                  onSearchChange={(val) => {
                    setUserSearch(val);
                    setUserPage(1);
                  }}
                  searchPlaceholder="Cari nama, username, atau email pengguna..."
                  filters={
                    <>
                      <select
                        value={userRoleFilter}
                        onChange={(e) => {
                          setUserRoleFilter(e.target.value as 'all' | UserRole);
                          setUserPage(1);
                        }}
                        className={ADMIN_SELECT_CLS}
                        aria-label="Filter Role Pengguna"
                      >
                        <option value="all">Semua Role</option>
                        <option value="Super Admin">Super Admin</option>
                        <option value="Owner">Owner</option>
                        <option value="Admin">Admin</option>
                        <option value="Client">Client</option>
                      </select>
                      {canManageAllRoles && (
                        <select
                          value={userTenantFilter}
                          onChange={(e) => {
                            setUserTenantFilter(e.target.value);
                            setUserPage(1);
                          }}
                          className={ADMIN_SELECT_CLS}
                          aria-label="Filter Tenant Aktif"
                        >
                          <option value="all">Semua Tenant</option>
                          {tenantOptions.map((t) => (
                            <option key={t.id} value={t.id}>
                              {formatTenantOption(t)}
                            </option>
                          ))}
                        </select>
                      )}
                    </>
                  }
                  pageSize={userPageSize}
                  onPageSizeChange={(size) => {
                    setUserPageSize(size);
                    setUserPage(1);
                  }}
                  hasActiveFilters={hasUserFilters}
                  onReset={() => {
                    setUserSearch('');
                    setUserRoleFilter('all');
                    setUserTenantFilter('all');
                    setUserPage(1);
                  }}
                  actionsRight={
                    <div className="flex flex-wrap items-center gap-2">
                      {onOpenAccountSecurity && (
                        <button
                          type="button"
                          onClick={onOpenAccountSecurity}
                          className="h-8 px-3 text-xs font-medium text-[#1677FF] bg-[#E6F4FF] hover:bg-[#BAE0FF] border border-[#91CAFF] rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Profil &amp; Password Saya</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={fetchUsers}
                        disabled={isLoading}
                        className="h-8 px-3 text-xs text-[#595959] hover:text-[#1677FF] bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg inline-flex items-center gap-1.5 transition-colors"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                        <span>Muat Ulang</span>
                      </button>
                      <button
                        type="button"
                        onClick={openCreateModal}
                        className="h-8 px-3 text-xs font-medium text-white bg-[#1677FF] hover:bg-[#0958D9] rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Tambah Akun</span>
                      </button>
                    </div>
                  }
                />

                <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-xs overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[13px] text-slate-800">
                      <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-[#595959] font-bold uppercase tracking-wider text-[11px]">
                        <tr>
                          <th className="p-3.5">Nama &amp; Email</th>
                          <th className="p-3.5">Username</th>
                          <th className="p-3.5">Role</th>
                          {canManageAllRoles && (
                            <th className="p-3.5">Tenant Aktif</th>
                          )}
                          <th className="p-3.5 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0F0F0]">
                        {pagedUsers.pagedItems.map((u) => {
                          const isSelf = u.id === currentUser.id;
                          const editable = canModifyTarget(u);
                          return (
                            <tr key={u.id} className="hover:bg-[#FAFAFA] transition-colors">
                              <td className="p-3.5">
                                <div className="font-semibold text-[#262626] flex items-center gap-1.5">
                                  <span>{u.name}</span>
                                  {isSelf && (
                                    <span className="text-[10px] font-medium px-1.5 py-0.5 bg-[#FFFBE6] text-[#D48806] rounded">
                                      Akun Anda
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-[#8C8C8C]">{u.email}</div>
                              </td>
                              <td className="p-3.5 font-mono text-[#595959]">{u.username}</td>
                              <td className="p-3.5">
                                {editable && !isSelf ? (
                                  <select
                                    value={u.role}
                                    onChange={(e) =>
                                      handleUpdateRole(u, e.target.value as UserRole)
                                    }
                                    className="px-2.5 py-1 text-xs border border-[#E6EBF1] rounded-lg bg-white text-[#262626] focus:outline-none"
                                  >
                                    {assignableRoles.map((r) => (
                                      <option key={r} value={r}>
                                        {r}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${ROLE_BADGE_STYLES[u.role]}`}
                                  >
                                    {u.role}
                                  </span>
                                )}
                              </td>
                              {canManageAllRoles && (
                                <td className="p-3.5">
                                  {u.role === 'Super Admin' ? (
                                    <span className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF] whitespace-nowrap">
                                      Semua Tenant (01)
                                    </span>
                                  ) : editable && !isSelf ? (
                                    <select
                                      value={u.tenantId || 'default'}
                                      onChange={(e) => handleUpdateTenant(u, e.target.value)}
                                      className="max-w-[240px] px-2.5 py-1 text-xs border border-[#E6EBF1] rounded-lg bg-white text-[#262626] focus:outline-none focus:border-[#1677FF]"
                                      aria-label={`Tenant aktif untuk ${u.name}`}
                                    >
                                      {!tenantOptions.some(
                                        (t) => t.id === (u.tenantId || 'default')
                                      ) && (
                                        <option value={u.tenantId || 'default'}>
                                          {u.tenantId || 'default'}
                                        </option>
                                      )}
                                      {tenantOptions.map((t) => (
                                        <option key={t.id} value={t.id}>
                                          {formatTenantOption(t)}
                                        </option>
                                      ))}
                                    </select>
                                  ) : (
                                    <span className="text-xs text-[#595959]">
                                      {getTenantLabel(u.tenantId)}
                                    </span>
                                  )}
                                </td>
                              )}
                              <td className="p-3.5 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSendWaModalUser(u);
                                      setWaTargetPhone(u.whatsapp || '');
                                    }}
                                    className="p-1.5 text-emerald-600 hover:text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md transition-colors"
                                    title="Kirim Info Login via WhatsApp"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5" />
                                  </button>
                                  {editable && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setResetTarget(u);
                                        setResetPasswordInput('');
                                      }}
                                      className="px-2.5 py-1 text-xs text-[#595959] bg-[#F5F5F5] hover:bg-[#E6EBF1] rounded-md transition-colors inline-flex items-center gap-1"
                                      title="Atur ulang password"
                                    >
                                      <KeyRound className="w-3 h-3" />
                                      <span>Reset Password</span>
                                    </button>
                                  )}
                                  {editable && !isSelf && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteUser(u)}
                                      className="p-1.5 text-[#8C8C8C] hover:text-[#CF1322] hover:bg-[#FFF1F0] rounded-md transition-colors"
                                      title="Hapus akun"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                        {filteredUsers.length === 0 && !isLoading && (
                          <tr>
                            <td
                              colSpan={canManageAllRoles ? 5 : 4}
                              className="p-6 text-center text-[#8C8C8C]"
                            >
                              {hasUserFilters
                                ? 'Tidak ada pengguna yang cocok dengan filter.'
                                : 'Belum ada data pengguna.'}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  <AdminPaginationFooter
                    totalItems={filteredUsers.length}
                    startIdx={pagedUsers.startIdx}
                    endIdx={pagedUsers.endIdx}
                    currentPage={pagedUsers.currentPage}
                    totalPages={pagedUsers.totalPages}
                    onPageChange={setUserPage}
                  />
                </div>
              </div>
            );
          })()}

          {/* Role Matrix Guide */}
          <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
            <div className="flex items-center gap-2 text-[#262626] font-sans text-base font-semibold tracking-tight mb-3">
              <Shield className="w-4 h-4 text-[#D48806]" />
              <span>Pembagian Hak Akses Tim (Role)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1]">
                <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF] mb-1.5">
                  Super Admin
                </span>
                <p className="text-slate-600 leading-relaxed text-[11px]">
                  Akses penuh seluruh sistem, pengaturan beranda, integrasi, serta kelola semua akun &amp; role.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1]">
                <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-[#FFFBE6] text-[#AD6800] mb-1.5">
                  Owner
                </span>
                <p className="text-slate-600 leading-relaxed text-[11px]">
                  Kelola operasional, tampilan beranda, integrasi, serta akun Admin &amp; Client.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1]">
                <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-[#F6FFED] text-[#389E0D] mb-1.5">
                  Admin
                </span>
                <p className="text-slate-600 leading-relaxed text-[11px]">
                  Kelola pesanan &amp; WhatsApp, jadwal, paket harga, portofolio, dan moderasi ulasan.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1]">
                <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-[#E6EBF1] text-slate-800 mb-1.5">
                  Client
                </span>
                <p className="text-slate-600 leading-relaxed text-[11px]">
                  Portal khusus pelanggan untuk memantau status pesanan pribadi dan mengirim ulasan.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create New User Modal */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl max-w-lg w-full shadow-2xl border border-[#E6EBF1] overflow-hidden text-xs my-auto">
            <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[#1677FF]" />
                <h4 className="font-sans text-base font-semibold tracking-tight text-[#262626]">
                  Tambah Akun Tim Baru
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] transition-colors shrink-0"
                aria-label="Tutup modal tambah akun"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="p-6 space-y-4">
              {createModalError && (
                <div className="p-3 rounded-lg bg-[#FFF1F0] border border-[#FFA39E] text-[#CF1322] flex items-center gap-2 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{createModalError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Nama Lengkap *
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    placeholder="Nama pengguna"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none focus:border-[#1677FF] focus:ring-2 focus:ring-[#1677FF]/15"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Username *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="username"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-sans focus:outline-none focus:border-[#1677FF] focus:ring-2 focus:ring-[#1677FF]/15"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Email *
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="nama@email.com"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none focus:border-[#1677FF] focus:ring-2 focus:ring-[#1677FF]/15"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Role Akses *
                  </label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] bg-white focus:outline-none focus:border-[#1677FF] focus:ring-2 focus:ring-[#1677FF]/15"
                  >
                    {assignableRoles.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {canManageAllRoles && (
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Tenant Aktif (Penempatan Akun) *
                  </label>
                  <select
                    value={newRole === 'Super Admin' ? 'default' : newTenantId}
                    onChange={(e) => setNewTenantId(e.target.value)}
                    disabled={newRole === 'Super Admin'}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] bg-white focus:outline-none focus:border-[#1677FF] focus:ring-2 focus:ring-[#1677FF]/15 disabled:bg-[#F5F5F5] disabled:text-[#8C8C8C] disabled:cursor-not-allowed"
                  >
                    {newRole === 'Super Admin' ? (
                      <option value="default">Semua Tenant (Platform / 01)</option>
                    ) : (
                      tenantOptions.map((t) => (
                        <option key={t.id} value={t.id}>
                          {formatTenantOption(t)}
                        </option>
                      ))
                    )}
                  </select>
                  <p className="mt-1 text-[11px] text-[#8C8C8C]">
                    {newRole === 'Super Admin'
                      ? 'Akun Super Admin memiliki akses lintas semua tenant dan selalu ditempatkan di platform utama.'
                      : 'Tentukan tenant mana akun ini dapat masuk dan mengelola datanya.'}
                  </p>
                </div>
              )}

              <div>
                <label className="block font-semibold text-[#595959] mb-1">
                  Password Awal *
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="Minimal 6 karakter"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none focus:border-[#1677FF] focus:ring-2 focus:ring-[#1677FF]/15"
                />
              </div>

              <div className="pt-3 border-t border-[#F0F0F0] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-4 py-2 bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg font-medium transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-medium transition-colors disabled:opacity-60 inline-flex items-center gap-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{isCreating ? 'Menyimpan...' : 'Simpan Akun Baru'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl max-w-sm w-full shadow-2xl border border-[#E6EBF1] overflow-hidden text-xs my-auto">
            <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between gap-3">
              <h4 className="font-sans text-base font-semibold tracking-tight text-[#262626]">
                Reset Password Pengguna
              </h4>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] transition-colors shrink-0"
                aria-label="Tutup modal reset password"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleResetUserPassword} className="p-6 space-y-3.5">
              <p className="text-[#595959]">
                Masukkan password baru untuk <strong className="text-[#262626]">{resetTarget.name}</strong> ({resetTarget.email}).
              </p>
              <input
                type="password"
                required
                minLength={6}
                autoFocus
                placeholder="Password baru (min. 6 karakter)"
                value={resetPasswordInput}
                onChange={(e) => setResetPasswordInput(e.target.value)}
                className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none focus:border-[#1677FF] focus:ring-2 focus:ring-[#1677FF]/15"
              />
              <div className="pt-3 border-t border-[#F0F0F0] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-4 py-2 bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg font-medium transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#1677FF] text-white rounded-lg hover:bg-[#0958D9] font-medium transition-colors"
                >
                  Simpan Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* User Credential Notification Modal */}
      {createdUserCredentialData && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl max-w-xl w-full shadow-2xl border border-[#E6EBF1] overflow-hidden text-xs my-auto">
            <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Key className="w-4 h-4 text-[#1677FF]" />
                <h4 className="font-sans text-base font-semibold tracking-tight text-[#262626]">
                  Notifikasi Kredensial Akun {createdUserCredentialData.user.role} Baru
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setCreatedUserCredentialData(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="p-3.5 rounded-xl bg-[#F6FFED] border border-[#B7EB8F] text-[#237804] space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#389E0D]" />
                  <span>Akun {createdUserCredentialData.user.role} &quot;{createdUserCredentialData.user.name}&quot; Berhasil Dibuat!</span>
                </div>
                <p className="text-[11px] text-slate-600">
                  Berikut adalah rincian kredensial akun yang dapat dikirimkan kepada {createdUserCredentialData.user.role}.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-[11px]">
                <div className="p-3 bg-[#FAFAFA] border border-[#E6EBF1] rounded-lg space-y-1">
                  <span className="text-[#8C8C8C] block uppercase font-sans text-[10px]">Akses Login</span>
                  <div className="text-slate-800 font-semibold truncate">
                    Role: {createdUserCredentialData.user.role}
                  </div>
                  <div className="text-slate-600 truncate">
                    Login: {typeof window !== 'undefined' ? window.location.origin : ''}/auth/login?tenant={createdUserCredentialData.user.tenantId || 'default'}
                  </div>
                </div>
                <div className="p-3 bg-[#FAFAFA] border border-[#E6EBF1] rounded-lg space-y-1">
                  <span className="text-[#8C8C8C] block uppercase font-sans text-[10px]">Kredensial Pengguna</span>
                  <div className="text-slate-800 font-semibold truncate">
                    Email: {createdUserCredentialData.user.email}
                  </div>
                  <div className="text-slate-800 font-semibold truncate">
                    Password: {createdUserCredentialData.password}
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#595959] mb-1">
                  Template Pesan Notifikasi:
                </label>
                <div className="p-4 bg-[#EFEAE2] rounded-xl border border-[#E6EBF1] max-h-48 overflow-y-auto">
                  <div className="bg-white rounded-lg p-3 text-[12px] font-mono whitespace-pre-wrap text-slate-800 leading-relaxed">
                    {renderMessageTemplate(
                      DEFAULT_MESSAGE_TEMPLATES.user_created_credential.content,
                      {},
                      { atelierName: getTenantLabel(createdUserCredentialData.user.tenantId) },
                      {
                        userName: createdUserCredentialData.user.name,
                        userEmail: createdUserCredentialData.user.email,
                        username: createdUserCredentialData.user.username,
                        userPassword: createdUserCredentialData.password,
                        role: createdUserCredentialData.user.role,
                        loginUrl: `${typeof window !== 'undefined' ? window.location.origin : ''}/auth/login?tenant=${encodeURIComponent(createdUserCredentialData.user.tenantId || 'default')}`,
                      }
                    )}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-[#F0F0F0] flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const text = renderMessageTemplate(
                      DEFAULT_MESSAGE_TEMPLATES.user_created_credential.content,
                      {},
                      { atelierName: getTenantLabel(createdUserCredentialData.user.tenantId) },
                      {
                        userName: createdUserCredentialData.user.name,
                        userEmail: createdUserCredentialData.user.email,
                        username: createdUserCredentialData.user.username,
                        userPassword: createdUserCredentialData.password,
                        role: createdUserCredentialData.user.role,
                        loginUrl: `${typeof window !== 'undefined' ? window.location.origin : ''}/auth/login?tenant=${encodeURIComponent(createdUserCredentialData.user.tenantId || 'default')}`,
                      }
                    );
                    navigator.clipboard.writeText(text);
                    setCopiedUserMsg(true);
                    setTimeout(() => setCopiedUserMsg(false), 2000);
                  }}
                  className="px-4 py-2 bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  {copiedUserMsg ? <Check className="w-3.5 h-3.5 text-[#389E0D]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedUserMsg ? 'Pesan Disalin!' : 'Salin Teks Pesan'}</span>
                </button>

                <div className="flex items-center gap-2">
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(
                      renderMessageTemplate(
                        DEFAULT_MESSAGE_TEMPLATES.user_created_credential.content,
                        {},
                        { atelierName: getTenantLabel(createdUserCredentialData.user.tenantId) },
                        {
                          userName: createdUserCredentialData.user.name,
                          userEmail: createdUserCredentialData.user.email,
                          username: createdUserCredentialData.user.username,
                          userPassword: createdUserCredentialData.password,
                          role: createdUserCredentialData.user.role,
                          loginUrl: `${typeof window !== 'undefined' ? window.location.origin : ''}/auth/login?tenant=${encodeURIComponent(createdUserCredentialData.user.tenantId || 'default')}`,
                        }
                      )
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium inline-flex items-center gap-1.5 transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Kirim via WhatsApp</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setCreatedUserCredentialData(null)}
                    className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-medium transition-colors"
                  >
                    Selesai
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SEND WHATSAPP LOGIN DETAILS MODAL */}
      {sendWaModalUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl border border-[#E6EBF1] animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[#F0F0F0] pb-3">
              <div className="flex items-center gap-2 text-[#262626] font-semibold">
                <div className="w-8 h-8 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <MessageCircle className="w-4 h-4" />
                </div>
                <span>Kirim Info Login via WhatsApp</span>
              </div>
              <button
                type="button"
                onClick={() => setSendWaModalUser(null)}
                className="p-1 text-[#8C8C8C] hover:text-[#262626] rounded-lg transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <p className="text-slate-600 leading-relaxed">
                Kirim detail informasi akun dan petunjuk login kepada <strong className="text-slate-900">{sendWaModalUser.name}</strong> ({sendWaModalUser.email} - <span className="text-[#1677FF]">{sendWaModalUser.role}</span>).
              </p>

              {waSendStatus && (
                <div
                  className={`p-3 rounded-lg text-xs border ${
                    waSendStatus.type === 'success'
                      ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#389E0D]'
                      : 'bg-[#FFF1F0] border-[#FFA39E] text-[#CF1322]'
                  }`}
                >
                  {waSendStatus.message}
                </div>
              )}

              <div>
                <label className="block font-semibold text-[#595959] mb-1">
                  Nomor WhatsApp Penerima *
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[#8C8C8C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="tel"
                    required
                    placeholder="Contoh: 081234567890 atau 6281234567890"
                    value={waTargetPhone}
                    onChange={(e) => setWaTargetPhone(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2.5 border border-[#E6EBF1] rounded-xl text-[#262626] font-sans focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#595959] mb-1">
                  Pratinjau Pesan WhatsApp:
                </label>
                <div className="p-4 bg-[#EFEAE2] rounded-xl border border-[#E6EBF1] max-h-48 overflow-y-auto">
                  <div className="bg-white rounded-lg p-3 text-[12px] font-mono whitespace-pre-wrap text-slate-800 leading-relaxed">
                    {renderMessageTemplate(
                      DEFAULT_MESSAGE_TEMPLATES.user_created_credential.content,
                      {},
                      { atelierName: getTenantLabel(sendWaModalUser.tenantId) },
                      {
                        userName: sendWaModalUser.name,
                        userEmail: sendWaModalUser.email,
                        username: sendWaModalUser.username,
                        userPassword: '(Rahasia - Gunakan Fitur Reset Password jika lupa)',
                        role: sendWaModalUser.role,
                        loginUrl: `${typeof window !== 'undefined' ? window.location.origin : ''}/auth/login?tenant=${encodeURIComponent(sendWaModalUser.tenantId || 'default')}`,
                      }
                    )}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-[#F0F0F0] flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const text = renderMessageTemplate(
                      DEFAULT_MESSAGE_TEMPLATES.user_created_credential.content,
                      {},
                      { atelierName: getTenantLabel(sendWaModalUser.tenantId) },
                      {
                        userName: sendWaModalUser.name,
                        userEmail: sendWaModalUser.email,
                        username: sendWaModalUser.username,
                        userPassword: '(Rahasia - Gunakan Fitur Reset Password jika lupa)',
                        role: sendWaModalUser.role,
                        loginUrl: `${typeof window !== 'undefined' ? window.location.origin : ''}/auth/login?tenant=${encodeURIComponent(sendWaModalUser.tenantId || 'default')}`,
                      }
                    );
                    navigator.clipboard.writeText(text);
                    setCopiedWaMsg(true);
                    setTimeout(() => setCopiedWaMsg(false), 2000);
                  }}
                  className="px-4 py-2 bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  {copiedWaMsg ? <Check className="w-3.5 h-3.5 text-[#389E0D]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedWaMsg ? 'Pesan Disalin!' : 'Salin Teks Pesan'}</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSendWaFonnte}
                    disabled={isSendingWa}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
                  >
                    <MessageCircle className={`w-3.5 h-3.5 ${isSendingWa ? 'animate-bounce' : ''}`} />
                    <span>{isSendingWa ? 'Mengirim via Fonnte...' : 'Kirim Otomatis via Fonnte'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSendWaModalUser(null)}
                    className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-medium transition-colors"
                  >
                    Selesai
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
