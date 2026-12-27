import { defineConfig } from '@playwright/test';

const themes = ['light', 'dark', 'high-contrast'] as const;
const sizes = [{ name: 'desktop', width: 1280, height: 900 }, { name: 'mobile', width: 375, height: 812 }];

export default defineConfig({
  testDir: './tests/visual',
  testMatch: '**/*.visual.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  snapshotPathTemplate: '{testDir}/snapshots/{projectName}/{arg}{ext}',
  use: {
    browserName: 'chromium',
    headless: true,
    baseURL: 'http://127.0.0.1:4179',
    locale: 'en-US',
    timezoneId: 'UTC',
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  },
  expect: { toHaveScreenshot: { animations: 'disabled', caret: 'hide', scale: 'css' } },
  projects: themes.flatMap(theme => sizes.map(size => ({
    name: theme + '-' + size.name,
    use: {
      viewport: { width: size.width, height: size.height },
      colorScheme: theme === 'dark' ? 'dark' as const : 'light' as const,
      forcedColors: theme === 'high-contrast' ? 'active' as const : 'none' as const,
    },
  }))),
  webServer: {
    command: 'npm run visual:serve',
    url: 'http://127.0.0.1:4179/tests/visual/',
    reuseExistingServer: false,
    timeout: 60000,
  },
});
