import { createRequire } from 'node:module';
import { createConfig } from '../shared.ts';

const require = createRequire(import.meta.url);

export default createConfig('app', {
  resolve: {
    // Resolve from the private preview workspace so imports in compiled packages use the adapter.
    alias: [
      { find: /^react-native$/, replacement: require.resolve('react-native-web/dist/index.js') },
      {
        find: /^@react-native\/assets-registry\/registry$/,
        replacement: require.resolve('react-native-web/dist/modules/AssetRegistry/index.js'),
      },
    ],
    extensions: [
      '.web.mjs',
      '.mjs',
      '.web.js',
      '.js',
      '.web.ts',
      '.ts',
      '.web.tsx',
      '.tsx',
      '.json',
    ],
    dedupe: ['react', 'react-dom'],
  },
});
