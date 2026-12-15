"use client";

import { FormEvent, useState } from "react";
import { ArrowRight, Boxes, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";

type Mode = "login" | "register" | "forgot";
type OtpState = { email: string; purpose: "REGISTER" | "LOGIN"; code: string } | null;
type ResetState = { email: string; code: string; newPassword: string; confirmPassword: string } | null;

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState<OtpState>(null);
  const [resetState, setResetState] = useState<ResetState>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [password, setPassword] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setNotice("");
    const form = new FormData(event.currentTarget);
    const trimmedEmail = email.trim();

    if (mode === "forgot") {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail }),
      });
      const data = await response.json().catch(() => null);
      setLoading(false);
      if (!response.ok) {
        setError(data?.error ?? "Permintaan reset kata sandi gagal diproses.");
        return;
      }
      setResetState({ email: trimmedEmail, code: "", newPassword: "", confirmPassword: "" });
      setNotice(
        data?.devOtp
          ? `Kode uji lokal: ${data.devOtp}`
          : "Jika email terdaftar, kode OTP 6 angka sudah dikirim. Periksa kotak masuk atau folder spam Anda.",
      );
      return;
    }

    const body = mode === "register"
      ? { name: form.get("name"), email: trimmedEmail, password }
      : { email: trimmedEmail, password };
    const response = await fetch(`/api/auth/${mode}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok && !data?.requiresOtp) {
      setError(data?.error ?? "Permintaan gagal diproses.");
      setLoading(false);
      return;
    }
    if (data?.requiresOtp) {
      setOtp({ email: data.email, purpose: data.purpose, code: "" });
      if (data.devOtp) {
        setNotice(`Kode uji lokal: ${data.devOtp}`);
      } else if (data.error) {
        setError(data.error);
      }
      setLoading(false);
      return;
    }
    if (data?.success) {
      router.push("/");
      router.refresh();
      return;
    }
    setError("Login berhasil diproses, tetapi sesi belum dibuat.");
    setLoading(false);
  }

  async function verifyOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!otp) return;
    setLoading(true);
    setError("");
    setNotice("");
    const response = await fetch("/api/auth/verify-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(otp),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      setError(data?.error ?? "Verifikasi gagal.");
      setLoading(false);
      return;
    }
    router.push("/");
    router.refresh();
  }

  async function resendOtp(targetEmail: string, purpose: "REGISTER" | "LOGIN" | "RESET_PASSWORD") {
    setLoading(true);
    setError("");
    setNotice("");
    const response = await fetch("/api/auth/resend-otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: targetEmail, purpose }),
    });
    const data = await response.json().catch(() => null);
    setLoading(false);
    if (!response.ok) {
      setError(data?.error ?? "OTP gagal dikirim ulang.");
      return;
    }
    setNotice(data?.devOtp ? `Kode uji lokal baru: ${data.devOtp}` : "Kode OTP baru sudah dikirim ke email.");
  }

  async function submitResetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resetState) return;
    setError("");
    setNotice("");
    if (resetState.newPassword.length < 8) {
      setError("Kata sandi baru minimal 8 karakter.");
      return;
    }
    if (resetState.newPassword !== resetState.confirmPassword) {
      setError("Konfirmasi kata sandi tidak cocok.");
      return;
    }
    setLoading(true);
    const response = await fetch("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: resetState.email,
        code: resetState.code,
        newPassword: resetState.newPassword,
      }),
    });
    const data = await response.json().catch(() => null);
    setLoading(false);
    if (!response.ok) {
      setError(data?.error ?? "Gagal mengatur ulang kata sandi.");
      return;
    }
    setEmail(resetState.email);
    setResetState(null);
    setMode("login");
    setPassword("");
    setShowPassword(false);
    setNotice("Kata sandi berhasil diubah. Silakan masuk dengan kata sandi baru.");
  }

  function switchMode(next: Mode) {
    setMode(next);
    setOtp(null);
    setResetState(null);
    setError("");
    setNotice("");
    setPassword("");
  }

  return (
    <main className="wd-light-scope relative z-[1] flex min-h-svh items-center justify-center px-4 py-8">
      <div className="grid w-full max-w-[980px] overflow-hidden rounded-[28px] border border-[#fffdf6]/55 bg-[#f7eadd]/92 shadow-[0_30px_90px_rgb(35_21_14_/_32%)] backdrop-blur-2xl md:grid-cols-[1.02fr_.98fr]">
        <div
          className="relative hidden min-h-[560px] flex-col justify-between p-10 text-[#fff6e9] md:flex"
          style={{
            background:
              "radial-gradient(ellipse at 12% 0%, rgb(58 147 129 / 55%), transparent 58%), linear-gradient(160deg, #1d2f2c, #0b2320 55%, #171310)",
          }}
        >
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-full bg-[#fff9f3] text-[#241b17]">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3.4 6.2 7 17.8l5-7.6 5 7.6 3.6-11.6" />
              </svg>
            </span>
            <span className="text-lg font-extrabold tracking-[0.14em]">WAREFLOW</span>
          </div>

          <div className="max-w-sm">
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#9fd8c9]">Manajemen stok yang lebih rapi</p>
            <h1 className="mt-4 text-[38px] font-extrabold leading-[1.05] tracking-[-0.05em]">
              Tahu barangnya. Tahu tempatnya.
            </h1>
            <p className="mt-5 text-[13px] leading-6 text-[#b9d6cc]">
              Kelola barang, pembelian, lokasi, dan pergerakan stok dalam satu ruang kerja.
            </p>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-[#9ab8ae]">
            <ShieldCheck size={15} /> Verifikasi dua langkah untuk akun Anda
          </div>
        </div>

        <div className="p-7 sm:p-10">
          <div className="mx-auto max-w-sm">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#fff9f3] text-[#241b17] md:hidden">
              <Boxes size={20} />
            </div>
            {otp ? (
              <>
                <p className="mt-8 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8d999f] md:mt-14">Verifikasi keamanan</p>
                <h2 className="mt-2 text-[26px] font-extrabold tracking-[-0.04em]">Masukkan kode OTP</h2>
                <p className="mt-2 text-xs leading-5 text-[#8d999f]">
                  Kode 6 angka dikirim ke <b className="text-[#4f6660]">{otp.email}</b>.
                </p>
                <form onSubmit={verifyOtp} className="mt-7 space-y-4">
                  <div>
                    <label className="label" htmlFor="otp">Kode OTP</label>
                    <input
                      id="otp"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={otp.code}
                      onChange={(event) => setOtp({ ...otp, code: event.target.value.replace(/\D/g, "") })}
                      className="input text-center text-lg tracking-[0.5em]"
                      placeholder="000000"
                      required
                    />
                  </div>
                  {notice && <p className="rounded-xl bg-[#eef7f5] p-3 text-xs text-[#2b806f]">{notice}</p>}
                  {error && <p className="rounded-xl bg-[#fff0ee] p-3 text-xs text-[#c96559]">{error}</p>}
                  <button disabled={loading || otp.code.length !== 6} className="wd-primary h-11 w-full disabled:opacity-60">
                    Verifikasi & masuk <ArrowRight size={16} />
                  </button>
                  <button type="button" disabled={loading} onClick={() => resendOtp(otp.email, otp.purpose)} className="w-full text-xs font-semibold text-[#2b6f91]">
                    Kirim ulang OTP
                  </button>
                  <button
                    type="button"
                    onClick={() => { setOtp(null); setError(""); setNotice(""); }}
                    className="w-full text-xs text-[#8d999f]"
                  >
                    Kembali
                  </button>
                </form>
              </>
            ) : resetState ? (
              <>
                <p className="mt-8 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8d999f] md:mt-10">Pemulihan akun</p>
                <h2 className="mt-2 text-[26px] font-extrabold tracking-[-0.04em]">Atur kata sandi baru</h2>
                <p className="mt-2 text-xs leading-5 text-[#8d999f]">
                  Masukkan kode 6 angka yang dikirim ke <b className="text-[#4f6660]">{resetState.email}</b> lalu buat kata sandi baru.
                </p>
                <form onSubmit={submitResetPassword} className="mt-6 space-y-4">
                  <div>
                    <label className="label" htmlFor="reset-otp">Kode OTP</label>
                    <input
                      id="reset-otp"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={resetState.code}
                      onChange={(event) => setResetState({ ...resetState, code: event.target.value.replace(/\D/g, "") })}
                      className="input text-center text-lg tracking-[0.5em]"
                      placeholder="000000"
                      required
                    />
                  </div>
                  <div>
                    <label className="label" htmlFor="new-password">Kata sandi baru</label>
                    <div className="relative">
                      <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#98a5aa]" size={16} />
                      <input
                        id="new-password"
                        className="input pl-10 pr-20"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        minLength={8}
                        value={resetState.newPassword}
                        onChange={(event) => setResetState({ ...resetState, newPassword: event.target.value })}
                        placeholder="Minimal 8 karakter"
                        required
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                        onClick={() => setShowPassword((current) => !current)}
                        className="absolute right-1 top-1/2 flex h-9 min-w-[58px] -translate-y-1/2 items-center justify-center gap-1 rounded-lg px-2 text-[10px] font-bold text-[#2b6f91] hover:bg-[#eef3f5]"
                      >
                        {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                        <span>{showPassword ? "Sembunyi" : "Lihat"}</span>
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="label" htmlFor="confirm-password">Ulangi kata sandi baru</label>
                    <div className="relative">
                      <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#98a5aa]" size={16} />
                      <input
                        id="confirm-password"
                        className="input pl-10"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        minLength={8}
                        value={resetState.confirmPassword}
                        onChange={(event) => setResetState({ ...resetState, confirmPassword: event.target.value })}
                        placeholder="Ketik ulang kata sandi baru"
                        required
                      />
                    </div>
                  </div>
                  {notice && <p className="rounded-xl bg-[#eef7f5] p-3 text-xs text-[#2b806f]">{notice}</p>}
                  {error && <p className="rounded-xl bg-[#fff0ee] p-3 text-xs text-[#c96559]">{error}</p>}
                  <button
                    disabled={loading || resetState.code.length !== 6 || resetState.newPassword.length < 8}
                    className="wd-primary h-11 w-full disabled:opacity-60"
                  >
                    {loading ? "Menyimpan..." : "Simpan kata sandi baru"} <ArrowRight size={16} />
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => resendOtp(resetState.email, "RESET_PASSWORD")}
                    className="w-full text-xs font-semibold text-[#2b6f91]"
                  >
                    Kirim ulang kode
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode("login")}
                    className="w-full text-xs text-[#8d999f]"
                  >
                    Kembali ke halaman masuk
                  </button>
                </form>
              </>
            ) : (
              <>
                <p className="mt-8 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8d999f] md:mt-14">
                  {mode === "login"
                    ? "Selamat datang kembali"
                    : mode === "register"
                      ? "Mulai gunakan Wareflow"
                      : "Pemulihan akun"}
                </p>
                <h2 className="mt-2 text-[26px] font-extrabold tracking-[-0.04em]">
                  {mode === "login"
                    ? "Masuk ke akun"
                    : mode === "register"
                      ? "Daftar akun baru"
                      : "Lupa kata sandi"}
                </h2>
                <p className="mt-2 text-xs leading-5 text-[#8d999f]">
                  {mode === "forgot"
                    ? "Masukkan email akun Anda untuk menerima kode OTP 6 angka guna mengatur ulang kata sandi."
                    : "Masuk dengan email dan kata sandi. Akun baru diverifikasi lewat kode OTP email."}
                </p>

                <form onSubmit={submit} className="mt-7 space-y-4">
                  {mode === "register" && (
                    <div>
                      <label className="label" htmlFor="name">Nama lengkap</label>
                      <input id="name" name="name" className="input" placeholder="Nama Anda" required />
                    </div>
                  )}
                  <div>
                    <label className="label" htmlFor="email">Email</label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#98a5aa]" size={16} />
                      <input
                        id="email"
                        className="input pl-10"
                        type="email"
                        name="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="nama@email.com"
                        required
                      />
                    </div>
                  </div>
                  {mode !== "forgot" && (
                    <div>
                      <div className="flex items-center justify-between">
                        <label className="label" htmlFor="password">Kata sandi</label>
                        {mode === "login" && (
                          <button
                            type="button"
                            onClick={() => switchMode("forgot")}
                            className="mb-1.5 text-[11px] font-semibold text-[#2b6f91] hover:underline"
                          >
                            Lupa kata sandi?
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#98a5aa]" size={16} />
                        <input
                          id="password"
                          className="input pl-10 pr-20"
                          type={showPassword ? "text" : "password"}
                          name="password"
                          value={password}
                          onChange={(event) => setPassword(event.target.value)}
                          minLength={mode === "register" ? 8 : 1}
                          required
                        />
                        <button
                          type="button"
                          aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                          onClick={() => setShowPassword((current) => !current)}
                          className="absolute right-1 top-1/2 flex h-9 min-w-[58px] -translate-y-1/2 items-center justify-center gap-1 rounded-lg px-2 text-[10px] font-bold text-[#2b6f91] hover:bg-[#eef3f5]"
                        >
                          {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                          <span>{showPassword ? "Sembunyi" : "Lihat"}</span>
                        </button>
                      </div>
                    </div>
                  )}
                  {notice && <p className="rounded-xl bg-[#eef7f5] p-3 text-xs text-[#2b806f]">{notice}</p>}
                  {error && <p className="rounded-xl bg-[#fff0ee] p-3 text-xs text-[#c96559]">{error}</p>}
                  <button disabled={loading} className="wd-primary h-11 w-full disabled:opacity-60">
                    {loading
                      ? "Memproses..."
                      : mode === "login"
                        ? "Masuk"
                        : mode === "register"
                          ? "Daftar & kirim OTP"
                          : "Kirim kode reset"}{" "}
                    <ArrowRight size={16} />
                  </button>
                </form>

                <button
                  type="button"
                  onClick={() => switchMode(mode === "login" ? "register" : "login")}
                  className="mt-6 w-full text-xs font-semibold text-[#2b6f91]"
                >
                  {mode === "login"
                    ? "Belum punya akun? Daftar sekarang"
                    : mode === "register"
                      ? "Sudah punya akun? Masuk"
                      : "Kembali ke halaman masuk"}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
