import test from 'node:test';
import assert from 'node:assert/strict';
import { waitForModalExit } from '../src/components/modal-exit.ts';
import { inlineSelectPlacement } from '../src/components/inline-select-placement.ts';

test('el menú mensual usa el espacio del drawer, abre hacia arriba si es necesario y limita su altura',()=>{
  const viewport={top:70,bottom:800};
  assert.deepEqual(inlineSelectPlacement({top:150,bottom:199},viewport,32),{above:false,maxHeight:240});
  assert.deepEqual(inlineSelectPlacement({top:700,bottom:749},viewport,32),{above:true,maxHeight:240});
  assert.deepEqual(inlineSelectPlacement({top:180,bottom:229},{top:100,bottom:300},32),{above:true,maxHeight:72});
  assert.equal(inlineSelectPlacement({top:810,bottom:859},viewport,32),null);
});

test('el cierre espera la animación de salida correcta y solo ejecuta una vez el callback',()=>{
  const dialog=new EventTarget();
  let count=0;
  const emit=name=>dialog.dispatchEvent(Object.assign(new Event('animationend'),{animationName:name}));
  waitForModalExit(dialog,()=>count++);
  emit('side-drawer-enter');assert.equal(count,0);
  emit('modal-exit');assert.equal(count,1);
  emit('modal-exit');assert.equal(count,1);
});

test('el cierre tiene fallback y cancela tareas si el diálogo se desmonta',async()=>{
  const dialog=new EventTarget();
  let count=0;
  await new Promise(resolve=>waitForModalExit(dialog,()=>{count++;resolve();},10));
  const cancel=waitForModalExit(dialog,()=>count++,10);cancel();
  await new Promise(resolve=>setTimeout(resolve,25));
  assert.equal(count,1);
});
