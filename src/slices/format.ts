import { usdToGbp } from "@/src/contracts";

// A monthly bill or budget in whole pounds: pennies on a round-number budget read as noise.
export const gbpMonth = (usd: number) => `£${Math.round(usdToGbp(usd)).toLocaleString("en-GB")}`;
