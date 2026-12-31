import test from 'node:test';
import assert from 'node:assert/strict';
import {parseQuickShoppingInput,parseSingleQuickShoppingText,createShoppingItemsFromQuickText} from '../utils/quickShoppingParser.ts';
const tuple=item=>[item.title,item.amount,item.unit];
test('decimal comma does not split a product and preview matches persisted item quantities',()=>{
 const raw='молоко 1,5 л, сыр 25 г; хлеб 2 шт';
 const expected=[['Молоко','1.5','л'],['Сыр','25','г'],['Хлеб','2','шт']];
 assert.deepEqual(parseQuickShoppingInput(raw).map(tuple),expected);
 assert.deepEqual(createShoppingItemsFromQuickText(raw,'person-a').map(tuple),expected);
});
test('explicit pieces override automatic liquid or weight inference',()=>{
 assert.deepEqual(tuple(parseSingleQuickShoppingText('молоко 2 шт')),['Молоко','2','шт']);
 assert.deepEqual(tuple(parseSingleQuickShoppingText('яблоки 3 шт')),['Яблоки','3','шт']);
});
test('gram quantities remain precise, preserving existing tenth-kg convention',()=>{
 assert.deepEqual(tuple(parseSingleQuickShoppingText('сыр 25 г')),['Сыр','25','г']);
 assert.deepEqual(tuple(parseSingleQuickShoppingText('сыр 125 г')),['Сыр','125','г']);
 assert.deepEqual(tuple(parseSingleQuickShoppingText('сыр 300 г')),['Сыр','0.3','кг']);
 assert.deepEqual(tuple(parseSingleQuickShoppingText('сыр 0,125 кг')),['Сыр','0.125','кг']);
});
test('reference Russian cardinal phrases produce the same exact preview and stored quantity',()=>{
 const raw='Купи два литра молока, десять яиц, килограмм яблок и хлеб';
 const expected=[['Молока','2','л'],['Яиц','10','шт'],['Яблок','1','кг'],['Хлеб','1','шт']];
 assert.deepEqual(parseQuickShoppingInput(raw).map(tuple),expected);
 assert.deepEqual(createShoppingItemsFromQuickText(raw,'person-a').map(tuple),expected);
 assert.deepEqual(tuple(parseSingleQuickShoppingText('двадцать пять яиц')),['Яиц','25','шт']);
 assert.deepEqual(tuple(parseSingleQuickShoppingText('яблоки три штуки')),['Яблоки','3','шт']);
 assert.deepEqual(tuple(parseSingleQuickShoppingText('полтора литра молока')),['Молока','1.5','л']);
 assert.deepEqual(tuple(parseSingleQuickShoppingText('полкило сыра')),['Сыра','0.5','кг']);
 assert.deepEqual(tuple(parseSingleQuickShoppingText('поллитра сока')),['Сока','0.5','л']);
 assert.deepEqual(tuple(parseSingleQuickShoppingText('два десятка яиц')),['Яиц','20','шт']);
 assert.deepEqual(tuple(parseSingleQuickShoppingText('сок 250 мл')),['Сок','0.25','л']);
});
test('ambiguous and invalid quantities neither silently default nor save a partial draft',()=>{
 for(const raw of ['несколько яиц','два молока','примерно 2 кг яблок','сто двадцать кг яблок','сыр -2 кг','сыр 0 г','2 кг яблок 3 шт','полкило сыра 2 кг','два','1-2 яблока']){
  assert.equal(parseSingleQuickShoppingText(raw),null,raw);
  assert.deepEqual(createShoppingItemsFromQuickText('хлеб, '+raw),[],raw);
 }
 assert.deepEqual(tuple(parseSingleQuickShoppingText('бананы 2кг')),['Бананы','2','кг']);
 assert.deepEqual(tuple(parseSingleQuickShoppingText('2 чипсы')),['Чипсы','2','шт']);
 assert.deepEqual(tuple(parseSingleQuickShoppingText('молоко 3')),['Молоко','3','л']);
 assert.deepEqual(tuple(parseSingleQuickShoppingText('хлеб')),['Хлеб','1','шт']);
});
test('new phrase parser never invents a unit price',()=>{
 const items=createShoppingItemsFromQuickText('Купи два литра молока, десять яиц','person-a');
 assert.equal(items.length,2);assert.ok(items.every(item=>!Object.hasOwn(item,'estimatedPrice')));
});
