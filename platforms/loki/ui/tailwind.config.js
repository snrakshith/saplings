import lmsConfig from './domains/lms/tailwind.config.js';
export default { ...lmsConfig, content: ['./domains/lms/index.html','./domains/lms/src/**/*.{js,jsx}', './domains/web-builder/index.html', './domains/web-builder/src/**/*.{js,jsx,ts,tsx}'] };
