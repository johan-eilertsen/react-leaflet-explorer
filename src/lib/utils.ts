export function cn(...classes: (string | undefined)[]) {
  return classes.flatMap((value) => value?.split(/\s+/) ?? [])
    .filter((value) => /^map-explorer__[a-z-]+$/.test(value)).join(" ");
}
