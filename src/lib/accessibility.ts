/**
 * Accessibility utilities for WCAG 2.1 AA compliance
 * Provides helper functions for common accessibility patterns
 */

/**
 * Generate a unique ID for form elements and their labels
 * @param prefix - Optional prefix for the ID
 * @returns A unique ID string
 */
export const generateId = (prefix: string = 'acc'): string => {
  return `${prefix}-${Math.random().toString(36).substr(2, 9)}`;
};

/**
 * Check if an element is currently visible to screen readers
 * @param element - The DOM element to check
 * @returns True if the element is visible to screen readers
 */
export const isVisibleToScreenReaders = (element: HTMLElement): boolean => {
  const style = window.getComputedStyle(element);
  const isHidden = style.display === 'none' || 
                   style.visibility === 'hidden' || 
                   style.opacity === '0' ||
                   element.getAttribute('aria-hidden') === 'true';
  return !isHidden;
};

/**
 * Announce a message to screen readers using an ARIA live region
 * @param message - The message to announce
 * @param priority - The priority level ('polite' | 'assertive')
 */
export const announceToScreenReader = (
  message: string,
  priority: 'polite' | 'assertive' = 'polite'
): void => {
  const existingRegion = document.querySelector(`[aria-live="${priority}"]`);
  
  if (existingRegion) {
    existingRegion.textContent = message;
    return;
  }

  const liveRegion = document.createElement('div');
  liveRegion.setAttribute('aria-live', priority);
  liveRegion.setAttribute('aria-atomic', 'true');
  liveRegion.className = 'sr-only';
  liveRegion.textContent = message;
  document.body.appendChild(liveRegion);

  // Clean up after announcement
  setTimeout(() => {
    document.body.removeChild(liveRegion);
  }, 1000);
};

/**
 * Trap focus within a container element (for modals, dropdowns, etc.)
 * @param container - The container element to trap focus within
 * @returns A cleanup function to remove the focus trap
 */
export const trapFocus = (container: HTMLElement): (() => void) => {
  const focusableElements = container.querySelectorAll(
    'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
  );
  
  if (focusableElements.length === 0) {
    return () => {};
  }

  const firstElement = focusableElements[0] as HTMLElement;
  const lastElement = focusableElements[focusableElements.length - 1] as HTMLElement;

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Tab') return;

    if (event.shiftKey) {
      // Shift + Tab
      if (document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      }
    } else {
      // Tab
      if (document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    }
  };

  container.addEventListener('keydown', handleKeyDown);
  firstElement.focus();

  return () => {
    container.removeEventListener('keydown', handleKeyDown);
  };
};

/**
 * Check if the user prefers reduced motion
 * @returns True if the user prefers reduced motion
 */
export const prefersReducedMotion = (): boolean => {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
};

/**
 * Check if the user prefers high contrast
 * @returns True if the user prefers high contrast
 */
export const prefersHighContrast = (): boolean => {
  return window.matchMedia('(prefers-contrast: high)').matches;
};

/**
 * Check if the user prefers dark mode
 * @returns True if the user prefers dark mode
 */
export const prefersDarkMode = (): boolean => {
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
};

/**
 * Set the ARIA attributes for an element based on its state
 * @param element - The DOM element
 * @param state - The state object with ARIA attributes
 */
export const setAriaAttributes = (
  element: HTMLElement,
  state: {
    ariaLabel?: string;
    ariaLabelledby?: string;
    ariaDescribedby?: string;
    ariaExpanded?: boolean;
    ariaPressed?: boolean;
    ariaChecked?: boolean;
    ariaSelected?: boolean;
    ariaDisabled?: boolean;
    ariaHidden?: boolean;
    ariaLive?: 'polite' | 'assertive' | 'off';
    ariaAtomic?: boolean;
    role?: string;
  }
): void => {
  Object.entries(state).forEach(([key, value]) => {
    if (value !== undefined) {
      element.setAttribute(key, String(value));
    }
  });
};

/**
 * Validate color contrast ratio for WCAG compliance
 * @param foreground - The foreground color (hex or rgb)
 * @param background - The background color (hex or rgb)
 * @param level - The WCAG level to check against ('AA' | 'AAA')
 * @returns True if the contrast ratio meets the specified level
 */
export const checkColorContrast = (
  foreground: string,
  background: string,
  level: 'AA' | 'AAA' = 'AA'
): boolean => {
  const getLuminance = (color: string): number => {
    const hex = color.replace('#', '');
    const r = parseInt(hex.substr(0, 2), 16) / 255;
    const g = parseInt(hex.substr(2, 2), 16) / 255;
    const b = parseInt(hex.substr(4, 2), 16) / 255;

    const [R = 0, G = 0, B = 0] = [r, g, b].map(c => {
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });

    return 0.2126 * R + 0.7152 * G + 0.0722 * B;
  };

  const luminance1 = getLuminance(foreground);
  const luminance2 = getLuminance(background);

  const lighter = Math.max(luminance1, luminance2);
  const darker = Math.min(luminance1, luminance2);

  const ratio = (lighter + 0.05) / (darker + 0.05);

  const thresholds = {
    AA: {
      large: 3,
      normal: 4.5
    },
    AAA: {
      large: 4.5,
      normal: 7
    }
  };

  return ratio >= thresholds[level].normal;
};

