import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useData } from '../app/providers';
import { ProductCard } from '../components/ui';
import { defaultMovementProduct, isMovementProduct } from '../domain/movements';
import { productPath } from '../domain/finance';
import type { FinancialProduct } from '../domain/models';
import { AccountForm } from './account-form';

export function ManagedProductCard({product}: {product:FinancialProduct}) {
  const {data,update}=useData();const navigate=useNavigate();
  const [editing,setEditing]=useState(false);
  const linked=data.products.find(p=>p.id===product.linkedDepositAccountId);
  const count=data.products.filter(p=>p.active&&p.type==='credit-line'&&p.linkedDepositAccountId===product.id).length;
  const association=linked?'Vinculada a '+(linked.alias??linked.name):count?count+(count===1?' línea vinculada':' líneas vinculadas'):undefined;
  return <>
    <ProductCard product={product} transactions={data.transactions} association={association} onClick={()=>navigate(productPath(product.id))}
      onEdit={product.source==='manual'?()=>setEditing(true):undefined}
      selected={defaultMovementProduct(data,'expense')===product.id}
      onDefault={isMovementProduct(product,'expense')?async ()=>{try{await update({kind:'default-product',productId:product.id});}catch{/* DataProvider muestra el error. */}}:undefined}/>
    {editing&&<AccountForm product={product} onClose={()=>setEditing(false)}/>}
  </>;
}
