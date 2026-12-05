"use client";

import { useCallback, useEffect, useState } from "react";
import { History, RefreshCw } from "lucide-react";
import { EmptyState, PageHeading, Spinner } from "@/components/ui";

type AuditLog = {
  id: string;
  action: string;
  entity: string;
  detail: string;
  createdAt: string;
  user: { name: string; email: string } | null;
};

const formatter = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function ActivityView() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/audit");
      if (!response.ok) {
        setError("Aktivitas gagal dimuat.");
        return;
      }
      setLogs((await response.json()) as AuditLog[]);
      setError("");
    } catch {
      setError("Koneksi bermasalah saat memuat aktivitas.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Initial fetch.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return (
    <>
      <PageHeading
        eyebrow="Jejak perubahan data"
        title="Aktivitas"
        action={
          <button type="button" onClick={() => void load()} className="wd-secondary" disabled={loading}>
            {loading ? <Spinner label="Memuat..." /> : <><RefreshCw size={14} /> Muat ulang</>}
          </button>
        }
      />

      <section className="rounded-2xl border border-[#e6e9ed] bg-white p-4 md:p-6">
        {error && <p className="mb-4 rounded-xl bg-[#fff0ee] p-3 text-xs text-[#c96c5e]">{error}</p>}
        {loading ? (
          <div className="space-y-3">
            {[0, 1, 2, 3].map((index) => (
              <div key={index} className="h-14 animate-pulse rounded-xl bg-[#f8fafb]" />
            ))}
          </div>
        ) : logs.length === 0 ? (
          <EmptyState
            icon={<History size={22} />}
            title="Belum ada aktivitas"
            description="Setiap perubahan barang, stok, pembelian, atau anggota akan tercatat di sini."
          />
        ) : (
          <div className="divide-y divide-[#f1f2f3]">
            {logs.map((log) => (
              <div key={log.id} className="flex items-start gap-3 py-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#f1f7f6] text-[#328e82]">
                  <History size={14} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs leading-5 text-[#27333c]">{log.detail}</p>
                  <p className="mt-1 text-[10px] text-[#8b959d]">
                    {log.user?.name ?? "Sistem"} · {formatter.format(new Date(log.createdAt))}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
