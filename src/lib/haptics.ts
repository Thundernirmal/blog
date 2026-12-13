/**
 * Haptics for a few deliberate moments (theme switch, link copied), as on nirmalkatariya.com,
 * never for ordinary taps or scrolling. Android uses navigator.vibrate; iOS Safari has no vibrate
 * API, but toggling a native <input switch> fires the system haptic, so it falls back to that.
 */
const patterns = {
  toggle: 10,
  success: [8, 70, 14],
} satisfies Record<string, number | number[]>;

export type Haptic = keyof typeof patterns;

let iosSwitch: HTMLLabelElement | undefined;

function iosTap(): void {
  if (!iosSwitch?.isConnected) {
    iosSwitch = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    iosSwitch.append(input);
    iosSwitch.setAttribute('aria-hidden', 'true');
    iosSwitch.style.display = 'none';
    document.body.append(iosSwitch);
  }
  iosSwitch.click();
}

/** Call from inside a tap handler: both platforms only allow haptics during a user gesture. */
export function haptic(kind: Haptic): void {
  if (!matchMedia('(hover: none)').matches) return;
  try {
    if (typeof navigator.vibrate === 'function') navigator.vibrate(patterns[kind]);
    else iosTap();
  } catch {
    // Haptics are a nicety; never let them break the action they accompany.
  }
}
