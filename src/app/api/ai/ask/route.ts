import { NextResponse } from "next/server";
import { getCurrentWorkspace } from "@/lib/auth";
import { db } from "@/lib/db";
import { AiProviderError } from "@/lib/ai/provider";
import { getAiCredentials } from "@/lib/ai/credentials";
import { assertAiQuota } from "@/lib/ai/quota";
import { OWNER_ONLY_INTENTS, parseLocalCommand } from "@/lib/ai/assistant";
import {
  type AssistantProductRow,
  type LoadedAssistantContext,
  matchLocation,
  resolveAssistantBatch,
  resolveAssistantPlan,
} from "@/lib/ai/assistant-service";
import { type ChatHistoryItem, planOrAnswerWithAi } from "@/lib/ai/assistant-ai";
import { scoreTokenAgainstWords } from "@/lib/ai/vocabulary";
import { canManage } from "@/lib/audit";

const STOP_WORDS = new Set([
  "ada", "apa", "apakah", "berapa", "bagaimana", "gimana", "barang", "barangnya", "produk", "bisa", "dengan",
  "di", "dimana", "mana", "dan", "dari", "itu", "ini", "jumlah", "ke", "kita", "lokasi",
  "mau", "nya", "saya", "aku", "gue", "sedang", "sekitar", "stok", "stoknya", "tersedia", "tidak", "ga", "gak", "enggak",
  "untuk", "buat", "yang", "yg", "gudang", "rak", "toko", "masih", "cari", "carikan", "cariin", "tampilkan", "tunjukin",
  "saja", "aja", "dong", "donk", "tolong", "bantu", "bantuin", "cek", "cekin", "lihat", "liat", "ya", "yah", "nih", "deh", "sih",
  "berapaan", "harganya", "harga", "posisi", "tempat", "taruh", "simpan", "disimpan", "ditaruh",
]);

type ProductRow = AssistantProductRow & { aliases: string };

function looksCompoundRequest(question: string) {
  return /\b(?:dan|lalu|kemudian|terus|serta|sama)\b|[;\n,]/.test(question);
}

const rupiah = (value: number) =>
  new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);

function effectiveCost(product: ProductRow) {
  if (product.cost > 0) return product.cost;
  const totalQty = product.purchaseItems.reduce((sum, item) => sum + item.quantity, 0);
  const totalCost = product.purchaseItems.reduce((sum, item) => sum + item.quantity * item.unitCost, 0);
  return totalQty > 0 ? Math.round(totalCost / totalQty) : 0;
}

function toCard(product: ProductRow) {
  const stock = product.stockLevels.reduce((sum, level) => sum + level.quantity, 0);
  return {
    id: product.id,
    name: product.name,
    sku: product.sku,
    unit: product.unit,
    category: product.category?.name ?? "Umum",
    stock,
    minStock: product.minStock,
    status: stock === 0 ? ("Habis" as const) : stock <= product.minStock ? ("Menipis" as const) : ("Aman" as const),
    locations: product.stockLevels
      .filter((level) => level.quantity > 0)
      .map((level) => ({ name: level.location.name, code: level.location.code, quantity: level.quantity })),
  };
}

function tokenize(question: string) {
  return Array.from(
    new Set(
      question
        .toLowerCase()
        .replace(/[^a-z0-9\s-]/g, " ")
        .split(/\s+/)
        .map((token) => token.trim())
        .filter((token) => token.length > 1 && !STOP_WORDS.has(token)),
    ),
  );
}

function scoreProduct(product: ProductRow, question: string, tokens: string[]) {
  const name = product.name.toLowerCase();
  const sku = (product.sku ?? "").toLowerCase();
  const category = (product.category?.name ?? "").toLowerCase();
  const aliasText = product.aliases.toLowerCase();
  const locationText = product.stockLevels
    .map((level) => `${level.location.name} ${level.location.code}`)
    .join(" ")
    .toLowerCase();
  const searchable = `${name} ${sku} ${category} ${aliasText}`.replace(/[^a-z0-9\s-]/g, " ");
  const targetWords = searchable.split(/\s+/).filter(Boolean);

  let score = 0;
  if (question.length > 2 && name.includes(question)) score += 12;
  for (const token of tokens) {
    if (name.includes(token)) score += 6;
    else if (sku.includes(token)) score += 6;
    else if (aliasText.includes(token)) score += 5;
    else if (category.includes(token)) score += 3;
    else {
      const fuzzy = scoreTokenAgainstWords(token, searchable, targetWords);
      if (fuzzy > 0) score += fuzzy;
    }
    if (locationText.includes(token)) score += 1;
  }
  return score;
}

