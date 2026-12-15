import { NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { verifyOtpHash } from "@/lib/auth";
import { consumeRateLimit, requestIp, tooManyRequests } from "@/lib/rate-limit";

const schema = z.object({
  email: z.string().trim().email(),
  code: z.string().regex(/^\d{6}$/, "Kode OTP harus 6 angka."),
  newPassword: z.string().min(8, "Kata sandi baru minimal 8 karakter.").max(128, "Kata sandi terlalu panjang."),
});

const INVALID_OTP_ERROR = "Kode OTP salah atau sudah kedaluwarsa.";

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Data reset kata sandi tidak valid." },
      { status: 400 },
    );
  }

  const ip = requestIp(request);
  const email = parsed.data.email.toLowerCase();
  const [ipLimit, emailLimit] = await Promise.all([
    consumeRateLimit(`reset-password:ip:${ip}`, 30, 10 * 60),
    consumeRateLimit(`reset-password:email:${email.slice(0, 190)}`, 10, 10 * 60),
  ]);
  if (!ipLimit.allowed) return tooManyRequests(ipLimit.retryAfter);
  if (!emailLimit.allowed) return tooManyRequests(emailLimit.retryAfter, "Percobaan reset terlalu banyak. Tunggu beberapa menit.");

  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, emailVerifiedAt: true },
  });
  // Pesan seragam: jangan bocorkan apakah email terdaftar.
  if (!user) return NextResponse.json({ error: INVALID_OTP_ERROR }, { status: 400 });

  const otp = await db.otpCode.findFirst({
    where: { userId: user.id, purpose: "RESET_PASSWORD", usedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (!otp || otp.expiresAt < new Date()) {
    return NextResponse.json({ error: INVALID_OTP_ERROR }, { status: 400 });
  }
  if (otp.attempts >= 5) {
    return NextResponse.json({ error: "Percobaan OTP terlalu banyak. Kirim ulang kode baru." }, { status: 429 });
  }
  if (!verifyOtpHash(otp.codeHash, parsed.data.code)) {
    await db.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
    return NextResponse.json({ error: INVALID_OTP_ERROR }, { status: 400 });
  }

  const passwordHash = await hash(parsed.data.newPassword, 12);
  const now = new Date();
  const updated = await db.$transaction(async (tx) => {
    const claimed = await tx.otpCode.updateMany({
      where: { id: otp.id, usedAt: null },
      data: { usedAt: now },
    });
    if (claimed.count !== 1) return false;
    await tx.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        ...(user.emailVerifiedAt ? {} : { emailVerifiedAt: now }),
      },
    });
    await tx.session.deleteMany({ where: { userId: user.id } });
    return true;
  });

  if (!updated) {
    return NextResponse.json({ error: INVALID_OTP_ERROR }, { status: 400 });
  }

  return NextResponse.json({ success: true });
}
