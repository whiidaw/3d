import { Component } from 'react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, retryKey: 0 };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('[kothar] Render boundary caught an error:', error, info.componentStack);
  }

  retry = () => this.setState((state) => ({ hasError: false, retryKey: state.retryKey + 1 }));

  render() {
    if (this.state.hasError) return this.props.fallback(this.retry);
    return <div key={this.state.retryKey}>{this.props.children}</div>;
  }
}