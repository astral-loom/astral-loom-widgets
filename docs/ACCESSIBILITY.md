# Accessibility

## Motion preferences

Widget animations and transitions are disabled when the operating system or browser
requests reduced motion (`prefers-reduced-motion: reduce`). Loading states remain
visible as static text and skeleton shapes.

## Interactive target sizes

Buttons and other form controls in Loom widgets have a minimum 28 by 28 CSS pixel
target. On devices that report a coarse pointer, the minimum grows to 44 by 44 CSS
pixels. Neighboring actions use at least an 8 pixel gap where they are laid out side
by side, keeping compact controls distinct and easier to activate.

## Keyboard and screen reader support

Widgets use native buttons, inputs, labels, and tables where possible. The contract
method selector supports Arrow Up/Down and Enter, exposes its active option through
`aria-activedescendant` and `aria-selected`, and keeps search available to assistive
technology. Focus indicators remain visible for keyboard users.
