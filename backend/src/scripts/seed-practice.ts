import { prisma } from '../shared/database/prisma.client';
import { seedPracticeFromJson } from './practice-seed.helper';

async function main() {
  console.log('\n📘 Running standalone Practice CMS seed...');
  await seedPracticeFromJson(prisma);
  console.log('✅ Standalone Practice CMS seed finished.\n');
}

main()
  .catch((err) => {
    console.error('❌ Practice seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
