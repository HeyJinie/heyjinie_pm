import type { PermissionKey } from '@hey/shared-types';
import type { AuthContext } from '../auth/auth-context';
import type { AppConfig } from '../config/config.module';
import type { PrismaService } from '../prisma/prisma.service';
import { GithubService } from './github.service';

const auth: AuthContext = {
  userId: 'u1',
  organizationId: 'org-a',
  sessionId: 's1',
  mustChangePassword: false,
};
const admin = new Set<PermissionKey>(['integrations.manage']);
const input = { installationId: 'inst-1', accountLogin: 'acme', repositories: [] };

function service(config: Partial<AppConfig>, prisma: Partial<PrismaService> = {}) {
  return new GithubService(
    prisma as PrismaService,
    {} as never,
    {} as never,
    {} as never,
    config as AppConfig,
  );
}

describe('GithubService.localInstall', () => {
  it.each([
    ['without App credentials', {}],
    ['with App credentials', { GITHUB_APP_ID: '1', GITHUB_WEBHOOK_SECRET: 'secret' }],
  ])('is always refused in production, %s', async (_label, credentials) => {
    const findUnique = jest.fn();
    const svc = service({ NODE_ENV: 'production', ...credentials }, {
      githubInstallation: { findUnique },
    } as never);
    await expect(svc.localInstall(auth, input, admin)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('requires integrations.manage', async () => {
    const svc = service({ NODE_ENV: 'development' });
    await expect(svc.localInstall(auth, input, new Set())).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('refuses an installation owned by another organization without writing', async () => {
    const upsert = jest.fn();
    const svc = service({ NODE_ENV: 'development' }, {
      githubInstallation: {
        findUnique: jest.fn().mockResolvedValue({ organizationId: 'org-b' }),
        upsert,
      },
    } as never);
    await expect(svc.localInstall(auth, input, admin)).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    expect(upsert).not.toHaveBeenCalled();
  });
});
