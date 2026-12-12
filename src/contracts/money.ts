// One exchange rate for the whole app (ECB, 9 December 2026). Provider prices and the simulator are
// in US dollars; everything shown to a person is in pounds.
export const USD_PER_GBP = 1.305;
export const usdToGbp = (usd: number) => usd / USD_PER_GBP;
export const formatGbp = (usd: number) => {
  const gbp = usdToGbp(usd);
  return gbp < 1 ? `${(gbp * 100).toFixed(gbp < 0.1 ? 1 : 0)}p` : `£${gbp.toFixed(2)}`;
};

// A monthly bill or budget: whole pounds, as pennies on a round-number budget read as noise.
export const gbpMonth = (usd: number) => {
  const gbp = usdToGbp(usd);
  return gbp > 0 && gbp < 100 ? formatGbp(usd) : `£${Math.round(gbp).toLocaleString("en-GB")}`;
};

// Content and the simulator's check labels are written in dollars. A person reads them in pounds, by
// the same rounding as the checks, so a fact and its check give one number. "About $311,000" keeps
// three figures: more would claim a precision the text does not.
const AMOUNT = /(\babout )?\$(\d[\d,]*(?:\.\d+)?)/gi;
export const inPounds = (text: string) =>
  text.replace(AMOUNT, (_, about: string | undefined, n: string) => {
    const usd = Number(n.replaceAll(",", ""));
    const gbp = usdToGbp(usd);
    const lead = about ?? "";
    if (gbp > 0 && gbp < 0.1) return `${lead}${Number((gbp * 100).toPrecision(2))}p`;
    return about && gbp >= 1000 ? `${lead}£${Number(gbp.toPrecision(3)).toLocaleString("en-GB")}` : `${lead}${gbpMonth(usd)}`;
  });

// Every string in a value, however deep.
export function textInPounds<T>(x: T): T {
  if (typeof x === "string") return inPounds(x) as T;
  if (Array.isArray(x)) return x.map(textInPounds) as T;
  if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, textInPounds(v)])) as T;
  return x;
}
