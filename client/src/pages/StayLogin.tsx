import { useState } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import { useRoomContext, useRoomLogin, roomAccessError } from "@/hooks/use-room-access";
import "@/components/room-access.css";

export default function StayLogin({ hotelId, roomNumber }: { hotelId: number; roomNumber: string }) {
  const context = useRoomContext(hotelId, roomNumber);
  const login = useRoomLogin();
  const [guestName, setGuestName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const validRoute = Number.isSafeInteger(hotelId) && hotelId > 0 && !!roomNumber;
  return (
    <main className="ra-surface min-h-[100dvh] flex items-center justify-center px-5 py-10">
      <div className="w-full max-w-md">
        <header className="mb-8 text-center">
          <img src="/app-logo.png" alt="" className="w-16 h-16 rounded-xl mx-auto mb-4" />
          <h1 className="text-3xl text-white">StreamDeck <span className="text-primary">Mobile</span></h1>
          <p className="mt-2 text-sm uppercase tracking-widest text-gray-400">Your stay. Your entertainment.</p>
        </header>
        <section className="ra-card !p-6 sm:!p-8">
          {validRoute && context.isPending ? (
            <div role="status" className="ra-loading"><p className="ra-note">Checking your room…</p><div /><div /></div>
          ) : context.isError || !validRoute || !context.data ? (
            <div className="space-y-4">
              <h2 className="text-xl text-white">Room unavailable</h2>
              <p role="alert" className="ra-error">{validRoute ? roomAccessError(context.error) : "This room is unavailable. Please ask reception to check your room QR."}</p>
              {validRoute && <button className="ra-button w-full" onClick={() => context.refetch()}>Retry room check</button>}
              <p className="ra-note">Reception can help you find the correct QR and issue a new room pass.</p>
            </div>
          ) : (
            <>
              <div className="flex items-start gap-3 mb-6">
                <div className="rounded-xl bg-primary/15 text-primary p-3"><KeyRound className="h-6 w-6" aria-hidden="true" /></div>
                <div className="min-w-0"><p className="text-sm text-gray-400 break-words">{context.data.hotelName}</p><h2 className="text-2xl text-white break-words">Room {context.data.roomNumber}</h2></div>
              </div>
              <p className="ra-note mb-6">Enter the guest name and eight-digit password provided by reception.</p>
              <form className="space-y-5" onSubmit={async (event) => {
                event.preventDefault();
                if (login.isPending) return;
                setError("");
                try {
                  await login.mutateAsync({ hotelId, roomNumber, guestName: guestName.trim(), password });
                  setPassword("");
                  login.reset();
                } catch (err) {
                  setError(roomAccessError(err));
                  setPassword("");
                  login.reset();
                }
              }}>
                <label className="ra-field" htmlFor="stay-guest-name">Guest name
                  <input id="stay-guest-name" data-testid="input-stay-guest-name" className="ra-input" autoComplete="name" maxLength={100} required value={guestName} onChange={e => setGuestName(e.target.value)} disabled={login.isPending} aria-describedby="stay-name-hint" />
                </label>
                <p id="stay-name-hint" className="ra-note !text-xs">Use the name exactly as shown on your room pass.</p>
                <label className="ra-field" htmlFor="stay-password">Eight-digit password
                  <input id="stay-password" data-testid="input-stay-password" className="ra-input font-mono tracking-widest" type={showPassword ? "text" : "password"} inputMode="numeric" autoComplete="off" pattern="[0-9]{8}" maxLength={8} required value={password} onChange={e => setPassword(e.target.value.replace(/\D/g, ""))} disabled={login.isPending} aria-describedby={error ? "stay-login-error" : undefined} />
                </label>
                <label className="flex items-center gap-3 text-sm text-gray-300 min-h-11"><input className="h-4 w-4 accent-primary" type="checkbox" checked={showPassword} onChange={e => setShowPassword(e.target.checked)} />Show password</label>
                {error && <p id="stay-login-error" role="alert" className="ra-error">{error}</p>}
                <button className="ra-button ra-primary w-full" type="submit" data-testid="button-stay-login" disabled={login.isPending || !guestName.trim() || password.length !== 8}>{login.isPending ? "Signing in…" : "Sign in to your room"}</button>
              </form>
              <div className="flex gap-2 mt-6 pt-5 border-t border-white/10"><ShieldCheck className="h-4 w-4 shrink-0 text-gray-400 mt-1" /><p className="ra-note !text-xs">Your room pass is valid only for your stay. If it has expired, please contact reception.</p></div>
            </>
          )}
        </section>
        <p className="text-center text-xs text-gray-500 mt-6">Guest access provided by your hotel</p>
      </div>
    </main>
  );
}
