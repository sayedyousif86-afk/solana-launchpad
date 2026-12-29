import { Connection, PublicKey } from "@solana/web3.js";

const RPC_URL = "https://solana-rpc.publicnode.com";

const PUMP_PROGRAM_ID =
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P";

const DISCRIMINATOR = [
  23, 183, 248, 55, 96, 216, 172, 96,
];

const INITIAL_REAL_TOKEN_RESERVES = 793_100_000_000_000n;

const connection = new Connection(RPC_URL, "confirmed");
const programId = new PublicKey(PUMP_PROGRAM_ID);

function readU64(data, offset) {
  return data.readBigUInt64LE(offset);
}

export async function getPumpCurveStatuses(mints = []) {
  const uniqueMints = [
    ...new Set(
      mints
        .filter((mint) => typeof mint === "string")
        .map((mint) => mint.trim())
        .filter(Boolean)
    ),
  ].slice(0, 100);

  if (!uniqueMints.length) return [];

  const entries = [];

  for (const mint of uniqueMints) {
    try {
      const mintKey = new PublicKey(mint);

      const [curveAddress] =
        PublicKey.findProgramAddressSync(
          [
            new TextEncoder().encode("bonding-curve"),
            mintKey.toBuffer(),
          ],
          programId
        );

      entries.push({ mint, curveAddress });
    } catch {
      // Ignore invalid mint addresses.
    }
  }

  const results = [];

  for (let start = 0; start < entries.length; start += 50) {
    const batch = entries.slice(start, start + 50);

    try {
      const accounts =
        await connection.getMultipleAccountsInfo(
          batch.map((entry) => entry.curveAddress),
          "confirmed"
        );

      batch.forEach((entry, index) => {
        const account = accounts[index];

        if (
          !account?.data ||
          account.data.length < 49 ||
          !account.owner.equals(programId)
        ) {
          return;
        }

        const data = account.data;

        const validDiscriminator = DISCRIMINATOR.every(
          (byte, offset) => data[offset] === byte
        );

        if (!validDiscriminator) return;

        const virtualTokenReserves = readU64(data, 8);
        const virtualSolReserves = readU64(data, 16);
        const realTokenReserves = readU64(data, 24);
        const realSolReserves = readU64(data, 32);
        const tokenTotalSupply = readU64(data, 40);
        const complete = data[48] === 1;

        const soldTokens =
          INITIAL_REAL_TOKEN_RESERVES > realTokenReserves
            ? INITIAL_REAL_TOKEN_RESERVES - realTokenReserves
            : 0n;

        const progress = complete
          ? 100
          : Math.min(
              100,
              Math.max(
                0,
                Number(
                  (soldTokens * 10000n) /
                    INITIAL_REAL_TOKEN_RESERVES
                ) / 100
              )
            );

        results.push({
          mint: entry.mint,
          curveAddress: entry.curveAddress.toBase58(),
          progress,
          complete,
          virtualTokenReserves:
            virtualTokenReserves.toString(),
          virtualSolReserves:
            virtualSolReserves.toString(),
          realTokenReserves:
            realTokenReserves.toString(),
          realSolReserves:
            realSolReserves.toString(),
          tokenTotalSupply:
            tokenTotalSupply.toString(),
        });
      });
    } catch (error) {
      console.error(
        "Pump.fun curve batch failed:",
        error
      );
    }
  }

  return results;
}
