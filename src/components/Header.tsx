import React, { useEffect, useState } from 'react';
import { Database, LogIn, LogOut, Image as ImageIcon, CheckCircle2 } from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { signInWithPopup, signOut, onAuthStateChanged, User } from 'firebase/auth';

interface HeaderProps {
  stats: {
    totalProducts: number;
    withImageData?: number;
    priceStats: { avg: number; min: number; max: number };
  } | null;
  onRefresh: () => void;
}

export const Header: React.FC<HeaderProps> = ({ stats }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        try {
          const token = await currentUser.getIdToken();
          await fetch('/api/auth/sync', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
          });
        } catch (err) {
          console.error('Failed to sync auth user to PostgreSQL:', err);
        }
      }
    });
    return () => unsubscribe();
  }, []);

  const handleSignIn = async () => {
    try {
      setLoadingAuth(true);
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: any) {
      console.error('Sign-in failed:', err);
    } finally {
      setLoadingAuth(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.error('Sign-out failed:', err);
    }
  };

  return (
    <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur sticky top-0 z-40">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="relative flex items-center justify-center w-11 h-11 rounded-xl bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-900 shadow-md shadow-blue-500/20 ring-1 ring-white/10">
            <span className="text-xl font-black tracking-tight text-white">Ki</span>
            {/* Indomaret brand flag stripe decoration */}
            <div className="absolute -bottom-1 flex h-1 w-7 rounded-full overflow-hidden shadow">
              <span className="w-1/3 bg-blue-500"></span>
              <span className="w-1/3 bg-red-500"></span>
              <span className="w-1/3 bg-amber-400"></span>
            </div>
          </div>

          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-white tracking-tight flex items-center gap-2">
                KlikIndomaret <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-sky-300">Scraper & SQL Storage</span>
              </h1>
              <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                Cloud SQL Active
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Scraping judul, harga, dan unduh gambar otomatis ke database PostgreSQL (Base64)
            </p>
          </div>
        </div>

        {/* Quick Stats & Auth */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-3 px-3.5 py-1.5 rounded-lg bg-slate-800/80 border border-slate-700/60 text-xs">
            <div className="flex items-center gap-1.5 text-slate-300">
              <Database className="w-3.5 h-3.5 text-blue-400" />
              <span>Tersimpan:</span>
              <strong className="text-white font-mono text-sm">
                {stats?.totalProducts ?? 0}
              </strong>
              <span className="text-slate-400">item</span>
            </div>

            <span className="w-px h-3.5 bg-slate-700" />

            <div className="flex items-center gap-1.5 text-emerald-400">
              <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
              <span>Gambar SQL:</span>
              <strong className="font-mono text-sm">
                {stats?.withImageData ?? stats?.totalProducts ?? 0}
              </strong>
            </div>

            {stats && stats.totalProducts > 0 && (
              <>
                <span className="w-px h-3.5 bg-slate-700" />
                <div className="text-slate-300">
                  <span className="text-slate-400">Rata-rata: </span>
                  <strong className="text-amber-300 font-mono">
                    Rp {stats.priceStats.avg.toLocaleString('id-ID')}
                  </strong>
                </div>
              </>
            )}
          </div>

          {/* User Profile / Google Sign-In */}
          {user ? (
            <div className="flex items-center gap-2.5 px-3 py-1 rounded-lg bg-slate-800 border border-slate-700 text-xs">
              {user.photoURL ? (
                <img src={user.photoURL} alt={user.displayName || 'User'} className="w-6 h-6 rounded-full ring-1 ring-blue-500" />
              ) : (
                <div className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-[10px]">
                  {user.email?.charAt(0).toUpperCase()}
                </div>
              )}
              <span className="text-slate-300 max-w-[120px] truncate font-medium">
                {user.displayName || user.email}
              </span>
              <button
                onClick={handleSignOut}
                title="Keluar"
                className="text-slate-400 hover:text-red-400 transition-colors p-1"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              onClick={handleSignIn}
              disabled={loadingAuth}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 hover:text-blue-200 border border-blue-500/30 text-xs font-medium transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Google Sign-In</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
