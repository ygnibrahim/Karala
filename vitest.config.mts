import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@shared': fileURLToPath(new URL('./shared/index.ts', import.meta.url)) },
  },
  test: {
    include: ['server/test/**/*.test.ts', 'shared/**/*.test.ts', 'client/src/**/*.test.ts'],
    environment: 'node',
    testTimeout: 10_000,
    // Bağlantı kopma testlerinde gerçek süreleri (2 dk, 10 sn) beklememek için.
    env: {
      RECONNECT_GRACE_MS: '1500',
      EMPTY_LOBBY_MS: '4000',
      DRAWER_GRACE_MS: '800',
      HOST_GRACE_MS: '600',
      CHOOSE_MS: '1500',
      TURN_END_MS: '300',
      TEAM_INTRO_MS: '300',
      TEAM_RESULT_MS: '300',
      BOT_CHOOSE_MS: '50',
      BOT_STROKE_MS: '2',
      BOT_GUESS_MS: '100',
    },
  },
});
