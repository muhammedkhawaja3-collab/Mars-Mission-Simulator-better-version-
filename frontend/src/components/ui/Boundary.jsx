import { Component } from 'react';

/** Keeps a fault in one part from taking the whole page down. */
export default class Boundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <p className="scene__note" role="status" style={{ position: 'static', minHeight: 200 }}>
        {this.props.message ?? 'This part could not be shown.'}{' '}
        <button
          type="button"
          className="link-button"
          onClick={() => this.setState({ failed: false })}
        >
          Try again
        </button>
      </p>
    );
  }
}
