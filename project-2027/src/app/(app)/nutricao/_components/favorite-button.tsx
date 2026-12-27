"use client";

import { Heart } from "lucide-react";
import { startTransition, useOptimistic } from "react";
import { toast } from "sonner";
import { buttonClasses } from "@/components/ui/button";
import { showFailure } from "@/lib/client/notices";
import { cn } from "@/lib/cn";
import { toggleFavorite } from "../actions";

export function FavoriteButton({ recipeId, favorite, withLabel = false }: { recipeId: string; favorite: boolean; withLabel?: boolean }) {
  const [fav, setFav] = useOptimistic(favorite);
  return (
    <button
      type="button"
      aria-pressed={fav}
      // Só o botão sem texto precisa de rótulo; com texto, o nome é o próprio texto visível.
      aria-label={withLabel ? undefined : fav ? "Remover dos favoritos" : "Adicionar aos favoritos"}
      onClick={() => {
        startTransition(async () => {
          setFav(!fav);
          try {
            const result = await toggleFavorite(recipeId, !fav);
            if (!result.ok) toast.error(result.error);
          } catch (error) {
            showFailure(error, "Sem conexão. Tente novamente.");
          }
        });
      }}
      className={cn(buttonClasses(withLabel ? "secondary" : "ghost", withLabel ? "lg" : "icon-sm"), withLabel && "px-4", fav && "text-danger")}
    >
      <Heart className={cn("size-4", fav && "fill-current")} aria-hidden />
      {withLabel && (fav ? "Favorita" : "Favoritar")}
    </button>
  );
}
