import test from 'node:test';
import assert from 'node:assert/strict';
import {solisCanonical,solisVisibleHubs,solisHubDefault,solisService,solisMonthLabel} from '../utils/solisNavigation.ts';
test('Five SOLIS hubs map to all six canonical tabs without preference rewrite',()=>{
 const all=['overview','budget','plans','shopping','chat','services'];
 assert.deepEqual(solisVisibleHubs(all),['overview','operations','finance','home','family']);
 for(const id of all)assert.equal(solisCanonical(id).tab,id);
 assert.deepEqual(solisHubDefault('finance',all),{hub:'finance',section:'payments',tab:'budget'});
 assert.equal(solisHubDefault('home',all).tab,'shopping');
 assert.equal(solisHubDefault('home',['overview','plans','services']).tab,'plans');
 assert.equal(solisHubDefault('home',['overview','shopping','services']).tab,'shopping');
 assert.deepEqual(solisCanonical('plans'),{hub:'home',section:'calendar',tab:'plans'});
 assert.equal(solisHubDefault('home',['overview','services']).tab,'services');
 assert.deepEqual(solisVisibleHubs(['overview']),['overview']);
 assert.deepEqual(solisVisibleHubs(['overview','services']),['overview','operations','finance','home']);
 assert.deepEqual(solisHubDefault('operations',['overview','services']),solisService('receipts'));
 assert.deepEqual(solisHubDefault('finance',['overview','services']),solisService('debts'));
 assert.equal(solisCanonical('services').tab,'services'); // explicit shortcut remains reachable
 assert.deepEqual(solisService('receipts'),{hub:'operations',section:'receipts',tab:'services'});
 assert.deepEqual(solisService('wallet'),{hub:'home',section:'wallet',tab:'services'});
 assert.deepEqual(solisService('debts'),{hub:'finance',section:'debts',tab:'services'});
});
test('Period context renders actual calendar date in Russian',()=>assert.match(solisMonthLabel(new Date(2026,11,1)),/^Декабрь 2026$/));
