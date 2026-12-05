import Image from "next/image";

/** Painel azul-marinho do lado esquerdo das telas de acesso (só aparece no computador). */
export default function AuthDeskPanel() {
  return (
    <section className="hidden min-h-screen items-center bg-[#0f1e36] px-16 lg:flex xl:px-24">
      <div className="w-full max-w-[520px]">
        <div className="relative h-32 w-64 rounded-2xl border border-white/90 bg-white/95 shadow-[0_24px_60px_rgba(15,23,42,0.08)]">
          <Image
            src="/logo.png"
            alt="O2 Distribuidora"
            fill
            sizes="256px"
            style={{ objectFit: "contain", padding: "14px 18px" }}
            priority
          />
        </div>

        <div className="mt-10 inline-flex items-center rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-xs font-semibold text-cyan-300">
          Plataforma O2 Distribuidora
        </div>

        <h1 className="mt-5 max-w-[480px] text-[56px] font-semibold leading-[1.02] tracking-[-0.04em] text-white">
          Portal O2 Distribuidora
        </h1>

        <p className="mt-5 max-w-[430px] text-[17px] leading-7 text-slate-300">
          Acesse pedidos, financeiro e extrato em um ambiente claro, rápido e organizado.
        </p>
      </div>
    </section>
  );
}
