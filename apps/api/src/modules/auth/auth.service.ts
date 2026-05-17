import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '@/shared/prisma/prisma.service';
import { JwtPayload } from '@/shared/guards';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async login(email: string, password: string): Promise<{ accessToken: string }> {
    const member = await this.prisma.tenantMember.findFirst({
      where: { user: { email } },
      include: { user: true },
    });

    if (!member || !(await bcrypt.compare(password, member.user.passwordHash))) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const payload: Omit<JwtPayload, 'iat' | 'exp'> = {
      sub: member.userId,
      tenantId: member.tenantId,
      role: member.role,
    };

    return { accessToken: this.jwt.sign(payload) };
  }

  async register(tenantSlug: string, email: string, password: string, name: string) {
    const hashed = await bcrypt.hash(password, 12);

    return this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          slug: tenantSlug,
          name,
          timezone: 'UTC',
        },
      });

      const user = await tx.user.create({
        data: { email, name, passwordHash: hashed },
      });

      await tx.tenantMember.create({
        data: { tenantId: tenant.id, userId: user.id, role: 'OWNER' },
      });

      return { tenantId: tenant.id, userId: user.id };
    });
  }
}