/**
 * Get the accessible name of an element
 * @param element - The DOM element
 * @returns The accessible name of the element
 */
export const getAccessibleName = (element: HTMLElement): string => {
  // Check aria-label first
  const ariaLabel = element.getAttribute('aria-label');
  if (ariaLabel) return ariaLabel;

  // Check aria-labelledby
  const labelledBy = element.getAttribute('aria-labelledby');
  if (labelledBy) {
    const labelElement = document.getElementById(labelledBy);
    if (labelElement) return labelElement.textContent || '';
  }

  // Check for associated label element
  const id = element.id;
  if (id) {
    const labels = document.querySelectorAll(`label[for="${id}"]`);
    if (labels.length > 0) {
      return Array.from(labels).map(label => label.textContent || '').join(' ');
    }
  }

  // Fallback to content
  return element.textContent?.trim() || '';
};

/**
 * Validate form field for accessibility
 * @param element - The form field element
 * @returns True if the field is accessible
 */
export const validateFormFieldAccessibility = (element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): boolean => {
  // Check for label
  const labels = element.labels;
  const hasLabel = labels !== null && labels.length > 0;
  const hasAriaLabel = element.hasAttribute('aria-label');
  const hasAriaLabelledby = element.hasAttribute('aria-labelledby');

  if (!hasLabel && !hasAriaLabel && !hasAriaLabelledby) {
    console.warn('Form field is missing a label:', element);
    return false;
  }

  // Check for required indicator
  if (element.required) {
    const label = element.labels?.[0];
    if (label && !label.textContent?.includes('*')) {
      console.warn('Required field is missing a visual indicator:', element);
    }
  }

  // Check for error message association
  if (element.getAttribute('aria-invalid') === 'true') {
    const hasAriaDescribedby = element.hasAttribute('aria-describedby');
    if (!hasAriaDescribedby) {
      console.warn('Invalid field is missing error message association:', element);
      return false;
    }
  }

  return true;
};

/**
 * Create a skip link for keyboard navigation
 * @param targetId - The ID of the target element
 * @param text - The link text
 * @returns The skip link element
 */
export const createSkipLink = (targetId: string, text: string = 'Skip to main content'): HTMLElement => {
  const link = document.createElement('a');
  link.href = `#${targetId}`;
  link.className = 'skip-to-content';
  link.textContent = text;
  return link;
};

/**
 * Manage focus for keyboard users
 * @param options - Focus management options
 */
export const manageFocus = (options: {
  element?: HTMLElement;
  restore?: boolean;
  preventScroll?: boolean;
}): void => {
  const { element, restore, preventScroll } = options;

  if (element) {
    element.focus({ preventScroll });
  }

  if (restore) {
    const activeElement = document.activeElement as HTMLElement;
    if (activeElement) {
      activeElement.focus({ preventScroll });
    }
  }
};

/**
 * Check if an element is keyboard accessible
 * @param element - The DOM element
 * @returns True if the element is keyboard accessible
 */
export const isKeyboardAccessible = (element: HTMLElement): boolean => {
  const interactiveElements = ['button', 'a', 'input', 'select', 'textarea'];
  const isInteractive = interactiveElements.includes(element.tagName.toLowerCase());
  const hasTabIndex = element.hasAttribute('tabindex');
  const hasOnClick = element.onclick !== null;

  return isInteractive || hasTabIndex || hasOnClick;
};

/**
 * Add keyboard event listeners to an element
 * @param element - The DOM element
 * @param handlers - Keyboard event handlers
 */
export const addKeyboardListeners = (
  element: HTMLElement,
  handlers: {
    onEnter?: () => void;
    onEscape?: () => void;
    onSpace?: () => void;
    onArrowUp?: () => void;
    onArrowDown?: () => void;
    onArrowLeft?: () => void;
    onArrowRight?: () => void;
  }
): void => {
  element.addEventListener('keydown', (event) => {
    switch (event.key) {
      case 'Enter':
        if (handlers.onEnter) {
          event.preventDefault();
          handlers.onEnter();
        }
        break;
      case 'Escape':
        if (handlers.onEscape) {
          event.preventDefault();
          handlers.onEscape();
        }
        break;
      case ' ':
        if (handlers.onSpace) {
          event.preventDefault();
          handlers.onSpace();
        }
        break;
      case 'ArrowUp':
        if (handlers.onArrowUp) {
          event.preventDefault();
          handlers.onArrowUp();
        }
        break;
      case 'ArrowDown':
        if (handlers.onArrowDown) {
          event.preventDefault();
          handlers.onArrowDown();
        }
        break;
      case 'ArrowLeft':
        if (handlers.onArrowLeft) {
          event.preventDefault();
          handlers.onArrowLeft();
        }
        break;
      case 'ArrowRight':
        if (handlers.onArrowRight) {
          event.preventDefault();
          handlers.onArrowRight();
        }
        break;
    }
  });
};

export default {
  generateId,
  isVisibleToScreenReaders,
  announceToScreenReader,
  trapFocus,
  prefersReducedMotion,
  prefersHighContrast,
  prefersDarkMode,
  setAriaAttributes,
  checkColorContrast,
  getAccessibleName,
  validateFormFieldAccessibility,
  createSkipLink,
  manageFocus,
  isKeyboardAccessible,
  addKeyboardListeners
};