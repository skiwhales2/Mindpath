import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred in MindPath.',
    };
  }

  render() {
    if (this.state.hasError) {
      let readable = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as {
          error?: string;
          operationType?: string;
          path?: string;
        };
        if (parsed.error) {
          readable = `${parsed.error}${parsed.path ? ` (${parsed.operationType || 'op'} at ${parsed.path})` : ''}`;
        }
      } catch {
        // Plain text message
      }

      return (
        <div className="flex min-h-screen items-center justify-center bg-[#FBF6EE] p-6 text-[#2B2733] dark:bg-[#1C1B23] dark:text-[#F8F5EE]">
          <div className="w-full max-w-lg card-figma p-8 shadow-xs dark:border-[#363344] dark:bg-[#272531]">
            <h1 className="font-display text-2xl font-medium">
              Something interrupted your study session
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#4F5A56] dark:text-[#C4C0CE]">
              {readable}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 rounded-xl bg-[#2F8F74] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1F6B56] dark:bg-[#6AD4B2] dark:text-[#1C1B23]"
            >
              Reload workspace
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
