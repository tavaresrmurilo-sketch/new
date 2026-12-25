import Link from "next/link";

export default function NotFound() {
  return (
    <div className="bg-bg flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <p className="num text-[120px] font-extrabold leading-none text-surface-4">404</p>
      <h1 className="title mt-2 text-[26px]">Página não encontrada</h1>
      <Link href="/hoje" className="mt-6 text-sm font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
        Voltar para o painel
      </Link>
    </div>
  );
}
