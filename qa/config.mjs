import {defineConfig,devices} from '@playwright/test';
const projects={
 chromium:[{name:'android-pixel',use:{...devices['Pixel 7'],browserName:'chromium'}}],
 webkit:[{name:'mac-webkit',use:{browserName:'webkit'}},{name:'iphone',use:{...devices['iPhone 13'],browserName:'webkit'}},{name:'ipad',use:{...devices['iPad Pro 11'],browserName:'webkit'}}],
 firefox:[{name:'windows-firefox',use:{browserName:'firefox'}}]
};
export default defineConfig({testDir:'.',testMatch:'**/sdk.spec.mjs',workers:1,retries:0,
 projects:projects[process.env.ENGINE],use:{baseURL:'http://127.0.0.1:4173',navigationTimeout:12000,actionTimeout:7000},
 expect:{timeout:7000},reporter:'line',
 webServer:{command:'node ../tests/e2e/server.mjs',url:'http://127.0.0.1:4173/__e2e_health'}
});
