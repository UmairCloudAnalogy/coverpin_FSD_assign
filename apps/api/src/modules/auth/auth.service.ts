import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { LoginResponseDto } from '@coverpin/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { PasswordService } from './password.service';

/** Pre-computed hash used to keep response timing similar for unknown emails. */
const DUMMY_HASH =
  'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(64).toString('base64');

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly passwords: PasswordService,
    private readonly config: ConfigService,
  ) {}

  async login(email: string, password: string): Promise<LoginResponseDto> {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    const valid = await this.passwords.verify(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !valid || !user.isActive) {
      this.logger.warn(`Failed login for ${email}`);
      // Same message for unknown user / wrong password / inactive: no account enumeration.
      throw new UnauthorizedException('Invalid email or password');
    }
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    this.logger.log(`User ${user.email} (${user.role}) signed in`);
    return {
      accessToken: await this.jwt.signAsync({ sub: user.id, role: user.role }),
      tokenType: 'Bearer',
      expiresIn: this.config.get<string>('app.jwtExpiresIn') ?? '8h',
      user: { id: user.id, email: user.email, fullName: user.fullName, role: user.role },
    };
  }
}
