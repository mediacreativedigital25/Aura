import React, { useState, useEffect, useCallback } from 'react';
import { AuthUser, UserRole } from '../../types/mua';
import { uploadMediaAsset } from '../../lib/imageUpload';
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
  UserCheck,
  Lock,
  Phone,
} from 'lucide-react';

interface UserManagementPanelProps {
  authToken: string;
  currentUser: AuthUser;
  showUserDirectory: boolean;
  onProfileUpdated?: (updatedUser: AuthUser) => void;
}

const ROLE_BADGE_STYLES: Record<UserRole, string> = {
  'Super Admin': 'bg-stone-900 text-amber-200 border border-stone-800',
  Owner: 'bg-amber-100 text-amber-900 border border-amber-200',
  Admin: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
  Client: 'bg-stone-100 text-stone-700 border border-stone-200',
};

export const UserManagementPanel: React.FC<UserManagementPanelProps> = ({
  authToken,
  currentUser,
  showUserDirectory,
  onProfileUpdated,
}) => {
  const [users, setUsers] = useState<AuthUser[]>([]);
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
  const [isCreating, setIsCreating] = useState(false);

  // Password Reset Modal for specific user
  const [resetTarget, setResetTarget] = useState<AuthUser | null>(null);
  const [resetPasswordInput, setResetPasswordInput] = useState('');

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

  const fetchUsers = useCallback(async () => {
    if (!showUserDirectory) return;
    setIsLoading(true);
    try {
      const res = await fetch('/api/users', {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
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
  }, [authToken, showUserDirectory]);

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
    setIsSavingProfile(true);
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: profileName,
          whatsapp: profileWhatsapp,
          avatar: profileAvatar,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setProfileStatus({
          type: 'error',
          message: data.error || 'Gagal memperbarui profil.',
        });
        return;
      }
      setProfileStatus({
        type: 'success',
        message: 'Profil berhasil diperbarui.',
      });
      if (data.user && onProfileUpdated) {
        onProfileUpdated(data.user);
      }
      // Update local storage user session if present
      try {
        const rawUser = localStorage.getItem('aura_auth_user');
        if (rawUser) {
          const parsed = JSON.parse(rawUser);
          localStorage.setItem(
            'aura_auth_user',
            JSON.stringify({ ...parsed, ...data.user })
          );
        }
      } catch {
        // ignore
      }
    } catch {
      setProfileStatus({
        type: 'error',
        message: 'Terjadi kesalahan jaringan saat menyimpan profil.',
      });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusBanner(null);
    setIsCreating(true);
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: newName,
          username: newUsername,
          email: newEmail,
          password: newPassword,
          role: newRole,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusBanner({
          type: 'error',
          message: data.error || 'Gagal menambahkan akun.',
        });
        return;
      }
      setUsers((prev) => [...prev, data.user]);
      setNewName('');
      setNewUsername('');
      setNewEmail('');
      setNewPassword('');
      setStatusBanner({
        type: 'success',
        message: `Akun ${data.user.name} (${data.user.role}) berhasil ditambahkan.`,
      });
    } catch {
      setStatusBanner({
        type: 'error',
        message: 'Terjadi kesalahan jaringan saat membuat akun.',
      });
    } finally {
      setIsCreating(false);
    }
  };

  const handleUpdateRole = async (target: AuthUser, nextRole: UserRole) => {
    setStatusBanner(null);
    try {
      const res = await fetch(`/api/users/${target.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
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

  const handleResetUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setStatusBanner(null);
    try {
      const res = await fetch(`/api/users/${resetTarget.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ password: resetPasswordInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusBanner({
          type: 'error',
          message: data.error || 'Gagal mereset password pengguna.',
        });
        return;
      }
      setStatusBanner({
        type: 'success',
        message: `Password untuk ${resetTarget.email} berhasil diperbarui.`,
      });
      setResetTarget(null);
      setResetPasswordInput('');
    } catch {
      setStatusBanner({
        type: 'error',
        message: 'Gagal menghubungi server.',
      });
    }
  };

  const handleDeleteUser = async (target: AuthUser) => {
    setStatusBanner(null);
    try {
      const res = await fetch(`/api/users/${target.id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusBanner({
          type: 'error',
          message: data.error || 'Gagal menghapus akun.',
        });
        return;
      }
      setUsers((prev) => prev.filter((u) => u.id !== target.id));
      setStatusBanner({
        type: 'success',
        message: `Akun ${target.name} berhasil dihapus.`,
      });
    } catch {
      setStatusBanner({
        type: 'error',
        message: 'Terjadi kesalahan saat menghapus akun.',
      });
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

    setIsChangingPassword(true);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          currentPassword,
          newPassword: myNewPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPasswordStatus({
          type: 'error',
          message: data.error || 'Gagal mengganti password.',
        });
        return;
      }
      setCurrentPassword('');
      setMyNewPassword('');
      setConfirmMyPassword('');
      setPasswordStatus({
        type: 'success',
        message: 'Password akun Anda berhasil diperbarui.',
      });
    } catch {
      setPasswordStatus({
        type: 'error',
        message: 'Gagal menghubungi server autentikasi.',
      });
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
    <div className="max-w-5xl space-y-6">
      {/* Status Banner */}
      {statusBanner && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
            statusBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'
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

      {/* SECTION 1: PROFIL PENGGUNA & FOTO PROFIL */}
      <div className="bg-white p-6 rounded-xl border border-stone-200 shadow-xs space-y-6">
        <div className="flex items-center justify-between border-b border-stone-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-stone-900 text-amber-200 flex items-center justify-center">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-serif text-xl font-normal text-stone-950">
                Profil Pengguna &amp; Identitas
              </h3>
              <p className="text-xs text-stone-600">
                Kelola foto profil dan nama tampilan akun Anda. Username dan email bersifat permanen.
              </p>
            </div>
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
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-700'
            }`}
          >
            {profileStatus.message}
          </div>
        )}

        <form onSubmit={handleSaveProfile} className="space-y-6 text-xs">
          {/* Avatar Section */}
          <div className="flex flex-col sm:flex-row items-center gap-5">
            <div className="relative group">
              <div className="w-24 h-24 rounded-2xl bg-stone-100 border-2 border-stone-200 overflow-hidden flex items-center justify-center shadow-inner">
                {profileAvatar ? (
                  <img
                    src={profileAvatar}
                    alt={profileName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Users className="w-10 h-10 text-stone-400" />
                )}
              </div>
              <label
                htmlFor="avatar-upload"
                className="absolute inset-0 bg-stone-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white rounded-2xl cursor-pointer text-[10px] font-medium"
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
              <h4 className="font-semibold text-stone-900 text-sm">Foto Profil Atelier</h4>
              <p className="text-xs text-stone-500 leading-relaxed">
                Unggah foto terbaik Anda (format PNG, JPG, atau WEBP maks 5MB). Foto ini akan tampil pada header dashboard dan log aktivitas sistem.
              </p>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                <label
                  htmlFor="avatar-upload"
                  className="px-3.5 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg font-medium transition-colors cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Upload className={`w-3.5 h-3.5 ${isUploadingAvatar ? 'animate-bounce' : ''}`} />
                  <span>{isUploadingAvatar ? 'Mengunggah...' : 'Pilih Gambar File'}</span>
                </label>
                {profileAvatar && (
                  <button
                    type="button"
                    onClick={() => setProfileAvatar('')}
                    className="px-3 py-2 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                  >
                    Hapus Foto
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div>
              <label className="block font-semibold text-stone-700 mb-1">
                Nama Lengkap *
              </label>
              <input
                type="text"
                required
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-400"
              />
            </div>

            <div>
              <label className="block font-semibold text-stone-700 mb-1">
                Nomor WhatsApp
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="tel"
                  placeholder="Contoh: 081234567890 atau 6281234567890"
                  value={profileWhatsapp}
                  onChange={(e) => setProfileWhatsapp(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2.5 border border-stone-200 rounded-xl text-stone-900 font-mono focus:outline-none focus:ring-2 focus:ring-stone-400"
                />
              </div>
            </div>

            <div>
              <label className="flex items-center justify-between font-semibold text-stone-700 mb-1">
                <span>Username</span>
                <span className="inline-flex items-center gap-1 text-[10px] font-normal text-stone-400">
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
                className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl bg-stone-100 text-stone-500 font-mono cursor-not-allowed select-none"
              />
            </div>

            <div>
              <label className="flex items-center justify-between font-semibold text-stone-700 mb-1">
                <span>Email Terdaftar</span>
                <span className="inline-flex items-center gap-1 text-[10px] font-normal text-stone-400">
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
                className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl bg-stone-100 text-stone-500 cursor-not-allowed select-none"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={isSavingProfile}
              className="px-5 py-2.5 bg-stone-900 hover:bg-stone-800 text-white rounded-xl font-medium transition-colors shadow-xs disabled:opacity-60"
            >
              {isSavingProfile ? 'Menyimpan...' : 'Simpan Perubahan Profil'}
            </button>
          </div>
        </form>
      </div>

      {/* SECTION 2: KEAMANAN AKUN & GANTI PASSWORD */}
      <div className="bg-white p-6 rounded-xl border border-stone-200 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5 text-stone-950 font-serif text-lg font-semibold">
          <KeyRound className="w-5 h-5 text-stone-700" />
          <span>Keamanan Akun &amp; Ganti Password</span>
        </div>
        <p className="text-xs text-stone-600">
          Pastikan Anda menggunakan password yang kuat minimal 6 karakter kombinasi huruf dan angka.
        </p>

        {passwordStatus && (
          <div
            className={`p-3 rounded-lg text-xs border ${
              passwordStatus.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-700'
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
            <label className="block font-semibold text-stone-700 mb-1">
              Password Saat Ini *
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl text-stone-900 focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-semibold text-stone-700 mb-1">
              Password Baru *
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={myNewPassword}
              onChange={(e) => setMyNewPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl text-stone-900 focus:outline-none"
            />
          </div>
          <div>
            <label className="block font-semibold text-stone-700 mb-1">
              Ulangi Password Baru *
            </label>
            <div className="flex gap-2">
              <input
                type="password"
                required
                minLength={6}
                value={confirmMyPassword}
                onChange={(e) => setConfirmMyPassword(e.target.value)}
                className="flex-1 px-3.5 py-2.5 border border-stone-200 rounded-xl text-stone-900 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isChangingPassword}
                className="px-4 py-2.5 bg-stone-900 hover:bg-stone-800 text-white rounded-xl font-medium whitespace-nowrap transition-colors disabled:opacity-60"
              >
                {isChangingPassword ? 'Menyimpan...' : 'Ganti Password'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* SECTION 3: REKOMENDASI PENGELOLAAN PROFIL & KEAMANAN */}
      <div className="bg-white p-6 rounded-xl border border-stone-200 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5 text-stone-950 font-serif text-lg font-semibold">
          <Sparkles className="w-5 h-5 text-amber-600" />
          <span>Rekomendasi Profil &amp; Keamanan Sistem</span>
        </div>
        <p className="text-xs text-stone-600">
          Rekomendasi otomatis untuk memastikan akun atelier dan keamanan operasional Anda selalu optimal.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          {recommendations.map((rec, i) => (
            <div
              key={i}
              className={`p-4 rounded-xl border transition-colors flex items-start gap-3 ${
                rec.done
                  ? 'bg-emerald-50/50 border-emerald-200/80 text-emerald-900'
                  : 'bg-stone-50 border-stone-200 text-stone-800'
              }`}
            >
              <div
                className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                  rec.done ? 'bg-emerald-200 text-emerald-800' : 'bg-stone-200 text-stone-700'
                }`}
              >
                {rec.done ? '✓' : 'i'}
              </div>
              <div className="space-y-1">
                <h5 className="font-semibold">{rec.title}</h5>
                <p className="text-[11px] text-stone-600 leading-relaxed">{rec.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* SECTION 4: MANAJEMEN AKUN TIM & ROLE (Super Admin & Owner only) */}
      {showUserDirectory && (
        <div className="space-y-6 pt-2">
          {/* Role Matrix Guide */}
          <div className="bg-white p-6 rounded-xl border border-stone-200 shadow-xs">
            <div className="flex items-center gap-2.5 text-stone-950 font-serif text-lg font-semibold mb-3">
              <Shield className="w-5 h-5 text-amber-600" />
              <span>Pembagian Hak Akses Tim (Role)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200/80">
                <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-stone-900 text-amber-200 mb-1.5">
                  Super Admin
                </span>
                <p className="text-stone-600 leading-relaxed">
                  Akses penuh seluruh sistem, pengaturan beranda, integrasi, serta kelola semua akun &amp; role.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200/80">
                <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-900 mb-1.5">
                  Owner
                </span>
                <p className="text-stone-600 leading-relaxed">
                  Kelola operasional, tampilan beranda, integrasi, serta akun Admin &amp; Client.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200/80">
                <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-800 mb-1.5">
                  Admin
                </span>
                <p className="text-stone-600 leading-relaxed">
                  Kelola pesanan &amp; WhatsApp, jadwal, paket harga, portofolio, dan moderasi ulasan.
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200/80">
                <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-stone-200 text-stone-800 mb-1.5">
                  Client
                </span>
                <p className="text-stone-600 leading-relaxed">
                  Portal khusus pelanggan untuk memantau status pesanan pribadi dan mengirim ulasan.
                </p>
              </div>
            </div>
          </div>

          {/* Add New User Card */}
          <div className="bg-white p-6 rounded-xl border border-stone-200 shadow-xs space-y-4">
            <div className="flex items-center gap-2 text-stone-950 font-serif text-lg font-semibold">
              <UserPlus className="w-5 h-5 text-stone-700" />
              <span>Tambah Akun Tim Baru</span>
            </div>

            <form
              onSubmit={handleCreateUser}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs"
            >
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Nama Lengkap *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Nama pengguna"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full px-3 py-2.5 border border-stone-200 rounded-xl text-stone-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Username *
                </label>
                <input
                  type="text"
                  required
                  placeholder="username"
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  className="w-full px-3 py-2.5 border border-stone-200 rounded-xl text-stone-900 font-mono focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Email *
                </label>
                <input
                  type="email"
                  required
                  placeholder="nama@email.com"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  className="w-full px-3 py-2.5 border border-stone-200 rounded-xl text-stone-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Password *
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  placeholder="Min. 6 karakter"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2.5 border border-stone-200 rounded-xl text-stone-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Role *
                </label>
                <div className="flex gap-2">
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                    className="flex-1 px-2.5 py-2.5 border border-stone-200 rounded-xl text-stone-900 bg-white focus:outline-none"
                  >
                    {assignableRoles.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={isCreating}
                    className="px-3.5 py-2.5 bg-stone-900 hover:bg-stone-800 text-white rounded-xl font-medium whitespace-nowrap transition-colors disabled:opacity-60"
                  >
                    {isCreating ? 'Menyimpan...' : 'Tambah'}
                  </button>
                </div>
              </div>
            </form>
          </div>

          {/* Registered Users Table */}
          <div className="bg-white rounded-xl border border-stone-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-stone-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-stone-700" />
                <h4 className="text-xs font-semibold text-stone-800 uppercase tracking-wider">
                  Daftar Akun Terdaftar ({users.length})
                </h4>
              </div>
              <button
                type="button"
                onClick={fetchUsers}
                disabled={isLoading}
                className="px-2.5 py-1.5 text-xs text-stone-600 hover:text-stone-900 bg-stone-100 hover:bg-stone-200 rounded-lg flex items-center gap-1 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                <span>Muat Ulang</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px] text-stone-800">
                <thead className="bg-stone-100/90 border-b border-stone-200 text-stone-700 font-bold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="p-3.5">Nama &amp; Email</th>
                    <th className="p-3.5">Username</th>
                    <th className="p-3.5">Role</th>
                    <th className="p-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200/80">
                  {users.map((u) => {
                    const isSelf = u.id === currentUser.id;
                    const editable = canModifyTarget(u);
                    return (
                      <tr key={u.id} className="hover:bg-stone-50/70 transition-colors">
                        <td className="p-3.5">
                          <div className="font-semibold text-stone-900 flex items-center gap-1.5">
                            <span>{u.name}</span>
                            {isSelf && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 bg-amber-50 text-amber-800 rounded">
                                Akun Anda
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-stone-500">{u.email}</div>
                        </td>
                        <td className="p-3.5 font-mono text-stone-700">{u.username}</td>
                        <td className="p-3.5">
                          {editable && !isSelf ? (
                            <select
                              value={u.role}
                              onChange={(e) =>
                                handleUpdateRole(u, e.target.value as UserRole)
                              }
                              className="px-2.5 py-1 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none"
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
                        <td className="p-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {editable && (
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTarget(u);
                                  setResetPasswordInput('');
                                }}
                                className="px-2.5 py-1 text-xs text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-md transition-colors inline-flex items-center gap-1"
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
                                className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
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
                  {users.length === 0 && !isLoading && (
                    <tr>
                      <td colSpan={4} className="p-6 text-center text-stone-400">
                        Belum ada data pengguna.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-60 bg-stone-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-stone-200 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-stone-100">
              <h4 className="font-serif text-lg font-normal text-stone-950">
                Reset Password Pengguna
              </h4>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="text-stone-400 hover:text-stone-700 text-base leading-none"
              >
                &times;
              </button>
            </div>
            <p className="text-stone-600">
              Masukkan password baru untuk <strong className="text-stone-900">{resetTarget.name}</strong> ({resetTarget.email}).
            </p>
            <form onSubmit={handleResetUserPassword} className="space-y-3">
              <input
                type="password"
                required
                minLength={6}
                autoFocus
                placeholder="Password baru (min. 6 karakter)"
                value={resetPasswordInput}
                onChange={(e) => setResetPasswordInput(e.target.value)}
                className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-3.5 py-2 text-stone-600 hover:text-stone-900"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-stone-900 text-white rounded-lg hover:bg-stone-800 font-medium"
                >
                  Simpan Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
