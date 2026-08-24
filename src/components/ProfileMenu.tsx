'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, LogOut } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

interface Profile {
  email: string;
  name: string;
  photo: string;
}

/**
 * Avatar + name button that opens a small dropdown with just "Log out" — mirrors
 * website-build-tool's profile chip (public/nav.js: .profile/.avbtn/.dropdown) so the two apps'
 * account menus feel like the same product.
 */
export function ProfileMenu() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setProfile(data);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!open) return;
    function onClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('click', onClickOutside);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('click', onClickOutside);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleLogout = async () => {
    // CRO-only logout: clears cro_session (the sole access authority) and, best-effort, the
    // Supabase session riding alongside it. Deliberately never touches TED — no redirect there, no
    // TED-side sign-out call — so logging out of CRO leaves TED signed in. "Continue with TED" on
    // the login page below then reconfirms the still-live TED session with no second login.
    const supabase = createClient();
    await supabase.auth.signOut().catch(() => {});
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    const appUrl = process.env.NEXT_PUBLIC_APP_URL;
    if (appUrl) {
      window.location.href = `${appUrl}/login`;
    } else {
      router.push('/login');
    }
  };

  const name = profile?.name || profile?.email || 'Growth99 team';
  const initial = (name.trim()[0] || 'G').toUpperCase();

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label="Account menu"
        className={`flex items-center gap-2 pl-1 pr-3 py-1 rounded-full border bg-white shadow-sm transition-colors ${
          open ? 'border-indigo-500' : 'border-slate-200 hover:bg-slate-50'
        }`}
      >
        {profile?.photo && !photoFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={profile.photo}
            alt=""
            referrerPolicy="no-referrer"
            className="w-7 h-7 rounded-full object-cover"
            onError={() => setPhotoFailed(true)}
          />
        ) : (
          <span className="w-7 h-7 rounded-full bg-gradient-to-br from-indigo-500 to-pink-500 text-white text-xs font-bold flex items-center justify-center">
            {initial}
          </span>
        )}
        <span className="hidden sm:block text-xs font-bold text-slate-700 max-w-[140px] truncate">
          {name}
        </span>
        <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-[calc(100%+10px)] w-40 bg-white border border-slate-200 rounded-2xl shadow-lg p-1.5 z-50"
        >
          <button
            role="menuitem"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-sm font-semibold text-red-500 hover:bg-red-50 transition-colors text-left"
          >
            <LogOut className="w-4 h-4" /> Log out
          </button>
        </div>
      )}
    </div>
  );
}
