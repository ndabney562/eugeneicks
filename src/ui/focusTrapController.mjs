/**
 * EUGENEICKS 3D — Accessible Settings/Pause Modal Focus-Trap Controller.
 * Completes gemini/wave34-settings-focus-trap with zero DOM globals required for unit testing.
 */

export class FocusTrapController {
  constructor() {
    this.active = false;
    this.elements = [];
    this.currentIndex = -1;
    this.returnTarget = null;
  }

  activate(focusableElements, returnTarget = null) {
    this.elements = Array.isArray(focusableElements) ? focusableElements.filter(Boolean) : [];
    this.returnTarget = returnTarget;
    this.active = true;
    if (this.elements.length > 0) {
      this.currentIndex = 0;
      return { ok: true, focused: this.elements[0] };
    }
    this.currentIndex = -1;
    return { ok: true, focused: null };
  }

  handleKeyDown(key, shiftKey = false) {
    if (!this.active) {
      return { handled: false, focused: null };
    }
    if (key === "Escape") {
      const restored = this.deactivate();
      return { handled: true, closed: true, focused: restored.restoredTarget };
    }
    if (key !== "Tab" || this.elements.length === 0) {
      return { handled: false, focused: this.currentIndex >= 0 ? this.elements[this.currentIndex] : null };
    }
    const len = this.elements.length;
    if (shiftKey) {
      this.currentIndex = (this.currentIndex - 1 + len) % len;
    } else {
      this.currentIndex = (this.currentIndex + 1) % len;
    }
    return { handled: true, closed: false, focused: this.elements[this.currentIndex] };
  }

  deactivate() {
    const target = this.returnTarget;
    this.active = false;
    this.elements = [];
    this.currentIndex = -1;
    this.returnTarget = null;
    return { ok: true, restoredTarget: target };
  }
}
