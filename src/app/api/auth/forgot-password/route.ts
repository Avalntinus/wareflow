import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { issueOtp } from "@/lib/auth";
import { otpErrorResponse } from "@/lib/otp-response";
import { consumeRateLimit, requestIp, tooManyRequests } from "@/lib/rate-limit";

const schema = z.object({
  email: z.string().trim().email(),
});

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Alamat email tidak valid." }, { status: 400 });
  }

  const ip = requestIp(request);
  const email = parsed.data.email.toLowerCase();
  const [ipLimit, emailLimit] = await Promise.all([
    consumeRateLimit(`forgot-password:ip:${ip}`, 10, 60 * 60),
    consumeRateLimit(`forgot-password:email:${email.slice(0, 190)}`, 4, 10 * 60),
  ]);
  if (!ipLimit.allowed) return tooManyRequests(ipLimit.retryAfter, "Terlalu banyak permintaan reset kata sandi. Coba lagi nanti.");
  if (!emailLimit.allowed) return tooManyRequests(emailLimit.retryAfter, "Terlalu banyak permintaan untuk email ini. Coba lagi nanti.");

  const user = await db.user.findUnique({ where: { email }, select: { id: true } });
  // Jawaban tetap seragam agar tidak membocorkan apakah email terdaftar.
  if (!user) return NextResponse.json({ success: true });

  try {
    const devOtp = await issueOtp(user.id, "RESET_PASSWORD");
    return NextResponse.json({ success: true, devOtp });
  } catch (error) {
    return otpErrorResponse(error, { message: "Kode reset kata sandi gagal dikirim. Coba lagi beberapa saat." });
  }
}
