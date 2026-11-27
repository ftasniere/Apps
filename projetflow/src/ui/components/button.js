import { h } from '../../core/dom.js';
import { icon } from '../icons/icons.js';

/**
 * @param {{ label: string, variant?: 'primary'|'secondary'|'ghost'|'danger', icon?: string,
 *   type?: string, disabled?: boolean, loading?: boolean, onClick?: (e: Event) => void,
 *   attrs?: Record<string, unknown> }} options
 */
export function button({
  label,
  variant = 'secondary',
  icon: iconName,
  type = 'button',
  disabled = false,
  loading = false,
  onClick,
  attrs = {},
}) {
  return h(
    'button',
    {
      type,
      class: `btn btn--${variant}${loading ? ' is-loading' : ''}`,
      disabled: disabled || loading,
      'aria-busy': loading ? 'true' : null,
      onClick,
      ...attrs,
    },
    iconName ? icon(iconName) : null,
    h('span', { class: 'btn__label' }, label),
  );
}
