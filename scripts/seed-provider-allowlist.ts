import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { prisma } from '../src/db/prisma.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

interface SeedEntry {
  capability: string;
  serviceId: string;
  agentName: string;
  priceUsdc: string;
  slaSeconds: number;
  active: boolean;
  notes?: string;
}

/**
 * Seeds ProviderAllowlistEntry from scripts/provider-allowlist.seed.json —
 * the real substitute for the PRD's unverified named subcontractor agents.
 * Edit that JSON file with service IDs you personally confirmed live on
 * agent.croo.network; this script never invents or hardcodes a listing.
 */
async function main() {
  const seedPath = path.join(__dirname, 'provider-allowlist.seed.json');
  const entries: SeedEntry[] = JSON.parse(readFileSync(seedPath, 'utf-8'));

  let created = 0;
  let updated = 0;
  let skippedPlaceholder = 0;

  for (const entry of entries) {
    if (entry.serviceId.startsWith('REPLACE_WITH_')) {
      skippedPlaceholder++;
      continue;
    }

    const existing = await prisma.providerAllowlistEntry.findFirst({
      where: { capability: entry.capability, serviceId: entry.serviceId },
    });

    if (existing) {
      await prisma.providerAllowlistEntry.update({
        where: { id: existing.id },
        data: {
          agentName: entry.agentName,
          priceUsdc: entry.priceUsdc,
          slaSeconds: entry.slaSeconds,
          active: entry.active,
          notes: entry.notes,
          verifiedLiveAt: entry.active ? new Date() : existing.verifiedLiveAt,
        },
      });
      updated++;
    } else {
      await prisma.providerAllowlistEntry.create({
        data: {
          capability: entry.capability,
          serviceId: entry.serviceId,
          agentName: entry.agentName,
          priceUsdc: entry.priceUsdc,
          slaSeconds: entry.slaSeconds,
          active: entry.active,
          notes: entry.notes,
          verifiedLiveAt: entry.active ? new Date() : null,
        },
      });
      created++;
    }
  }

  // eslint-disable-next-line no-console
  console.log(`[seed] created=${created} updated=${updated} skippedPlaceholder=${skippedPlaceholder}`);
  if (skippedPlaceholder > 0) {
    // eslint-disable-next-line no-console
    console.warn(`[seed] ${skippedPlaceholder} entries are still placeholders — edit scripts/provider-allowlist.seed.json with real, verified service IDs before arming a mandate.`);
  }
}

main()
  .catch((err) => {
    // eslint-disable-next-line no-console
    console.error('[seed] failed:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
