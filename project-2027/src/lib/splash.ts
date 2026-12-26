import type { ThemeChoice } from "./theme";

/**
 * As imagens que o iPhone mostra do toque no ícone até a primeira tela. Sem elas o iOS deixa a tela preta ou vazia
 * nesse intervalo (ele não usa o `background_color` do manifesto). Só vale a que tem o tamanho exato do aparelho, e
 * o iOS lê a lista uma vez, quando o app é adicionado à Tela de Início.
 *
 * Largura e altura em pontos, e a densidade. Imagens geradas por scripts/generate-splash.ts (npm run splash).
 */
export const SPLASH_SCREENS: ReadonlyArray<readonly [width: number, height: number, density: 2 | 3]> = [
  [320, 568, 2], // SE (1ª geração)
  [375, 667, 2], // 6 a 8, SE (2ª e 3ª)
  [414, 736, 3], // 6 Plus a 8 Plus
  [375, 812, 3], // X, XS, 11 Pro, 12 e 13 mini; os maiores com o zoom da tela ligado
  [414, 896, 2], // XR, 11
  [414, 896, 3], // XS Max, 11 Pro Max
  [390, 844, 3], // 12 a 14, 16e
  [393, 852, 3], // 14 Pro a 16
  [402, 874, 3], // 16 Pro, 17, 17 Pro
  [420, 912, 3], // Air
  [428, 926, 3], // 12 e 13 Pro Max, 14 Plus
  [430, 932, 3], // 14 Pro Max, 15 e 16 Plus, 15 Pro Max
  [440, 956, 3], // 16 e 17 Pro Max
];

export type SplashTheme = "claro" | "escuro";

export function splashFile(width: number, height: number, density: number, theme: SplashTheme): string {
  return `/icons/splash/${width * density}x${height * density}-${theme}.png`;
}

/** Os `<link rel="apple-touch-startup-image">` da página, na aparência escolhida. "Automático" segue o aparelho. */
export function splashLinks(theme: ThemeChoice): Array<{ href: string; media: string }> {
  const themes: Array<{ name: SplashTheme; media: string }> =
    theme === "auto"
      ? [
          { name: "claro", media: " and (prefers-color-scheme: light)" },
          { name: "escuro", media: " and (prefers-color-scheme: dark)" },
        ]
      : [{ name: theme, media: "" }];
  return SPLASH_SCREENS.flatMap(([width, height, density]) =>
    themes.map(({ name, media }) => ({
      href: splashFile(width, height, density, name),
      media: `screen and (device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${density}) and (orientation: portrait)${media}`,
    })),
  );
}
