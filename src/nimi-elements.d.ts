import type {
  NimiModelPillIntrinsicProps,
  NimiShellIntrinsicProps,
} from '@nimiplatform/app-shell';
import type { DocumensoHostBridge } from './documenso/types';

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'nimi-shell': NimiShellIntrinsicProps;
      'nimi-model-pill': NimiModelPillIntrinsicProps;
    }
  }
}

declare global {
  interface Window {
    documensoNimiHost?: DocumensoHostBridge;
  }
}

export {};
