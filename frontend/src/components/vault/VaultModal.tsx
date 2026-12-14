import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import {
  VaultDocument,
  VaultTag,
  deleteVaultDocument,
  downloadVaultFileAsFile,
  listVaultDocuments,
  saveBlobToVault,
  updateVaultDocumentMeta,
} from '../../lib/cloud-vault';
import { downloadBlob, formatBytes } from '../../lib/file-utils';
import {
  Cloud,
  Download,
  FileText,
  Loader2,
  LogOut,
  Search,
  Star,
  Trash2,
  Upload,
  X,
  AlertCircle,
  FolderCheck,
  Mail,
  Lock,
  User as UserIcon,
  CheckCircle2,
} from 'lucide-react';

interface VaultModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPickFileForTool?: (file: File) => void;
}

const TAG_STYLES: Record<VaultTag, string> = {
  Important: 'bg-amber-50 text-amber-700 border-amber-200',
  Repeated: 'bg-blue-50 text-blue-700 border-blue-200',
  Template: 'bg-purple-50 text-purple-700 border-purple-200',
  General: 'bg-slate-100 text-slate-600 border-slate-200',
};

export const GoogleLogo: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

export const VaultModal: React.FC<VaultModalProps> = ({
  isOpen,
  onClose,
  onPickFileForTool,
}) => {
  const {
    user,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    resetPassword,
    signOut,
    authError,
    clearAuthError,
  } = useAuth();
  const [docs, setDocs] = useState<VaultDocument[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [filterTag, setFilterTag] = useState<'All' | 'Starred' | VaultTag>('All');
  const [uploadTag, setUploadTag] = useState<VaultTag>('Important');
  const [search, setSearch] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Email/Password auth form state
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const loadDocs = async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const list = await listVaultDocuments(user.uid);
      setDocs(list);
    } catch (err: any) {
      setError(err?.message || 'Unable to load cloud vault.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && user) {
      loadDocs();
    }
  }, [isOpen, user?.uid]);

  if (!isOpen) return null;

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    clearAuthError();

    if (!email.trim() || !password) {
      setError('Please enter both email and password.');
      return;
    }

    setAuthSubmitting(true);
    try {
      if (authMode === 'signup') {
        await signUpWithEmail(email, password, displayName);
      } else {
        await signInWithEmail(email, password);
      }
    } catch (err: any) {
      setError(err?.message || 'Authentication failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    setError(null);
    setInfoMsg(null);
    clearAuthError();
    if (!email.trim()) {
      setError('Enter your email address above first to receive a password reset link.');
      return;
    }
    setAuthSubmitting(true);
    try {
      await resetPassword(email);
      setInfoMsg(`Password reset email sent to ${email.trim()}. Check your inbox.`);
    } catch (err: any) {
      setError(err?.message || 'Could not send password reset email.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!user || !e.target.files?.length) return;
    setUploading(true);
    setError(null);
    try {
      const files = Array.from(e.target.files);
      for (const f of files) {
        const saved = await saveBlobToVault(
          user.uid,
          f,
          f.name,
          uploadTag,
          uploadTag === 'Important'
        );
        setDocs((prev) => [saved, ...prev]);
      }
    } catch (err: any) {
      setError(err?.message || 'Upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDownload = async (item: VaultDocument) => {
    if (!user) return;
    setBusyDocId(item.id);
    setError(null);
    try {
      const file = await downloadVaultFileAsFile(user.uid, item);
      downloadBlob(file, item.name);
    } catch (err: any) {
      setError(err?.message || 'Download failed.');
    } finally {
      setBusyDocId(null);
    }
  };

  const handleUseInTool = async (item: VaultDocument) => {
    if (!user || !onPickFileForTool) return;
    setBusyDocId(item.id);
    setError(null);
    try {
      const file = await downloadVaultFileAsFile(user.uid, item);
      onPickFileForTool(file);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not load document into tool.');
    } finally {
      setBusyDocId(null);
    }
  };

  const handleToggleStar = async (item: VaultDocument) => {
    if (!user) return;
    const nextStar = !item.starred;
    setDocs((prev) => prev.map((d) => (d.id === item.id ? { ...d, starred: nextStar } : d)));
    try {
      await updateVaultDocumentMeta(user.uid, item.id, { starred: nextStar });
    } catch (err: any) {
      setError(err?.message);
    }
  };

  const handleDelete = async (item: VaultDocument) => {
    if (!user) return;
    setBusyDocId(item.id);
    try {
      await deleteVaultDocument(user.uid, item);
      setDocs((prev) => prev.filter((d) => d.id !== item.id));
    } catch (err: any) {
      setError(err?.message || 'Delete failed.');
    } finally {
      setBusyDocId(null);
    }
  };

  const filteredDocs = docs.filter((d) => {
    const matchesTag =
      filterTag === 'All'
        ? true
        : filterTag === 'Starred'
        ? d.starred
        : d.tag === filterTag;
    const matchesSearch =
      !search.trim() || d.name.toLowerCase().includes(search.toLowerCase());
    return matchesTag && matchesSearch;
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center">
              <Cloud size={20} />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                My Online PDF Vault
              </h2>
              <p className="text-xs text-slate-500">
                Store repeated templates and important PDFs in your account
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5">
          {(error || authError) && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
              <AlertCircle size={16} className="text-rose-600 flex-shrink-0 mt-0.5" />
              <span>{error || authError}</span>
            </div>
          )}

          {infoMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2">
              <CheckCircle2 size={16} className="text-emerald-600 flex-shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {!user ? (
            <div className="py-4 max-w-md mx-auto space-y-5">
              <div className="text-center space-y-2">
                <div className="w-14 h-14 rounded-2xl bg-blue-50 text-brand-600 flex items-center justify-center mx-auto">
                  <FolderCheck size={28} />
                </div>
                <h3 className="text-lg font-bold text-slate-900">
                  Sign in to Your Cloud PDF Vault
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Keep important PDFs, letterheads, contracts, and frequently edited templates saved online and load them into any of the 24 tools in one click.
                </p>
              </div>

              {/* Google Sign-In Button */}
              <button
                type="button"
                disabled={authSubmitting}
                onClick={() => {
                  setError(null);
                  setInfoMsg(null);
                  signInWithGoogle().catch(() => {});
                }}
                className="w-full inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-xl bg-white border border-slate-300 hover:border-slate-400 hover:bg-slate-50 text-slate-800 font-bold text-sm shadow-sm transition-all"
              >
                <GoogleLogo size={18} />
                <span>Continue with Google</span>
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-200" />
                <span className="flex-shrink mx-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Or with Email
                </span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              {/* Sign In / Create Account Tabs */}
              <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-xl text-xs font-bold">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signin');
                    setError(null);
                    setInfoMsg(null);
                    clearAuthError();
                  }}
                  className={`py-2 rounded-lg transition-all ${
                    authMode === 'signin'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signup');
                    setError(null);
                    setInfoMsg(null);
                    clearAuthError();
                  }}
                  className={`py-2 rounded-lg transition-all ${
                    authMode === 'signup'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {/* Email / Password Form */}
              <form onSubmit={handleEmailSubmit} className="space-y-3">
                {authMode === 'signup' && (
                  <div className="relative">
                    <UserIcon
                      size={15}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Full name (optional)"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                    />
                  </div>
                )}

                <div className="relative">
                  <Mail
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email address"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                  />
                </div>

                <div className="relative">
                  <Lock
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={authMode === 'signup' ? 'Password (min 6 characters)' : 'Password'}
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                  />
                </div>

                {authMode === 'signin' && (
                  <div className="text-right">
                    <button
                      type="button"
                      onClick={handleForgotPassword}
                      className="text-[11px] font-semibold text-brand-600 hover:text-brand-700"
                    >
                      Forgot password?
                    </button>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full py-3 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-bold text-xs shadow-sm transition-colors flex items-center justify-center gap-2"
                >
                  {authSubmitting && <Loader2 size={14} className="animate-spin" />}
                  <span>
                    {authMode === 'signup' ? 'Create Account & Open Vault' : 'Sign In with Email'}
                  </span>
                </button>
              </form>
            </div>
          ) : (
            <>
              {/* Account Bar + Upload Action */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Account avatar'}
                      className="w-9 h-9 rounded-full border border-slate-200"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-brand-600 text-white font-bold flex items-center justify-center text-sm">
                      {(user.displayName || user.email || 'U')[0].toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">
                      {user.displayName || user.email || 'Signed-in User'}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{user.email}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={uploadTag}
                    onChange={(e) => setUploadTag(e.target.value as VaultTag)}
                    className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
                  >
                    <option value="Important">Tag: Important</option>
                    <option value="Repeated">Tag: Repeated</option>
                    <option value="Template">Tag: Template</option>
                    <option value="General">Tag: General</option>
                  </select>

                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs"
                  >
                    {uploading ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Upload size={14} />
                    )}
                    <span>{uploading ? 'Saving...' : 'Upload PDF / DOCX'}</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    onChange={handleUploadFiles}
                    className="hidden"
                  />

                  <button
                    type="button"
                    onClick={() => signOut()}
                    className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                    title="Sign out"
                  >
                    <LogOut size={15} />
                  </button>
                </div>
              </div>

              {/* Search & Tag Filters */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                  {(['All', 'Starred', 'Important', 'Repeated', 'Template'] as const).map(
                    (tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setFilterTag(tab)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                          filterTag === tab
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {tab}
                      </button>
                    )
                  )}
                </div>

                <div className="relative sm:w-56">
                  <Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter saved files..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                  />
                </div>
              </div>

              {/* Document List */}
              {loading ? (
                <div className="py-12 text-center">
                  <Loader2 size={28} className="text-brand-600 animate-spin mx-auto mb-2" />
                  <p className="text-xs text-slate-500">Loading your saved documents...</p>
                </div>
              ) : filteredDocs.length === 0 ? (
                <div className="py-10 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 space-y-2">
                  <p className="text-sm font-semibold text-slate-700">
                    No saved documents {filterTag !== 'All' ? `in "${filterTag}"` : 'yet'}
                  </p>
                  <p className="text-xs text-slate-400">
                    Upload repeated or important PDFs above, or click "Save to My Cloud Vault" after processing any file.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredDocs.map((item) => {
                    const isBusy = busyDocId === item.id;
                    return (
                      <div
                        key={item.id}
                        className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-brand-300 transition-colors flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => handleToggleStar(item)}
                            className={`p-1.5 rounded-lg transition-colors ${
                              item.starred
                                ? 'text-amber-500 bg-amber-50'
                                : 'text-slate-300 hover:text-amber-500'
                            }`}
                            title={item.starred ? 'Remove star' : 'Mark important'}
                          >
                            <Star size={16} fill={item.starred ? 'currentColor' : 'none'} />
                          </button>

                          <div className="w-9 h-9 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center flex-shrink-0">
                            <FileText size={18} />
                          </div>

                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {item.name}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[10px] text-slate-400">
                              <span>{formatBytes(item.size)}</span>
                              <span>•</span>
                              <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                              <span
                                className={`px-1.5 py-0.2 rounded-full border font-semibold ${
                                  TAG_STYLES[item.tag || 'General']
                                }`}
                              >
                                {item.tag || 'General'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {onPickFileForTool && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleUseInTool(item)}
                              className="px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold"
                            >
                              {isBusy ? 'Loading...' : 'Use in Tool'}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDownload(item)}
                            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-brand-600 hover:border-brand-300"
                            title="Download"
                          >
                            <Download size={14} />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(item)}
                            className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-300"
                            title="Delete from Vault"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
