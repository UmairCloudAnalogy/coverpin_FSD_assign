import { PasswordService } from './password.service';

describe('PasswordService', () => {
  const svc = new PasswordService();

  it('hashes with a random salt and verifies the correct password only', async () => {
    const a = await svc.hash('Admin@123');
    const b = await svc.hash('Admin@123');
    expect(a).not.toEqual(b);
    expect(a).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(a).not.toContain('Admin@123');
    await expect(svc.verify('Admin@123', a)).resolves.toBe(true);
    await expect(svc.verify('admin@123', a)).resolves.toBe(false);
  });

  it('rejects malformed stored hashes', async () => {
    await expect(svc.verify('x', 'plain-text')).resolves.toBe(false);
  });
});
