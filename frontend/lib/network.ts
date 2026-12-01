/** PageScribe runs on GenLayer Studio. NEXT_PUBLIC_STUDIO_CONTRACT overrides the contract address. */

export type Network = {
  id: "studio";
  label: string;
  chainId: number;
  chainName: string;
  rpc: string;
  explorer: string;
  contract: string;
};

const STUDIO: Network = {
  id: "studio",
  label: "GenLayer Studio",
  chainId: 61999,
  chainName: "GenLayer Studio",
  rpc: "https://studio.genlayer.com/api",
  explorer: "https://explorer-studio.genlayer.com",
  contract: process.env.NEXT_PUBLIC_STUDIO_CONTRACT || "0xa7977ab911600cfCd733B6f220800D7f443D40bE",
};

export const currentNetwork = (): Network => STUDIO;
export const hasContract = () => /^0x[0-9a-fA-F]{40}$/.test(STUDIO.contract);
export const txUrl = (hash: string) => `${STUDIO.explorer}/tx/${hash}`;
export const addressUrl = (address: string) => `${STUDIO.explorer}/address/${address}`;
