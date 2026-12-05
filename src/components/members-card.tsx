"use client";

import { useCallback, useEffect, useState } from "react";
import { Mail, Trash2, UserPlus, Users } from "lucide-react";
import { initials } from "@/lib/ui";
import { Spinner } from "@/components/ui";

type Member = { id: string; name: string; email: string; role: string; createdAt: string };
type Invite = { id: string; email: string; role: string; createdAt: string; expiresAt: string };
type MembersPayload = { members: Member[]; invites: Invite[]; selfId: string };

function roleLabel(role: string) {
  return role === "STAFF" ? "Staf" : "Pemilik";
}

export function MembersCard({ notify }: { notify: (kind: "success" | "error", message: string) => void }) {
  const [data, setData] = useState<MembersPayload | null>(null);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch("/api/members");
    if (!response.ok) return;
    setData((await response.json()) as MembersPayload);
  }, []);

  useEffect(() => {
    // Initial fetch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function invite(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!email.trim()) return;
    setBusy(true);
    const response = await fetch("/api/members", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim() }),
    });
    const body = await response.json().catch(() => null);
    setBusy(false);
    if (!response.ok) {
      setError(body?.error ?? "Anggota gagal diundang.");
      return;
    }
    setEmail("");
    await load();
    if (body?.invited) {
      notify(
        body.emailSent ? "success" : "error",
        body.emailSent
          ? `Undangan dikirim ke ${body.invite.email}. Minta staf mendaftar dengan email tersebut.`
          : "Undangan tersimpan, tetapi email gagal dikirim. Minta staf mendaftar dengan email tersebut.",
      );
    } else {
      notify("success", `${body.member?.name ?? "Anggota"} ditambahkan sebagai staf.`);
    }
  }

  async function remove(kind: "user" | "invite", id: string) {
    const confirmText = kind === "user" ? "Hapus anggota ini dari ruang kerja?" : "Batalkan undangan ini?";
    if (!window.confirm(confirmText)) return;
    setBusy(true);
    const response = await fetch("/api/members", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(kind === "user" ? { userId: id } : { inviteId: id }),
    });
    const body = await response.json().catch(() => null);
    setBusy(false);
    if (!response.ok) {
      notify("error", body?.error ?? "Gagal menghapus.");
      return;
    }
    await load();
    notify("success", kind === "user" ? "Anggota dihapus." : "Undangan dibatalkan.");
  }

  return (
    <section className="rounded-2xl border border-[#e6e9ed] bg-white p-5 md:p-6">
      <div className="flex items-center gap-2 text-sm font-bold">
        <Users size={17} className="text-[#20897b]" /> Anggota ruang kerja
      </div>
      <p className="mt-2 text-[11px] leading-5 text-[#69757e]">
        Staf bisa scan, menambah/mengurangi stok, dan melihat barang. Mereka tidak bisa mengubah barang, mengimpor,
        mengekspor, atau mengatur AI.
      </p>

      <form onSubmit={invite} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Mail size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#98a2aa]" />
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="email staf"
            className="input pl-10"
            required
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="flex items-center justify-center gap-1.5 rounded-xl bg-[#1f8f80] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
        >
          {busy ? <Spinner /> : <UserPlus size={15} />} Undang
        </button>
      </form>
      {error && <p className="mt-3 rounded-lg bg-[#fff0ee] p-3 text-xs text-[#c96c5e]">{error}</p>}

      <div className="mt-4 grid gap-2">
        {data?.members.map((member) => (
          <div key={member.id} className="flex items-center gap-3 rounded-xl border border-[#eef0f2] p-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#f0d7bd] text-[11px] font-bold text-[#8a5e3b]">
              {initials(member.name)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold">
                {member.name}
                {member.id === data.selfId && <span className="ml-1 text-[10px] font-normal text-[#8b959d]">(Anda)</span>}
              </p>
              <p className="truncate text-[10px] text-[#8b959d]">{member.email}</p>
            </div>
            <span
              className={`shrink-0 rounded-md px-2 py-1 text-[9px] font-bold ${
                member.role === "STAFF" ? "bg-[#f8fafb] text-[#7e8993]" : "bg-[#e8f6f3] text-[#2c8e7a]"
              }`}
            >
              {roleLabel(member.role)}
            </span>
            {member.id !== data.selfId && member.role !== "OWNER" && (
              <button
                type="button"
                onClick={() => remove("user", member.id)}
                aria-label={`Hapus ${member.name}`}
                className="rounded-lg p-2 text-[#d97163] hover:bg-[#fff0ee]"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        ))}

        {data?.invites.map((invite) => (
          <div key={invite.id} className="flex items-center gap-3 rounded-xl border border-dashed border-[#e1e6e8] p-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#f8fafb] text-[#98a2aa]">
              <Mail size={15} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold">{invite.email}</p>
              <p className="text-[10px] text-[#8b959d]">Menunggu pendaftaran</p>
            </div>
            <button
              type="button"
              onClick={() => remove("invite", invite.id)}
              aria-label={`Batalkan undangan ${invite.email}`}
              className="rounded-lg p-2 text-[#d97163] hover:bg-[#fff0ee]"
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
