import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth";
import { db } from "@/lib/db";
import { canManage, logAudit } from "@/lib/audit";
import { sendEmail } from "@/lib/email";

const inviteSchema = z.object({ email: z.string().trim().email() });

export async function GET() {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa melihat anggota." }, { status: 403 });

  const [members, invites] = await Promise.all([
    db.user.findMany({
      where: { workspaceId: context.workspaceId },
      select: { id: true, name: true, email: true, role: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
    db.workspaceInvite.findMany({
      where: { workspaceId: context.workspaceId, acceptedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, email: true, role: true, createdAt: true, expiresAt: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return NextResponse.json({ members, invites, selfId: context.user.id });
}

export async function POST(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa mengundang anggota." }, { status: 403 });

  const parsed = inviteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Email tidak valid." }, { status: 400 });
  const email = parsed.data.email.toLowerCase();
  if (email === context.user.email.toLowerCase()) {
    return NextResponse.json({ error: "Anda sudah menjadi anggota ruang kerja ini." }, { status: 400 });
  }

  const existing = await db.user.findUnique({ where: { email } });
  if (existing) {
    if (existing.workspaceId === context.workspaceId) {
      return NextResponse.json({ error: "Email ini sudah menjadi anggota." }, { status: 409 });
    }
    if (existing.workspaceId) {
      return NextResponse.json({ error: "Email ini sudah punya ruang kerja sendiri." }, { status: 409 });
    }
    const member = await db.user.update({
      where: { id: existing.id },
      data: { workspaceId: context.workspaceId, role: "STAFF" },
      select: { id: true, name: true, email: true, role: true, createdAt: true },
    });
    await logAudit({
      workspaceId: context.workspaceId,
      userId: context.user.id,
      action: "MEMBER_ADD",
      entity: "user",
      entityId: member.id,
      detail: `Menambahkan ${member.name} (${member.email}) sebagai staf.`,
    });
    return NextResponse.json({ member, invited: false });
  }

  const workspace = await db.workspace.findUnique({ where: { id: context.workspaceId }, select: { name: true } });
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const invite = await db.workspaceInvite.upsert({
    where: { workspaceId_email: { workspaceId: context.workspaceId, email } },
    create: { workspaceId: context.workspaceId, email, role: "STAFF", invitedById: context.user.id, expiresAt },
    update: { role: "STAFF", acceptedAt: null, expiresAt, invitedById: context.user.id },
    select: { id: true, email: true, role: true, createdAt: true, expiresAt: true },
  });

  let emailSent = true;
  try {
    const appUrl = process.env.APP_URL?.trim() || new URL("/login", request.url).toString();
    const workspaceName = workspace?.name ?? "Wareflow";
    await sendEmail({
      to: email,
      subject: `Undangan ke ${workspaceName}`,
      text: `Anda diundang bergabung ke ruang kerja ${workspaceName} di Wareflow. Daftar dengan email ini di ${appUrl} (pilih "Daftar sekarang"). Undangan berlaku 7 hari.`,
      html: `<p>Anda diundang bergabung ke ruang kerja <b>${escapeHtml(workspaceName)}</b> di Wareflow.</p><p>Daftar dengan email ini di <a href="${escapeHtml(appUrl)}">${escapeHtml(appUrl)}</a> lalu pilih <b>Daftar sekarang</b>. Undangan berlaku 7 hari.</p>`,
    });
  } catch {
    emailSent = false;
  }

  await logAudit({
    workspaceId: context.workspaceId,
    userId: context.user.id,
    action: "MEMBER_INVITE",
    entity: "invite",
    entityId: invite.id,
    detail: `Mengundang ${email} sebagai staf${emailSent ? "" : " (email gagal dikirim)"}.`,
  });

  return NextResponse.json({ invite, invited: true, emailSent });
}

export async function DELETE(request: Request) {
  const context = await getCurrentWorkspace();
  if (!context) return NextResponse.json({ error: "Tidak terautentikasi." }, { status: 401 });
  if (!canManage(context.user.role)) return NextResponse.json({ error: "Hanya pemilik yang bisa menghapus anggota." }, { status: 403 });

  const body = (await request.json().catch(() => null)) as { userId?: unknown; inviteId?: unknown } | null;
  const userId = typeof body?.userId === "string" ? body.userId : "";
  const inviteId = typeof body?.inviteId === "string" ? body.inviteId : "";

  if (userId) {
    if (userId === context.user.id) return NextResponse.json({ error: "Tidak bisa menghapus diri sendiri." }, { status: 400 });
    const target = await db.user.findFirst({
      where: { id: userId, workspaceId: context.workspaceId },
      select: { id: true, name: true, email: true, role: true },
    });
    if (!target) return NextResponse.json({ error: "Anggota tidak ditemukan." }, { status: 404 });
    if (target.role === "OWNER") return NextResponse.json({ error: "Pemilik tidak bisa dihapus." }, { status: 400 });
    await db.user.update({ where: { id: target.id }, data: { workspaceId: null, role: "OWNER" } });
    await db.session.deleteMany({ where: { userId: target.id } });
    await db.pushSubscription.deleteMany({ where: { userId: target.id, workspaceId: context.workspaceId } });
    await logAudit({
      workspaceId: context.workspaceId,
      userId: context.user.id,
      action: "MEMBER_REMOVE",
      entity: "user",
      entityId: target.id,
      detail: `Menghapus ${target.name} (${target.email}) dari ruang kerja.`,
    });
    return NextResponse.json({ success: true });
  }

  if (inviteId) {
    const invite = await db.workspaceInvite.findFirst({ where: { id: inviteId, workspaceId: context.workspaceId }, select: { email: true } });
    if (!invite) return NextResponse.json({ error: "Undangan tidak ditemukan." }, { status: 404 });
    await db.workspaceInvite.delete({ where: { id: inviteId } });
    await logAudit({
      workspaceId: context.workspaceId,
      userId: context.user.id,
      action: "MEMBER_INVITE_REMOVE",
      entity: "invite",
      entityId: inviteId,
      detail: `Membatalkan undangan untuk ${invite.email}.`,
    });
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: "Pilih anggota atau undangan yang akan dihapus." }, { status: 400 });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}
