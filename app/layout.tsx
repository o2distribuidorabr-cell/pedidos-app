import "./globals.css";
import type { Metadata, Viewport } from "next";
import PasswordRecoveryGuard from "./components/PasswordRecoveryGuard";

export const metadata: Metadata = {
  title: "O2 Pedidos",
  description: "Portal de pedidos",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    title: "O2 Pedidos",
    statusBarStyle: "default",
  },
  icons: {
    icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: "#0891b2",
  width: "device-width",
  initialScale: 1,
  // impede o celular de "dar zoom sozinho" ao tocar num campo (login etc.)
  maximumScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <PasswordRecoveryGuard />
        {children}
      </body>
    </html>
  );
}
