import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** As medidas na unidade da tela (`u-text-43`, `u-w-90`…, em globals.css) valem como as do Tailwind: a última classe ganha. */
const unit = [(value: string) => /^\d+(\.\d+)?$/.test(value)];
const merge = extendTailwindMerge<"u-text">({
  extend: {
    classGroups: {
      "u-text": [{ "u-text": unit }],
      leading: [{ "u-leading": unit }],
      size: [{ "u-size": unit }],
      w: [{ "u-w": unit }],
      h: [{ "u-h": unit }],
      "min-w": [{ "u-min-w": unit }],
      "min-h": [{ "u-min-h": unit }],
      px: [{ "u-px": unit }],
      py: [{ "u-py": unit }],
      pl: [{ "u-pl": unit }],
      pr: [{ "u-pr": unit }],
      pt: [{ "u-pt": unit }],
      pb: [{ "u-pb": unit }],
      mx: [{ "u-mx": unit }],
      ml: [{ "u-ml": unit }],
      mr: [{ "u-mr": unit }],
      mt: [{ "u-mt": unit }],
      mb: [{ "u-mb": unit }],
      gap: [{ "u-gap": unit }],
      rounded: [{ "u-rounded": unit }],
    },
    // `text-lg` também muda a altura da linha; `u-text-43` muda só o tamanho da letra e deixa o `leading-*` como está.
    conflictingClassGroups: { "u-text": ["font-size"], "font-size": ["u-text"] },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return merge(clsx(inputs));
}
