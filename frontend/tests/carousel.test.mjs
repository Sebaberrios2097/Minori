import test from 'node:test';
import assert from 'node:assert/strict';
import {carouselEdges} from '../src/domain/carousel.ts';

test('el carrusel inicial y el pequeño ajuste de snap no muestran retroceso',()=>{
  assert.deepEqual(carouselEdges(0,900,1500,2),{left:false,right:true});
  assert.deepEqual(carouselEdges(2,900,1500,2),{left:false,right:true});
});
test('las flechas aparecen solo si hay contenido en su dirección',()=>{
  assert.deepEqual(carouselEdges(100,900,1500,2),{left:true,right:true});
  assert.deepEqual(carouselEdges(600,900,1500,2),{left:true,right:false});
  assert.deepEqual(carouselEdges(0,900,900,2),{left:false,right:false});
  assert.deepEqual(carouselEdges(-10,900,1500,2),{left:false,right:true});
});
