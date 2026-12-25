// Some mobile and managed browsers support AbortController but not
// AbortSignal.any or AbortSignal.timeout. Keep both cancellation paths.
export function requestSignal(ms: number, parent?: AbortSignal): AbortSignal {
  if (parent?.aborted) return parent;
  if (
    typeof AbortSignal.timeout === "function" &&
    (!parent || typeof AbortSignal.any === "function")
  ) {
    const timeout = AbortSignal.timeout(ms);
    return parent ? AbortSignal.any([parent, timeout]) : timeout;
  }

  const controller = new AbortController();
  const cancel = () => {
    clearTimeout(timer);
    controller.abort(parent?.reason);
  };
  const timer = setTimeout(() => {
    parent?.removeEventListener("abort", cancel);
    controller.abort(new DOMException("Request timed out", "TimeoutError"));
  }, ms);
  parent?.addEventListener("abort", cancel, { once: true });
  return controller.signal;
}