function tryLocalAnalyticalQuery(
  question: string,
  products: ProductRow[],
  locations: { code: string; name: string; type: string }[],
  canViewCost: boolean,
) {
  const lower = question.toLowerCase();

  if (/\b(habis|kosong|stok\s*0|stok\s*nol|sold\s*out|out\s*of\s*stock|(?:ga|gak|tidak)\s+ada\s+stok)\b/.test(lower)) {
    const empty = products.filter((p) => p.stockLevels.reduce((s, l) => s + l.quantity, 0) === 0);
    const cards = empty.slice(0, 6).map(toCard);
    return {
      answer: empty.length
        ? `Ada ${empty.length} barang yang stoknya habis${empty.length > 6 ? " (menampilkan 6 pertama)" : ""}.`
        : "Tidak ada barang yang stoknya habis saat ini.",
      cards,
    };
  }

  if (/\b(menipis|tipis|dikit|sedikit|hampir\s+habis|mau\s+habis|sekarat|perlu\s+beli|harus\s+beli|daftar\s+belanja|stok\s+rendah|stok\s+kecil|kritis|warning)\b/.test(lower)) {
    const low = products.filter((p) => {
      const stock = p.stockLevels.reduce((s, l) => s + l.quantity, 0);
      return stock <= p.minStock;
    });
    const cards = low.slice(0, 6).map(toCard);
    return {
      answer: low.length
        ? `Ada ${low.length} barang dengan stok menipis atau habis${low.length > 6 ? " (menampilkan 6 pertama)" : ""}.`
        : "Semua barang saat ini masih dalam status stok aman.",
      cards,
    };
  }

  if (/\b(total\s+nilai|nilai\s+(?:stok|inventaris|persediaan)|total\s+modal|aset|ringkasan|rekap|summary|berapa\s+total|berapa\s+jenis)\b/.test(lower)) {
    const totalUnits = products.reduce((s, p) => s + p.stockLevels.reduce((ls, l) => ls + l.quantity, 0), 0);
    const lowCount = products.filter((p) => p.stockLevels.reduce((s, l) => s + l.quantity, 0) <= p.minStock).length;
    const totalValue = products.reduce(
      (s, p) => s + p.stockLevels.reduce((ls, l) => ls + l.quantity, 0) * effectiveCost(p),
      0,
    );
    return {
      answer: canViewCost
        ? `Total ada ${products.length} jenis barang (${totalUnits} unit), ${lowCount} barang menipis/habis, dengan estimasi nilai persediaan ${rupiah(totalValue)}.`
        : `Total ada ${products.length} jenis barang (${totalUnits} unit) dengan ${lowCount} barang menipis/habis.`,
      cards: [],
    };
  }

  if (/\b(paling\s+mahal|termahal)\b/.test(lower)) {
    if (!canViewCost) {
      return { answer: "Informasi harga modal hanya tersedia untuk pemilik toko.", cards: [] };
    }
    const sorted = [...products].sort((a, b) => effectiveCost(b) - effectiveCost(a)).slice(0, 5);
    return {
      answer: sorted.length
        ? `Barang dengan harga modal tertinggi: ${sorted[0].name} (${rupiah(effectiveCost(sorted[0]))}).`
        : "Belum ada data barang.",
      cards: sorted.map(toCard),
    };
  }

  if (/\b(paling\s+murah|termurah)\b/.test(lower)) {
    if (!canViewCost) {
      return { answer: "Informasi harga modal hanya tersedia untuk pemilik toko.", cards: [] };
    }
    const priced = products.filter((p) => effectiveCost(p) > 0).sort((a, b) => effectiveCost(a) - effectiveCost(b)).slice(0, 5);
    return {
      answer: priced.length
        ? `Barang dengan harga modal terendah: ${priced[0].name} (${rupiah(effectiveCost(priced[0]))}).`
        : "Belum ada barang yang memiliki harga modal.",
      cards: priced.map(toCard),
    };
  }

  if (/\b(stok\s+terbanyak|paling\s+banyak\s+stok|stok\s+paling\s+banyak)\b/.test(lower)) {
    const sorted = [...products]
      .sort((a, b) => b.stockLevels.reduce((s, l) => s + l.quantity, 0) - a.stockLevels.reduce((s, l) => s + l.quantity, 0))
      .slice(0, 5);
    const topQty = sorted[0]?.stockLevels.reduce((s, l) => s + l.quantity, 0) ?? 0;
    return {
      answer: sorted.length
        ? `Barang dengan stok terbanyak saat ini: ${sorted[0].name} (${topQty} ${sorted[0].unit}).`
        : "Belum ada data barang.",
      cards: sorted.map(toCard),
    };
  }

  if (/\b(daftar\s+lokasi|semua\s+lokasi|ada\s+rak\s+apa|daftar\s+rak)\b/.test(lower)) {
    const names = locations.map((l) => `${l.name} (${l.code})`).join(", ");
    return {
      answer: locations.length ? `Lokasi yang tersedia: ${names}.` : "Belum ada lokasi terdaftar.",
      cards: [],
    };
  }

  if (/\b(semua\s+barang|daftar\s+barang|list\s+barang)\b/.test(lower)) {
    return {
      answer: products.length
        ? `Saat ini ada ${products.length} jenis barang aktif${products.length > 6 ? " (menampilkan 6 pertama)" : ""}.`
        : "Belum ada barang terdaftar.",
      cards: products.slice(0, 6).map(toCard),
    };
  }

  const locMatch = lower.match(/\b(?:di|isi|lokasi|dalam)\s+(rak[\s-]?(?:\d+|satu|dua|tiga|empat|lima)|gudang)\b/i);
  if (locMatch) {
    const location = matchLocation(locations, locMatch[1]);
    if (location) {
      const inside = products.filter((p) => p.stockLevels.some((l) => l.location.code === location.code && l.quantity > 0));
      const cards = inside.slice(0, 6).map(toCard);
      return {
        answer: inside.length
          ? `Di ${location.name} ada ${inside.length} jenis barang${inside.length > 6 ? " (menampilkan 6 pertama)" : ""}.`
          : `Belum ada barang yang tersimpan di ${location.name}.`,
        cards,
      };
    }
  }

  return null;
}

