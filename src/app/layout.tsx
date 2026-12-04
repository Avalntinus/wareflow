import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import "./globals.css";
import { PwaRegister } from "@/components/pwa-register";

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Wareflow — Manajemen Inventaris",
  description: "Aplikasi manajemen stok dan inventaris",
  applicationName: "Wareflow",
  appleWebApp: { capable: true, title: "Wareflow", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f6ece2",
};

const themeScript = `try{var t=localStorage.getItem("wd-theme");if(t==="dark"||t==="light"){document.documentElement.dataset.theme=t}var d=JSON.parse(localStorage.getItem("wd-display")||"{}");var r=document.documentElement;if(d.mode==="simple")r.dataset.display="simple";if(d.textSize==="large")r.dataset.text="large";if(d.background==="plain")r.dataset.background="plain"}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className={`${manrope.variable} h-full`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">
        <div className="wd-backdrop" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/wd-backdrop.jpg" alt="" fetchPriority="high" />
        </div>
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
