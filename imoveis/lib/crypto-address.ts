import { z } from "zod";

export const networks = ["Bitcoin", "Solana", "Cardano", "Ethereum", "Stacks"] as const;
export const walletNames = ["BlueWallet", "Phantom", "Lace", "Xverse", "MetaMask", "Binance", "Outra"] as const;
const patterns: Record<typeof networks[number], RegExp> = {
  Bitcoin: /^(bc1[qp][023456789acdefghjklmnpqrstuvwxyz]{25,87}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/,
  Solana: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/,
  Cardano: /^addr1[023456789acdefghjklmnpqrstuvwxyz]{50,110}$/,
  Ethereum: /^0x[0-9a-fA-F]{40}$/,
  Stacks: /^SP[0-9A-HJKMNP-TV-Z]{25,40}$/,
};
export const walletInput = z.object({
  wallet: z.enum(walletNames),
  network: z.enum(networks),
  address: z.string().trim().min(26).max(120),
}).strict().superRefine((v, ctx) => {
  if (!patterns[v.network].test(v.address)) ctx.addIssue({code:"custom", path:["address"], message:"Formato incompatível com a rede."});
});
export type WalletInput = z.infer<typeof walletInput>;
export type WalletEntry = WalletInput & { id: string };
