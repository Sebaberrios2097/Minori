import test from 'node:test';
import assert from 'node:assert/strict';
import { clpInputDigits, formatClpInput } from '../src/domain/money-input.ts';
import { parseProductAmount } from '../src/domain/products.ts';
import { parseMovementMinor } from '../src/domain/movements.ts';

test('pesos chilenos se muestran con puntos de miles sin alterar el entero persistido',()=>{
  assert.equal(formatClpInput('190000'),'190.000');
  assert.equal(formatClpInput('123456789'),'123.456.789');
  assert.equal(formatClpInput(''),'');
  assert.equal(clpInputDigits('190.000'),'190000');
  assert.equal(parseProductAmount('190.000','CLP','Prueba'),190000);
  assert.equal(parseMovementMinor('190.000','CLP'),190000);
  assert.equal(formatClpInput('9007199254740991'),'9.007.199.254.740.991');
  assert.equal(parseProductAmount('9.007.199.254.740.991','CLP','Prueba'),Number.MAX_SAFE_INTEGER);
  for(const invalid of ['1.01','1,5','1.234.56','1e6','-100','20.000,5']){
    assert.equal(clpInputDigits(invalid),null);
    assert.throws(()=>parseProductAmount(invalid,'CLP','Prueba'));
    assert.ok(Number.isNaN(parseMovementMinor(invalid,'CLP')));
  }
  assert.equal(parseProductAmount('12.50','USD','Prueba'),1250);
  assert.equal(parseMovementMinor('12,50','USD'),1250);
});
