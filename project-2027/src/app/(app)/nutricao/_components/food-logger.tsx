"use client";

import { Barcode, Camera, Loader2, PencilLine, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { BarcodeScanner } from "@/components/features/barcode-scanner";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { buttonClasses } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { useSheet } from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import type { MealSlot } from "@/lib/db/schema";
import { formatNutrient, NUTRIENT_INFO, OFF_CITATION, POF_CITATION, scaleNutrients, TACO_CITATION, type NutrientKey, type Nutrients } from "@/lib/nutrition/foods";
import type { Product } from "@/lib/nutrition/off";
import { SLOT_LABEL } from "@/lib/nutrition/slots";
import {
  addManualEntry,
  addPhotoEntries,
  addProductEntry,
  addTacoEntry,
  identifyPhotoAction,
  lookupBarcodeAction,
  searchFoodsAction,
  type FoodSearchItem,
  type PhotoItem,
} from "../diary-actions";

type Tab = "buscar" | "codigo" | "foto" | "manual";

const PREVIEW: NutrientKey[] = ["kcal", "proteinG", "carbsG", "fatG"];

function NutrientPreview({ per100, grams, label }: { per100: Nutrients; grams: number; label: string }) {
  const scaled = scaleNutrients(per100, grams);
  return (
    <div className="rounded-2xl border border-line bg-surface-2 px-4 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-dim">{label}</p>
      <dl className="mt-2 grid grid-cols-4 gap-2 text-center">
        {PREVIEW.map((k) => (
          <div key={k}>
            <dt className="text-[10.5px] text-dim">{NUTRIENT_INFO[k].label}</dt>
            <dd className="num text-[15px] font-semibold text-fg">{scaled[k] === null ? "—" : `≈ ${formatNutrient(k, scaled[k])}`}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Painel "Adicionar alimento": busca na TACO, código de barras, foto (com IA) e registro manual. */
export function FoodLogger({
  date,
  slot: initialSlot,
  slots,
  minor,
  photoBlocked,
}: {
  date: string;
  slot: MealSlot;
  slots: MealSlot[];
  /** Menor de 18 anos (ou idade não informada): sem calorias nem valores. */
  minor: boolean;
  /** Motivo de a foto não estar disponível (null = disponível). */
  photoBlocked: string | null;
}) {
  const [tab, setTab] = useState<Tab>("buscar");
  const [slot, setSlot] = useState<MealSlot>(initialSlot);
  const tabs: Array<{ key: Tab; label: string; icon: React.ReactNode }> = [
    { key: "buscar", label: "Buscar", icon: <Search className="size-3.5" /> },
    { key: "codigo", label: "Código", icon: <Barcode className="size-3.5" /> },
    { key: "foto", label: "Foto", icon: <Camera className="size-3.5" /> },
    { key: "manual", label: "Manual", icon: <PencilLine className="size-3.5" /> },
  ];
  return (
    <div className="space-y-4">
      <Field label="Refeição" htmlFor="food-slot">
        <Select id="food-slot" value={slot} onChange={(e) => setSlot(e.target.value as MealSlot)}>
          {slots.map((s) => (
            <option key={s} value={s}>
              {SLOT_LABEL[s]}
            </option>
          ))}
        </Select>
      </Field>
      <div className="grid grid-cols-4 gap-1 rounded-2xl bg-surface-2 p-1" role="tablist" aria-label="Como registrar">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={cn("flex h-10 items-center justify-center gap-1.5 rounded-xl text-[13px] font-semibold transition-colors", tab === t.key ? "bg-surface-4 text-fg" : "text-muted hover:text-fg")}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>
      {tab === "buscar" && <SearchTab date={date} slot={slot} minor={minor} />}
      {tab === "codigo" && <BarcodeTab date={date} slot={slot} />}
      {tab === "foto" && <PhotoTab date={date} slot={slot} blocked={photoBlocked} minor={minor} />}
      {tab === "manual" && <ManualTab date={date} slot={slot} minor={minor} />}
    </div>
  );
}

/* --------------------------------- Busca --------------------------------- */

function SearchTab({ date, slot, minor }: { date: string; slot: MealSlot; minor: boolean }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<FoodSearchItem[]>([]);
  const [searched, setSearched] = useState(false);
  const [pending, startTransition] = useTransition();
  const [food, setFood] = useState<FoodSearchItem | null>(null);
  const [measure, setMeasure] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [grams, setGrams] = useState("100");
  const seq = useRef(0);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const id = ++seq.current;
    const t = setTimeout(() => {
      startTransition(async () => {
        const found = await searchFoodsAction(q);
        if (id === seq.current) {
          setResults(found);
          setSearched(true);
        }
      });
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  const portionGrams = useMemo(() => {
    if (!food) return 0;
    const m = food.measures.find((x) => x.label === measure);
    const n = Number((m ? quantity : grams).replace(",", "."));
    return Number.isFinite(n) && n > 0 ? (m ? m.grams * n : n) : 0;
  }, [food, measure, quantity, grams]);

  if (food) {
    return (
      <ActionForm action={addTacoEntry} className="space-y-4">
        <input type="hidden" name="date" value={date} />
        <input type="hidden" name="slot" value={slot} />
        <input type="hidden" name="tacoId" value={food.tacoId} />
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-accent-line bg-accent-soft px-4 py-3">
          <div className="min-w-0">
            <p className="text-[15px] font-semibold text-fg">{food.name}</p>
            <p className="text-xs text-muted">{food.category}</p>
          </div>
          <button type="button" onClick={() => setFood(null)} className="shrink-0 text-[13px] font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
            Trocar
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Medida" htmlFor="food-measure">
            <Select id="food-measure" name="measure" value={measure} onChange={(e) => setMeasure(e.target.value)}>
              <option value="">Gramas</option>
              {food.measures.map((m) => (
                <option key={m.label} value={m.label}>
                  {m.label} ({m.grams.toLocaleString("pt-BR")} g)
                </option>
              ))}
            </Select>
          </Field>
          {measure ? (
            <Field label="Quantidade" htmlFor="food-qty">
              <Input id="food-qty" name="quantity" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value.replace(/[^\d.,]/g, ""))} required />
            </Field>
          ) : (
            <Field label="Gramas" htmlFor="food-grams">
              <Input id="food-grams" name="grams" inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value.replace(/[^\d.,]/g, ""))} required />
            </Field>
          )}
        </div>
        {!minor && food.per100 && portionGrams > 0 && <NutrientPreview per100={food.per100} grams={portionGrams} label={`Na porção (${portionGrams.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} g), aproximado`} />}
        <SubmitButton size="lg" className="w-full">
          Adicionar ao diário
        </SubmitButton>
        <p className="text-[11px] leading-relaxed text-dim">
          {TACO_CITATION}, por 100 g{food.measures.length ? `; ${POF_CITATION}` : ""}. Valores de tabela, não medição do seu prato.
        </p>
      </ActionForm>
    );
  }

  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-dim" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ex.: arroz cozido, banana, frango grelhado"
          aria-label="Buscar alimento"
          autoFocus
          className="h-12 w-full rounded-2xl border border-line bg-surface-2 pl-11 pr-10 text-base text-fg placeholder:text-dim focus:border-accent focus:outline-none"
        />
        {pending && <Loader2 className="absolute right-4 top-1/2 size-4 -translate-y-1/2 animate-spin text-dim" aria-label="Buscando" />}
      </div>
      <ul className="mt-3 max-h-80 divide-y divide-line overflow-y-auto rounded-2xl border border-line bg-surface-2" aria-label="Resultados da busca">
        {query.trim().length < 2 && <li className="px-4 py-6 text-center text-sm text-muted">Digite pelo menos 2 letras. São 597 alimentos da tabela brasileira (TACO).</li>}
        {query.trim().length >= 2 && searched && results.length === 0 && !pending && <li className="px-4 py-6 text-center text-sm text-muted">Nada encontrado. Tente outro nome ou use o registro manual.</li>}
        {query.trim().length >= 2 &&
          results.map((r) => (
            <li key={r.tacoId}>
              <button
                type="button"
                onClick={() => {
                  setFood(r);
                  setMeasure(r.measures[0]?.label ?? "");
                  setQuantity("1");
                }}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-surface-3"
              >
                <span className="min-w-0">
                  <span className="block text-[15px] font-medium text-fg">{r.name}</span>
                  <span className="block text-xs text-muted">{r.category}</span>
                </span>
                {r.kcal !== undefined && <span className="num shrink-0 text-xs text-dim">{typeof r.kcal === "number" ? `${r.kcal} kcal/100 g` : r.kcal === "Tr" ? "traços" : "sem dado"}</span>}
              </button>
            </li>
          ))}
      </ul>
    </div>
  );
}

/* --------------------------- Código de barras ---------------------------- */

function BarcodeTab({ date, slot }: { date: string; slot: MealSlot }) {
  const [code, setCode] = useState("");
  const [pending, startTransition] = useTransition();
  const [product, setProduct] = useState<Product | null>(null);
  const [showNutrients, setShowNutrients] = useState(false);
  const [grams, setGrams] = useState("100");

  function lookup(value: string) {
    const clean = value.replace(/\D/g, "");
    setCode(clean);
    startTransition(async () => {
      const result = await lookupBarcodeAction(clean);
      if (!result.ok) {
        toast.error(result.error);
        setProduct(null);
        return;
      }
      setProduct(result.product);
      setShowNutrients(result.showNutrients);
      setGrams(String(result.product.servingG ?? 100));
    });
  }

  const g = Number(grams.replace(",", "."));

  return (
    <div className="space-y-4">
      {!product && <BarcodeScanner onDetected={lookup} />}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          lookup(code);
        }}
      >
        <Input aria-label="Código de barras" placeholder="Ou digite os números" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 14))} />
        <button type="submit" disabled={pending || code.length < 8} className={buttonClasses("secondary", "md", "shrink-0")}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : "Consultar"}
        </button>
      </form>
      {product && (
        <ActionForm action={addProductEntry} className="space-y-4">
          <input type="hidden" name="date" value={date} />
          <input type="hidden" name="slot" value={slot} />
          <input type="hidden" name="barcode" value={product.barcode} />
          <div className="flex items-center gap-3 rounded-2xl border border-accent-line bg-accent-soft p-3">
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold text-fg">{product.name}</p>
              <p className="text-xs text-muted">{[product.brand, product.quantity, product.barcode].filter(Boolean).join(" · ")}</p>
            </div>
            <button type="button" onClick={() => setProduct(null)} className="shrink-0 text-[13px] font-semibold text-accent-bright underline decoration-accent-bright/40 underline-offset-2 hover:decoration-accent-bright">
              Outro
            </button>
          </div>
          <Field label="Quantidade consumida (g ou ml)" htmlFor="product-grams" hint={product.servingG ? `Porção do rótulo: ${product.servingG.toLocaleString("pt-BR")} g` : undefined}>
            <Input id="product-grams" name="grams" inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value.replace(/[^\d.,]/g, ""))} required />
          </Field>
          {showNutrients && Number.isFinite(g) && g > 0 && <NutrientPreview per100={product.per100} grams={g} label={`Em ${g.toLocaleString("pt-BR")} g, pelo rótulo`} />}
          <SubmitButton size="lg" className="w-full">
            Adicionar ao diário
          </SubmitButton>
          <p className="text-[11px] leading-relaxed text-dim">{OFF_CITATION}: informações do rótulo enviadas por colaboradores; confira na embalagem.</p>
        </ActionForm>
      )}
    </div>
  );
}