function fallbackAnswer(cards: ReturnType<typeof toCard>[]) {
  if (!cards.length) {
    return "Barang belum ditemukan. Coba sebutkan nama barang, SKU, kategori, atau lokasi dengan lebih spesifik.";
  }
  const lines = cards.slice(0, 4).map((card) => {
    const locations = card.locations
      .filter((location) => location.quantity > 0)
      .map((location) => `${location.name} (${location.quantity} ${card.unit})`)
      .join(", ");
    return `${card.name}: ${card.stock} ${card.unit}${locations ? ` — ${locations}` : ""}`;
  });
  return `Saya menemukan ${cards.length} barang yang cocok. ${lines.join(". ")}.`;
}

function sanitizeHistory(raw: unknown): ChatHistoryItem[] {
  if (!Array.isArray(raw)) return [];
  const items: ChatHistoryItem[] = [];
  for (const entry of raw.slice(-6)) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as { role?: unknown; text?: unknown };
    if ((item.role === "user" || item.role === "assistant") && typeof item.text === "string" && item.text.trim()) {
      items.push({ role: item.role, text: item.text.trim().slice(0, 300) });
    }
  }
  return items;
}

export async function POST(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { question?: string; history?: unknown } | null;
  const question = body?.question?.trim();
  if (!question) return NextResponse.json({ error: "Pertanyaan wajib diisi." }, { status: 400 });
  if (question.length > 600) return NextResponse.json({ error: "Pesan terlalu panjang (maksimal 600 karakter)." }, { status: 400 });

  const isOwner = canManage(context.user.role);
  const history = sanitizeHistory(body?.history);

  // Muat seluruh konteks dalam 1 putaran paralel agar hemat latensi DB jarak jauh.
  const [credentials, products, locations, categoryRows] = await Promise.all([
    getAiCredentials(context.workspaceId),
    db.product.findMany({
      where: { workspaceId: context.workspaceId, archivedAt: null },
      include: {
        stockLevels: { include: { location: true } },
        purchaseItems: { where: { purchase: { cancelledAt: null } }, select: { quantity: true, unitCost: true } },
        category: true,
      },
      orderBy: { name: "asc" },
      take: 250,
    }),
    db.location.findMany({
      where: { workspaceId: context.workspaceId, archivedAt: null },
      select: { code: true, name: true, type: true },
      orderBy: { name: "asc" },
    }),
    db.category.findMany({
      where: { workspaceId: context.workspaceId },
      select: { name: true },
    }),
  ]);

  const preloaded: LoadedAssistantContext = {
    products,
    locations,
    categoryNames: categoryRows.map((c) => c.name),
  };

  // Fast-path lokal instan (<200 ms) untuk perintah tunggal yang sudah jelas atau pertanyaan analitis,
  // sehingga tidak perlu menunggu jaringan Gemini 5-8 detik dan tidak menghabiskan kuota gratis.
  const localFast = !looksCompoundRequest(question) ? parseLocalCommand(question) : null;
  if (localFast && localFast.kind === "action") {
    if (!isOwner && OWNER_ONLY_INTENTS.has(localFast.intent)) {
      return NextResponse.json({
        reply: "Hanya pemilik yang bisa menambah, mengubah, mengarsipkan, atau mengelompokkan barang.",
        action: null,
        actions: [],
        source: "local",
        cards: [],
        fallback: false,
        aiConfigured: Boolean(credentials),
        aiSource: credentials?.source ?? "none",
      });
    }
    if (!isOwner && localFast.intent === "stock_in") {
      delete localFast.args.unitCost;
    }
    const resolved = await resolveAssistantPlan(context.workspaceId, localFast, "local", null, {
      canViewCost: isOwner,
      preloaded,
    });
    if (resolved.kind === "action") {
      return NextResponse.json({
        reply: resolved.reply,
        action: resolved.action,
        actions: [resolved.action],
        quickReplies: [],
        source: "local",
        cards: [],
        fallback: false,
        aiConfigured: Boolean(credentials),
        aiSource: credentials?.source ?? "none",
      });
    }
    // Jika ambigu di mode lokal dan Gemini tidak aktif, kembalikan klarifikasi/quickReplies langsung.
    if (!credentials) {
      return NextResponse.json({
        reply: resolved.reply,
        action: null,
        actions: [],
        quickReplies: resolved.quickReplies ?? [],
        source: "local",
        cards: [],
        fallback: false,
        aiConfigured: false,
        aiSource: "none",
      });
    }
  }

  if (history.length === 0) {
    const fastAnalytical = tryLocalAnalyticalQuery(question, products, locations, isOwner);
    if (fastAnalytical) {
      return NextResponse.json({
        answer: fastAnalytical.answer,
        reply: fastAnalytical.answer,
        cards: fastAnalytical.cards,
        action: null,
        actions: [],
        quickReplies: [],
        source: "local",
        fallback: false,
        aiConfigured: Boolean(credentials),
        aiSource: credentials?.source ?? "none",
      });
    }
  }

  let aiError: string | null = null;

  // Jalur Gemini: untuk bahasa bebas, multi-aksi, dan percakapan lanjutan.
  if (credentials) {
    let quotaAllowed = true;
    try {
      await assertAiQuota("TANYA_STOK", context.workspaceId);
    } catch {
      quotaAllowed = false;
      aiError = "quota";
    }

    if (quotaAllowed) {
      try {
        const plannerProducts = products.map((product) => ({
          id: product.id,
          name: product.name,
          sku: product.sku,
          unit: product.unit,
          minStock: product.minStock,
          cost: isOwner ? effectiveCost(product) : 0,
          aliases: product.aliases,
          category: product.category,
          stockLevels: product.stockLevels,
        }));

        const aiResult = await planOrAnswerWithAi(question, credentials, plannerProducts, locations, {
          history,
          canManage: isOwner,
        });

        const logPromise = db.aiUsageLog
          .create({
            data: {
              workspaceId: context.workspaceId,
              feature: "TANYA_STOK",
              status: "BERHASIL",
              inputTokens: aiResult.inputTokens,
              outputTokens: aiResult.outputTokens,
            },
          })
          .catch(() => undefined);

        const { turn } = aiResult;

        if (turn.mode === "actions") {
          const forbidden = !isOwner && turn.actions.some((plan) => OWNER_ONLY_INTENTS.has(plan.intent));
          if (forbidden) {
            await logPromise;
            return NextResponse.json({
              reply: "Hanya pemilik yang bisa menambah, mengubah, mengarsipkan, atau mengelompokkan barang.",
              action: null,
              actions: [],
              cards: [],
              source: "ai",
              fallback: false,
              aiConfigured: true,
              aiSource: credentials.source,
            });
          }

          const sanitizedPlans = turn.actions.map((plan) => {
            if (!isOwner && plan.intent === "stock_in") {
              const nextArgs = { ...plan.args };
              delete nextArgs.unitCost;
              return { ...plan, args: nextArgs };
            }
            return plan;
          });

          const [resolved] = await Promise.all([
            resolveAssistantBatch(context.workspaceId, sanitizedPlans, "ai", credentials, {
              canViewCost: isOwner,
              replyHint: turn.reply,
              preloaded,
            }),
            logPromise,
          ]);

          return NextResponse.json({
            reply: resolved.reply,
            action: resolved.kind === "actions" ? resolved.actions[0] ?? null : null,
            actions: resolved.kind === "actions" ? resolved.actions : [],
            quickReplies: resolved.kind === "clarify" ? resolved.quickReplies ?? [] : [],
            source: "ai",
            cards: [],
            fallback: false,
            aiConfigured: true,
            aiSource: credentials.source,
            model: aiResult.model,
            modelFallback: aiResult.usedFallbackModel,
          });
        }

        await logPromise;

        if (turn.mode === "clarify") {
          return NextResponse.json({
            reply: turn.reply,
            action: null,
            actions: [],
            quickReplies: turn.suggestions,
            source: "ai",
            cards: [],
            fallback: false,
            aiConfigured: true,
            aiSource: credentials.source,
            model: aiResult.model,
            modelFallback: aiResult.usedFallbackModel,
          });
        }

        const byId = new Map<string, ProductRow>(products.map((p) => [p.id, p]));
        const cards = turn.productIds
          .map((id) => byId.get(id))
          .filter((p): p is ProductRow => Boolean(p))
          .map(toCard);

        return NextResponse.json({
          answer: turn.reply,
          reply: turn.reply,
          cards,
          action: null,
          actions: [],
          quickReplies: [],
          source: "ai",
          fallback: false,
          aiConfigured: true,
          aiSource: credentials.source,
          model: aiResult.model,
          modelFallback: aiResult.usedFallbackModel,
        });
      } catch (error) {
        aiError = error instanceof AiProviderError ? error.code : "provider";
        await db.aiUsageLog
          .create({
            data: {
              workspaceId: context.workspaceId,
              feature: "TANYA_STOK",
              status: "FALLBACK",
              errorCode: `AI_${aiError.toUpperCase()}`,
            },
          })
          .catch(() => undefined);
      }
    }
  }

  // Fallback lokal (saat Gemini belum dikonfigurasi atau sedang sibuk/kuota habis)
  const local = parseLocalCommand(question);
  if (local) {
    if (!isOwner && local.kind === "action" && OWNER_ONLY_INTENTS.has(local.intent)) {
      return NextResponse.json({
        reply: "Hanya pemilik yang bisa menambah, mengubah, mengarsipkan, atau mengelompokkan barang.",
        action: null,
        actions: [],
        source: "local",
        cards: [],
        fallback: Boolean(aiError),
        aiError,
        aiConfigured: Boolean(credentials),
        aiSource: credentials?.source ?? "none",
      });
    }
    if (!isOwner && local.kind === "action" && local.intent === "stock_in") {
      delete local.args.unitCost;
    }
    const resolved = await resolveAssistantPlan(context.workspaceId, local, "local", null, {
      canViewCost: isOwner,
      preloaded,
    });
    return NextResponse.json({
      reply: resolved.reply,
      action: resolved.kind === "action" ? resolved.action : null,
      actions: resolved.kind === "action" ? [resolved.action] : [],
      quickReplies: resolved.kind === "clarify" ? resolved.quickReplies ?? [] : [],
      source: resolved.source,
      cards: [],
      fallback: Boolean(aiError),
      aiError,
      aiConfigured: Boolean(credentials),
      aiSource: credentials?.source ?? "none",
    });
  }

  const analytical = tryLocalAnalyticalQuery(question, products, locations, isOwner);
  if (analytical) {
    return NextResponse.json({
      answer: analytical.answer,
      reply: analytical.answer,
      cards: analytical.cards,
      action: null,
      actions: [],
      quickReplies: [],
      source: "local",
      fallback: true,
      aiConfigured: Boolean(credentials),
      aiSource: credentials?.source ?? "none",
      aiError,
    });
  }

  const tokens = tokenize(question);
  const normalizedQuestion = question.toLowerCase().trim();
  const scored = products
    .map((product) => ({ product, score: scoreProduct(product, normalizedQuestion, tokens) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name))
    .slice(0, 6);

  const cards = scored.map(({ product }) => toCard(product));
  const answer = fallbackAnswer(cards);

  return NextResponse.json({
    answer,
    reply: answer,
    cards,
    action: null,
    actions: [],
    quickReplies: [],
    source: "local",
    fallback: true,
    aiConfigured: Boolean(credentials),
    aiSource: credentials?.source ?? "none",
    aiError,
  });
}
