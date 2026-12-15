import { PrismaClient } from "@prisma/client";
import argon2 from "argon2";

const prisma = new PrismaClient();

async function main() {
  const existingUsers = await prisma.user.count();
  if (existingUsers > 0) {
    console.log("Database already seeded, skipping.");
    return;
  }

  const ownerEmail = process.env.SEED_OWNER_EMAIL || "owner@triovault.local";
  const ownerPassword = process.env.SEED_OWNER_PASSWORD || "TrioVaultOwner!2026";
  const passwordHash = await argon2.hash(ownerPassword, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });

  const owner = await prisma.user.create({
    data: {
      email: ownerEmail,
      name: "Vault Owner",
      passwordHash,
      role: "OWNER",
      status: "ACTIVE",
      avatarColor: "#2563eb",
    },
  });

  await prisma.storageUsage.create({ data: { userId: owner.id } });
  await prisma.userPreference.create({ data: { userId: owner.id } });

  console.log(`Seeded owner account: ${ownerEmail}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
