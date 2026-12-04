import type { Metadata } from "next";

// O motorista instala esta página (com o token na URL) como app próprio de
// rastreio. Sem start_url no manifesto, o navegador abre a própria página.
export const metadata: Metadata = {
  manifest: "/manifest-rastreio.json",
  title: "Rastreio de Entrega",
};

export default function RastreioLayout({ children }: { children: React.ReactNode }) {
  return children;
}
