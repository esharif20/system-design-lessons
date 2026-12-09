// One exchange rate for the whole app (ECB, 9 December 2026). Provider prices and the simulator are
// in US dollars; everything shown to a person is in pounds.
export const USD_PER_GBP = 1.305;
export const usdToGbp = (usd: number) => usd / USD_PER_GBP;
export const formatGbp = (usd: number) => {
  const gbp = usdToGbp(usd);
  return gbp < 1 ? `${(gbp * 100).toFixed(gbp < 0.1 ? 1 : 0)}p` : `£${gbp.toFixed(2)}`;
};
