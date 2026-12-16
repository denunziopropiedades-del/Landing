import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "De Nunzio Negocios Inmobiliarios — Admin",
  manifest: "/admin.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "De Nunzio Negocios Inmobiliarios Admin",
  },
  icons: {
    icon: [{ url: "/iconos/icono-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/iconos/apple-180.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#0d0d0d",
};

// .tema-panel: el panel usa la paleta de marca negro y dorado en versión clara (la web pública usa la versión oscura).
export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return <div className="tema-panel">{children}</div>;
}
