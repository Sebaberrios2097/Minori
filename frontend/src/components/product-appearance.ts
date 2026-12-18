import type { CSSProperties } from 'react';
import type { ProductAppearance } from '../domain/models';
import { cardVisual } from '../domain/products';

export function productAppearanceProps(appearance?: ProductAppearance) {
  const visual=cardVisual(appearance);
  if(!visual)return {className:'',style:undefined};
  return {
    className:' has-product-design design-'+visual.pattern,
    style:{'--product-background':visual.background,'--product-accent':visual.accent,'--product-text':visual.text,'--product-pattern-opacity':visual.opacity} as CSSProperties,
  };
}
