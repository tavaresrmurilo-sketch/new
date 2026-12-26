import Link from "@/components/ui/link";

export default function NotFound() {
  return (
    <div className="bg-bg flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <p className="num text-[120px] font-extrabold leading-none text-surface-4">404</p>
      <h1 className="title mt-2 text-[26px]">Página não encontrada</h1>
      <Link href="/hoje" className="mt-6 text-sm font-bold text-go underline-offset-4 hover:underline">
        Voltar para o painel
      </Link>
    </div>
  );
}
