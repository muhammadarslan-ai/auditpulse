require('dotenv').config();
const bcrypt = require('bcryptjs');
const AppDataSource = require('./src/config/data-source');
const User = require('./src/entities/User');

if (process.env.NODE_ENV === 'production') {
  console.error('❌ Refusing to run reset-passwords.js when NODE_ENV=production.');
  process.exit(1);
}

async function resetPasswords() {
  const password = 'Password123';
  const hash = await bcrypt.hash(password, 12);

  await AppDataSource.initialize();
  const userRepo = AppDataSource.getRepository(User);

  await userRepo
    .createQueryBuilder()
    .update(User)
    .set({ password_hash: hash, force_password_change: false })
    .execute();

  const users = await userRepo.find({
    select: { name: true, email: true, role: true },
  });

  console.log(`\n✅ Reset passwords for ${users.length} users:\n`);
  users.forEach(u => {
    console.log(`   ${u.role.padEnd(10)} | ${u.email.padEnd(30)} | Password123`);
  });

  await AppDataSource.destroy();
  console.log('\n✅ Done! All users can now log in with password: Password123\n');
}

resetPasswords().catch(async (e) => {
  console.error('❌ Error:', e.message);
  if (AppDataSource.isInitialized) await AppDataSource.destroy();
  process.exit(1);
});
