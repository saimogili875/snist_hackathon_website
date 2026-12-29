import "dotenv/config";
import { confirmExistingFreeTeams } from "@/modules/payments/settlement";
import { db } from "@/lib/db";

async function main() {
  const result = await confirmExistingFreeTeams(500);
  console.log(JSON.stringify({ ok: true, ...result }));
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