/* ---------------------------------- Foto --------------------------------- */

/** Reduz a foto no aparelho (até 1024 px, JPEG) antes de enviar. */
async function resizeImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.75);
}

function PhotoTab({ date, slot, blocked, minor }: { date: string; slot: MealSlot; blocked: string | null; minor: boolean }) {
  const sheet = useSheet();
  const [pending, startTransition] = useTransition();
  const [items, setItems] = useState<PhotoItem[] | null>(null);
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState<string | null>(null);

  if (blocked) {
    return (
      <div className="rounded-2xl border border-line bg-surface-2 px-4 py-5 text-center">
        <Camera className="mx-auto size-6 text-dim" />
        <p className="mt-2 text-sm text-muted">{blocked}</p>
        <p className="mt-2 text-xs text-dim">{minor ? "Use a busca ou o registro manual." : "Enquanto isso, use a busca, o código de barras ou o registro manual."}</p>
      </div>
    );
  }

  function analyze(file: File | undefined) {
    if (!file) return;
    startTransition(async () => {
      try {
        const dataUrl = await resizeImage(file);
        setPreview(dataUrl);
        const result = await identifyPhotoAction(dataUrl);
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        setItems(result.data?.items ?? []);
        setNote(result.data?.note ?? "");
      } catch {
        toast.error("Não foi possível ler a foto. Tente outra imagem.");
      }
    });
  }

  function save() {
    if (!items?.length) return;
    startTransition(async () => {
      const result = await addPhotoEntries({ date, slot, items: items.map((i) => ({ name: i.name, grams: i.grams, tacoId: i.tacoId })) });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message ?? "Registrado.");
      sheet?.close();
    });
  }

  return (
    <div className="space-y-4">
      <label className={buttonClasses("soft", "lg", "w-full cursor-pointer")}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />} {items ? "Outra foto" : "Fotografar ou escolher foto"}
        <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => analyze(e.target.files?.[0])} />
      </label>
      {/* eslint-disable-next-line @next/next/no-img-element -- prévia local (data URL), nunca enviada a terceiros */}
      {preview && <img src={preview} alt="Foto enviada para identificação" className="max-h-48 w-full rounded-2xl object-cover" />}
      {items && items.length === 0 && <p className="text-sm text-muted">{note || "Nenhum alimento reconhecido. Tente uma foto mais próxima e iluminada."}</p>}
      {items && items.length > 0 && (
        <>
          <ul className="divide-y divide-line rounded-2xl border border-line bg-surface-2" aria-label="Alimentos estimados na foto">
            {items.map((item, i) => (
              <li key={`${item.name}-${i}`} className="flex items-center gap-2 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-medium text-fg">{item.tacoName ?? item.name}</p>
                  <p className="truncate text-[11px] text-dim">
                    {item.tacoName ? `Reconhecido como “${item.name}”` : "Sem correspondência na TACO: fica sem valores"} · confiança {item.confidence}
                  </p>
                </div>
                <Input
                  aria-label={`Gramas de ${item.name}`}
                  inputMode="numeric"
                  className="h-9 w-20 text-center"
                  value={String(item.grams)}
                  onChange={(e) => {
                    const n = Number(e.target.value.replace(/\D/g, "")) || 0;
                    setItems((prev) => prev!.map((x, j) => (j === i ? { ...x, grams: Math.min(1500, n) } : x)));
                  }}
                />
                <span className="text-xs text-dim">g</span>
                <button type="button" onClick={() => setItems((prev) => prev!.filter((_, j) => j !== i))} className={buttonClasses("ghost", "icon-sm")} aria-label={`Remover ${item.name}`}>
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={save} disabled={pending || items.some((i) => i.grams <= 0)} className={buttonClasses("primary", "lg", "w-full")}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : null} Adicionar {items.length} {items.length === 1 ? "alimento" : "alimentos"}
          </button>
          <p className="text-[11px] leading-relaxed text-dim">Estimativa por IA a partir da foto: confira os alimentos e as quantidades. Valores pela TACO; sempre aproximados.</p>
        </>
      )}
      {!items && !pending && <p className="text-xs leading-relaxed text-dim">A foto é reduzida no aparelho e enviada só ao provedor de IA para a estimativa; o app não guarda a imagem. Até 10 fotos por dia.</p>}
    </div>
  );
}

/* --------------------------------- Manual -------------------------------- */

function ManualTab({ date, slot, minor }: { date: string; slot: MealSlot; minor: boolean }) {
  return (
    <ActionForm action={addManualEntry} className="space-y-4">
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="slot" value={slot} />
      <Field label="Alimento ou preparo" htmlFor="manual-name">
        <Input id="manual-name" name="name" maxLength={80} placeholder="Ex.: Feijoada caseira" required />
      </Field>
      <div className={cn("grid gap-3", minor ? "grid-cols-1" : "grid-cols-2")}>
        <Field label="Quantidade (g, opcional)" htmlFor="manual-grams">
          <Input id="manual-grams" name="grams" inputMode="decimal" />
        </Field>
        {!minor && (
          <Field label="Energia (kcal, opcional)" htmlFor="manual-kcal" hint="Do rótulo ou do seu nutricionista">
            <Input id="manual-kcal" name="kcal" inputMode="numeric" />
          </Field>
        )}
      </div>
      <SubmitButton size="lg" className="w-full">
        Adicionar ao diário
      </SubmitButton>
      <p className="text-[11px] text-dim">Registros manuais ficam marcados como estimativa.</p>
    </ActionForm>
  );
}
