import {defineConfig,devices} from '@playwright/test';
export default defineConfig({testDir:'.',testMatch:'**/verify.spec.mjs',workers:1,retries:0,
 projects:[{name:'desktop',use:{browserName:'webkit'}},{name:'iphone',use:{...devices['iPhone 13'],browserName:'webkit'}}],
 use:{baseURL:'http://127.0.0.1:4173',navigationTimeout:12000,actionTimeout:7000},
 expect:{timeout:7000},reporter:'line',
 webServer:{command:'node ../tests/e2e/server.mjs',url:'http://127.0.0.1:4173/__e2e_health'}
});
