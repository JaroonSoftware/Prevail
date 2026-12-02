import { comma } from "./util";

export const formatBillingNumber = (value) => {
  const number = Number(typeof value === "string" ? value.replace(/,/g, "") : value ?? 0);
  return Number.isFinite(number) ? comma(number, 3, 3) : "–";
};

export const formatBillingInput = (value, { userTyping, input }) =>
  userTyping ? input : formatBillingNumber(value);
