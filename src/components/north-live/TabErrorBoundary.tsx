"use client";

import React from "react";
import { RotateCcw } from "lucide-react";

interface TabErrorBoundaryProps {
  children: React.ReactNode;
  /** Changing this value (the active tab) clears a previous error. */
  resetKey: string;
  onReset: () => void;
}

interface TabErrorBoundaryState {
  hasError: boolean;
}

/**
 * Keeps one bad tab render from taking the whole PWA down. React error
 * boundaries only catch render/lifecycle errors, which is the failure mode
 * that would otherwise blank the app.
 */
export class TabErrorBoundary extends React.Component<
  TabErrorBoundaryProps,
  TabErrorBoundaryState
> {
  state: TabErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): TabErrorBoundaryState {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: TabErrorBoundaryProps) {
    if (
      this.state.hasError &&
      prevProps.resetKey !== this.props.resetKey
    ) {
      this.setState({ hasError: false });
    }
  }

  private reset = () => {
    this.setState({ hasError: false });
    this.props.onReset();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-2xl border border-[var(--nl-border)] bg-[var(--nl-surface)] p-6 text-center space-y-3">
          <p className="text-sm font-semibold">
            Não foi possível mostrar esta aba.
          </p>
          <p className="text-xs text-[var(--nl-muted)] leading-relaxed">
            Os dados continuam salvos. Tente de novo ou volte para a Agenda.
          </p>
          <button
            type="button"
            onClick={this.reset}
            className="w-full min-h-[44px] rounded-xl bg-[#0A7A92] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 nl-tap"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            Tentar de novo
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
