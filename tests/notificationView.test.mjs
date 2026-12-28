import test from 'node:test';
import assert from 'node:assert/strict';
import { notificationView, markNotificationsRead } from '../utils/notificationView.ts';
const make=(id,isRead=false)=>({id,title:id,message:'Real reminder',date:'2026-11-25T10:00:00Z',type:'info',isRead});
test('real unread count and filters share the same list',()=>{
 const items=[make('one'),make('two',true)];
 assert.deepEqual(notificationView(items,'all'),{items,unread:1});
 assert.deepEqual(notificationView(items,'unread'),{items:[items[0]],unread:1});
});
test('mark all read is immutable, keeps real records, and unread filter is empty',()=>{
 const items=[make('one'),make('two',true)];
 const read=markNotificationsRead(items);
 assert.equal(items[0].isRead,false);
 assert.equal(read[1],items[1]);
 assert.deepEqual(notificationView(read,'unread'),{items:[],unread:0});
 assert.equal(notificationView(read,'all').items.length,2);
});
test('empty and dismissed lists do not acquire invented records',()=>{
 assert.deepEqual(notificationView([],'all'),{items:[],unread:0});
 assert.deepEqual(notificationView([make('one')].filter(n=>n.id!=='one'),'all'),{items:[],unread:0});
});

import {localNotificationKey,emptyLocalNotifications,parseLocalNotifications,dismissLocalNotification,deliverDueReminders,calendarNotificationFromDue} from '../utils/localNotificationState.ts';
test('notification storage isolates user and family, waits for auth and keeps demo separate',()=>{
 const scope={familyId:'f',uid:'a',authLoading:false,isOfflineMode:false};
 const key=localNotificationKey(scope);
 assert.ok(key);
 assert.notEqual(key,localNotificationKey({...scope,uid:'b'}));
 assert.notEqual(key,localNotificationKey({...scope,familyId:'g'}));
 assert.equal(localNotificationKey({...scope,authLoading:true}),null);
 assert.equal(localNotificationKey({...scope,uid:undefined}),null);
 assert.notEqual(key,localNotificationKey({familyId:null,authLoading:false,isOfflineMode:true}));
});
test('explicit offline demo can read only its own notification slot',()=>{
 const demo={familyId:null,uid:'demo-local-user',authLoading:false,isOfflineMode:true};
 assert.equal(localNotificationKey(demo),'terra:notifications:v1:demo');
 assert.equal(localNotificationKey({...demo,authLoading:true}),null);
 assert.equal(localNotificationKey({...demo,familyId:'unexpected-family'}),null);
 assert.equal(localNotificationKey({...demo,isOfflineMode:false}),null);
 assert.equal(localNotificationKey({...demo,uid:'real-user'}),null);
 assert.notEqual(localNotificationKey({...demo,uid:'real-user',familyId:'real-family'}),localNotificationKey(demo));
});
test('delivery, read and dismissal survive reload without duplicates',()=>{
 const initial={...emptyLocalNotifications(),reminders:[{id:'one',text:'QA',createdAt:0,targetTime:10},{id:'two',text:'Later',createdAt:0,targetTime:100}]};
 const result=deliverDueReminders(initial,10);
 assert.equal(result.delivered.length,1);assert.equal(result.state.reminders.length,1);
 let reloaded=parseLocalNotifications(JSON.stringify({...result.state,notifications:markNotificationsRead(result.state.notifications)}));
 assert.equal(reloaded.notifications[0].isRead,true);
 reloaded=dismissLocalNotification(reloaded,'reminder_one');
 const replay=deliverDueReminders({...parseLocalNotifications(JSON.stringify(reloaded)),reminders:initial.reminders},10);
 assert.equal(replay.delivered.length,0);assert.equal(replay.state.notifications.length,0);
 assert.equal(replay.state.reminders.length,1);
});
test('malformed storage fails explicitly rather than silently erasing existing data',()=>{
 assert.throws(()=>parseLocalNotifications('{'));
 assert.throws(()=>parseLocalNotifications('{"notifications":[null],"dismissedIds":[],"reminders":[]}'));
 assert.deepEqual(parseLocalNotifications(null),emptyLocalNotifications());
});

test('calendar reminder target is optional and preserved when marked read',()=>{
 const calendar={...make('calendar'),target:{kind:'plan-event',eventId:'event-42',date:'2026-12-02'}};
 assert.deepEqual(markNotificationsRead([calendar])[0].target,calendar.target);
 assert.equal(notificationView([calendar],'unread').items[0].target.eventId,'event-42');
});

test('calendar reminder produces a typed event target and stable id',()=>{
 const due={id:'event-42:2026-12-02:15',eventId:'event-42',title:'Встреча',date:'2026-12-02',leadMinutes:15};
 const result=calendarNotificationFromDue(due,'2026-12-02T10:00:00.000Z');
 assert.equal(result.id,'calendar_event-42:2026-12-02:15');
 assert.deepEqual(result.target,{kind:'plan-event',eventId:'event-42',date:'2026-12-02'});
 assert.equal(result.message,'Встреча');
});
