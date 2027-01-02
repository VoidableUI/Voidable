import { fileURLToPath } from 'url';
import { resolve, dirname } from 'path';
import type { StorybookConfig } from '@storybook/web-components-vite';
import { voidManifestPlugin } from './manifest-vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const config: StorybookConfig & { title: string } = {
  // Browser tab title for the manager (renders as "Voidable - Storybook").
  // Without this Storybook falls back to the package name ("storybook").
  title: 'Voidable',
  stories: [
    '../stories/**/*.mdx',
    '../stories/**/*.stories.@(js|ts)',
  ],
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y'],
  // The photographs used by the media stories live once, in the docs site.
  staticDirs: [{ from: '../../../docs/public/media', to: '/media' }],
  framework: '@storybook/web-components-vite',
  // Storybook's own documentation of the elements is not used: every story takes its argTypes from our manifest
  // (manifest.ts). Reading the sources again takes the build more than five minutes.
  features: { docgenServer: false },
  async viteFinal(config) {
    config.plugins = [...(config.plugins ?? []), voidManifestPlugin()];
    config.resolve = config.resolve ?? {};
    config.resolve.alias = {
      ...config.resolve.alias,
      // Before '@voidable/ui', which would otherwise swallow it as a prefix.
      '@voidable/ui/dev': resolve(__dirname, '../../ui/src/dev/index.ts'),
      '@voidable/ui/messages/fr': resolve(__dirname, '../../ui/src/messages/fr.ts'),
      '@voidable/ui/messages/ar': resolve(__dirname, '../../ui/src/messages/ar.ts'),
      // @voidable/model-viewer reads its keys with the shared resolver.
      '@voidable/ui/keys': resolve(__dirname, '../../ui/src/keys.ts'),
      // @voidable/mermaid builds on the base entry.
      '@voidable/ui/base': resolve(__dirname, '../../ui/src/base-entry.ts'),
      // @voidable/highlight colours the code block and the diff.
      '@voidable/ui/components/code': resolve(__dirname, '../../ui/src/components/code.ts'),
      '@voidable/ui/components/diff': resolve(__dirname, '../../ui/src/components/diff.ts'),
      // @voidable/editor puts a button into the box of a picture.
      '@voidable/ui/components/button': resolve(__dirname, '../../ui/src/components/button.ts'),
      '@voidable/ui/messages': resolve(__dirname, '../../ui/src/messages.ts'),
      '@voidable/ui': resolve(__dirname, '../../ui/src/index.ts'),
    };
    return config;
  },
};

export default config;
