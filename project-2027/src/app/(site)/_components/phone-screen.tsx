import { cn } from "@/lib/cn";

/** Tela real do app (captura em WebP, 600×1300) dentro de uma moldura de celular. */
export function PhoneScreen({ src, alt, className, priority = false }: { src: string; alt: string; className?: string; priority?: boolean }) {
  return (
    <div className={cn("phone-frame", className)}>
      <div className="phone-screen">
        {/* Imagem já otimizada no build (WebP): sem o otimizador de imagens, que tem cota no plano gratuito. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          width={600}
          height={1300}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          fetchPriority={priority ? "high" : "auto"}
          className="block h-auto w-full"
        />
      </div>
    </div>
  );
}
