/**
 * Mise en forme française partagée par les vues : nombres (Intl, locale fr-FR) et pluriels.
 */

const LOCALE = "fr-FR";
const INTEGER_FORMAT = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const DECIMAL_FORMAT = new Intl.NumberFormat(LOCALE, {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const PERCENT_FORMAT = new Intl.NumberFormat(LOCALE, {
  style: "percent",
  maximumFractionDigits: 0,
});

/** Entier à la française : « 1 250 ». */
export function formatInteger(value: number): string {
  return INTEGER_FORMAT.format(value);
}

/** Nombre à une décimale : « 12,5 ». */
export function formatDecimal(value: number): string {
  return DECIMAL_FORMAT.format(value);
}

/** Ratio exprimé en pourcentage entier : 0,954 donne « 95 % ». */
export function formatPercent(ratio: number): string {
  return PERCENT_FORMAT.format(ratio);
}

/** Accord en nombre : en français, une quantité inférieure à 2 prend le singulier. */
export function pluralize(count: number, singular: string, plural: string): string {
  return count < 2 ? singular : plural;
}

/** Quantité entière accordée : « 1 voiture », « 3 voitures ». */
export function formatCount(count: number, singular: string, plural: string): string {
  return `${formatInteger(count)} ${pluralize(count, singular, plural)}`;
}

/** Durée à une décimale, en ticks accordés : « 1,5 tick », « 8,0 ticks ». */
export function formatTicks(value: number): string {
  return `${formatDecimal(value)} ${pluralize(value, "tick", "ticks")}`;
}
