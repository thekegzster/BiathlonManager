// The crests of made-up clubs: a shield in two colours with a symbol on it.
export const SYMBOL_PATHS: Record<string, string> = {
  target: '<circle cx="32" cy="34" r="17" fill="none" stroke-width="4.5"/><circle cx="32" cy="34" r="7.5"/>',
  peak: '<path d="M10 50 L26 20 L34 34 L39 27 L54 50 Z"/>',
  pine: '<path d="M32 12 L43 28 H37.5 L48 42 H35 V52 H29 V42 H16 L26.5 28 H21 Z"/>',
  flake: '<path fill="none" stroke-width="4.5" stroke-linecap="round" d="M32 15 V53 M15.500 24.500 L48.500 43.500 M48.500 24.500 L15.500 43.500 M27 18.500 L32 23.500 L37 18.500 M27 49.500 L32 44.500 L37 49.500"/>',
  star: '<path d="M32 13 L37.600 27.200 L52.900 28.200 L41.100 38 L44.900 52.800 L32 44.600 L19.100 52.800 L22.900 38 L11.100 28.200 L26.400 27.200 Z"/>',
  bolt: '<path d="M37 11 L17 37 H30 L26 55 L47 28 H34 Z"/>',
  crown: '<path d="M13 23 L22.500 33 L32 17 L41.500 33 L51 23 L47 48 H17 Z"/>',
  flame: '<path d="M33 11 C36 21 48 27 48 40 A16 16 0 0 1 16 40 C16 33 20 28 23 24 C24 29 26 31 28 32 C27 24 29 16 33 11 Z"/>',
  moon: '<path d="M40 14 A20 20 0 1 0 50 44 A17 17 0 0 1 40 14 Z"/>',
  wave: '<path fill="none" stroke-width="5.500" stroke-linecap="round" d="M13 26 Q19.500 18 26 26 T39 26 T52 26 M13 38 Q19.500 30 26 38 T39 38 T52 38 M20 50 Q26 43 32 50 T44 50"/>',
  arrow: '<path d="M32 12 L50 31 H39.500 V53 H24.500 V31 H14 Z"/>',
};
export const crest = (c: { colors: [string, string]; symbol: string }): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="72" viewBox="0 0 64 72"><path d="M3 5 Q32 -1 61 5 V38 Q61 59 32 70 Q3 59 3 38 Z" fill="${c.colors[0]}" stroke="${c.colors[1]}" stroke-width="4"/><g fill="${c.colors[1]}" stroke="${c.colors[1]}" stroke-width="0">${
    SYMBOL_PATHS[c.symbol]?.replace('fill="none"', `fill="none" stroke="${c.colors[1]}"`) ?? ""}</g></svg>`;
