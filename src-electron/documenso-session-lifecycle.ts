export interface DocumensoSessionLifecycleOptions {
  readonly onClearCredentials?: () => Promise<void> | void;
  readonly onRelockSafety?: () => void;
  readonly resetRenderer: () => void;
}

export interface DocumensoSessionLifecycleController {
  readonly onSessionInvalidated: () => void;
}

export function createDocumensoSessionLifecycleHandlers(
  options: DocumensoSessionLifecycleOptions,
): DocumensoSessionLifecycleController {
  return {
    onSessionInvalidated(): void {
      options.onRelockSafety?.();
      void Promise.resolve(options.onClearCredentials?.()).finally(() => {
        options.resetRenderer();
      });
    },
  };
}
