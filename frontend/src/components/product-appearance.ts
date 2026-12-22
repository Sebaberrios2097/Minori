import type { CSSProperties } from 'react';
import type { FinancialProduct } from '../domain/models';
import { cardVisual } from '../domain/products';

export function productAppearanceProps(product: Pick<FinancialProduct, 'source' | 'appearance'>) {
  const visual=cardVisual(product.source === 'manual' ? product.appearance : undefined);
  if(!visual)return {className:'',style:undefined};
  return {
    className:' has-product-design design-'+visual.pattern,
    style:{'--product-background':visual.surface,'--product-accent':visual.accent,'--product-text':visual.text,'--product-pattern-opacity':visual.opacity} as CSSProperties,
  };
}
