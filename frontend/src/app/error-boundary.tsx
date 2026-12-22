import { Component, type ErrorInfo, type ReactNode } from "react";
import { ChunkError, siteAnswers } from "@/app/load-chunk";
import { Button } from "@/components/ui/button";
import { ui } from "@/content/ui";

interface ErrorBoundaryProps {
  children: ReactNode;
  /** The error is forgotten when this changes, for example the address. */
  resetKey?: string;
}

interface ErrorBoundaryState {
  error: unknown;
  isChecking: boolean;
  /** The last try to reload found no connection. */
  isCutOff: boolean;
  resetKey?: string;
}

/** Shows a message instead of a blank page when a page crashes, or when its file could not be fetched. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null, isChecking: false, isCutOff: false, resetKey: this.props.resetKey };

  static getDerivedStateFromError(error: unknown): Partial<ErrorBoundaryState> {
    return { error: error ?? new Error("Unknown") };
  }

  static getDerivedStateFromProps(
    { resetKey }: ErrorBoundaryProps,
    state: ErrorBoundaryState,
  ): Partial<ErrorBoundaryState> | null {
    return resetKey === state.resetKey ? null : { error: null, isCutOff: false, resetKey };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  /** Browsers remember a file that failed, so only a reload fetches it again. Not while the site is out of reach. */
  reload = async () => {
    this.setState({ isChecking: true });
    if (await siteAnswers()) window.location.reload();
    else this.setState({ isChecking: false, isCutOff: true });
  };

  render() {
    const { error, isChecking, isCutOff } = this.state;
    if (!error) return this.props.children;
    const copy = error instanceof ChunkError ? ui.notLoaded : ui.crash;
    return (
      <div role="alert" className="flex flex-col items-start gap-3 p-6">
        <h1 className="text-2xl font-semibold">{copy.title}</h1>
        <p>{isCutOff ? ui.errors.offline : copy.body}</p>
        {/* It can stand inside a form, which any other type of button would submit. */}
        <Button type="button" onClick={() => void this.reload()} aria-disabled={isChecking}>
          {copy.action}
        </Button>
      </div>
    );
  }
}
